import { verifyMessage, keccak256, encodePacked, type Hex } from "viem";
import { brand } from "../../../packages/shared/src/brand";
import { params } from "../../../packages/shared/src/params";
import { assets, assetByAddress, assetBySymbol, NATIVE } from "../../../packages/shared/src/tokens";
import { isDenied } from "../../../packages/shared/src/denylist";
import { ownerMessage, type OwnerAction } from "../../../packages/shared/src/messages";
import { verify as wotsVerify, sweepDigest, rotateDigest, unfreezeDigest, unhex } from "../../../packages/pq/src/wots";
import { db, tx, type Q } from "./db";
import { append } from "./ledger";
import { verifyTaggedTransfer, CHAIN_ID } from "./chain";
import { queuePayout } from "./payouts";
import { notify, mintCancelToken, hashToken, normaliseTarget, addChannel, removeSubscription, finalNotice, activeChannelCount } from "./alerts";
import { ApiError, bad, isAddr, isHash, lc, now, exclusive } from "./util";
import { LIMITS, effectiveFastDelay, type GuardianChannel } from "../../../packages/shared/src/safe_v2";
import { timingSafeEqual } from "node:crypto";
import * as market from "./market";

const S = params.safe;
export const setupFee = () => BigInt(process.env.SAFE_SETUP_FEE_RAW ?? S.setupFeeUsdg.toString());
export const predictVault = (owner: string, userSalt: string) =>
  lc("0x" + keccak256(encodePacked(["address", "bytes32"], [owner as Hex, userSalt as Hex])).slice(26));

async function loadVault(c: Q, id: string, lock = false) {
  const { rows } = await c.query(`SELECT * FROM vaults WHERE id=$1 ${lock ? "FOR UPDATE" : ""}`, [lc(id)]);
  if (!rows[0]) throw new ApiError(404, "NO_VAULT", "No Safe with that address.");
  return rows[0];
}

async function checkOwnerSig(v: { owner: string; owner_nonce: number }, a: OwnerAction & { nonce?: number }, issuedAt: number, signature: string) {
  if (!Number.isInteger(issuedAt) || Math.abs(now() - issuedAt) > params.signatureTtlSeconds) throw bad("SIG_EXPIRED", "Signature expired. Sign again.");
  if (a.nonce !== undefined && a.nonce !== v.owner_nonce) throw bad("BAD_NONCE", "Out-of-date action. Refresh and sign again.");
  const ok = await verifyMessage({ address: v.owner as Hex, message: ownerMessage(a, issuedAt, brand.name), signature: signature as Hex }).catch(() => false);
  if (!ok) throw new ApiError(401, "BAD_SIGNATURE", "Signature does not match the Safe owner.");
}

async function event(c: Q, vault: string, kind: string, data: Record<string, unknown>) {
  const r = await c.query("INSERT INTO vault_events (vault, kind, data) VALUES ($1,$2,$3) RETURNING id", [vault, kind, data]);
  await append(c, `safe.${kind}`, { vault, ...data });
  return r.rows[0].id as number;
}

async function credit(c: Q, vault: string, asset: string, delta: bigint) {
  await c.query(`INSERT INTO vault_balances (vault, asset, amount) VALUES ($1,$2,$3)
    ON CONFLICT (vault, asset) DO UPDATE SET amount = vault_balances.amount + EXCLUDED.amount`, [vault, lc(asset), delta.toString()]);
  const { rows } = await c.query("SELECT amount::text FROM vault_balances WHERE vault=$1 AND asset=$2", [vault, lc(asset)]);
  if (BigInt(rows[0].amount) < 0n) throw bad("INSUFFICIENT", "Not enough balance in the Safe.");
}

/** Amount of `asset` committed to pending (not executed, not cancelled, not expired) requests. */
async function reserved(c: Q, vault: string, asset: string) {
  const { rows } = await c.query("SELECT coalesce(sum(amount),0)::text AS s FROM vault_requests WHERE vault=$1 AND asset=$2 AND status='pending' AND expires_at > $3", [vault, lc(asset), now()]);
  return BigInt(rows[0].s);
}

/** Daily limit (null = none) and the amount of non-cancelled requests for `asset` in the rolling window. */
async function limitState(c: Q, vault: string, asset: string, t: number) {
  const [l, u] = await Promise.all([
    c.query("SELECT daily_limit::text FROM vault_limits WHERE vault=$1 AND asset=$2", [vault, lc(asset)]),
    c.query("SELECT coalesce(sum(amount),0)::text AS s FROM vault_requests WHERE vault=$1 AND asset=$2 AND status <> 'cancelled' AND requested_at > $3", [vault, lc(asset), t - LIMITS.windowSeconds]),
  ]);
  return { limit: l.rows[0]?.daily_limit != null ? BigInt(l.rows[0].daily_limit) : null, used24h: BigInt(u.rows[0].s) };
}

export async function create(b: { owner: string; userSalt: string; recoveryRoot: string; delay: number; setupTx?: string; issuedAt: number; signature: string }) {
  if (!isAddr(b.owner) || !isHash(b.userSalt) || !isHash(b.recoveryRoot) || /^0x0{64}$/.test(b.recoveryRoot)) throw bad("BAD_INPUT", "Owner, salt or recovery root is malformed.");
  if (!Number.isInteger(b.delay) || b.delay < S.minDelay || b.delay > S.maxDelay) throw bad("BAD_DELAY", "Delay must be between 1 hour and 7 days.");
  if (process.env.CREATION_PAUSED === "1") throw bad("CREATION_PAUSED", "New Safe creation is paused. Existing Safes are not affected.");
  const owner = lc(b.owner), vault = predictVault(owner, b.userSalt);
  await checkOwnerSig({ owner, owner_nonce: 0 }, { action: "create_vault", vault, owner, recoveryRoot: lc(b.recoveryRoot), delay: b.delay, userSalt: lc(b.userSalt) }, b.issuedAt, b.signature);
  const fee = setupFee();
  if (fee > 0n) {
    if (!isHash(b.setupTx)) throw bad("SETUP_FEE_REQUIRED", "Setup fee transaction is required.");
    const { from } = await verifyTaggedTransfer(b.setupTx as Hex, assetBySymbol("USDG")!.address, fee, "setup", vault);
    if (from !== owner) throw bad("SETUP_FEE_SENDER", "Setup fee must be paid from the owner address.");
  }
  return exclusive(() => tx(async (c) => {
    const exists = await c.query("SELECT 1 FROM vaults WHERE id=$1", [vault]);
    if (exists.rowCount) throw bad("VAULT_EXISTS", "A Safe already exists at that address.");
    if (fee > 0n) {
      const cl = await c.query("INSERT INTO claimed_txs (tx_hash, purpose) VALUES ($1,'setup') ON CONFLICT DO NOTHING RETURNING tx_hash", [lc(b.setupTx!)]);
      if (!cl.rowCount) throw bad("TX_ALREADY_USED", "That setup fee was already used.");
    }
    await c.query("INSERT INTO vaults (id, owner, delay, recovery_root) VALUES ($1,$2,$3,$4)", [vault, owner, b.delay, lc(b.recoveryRoot)]);
    await event(c, vault, "VaultCreated", { owner, delay: b.delay, recoveryRoot: lc(b.recoveryRoot), setupTx: b.setupTx ? lc(b.setupTx) : null });
    return { vault };
  }));
}

export async function depositToVault(b: { vault: string; asset: string; amount: string; txHash: string }) {
  if (!isAddr(b.vault) || !isAddr(b.asset) || !isHash(b.txHash)) throw bad("BAD_INPUT", "Malformed deposit.");
  const a = assetByAddress(b.asset);
  if (!a || isDenied(b.asset)) throw bad("ASSET_NOT_ALLOWED", "That asset is not allow-listed.");
  const amount = BigInt(b.amount);
  if (amount <= 0n) throw bad("BAD_AMOUNT", "Amount must be positive.");
  const vault = lc(b.vault);
  await loadVault(db, vault);
  const { from } = await verifyTaggedTransfer(b.txHash as Hex, a.address, amount, "vault", vault);
  return exclusive(() => tx(async (c) => {
    const cl = await c.query("INSERT INTO claimed_txs (tx_hash, purpose) VALUES ($1,'vault') ON CONFLICT DO NOTHING RETURNING tx_hash", [lc(b.txHash)]);
    if (!cl.rowCount) throw bad("TX_ALREADY_USED", "That transaction was already credited.");
    const n = await c.query("SELECT count(*)::int AS n FROM vault_balances WHERE vault=$1", [vault]);
    const has = await c.query("SELECT 1 FROM vault_balances WHERE vault=$1 AND asset=$2", [vault, lc(a.address)]);
    if (!has.rowCount && n.rows[0].n >= S.maxAssets) throw bad("TOO_MANY_ASSETS", "This Safe tracks the maximum number of assets.");
    await credit(c, vault, a.address, amount);
    await event(c, vault, "Deposited", { asset: lc(a.address), amount: amount.toString(), from, txHash: lc(b.txHash) });
    return { ok: true };
  }));
}

type Signed = { vault: string; issuedAt: number; signature: string };
export async function ownerAction(kind: string, b: Signed & Record<string, unknown>) {
  if (!isAddr(b.vault)) throw bad("BAD_INPUT", "Vault address is malformed.");
  const vault = lc(b.vault);
  return exclusive(() => tx(async (c) => {
    const v = await loadVault(c, vault, true);
    const nonce = b.nonce === undefined ? (v.owner_nonce as number) : Number(b.nonce);
    const t = now();
    let action: OwnerAction;
    let run: () => Promise<Record<string, unknown>>;
    switch (kind) {
      case "request": {
        if (!isAddr(b.asset) || !isAddr(b.to)) throw bad("BAD_INPUT", "Asset or destination is malformed.");
        const amount = BigInt(String(b.amount));
        action = { action: "request_withdrawal", vault, nonce, asset: lc(b.asset), amount: amount.toString(), to: lc(b.to) };
        run = async () => {
          if (v.state !== "normal") throw bad("VaultFrozen", "This Safe is frozen. Owner withdrawals are disabled.");
          if (amount <= 0n) throw bad("BAD_AMOUNT", "Amount must be positive.");
          const pend = await c.query("SELECT count(*)::int AS n FROM vault_requests WHERE vault=$1 AND status='pending' AND expires_at > $2", [vault, t]);
          if (pend.rows[0].n >= S.maxPending) throw bad("TOO_MANY_PENDING", "At most 8 withdrawals can be pending.");
          const bal = await c.query("SELECT amount::text FROM vault_balances WHERE vault=$1 AND asset=$2", [vault, lc(String(b.asset))]);
          const free = BigInt(bal.rows[0]?.amount ?? "0") - (await reserved(c, vault, String(b.asset)));
          if (amount > free) throw bad("INSUFFICIENT", "Not enough unreserved balance for that request.");
          const id = (await c.query("SELECT coalesce(max(request_id),0)+1 AS id FROM vault_requests WHERE vault=$1", [vault])).rows[0].id;
          // Spending limit: within the rolling 24h limit -> fast delay, otherwise the Safe's normal delay.
          const lim = await limitState(c, vault, String(b.asset), t);
          const fast = lim.limit !== null && lim.used24h + amount <= lim.limit;
          const delay = fast ? effectiveFastDelay(v.fast_delay, v.delay) : v.delay;
          const unlockAt = t + delay, expiresAt = unlockAt + S.executionWindow;
          const tok = mintCancelToken(vault, id);
          await c.query(`INSERT INTO vault_requests (vault, request_id, asset, amount, to_address, requested_at, unlock_at, expires_at, status, reminded, cancel_token_hash, cancel_salt, fast)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending',0,$9,$10,$11)`, [vault, id, lc(String(b.asset)), amount.toString(), lc(String(b.to)), t, unlockAt, expiresAt, tok.hash, tok.salt, fast]);
          const ev = await event(c, vault, "WithdrawalRequested", { requestId: id, asset: lc(String(b.asset)), amount: amount.toString(), to: lc(String(b.to)), unlockAt, expiresAt, fast });
          notify(ev);
          // Marketplace automation agents watching this Safe: cancel beats alert. They never move funds.
          const agents = await market.onWithdrawalRequested(c, vault, v.owner, { asset: lc(String(b.asset)), amount, to: lc(String(b.to)), at: t });
          for (const h of agents.alerts) notify(await event(c, vault, "AgentFlagged", { requestId: id, agent: h.agentId, agentName: h.name, rule: h.rule + 1 }));
          if (agents.cancel) {
            const h = agents.cancel;
            await c.query("UPDATE vault_requests SET status='cancelled' WHERE vault=$1 AND request_id=$2", [vault, id]);
            notify(await event(c, vault, "WithdrawalCancelled", { requestId: id, via: "agent", agent: h.agentId, agentName: h.name, rule: h.rule + 1 }));
            return { requestId: id, unlockAt, expiresAt, fast, delay, cancelledBy: { agent: h.agentId, name: h.name, rule: h.rule + 1 } };
          }
          return { requestId: id, unlockAt, expiresAt, fast, delay, flaggedBy: agents.alerts.map((h) => ({ agent: h.agentId, name: h.name, rule: h.rule + 1 })) };
        };
        break;
      }
      case "execute": case "cancel": {
        const requestId = Number(b.requestId);
        action = { action: kind === "execute" ? "execute_withdrawal" : "cancel_withdrawal", vault, nonce, requestId };
        run = async () => {
          const r = (await c.query("SELECT * FROM vault_requests WHERE vault=$1 AND request_id=$2 FOR UPDATE", [vault, requestId])).rows[0];
          if (!r || r.status !== "pending") throw bad("NO_REQUEST", "No pending request with that id.");
          if (kind === "cancel") {
            await c.query("UPDATE vault_requests SET status='cancelled' WHERE vault=$1 AND request_id=$2", [vault, requestId]);
            await event(c, vault, "WithdrawalCancelled", { requestId });
            return { ok: true };
          }
          if (v.state !== "normal") throw bad("VaultFrozen", "This Safe is frozen.");
          if (t < Number(r.unlock_at)) throw bad("TooEarly", "The delay has not passed yet.");
          if (t > Number(r.expires_at)) throw bad("Expired", "The execution window has passed. Request again.");
          await credit(c, vault, r.asset, -BigInt(r.amount));
          await c.query("UPDATE vault_requests SET status='executed' WHERE vault=$1 AND request_id=$2", [vault, requestId]);
          const payoutId = await queuePayout(c, "safe.withdraw", r.asset, BigInt(r.amount), r.to_address, `${vault}:${requestId}`);
          await event(c, vault, "WithdrawalExecuted", { requestId, payoutId });
          return { ok: true, payoutId };
        };
        break;
      }
      case "increase_delay": case "propose_delay": {
        const delay = Number(b.delay);
        action = { action: kind, vault, nonce, delay } as OwnerAction;
        run = async () => {
          if (!Number.isInteger(delay) || delay < S.minDelay || delay > S.maxDelay) throw bad("BAD_DELAY", "Delay must be between 1 hour and 7 days.");
          if (kind === "increase_delay") {
            if (delay <= v.delay) throw bad("BAD_DELAY", "New delay must be longer. Use a proposal to shorten it.");
            await c.query("UPDATE vaults SET delay=$2 WHERE id=$1", [vault, delay]);
            await event(c, vault, "DelayChanged", { delay });
            return { delay };
          }
          if (delay >= v.delay) throw bad("BAD_DELAY", "A proposal is for shortening the delay.");
          const at = t + Math.max(S.delayDecreaseWait, v.delay);
          await c.query("UPDATE vaults SET pending_delay=$2, pending_delay_at=$3 WHERE id=$1", [vault, delay, at]);
          const ev = await event(c, vault, "DelayChangeProposed", { delay, effectiveAt: at });
          notify(ev);
          return { effectiveAt: at };
        };
        break;
      }
      case "apply_delay": case "cancel_delay": {
        action = { action: kind, vault, nonce } as OwnerAction;
        run = async () => {
          if (v.pending_delay == null) throw bad("NO_PROPOSAL", "No delay change is pending.");
          if (kind === "apply_delay" && t < Number(v.pending_delay_at)) throw bad("TooEarly", "The waiting period has not passed.");
          if (kind === "apply_delay") await c.query("UPDATE vaults SET delay=pending_delay WHERE id=$1", [vault]);
          await c.query("UPDATE vaults SET pending_delay=NULL, pending_delay_at=NULL WHERE id=$1", [vault]);
          await event(c, vault, kind === "apply_delay" ? "DelayChanged" : "DelayChangeCancelled", kind === "apply_delay" ? { delay: v.pending_delay } : {});
          return { ok: true };
        };
        break;
      }
      case "propose_owner": {
        if (!isAddr(b.newOwner)) throw bad("BAD_INPUT", "New owner is malformed.");
        action = { action: "propose_owner", vault, nonce, newOwner: lc(String(b.newOwner)) };
        run = async () => {
          if (v.state !== "normal") throw bad("VaultFrozen", "This Safe is frozen.");
          const at = t + v.delay;
          await c.query("UPDATE vaults SET pending_owner=$2, pending_owner_at=$3 WHERE id=$1", [vault, lc(String(b.newOwner)), at]);
          const ev = await event(c, vault, "OwnerChangeProposed", { newOwner: lc(String(b.newOwner)), effectiveAt: at });
          notify(ev);
          return { effectiveAt: at };
        };
        break;
      }
      case "execute_owner": {
        action = { action: "execute_owner", vault, nonce };
        run = async () => {
          if (!v.pending_owner) throw bad("NO_PROPOSAL", "No owner change is pending.");
          if (v.state !== "normal") throw bad("VaultFrozen", "This Safe is frozen.");
          if (t < Number(v.pending_owner_at)) throw bad("TooEarly", "The delay has not passed.");
          await c.query("UPDATE vaults SET owner=pending_owner, pending_owner=NULL, pending_owner_at=NULL WHERE id=$1", [vault]);
          await event(c, vault, "OwnerChanged", { owner: v.pending_owner });
          return { ok: true };
        };
        break;
      }
      case "guardian_subscribe": {
        const channel = String(b.channel) as GuardianChannel;
        const target = normaliseTarget(channel, String(b.target ?? ""));
        action = { action: "guardian_subscribe", vault, nonce, channel, target };
        run = async () => {
          const keys = b.keys as { p256dh?: string; auth?: string } | undefined;
          const r = await addChannel(c, vault, channel, target, keys ? { p256dh: String(keys.p256dh ?? ""), auth: String(keys.auth ?? "") } : undefined);
          await event(c, vault, "GuardianChannelAdded", { channel, subscription: r.id });
          return { id: r.id, channel, ...(r.secret ? { secret: r.secret } : {}) };
        };
        break;
      }
      case "guardian_unsubscribe": {
        const id = Number(b.subscription);
        action = { action: "guardian_unsubscribe", vault, nonce, subscription: id };
        run = async () => {
          if (!Number.isInteger(id)) throw bad("BAD_INPUT", "Subscription id is malformed.");
          const r = await removeSubscription(c, vault, id);
          const ev = await event(c, vault, "GuardianChannelRemoved", { channel: r.channel, subscription: id });
          await finalNotice(c, id, ev); // the removed channel hears about its own removal
          notify(ev);
          return { ok: true };
        };
        break;
      }
      case "agent_install": {
        const agent = String(b.agent ?? "");
        action = { action: "agent_install", vault, nonce, agent };
        run = async () => {
          const installId = await market.install(c, vault, v.owner, agent);
          const a = (await c.query("SELECT name FROM market_agents WHERE id=$1", [agent])).rows[0];
          notify(await event(c, vault, "AgentInstalled", { install: installId, agent, agentName: a.name }));
          return { install: installId };
        };
        break;
      }
      case "agent_remove": {
        const install = Number(b.install);
        action = { action: "agent_remove", vault, nonce, install };
        run = async () => {
          if (!Number.isInteger(install)) throw bad("BAD_INPUT", "Install id is malformed.");
          const agent = await market.uninstall(c, vault, install);
          await event(c, vault, "AgentRemoved", { install, agent });
          return { ok: true };
        };
        break;
      }
      case "guardian_test": {
        action = { action: "guardian_test", vault, nonce };
        run = async () => {
          if (!(await activeChannelCount(c, vault))) throw bad("NO_CHANNELS", "Add an alert channel first.");
          const ev = await event(c, vault, "GuardianTest", {});
          notify(ev);
          return { ok: true };
        };
        break;
      }
      case "set_limit": case "apply_limit": case "cancel_limit": {
        if (!isAddr(b.asset)) throw bad("BAD_INPUT", "Asset is malformed.");
        const asset = lc(String(b.asset));
        const limitStr = kind === "set_limit" ? String(b.limit ?? "") : "";
        if (kind === "set_limit" && !/^\d{1,60}$/.test(limitStr)) throw bad("BAD_LIMIT", "Limit must be a whole number of base units.");
        action = (kind === "set_limit" ? { action: kind, vault, nonce, asset, limit: BigInt(limitStr).toString() } : { action: kind, vault, nonce, asset }) as OwnerAction;
        run = async () => {
          const a = assetByAddress(asset);
          if (!a || isDenied(asset)) throw bad("ASSET_NOT_ALLOWED", "That asset is not allow-listed.");
          const row = (await c.query("SELECT daily_limit::text, pending_limit::text, pending_limit_at FROM vault_limits WHERE vault=$1 AND asset=$2 FOR UPDATE", [vault, asset])).rows[0];
          const current = row?.daily_limit != null ? BigInt(row.daily_limit) : 0n;
          if (kind === "set_limit") {
            const limit = BigInt(limitStr);
            if (limit <= current) {
              // Lowering (or removing, with 0) is always safe: applies now and drops any pending increase.
              await c.query(`INSERT INTO vault_limits (vault, asset, daily_limit) VALUES ($1,$2,$3)
                ON CONFLICT (vault, asset) DO UPDATE SET daily_limit=EXCLUDED.daily_limit, pending_limit=NULL, pending_limit_at=NULL`, [vault, asset, limit === 0n ? null : limit.toString()]);
              await event(c, vault, "LimitChanged", { asset, limit: limit.toString() });
              return { limit: limit.toString(), applied: true };
            }
            if (v.state !== "normal") throw bad("VaultFrozen", "This Safe is frozen.");
            const at = t + Math.max(S.delayDecreaseWait, v.delay);
            await c.query(`INSERT INTO vault_limits (vault, asset, daily_limit, pending_limit, pending_limit_at) VALUES ($1,$2,NULL,$3,$4)
              ON CONFLICT (vault, asset) DO UPDATE SET pending_limit=EXCLUDED.pending_limit, pending_limit_at=EXCLUDED.pending_limit_at`, [vault, asset, limit.toString(), at]);
            const ev = await event(c, vault, "LimitIncreaseProposed", { asset, limit: limit.toString(), effectiveAt: at });
            notify(ev);
            return { limit: limit.toString(), applied: false, effectiveAt: at };
          }
          if (row?.pending_limit == null) throw bad("NO_PROPOSAL", "No limit increase is pending for that asset.");
          if (kind === "apply_limit") {
            if (v.state !== "normal") throw bad("VaultFrozen", "This Safe is frozen.");
            if (t < Number(row.pending_limit_at)) throw bad("TooEarly", "The waiting period has not passed.");
            await c.query("UPDATE vault_limits SET daily_limit=pending_limit, pending_limit=NULL, pending_limit_at=NULL WHERE vault=$1 AND asset=$2", [vault, asset]);
            await event(c, vault, "LimitChanged", { asset, limit: row.pending_limit });
            return { limit: row.pending_limit, applied: true };
          }
          await c.query("UPDATE vault_limits SET pending_limit=NULL, pending_limit_at=NULL WHERE vault=$1 AND asset=$2", [vault, asset]);
          await event(c, vault, "LimitIncreaseCancelled", { asset });
          return { ok: true };
        };
        break;
      }
      case "set_fast_delay": case "apply_fast_delay": case "cancel_fast_delay": {
        const fd = Number(b.fastDelay);
        action = (kind === "set_fast_delay" ? { action: kind, vault, nonce, fastDelay: fd } : { action: kind, vault, nonce }) as OwnerAction;
        run = async () => {
          const current = (v.fast_delay as number | null) ?? LIMITS.defaultFastDelay;
          if (kind === "set_fast_delay") {
            if (!Number.isInteger(fd) || fd < LIMITS.minFastDelay || fd > LIMITS.maxFastDelay) throw bad("BAD_DELAY", "Fast delay must be between 10 minutes and 7 days.");
            if (fd >= current) {
              await c.query("UPDATE vaults SET fast_delay=$2, pending_fast_delay=NULL, pending_fast_delay_at=NULL WHERE id=$1", [vault, fd]);
              await event(c, vault, "FastDelayChanged", { fastDelay: fd });
              return { fastDelay: fd, applied: true };
            }
            if (v.state !== "normal") throw bad("VaultFrozen", "This Safe is frozen.");
            const at = t + Math.max(S.delayDecreaseWait, v.delay);
            await c.query("UPDATE vaults SET pending_fast_delay=$2, pending_fast_delay_at=$3 WHERE id=$1", [vault, fd, at]);
            const ev = await event(c, vault, "FastDelayDecreaseProposed", { fastDelay: fd, effectiveAt: at });
            notify(ev);
            return { fastDelay: fd, applied: false, effectiveAt: at };
          }
          if (v.pending_fast_delay == null) throw bad("NO_PROPOSAL", "No fast delay change is pending.");
          if (kind === "apply_fast_delay") {
            if (v.state !== "normal") throw bad("VaultFrozen", "This Safe is frozen.");
            if (t < Number(v.pending_fast_delay_at)) throw bad("TooEarly", "The waiting period has not passed.");
            await c.query("UPDATE vaults SET fast_delay=pending_fast_delay WHERE id=$1", [vault]);
          }
          await c.query("UPDATE vaults SET pending_fast_delay=NULL, pending_fast_delay_at=NULL WHERE id=$1", [vault]);
          await event(c, vault, kind === "apply_fast_delay" ? "FastDelayChanged" : "FastDelayChangeCancelled", kind === "apply_fast_delay" ? { fastDelay: v.pending_fast_delay } : {});
          return { ok: true };
        };
        break;
      }
      default:
        throw bad("BAD_ACTION", "Unknown action.");
    }
    await checkOwnerSig(v, action, Number(b.issuedAt), String(b.signature));
    await c.query("UPDATE vaults SET owner_nonce = owner_nonce + 1 WHERE id=$1", [vault]);
    return run();
  }));
}

/** Tracked asset list in a fixed order (by address), the list the sweep digest commits to. */
async function assetList(c: Q, vault: string) {
  const { rows } = await c.query("SELECT asset FROM vault_balances WHERE vault=$1 ORDER BY asset", [vault]);
  return rows.map((r) => r.asset as string);
}

async function useLeaf(c: Q, vault: string, epoch: number, leaf: number) {
  const r = await c.query("INSERT INTO used_leaves VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING leaf", [vault, epoch, leaf]);
  if (!r.rowCount) throw bad("LeafAlreadyUsed", "That one-time recovery key was already used. The app picks the next one.");
}

function pqCheck(digest: Uint8Array, root: string, leaf: number, sigHex: string) {
  let sig: Uint8Array;
  try { sig = unhex(sigHex); } catch { throw bad("BadRecoverySignature", "Recovery signature is malformed."); }
  if (!wotsVerify(digest, unhex(root), leaf, sig)) throw bad("BadRecoverySignature", "Recovery signature does not verify against this Safe's recovery root.");
}

export async function recoveryAction(kind: "sweep" | "rotate" | "unfreeze", b: { vault: string; leaf: number; signature: string; newRecipient?: string; newRoot?: string }) {
  if (!isAddr(b.vault) || !Number.isInteger(b.leaf)) throw bad("BAD_INPUT", "Malformed recovery request.");
  const vault = lc(b.vault);
  return exclusive(() => tx(async (c) => {
    const v = await loadVault(c, vault, true);
    const epoch = v.recovery_epoch as number, nonce = BigInt(v.action_nonce);
    if (kind === "sweep") {
      if (!isAddr(b.newRecipient)) throw bad("BAD_INPUT", "Recipient is malformed.");
      const list = await assetList(c, vault);
      pqCheck(sweepDigest(CHAIN_ID, vault, epoch, nonce, b.newRecipient, list), v.recovery_root, b.leaf, b.signature);
      await useLeaf(c, vault, epoch, b.leaf);
      const cancelled = await c.query("UPDATE vault_requests SET status='cancelled' WHERE vault=$1 AND status='pending' RETURNING request_id", [vault]);
      const bals = await c.query("SELECT asset, amount::text FROM vault_balances WHERE vault=$1 AND amount > 0", [vault]);
      const moved: { asset: string; amount: string; payoutId: number }[] = [];
      for (const r of bals.rows) {
        await credit(c, vault, r.asset, -BigInt(r.amount));
        const payoutId = await queuePayout(c, "safe.sweep", r.asset, BigInt(r.amount), lc(b.newRecipient), `${vault}:sweep:${nonce}`);
        moved.push({ asset: r.asset, amount: r.amount, payoutId });
      }
      await c.query(`UPDATE vaults SET state='frozen', action_nonce=action_nonce+1, sweep_recipient=$2, pending_owner=NULL, pending_owner_at=NULL,
        pending_delay=NULL, pending_delay_at=NULL, pending_fast_delay=NULL, pending_fast_delay_at=NULL WHERE id=$1`, [vault, lc(b.newRecipient)]);
      await c.query("UPDATE vault_limits SET pending_limit=NULL, pending_limit_at=NULL WHERE vault=$1", [vault]);
      const ev = await event(c, vault, "EmergencySweep", { newRecipient: lc(b.newRecipient), leaf: b.leaf, epoch, cancelled: cancelled.rows.map((r) => r.request_id), moved });
      notify(ev);
      return { moved, cancelled: cancelled.rowCount };
    }
    if (kind === "rotate") {
      if (!isHash(b.newRoot) || /^0x0{64}$/.test(b.newRoot)) throw bad("BAD_INPUT", "New root is malformed.");
      pqCheck(rotateDigest(CHAIN_ID, vault, epoch, nonce, unhex(b.newRoot)), v.recovery_root, b.leaf, b.signature);
      await useLeaf(c, vault, epoch, b.leaf);
      await c.query("UPDATE vaults SET recovery_root=$2, recovery_epoch=recovery_epoch+1, action_nonce=action_nonce+1 WHERE id=$1", [vault, lc(b.newRoot)]);
      await event(c, vault, "RecoveryRotated", { newRoot: lc(b.newRoot), epoch: epoch + 1 });
      return { epoch: epoch + 1 };
    }
    if (v.state !== "frozen") throw bad("NOT_FROZEN", "This Safe is not frozen.");
    if (v.sweep_recipient) {
      // Unfreezing requires the recovery authority to have been rotated after the sweep.
      const rot = await c.query("SELECT 1 FROM vault_events WHERE vault=$1 AND kind='RecoveryRotated' AND id > (SELECT max(id) FROM vault_events WHERE vault=$1 AND kind='EmergencySweep')", [vault]);
      if (!rot.rowCount) throw bad("ROTATE_FIRST", "Rotate the recovery key before unfreezing.");
    }
    pqCheck(unfreezeDigest(CHAIN_ID, vault, epoch, nonce), v.recovery_root, b.leaf, b.signature);
    await useLeaf(c, vault, epoch, b.leaf);
    await c.query("UPDATE vaults SET state='normal', action_nonce=action_nonce+1 WHERE id=$1", [vault]);
    await event(c, vault, "Unfrozen", {});
    return { ok: true };
  }));
}

export async function getVault(id: string) {
  if (!isAddr(id)) throw bad("BAD_INPUT", "Vault address is malformed.");
  const vault = lc(id);
  const v = await loadVault(db, vault);
  const t = now();
  const [bals, reqs, leaves, alerts, lims, used] = await Promise.all([
    db.query("SELECT asset, amount::text FROM vault_balances WHERE vault=$1 ORDER BY asset", [vault]),
    db.query("SELECT request_id, asset, amount::text, to_address, requested_at, unlock_at, expires_at, status, fast, cancel_used_at FROM vault_requests WHERE vault=$1 ORDER BY request_id DESC LIMIT 50", [vault]),
    db.query("SELECT leaf FROM used_leaves WHERE vault=$1 AND epoch=$2 ORDER BY leaf", [vault, v.recovery_epoch]),
    db.query("SELECT count(*)::int AS n FROM alert_subs WHERE vault=$1 AND removed_at IS NULL", [vault]),
    db.query("SELECT asset, daily_limit::text, pending_limit::text, pending_limit_at FROM vault_limits WHERE vault=$1", [vault]),
    db.query("SELECT asset, coalesce(sum(amount),0)::text AS s FROM vault_requests WHERE vault=$1 AND status <> 'cancelled' AND requested_at > $2 GROUP BY asset", [vault, t - LIMITS.windowSeconds]),
  ]);
  const usedBy = new Map(used.rows.map((r) => [r.asset as string, r.s as string]));
  const limitAssets = [...new Set([...bals.rows.map((r) => r.asset as string), ...lims.rows.map((r) => r.asset as string)])].sort();
  return {
    vault, owner: v.owner, state: v.state, delay: v.delay, executionWindow: S.executionWindow,
    recovery: { root: v.recovery_root, epoch: v.recovery_epoch, usedLeaves: leaves.rows.map((r) => r.leaf), leaves: S.recoveryLeaves },
    actionNonce: v.action_nonce, ownerNonce: v.owner_nonce,
    pendingDelay: v.pending_delay != null ? { delay: v.pending_delay, effectiveAt: Number(v.pending_delay_at) } : null,
    pendingOwner: v.pending_owner ? { owner: v.pending_owner, effectiveAt: Number(v.pending_owner_at) } : null,
    sweepRecipient: v.sweep_recipient,
    assets: (await assetList(db, vault)),
    balances: bals.rows,
    requests: reqs.rows.map(({ cancel_used_at, ...r }) => ({ ...r, cancelledViaLink: cancel_used_at != null, requested_at: Number(r.requested_at), unlock_at: Number(r.unlock_at), expires_at: Number(r.expires_at),
      status: r.status === "pending" && t > Number(r.expires_at) ? "expired" : r.status })),
    alertSubscriptions: alerts.rows[0].n,
    fastDelay: (v.fast_delay as number | null) ?? LIMITS.defaultFastDelay,
    effectiveFastDelay: effectiveFastDelay(v.fast_delay, v.delay),
    pendingFastDelay: v.pending_fast_delay != null ? { fastDelay: v.pending_fast_delay, effectiveAt: Number(v.pending_fast_delay_at) } : null,
    limits: limitAssets.map((asset) => {
      const l = lims.rows.find((r) => r.asset === asset);
      return { asset, limit: (l?.daily_limit as string | null) ?? null, used24h: usedBy.get(asset) ?? "0",
        pending: l?.pending_limit != null ? { limit: l.pending_limit as string, effectiveAt: Number(l.pending_limit_at) } : null };
    }),
    createdAt: v.created_at,
  };
}

export async function vaultEvents(id: string, from = 0, limit = 100) {
  const { rows } = await db.query("SELECT id, kind, data, created_at FROM vault_events WHERE vault=$1 AND id > $2 ORDER BY id DESC LIMIT $3", [lc(id), from, Math.min(limit, 500)]);
  return rows;
}
export async function vaultsOf(owner: string) {
  if (!isAddr(owner)) throw bad("BAD_INPUT", "Address is malformed.");
  const { rows } = await db.query("SELECT id, state, delay, created_at FROM vaults WHERE owner=$1 ORDER BY created_at", [lc(owner)]);
  return rows;
}
export const allowedAssets = () => assets.filter((a) => !isDenied(a.address));
export { NATIVE };

// ---------- one-tap cancel (token from an alert) ----------
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const linkInvalid = () => new ApiError(403, "LINK_INVALID", "This cancel link is not valid for that request.");
function tokenMatches(token: unknown, storedHash: string | null) {
  if (typeof token !== "string" || !TOKEN_RE.test(token) || !storedHash) return false;
  const a = Buffer.from(hashToken(token), "hex"), b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
const reqStatus = (r: { status: string; expires_at: string | number }, t: number) => (r.status === "pending" && t > Number(r.expires_at) ? "expired" : r.status);

/** Read a request for the cancel page. Requests are public on the Safe page; this also says whether the link is valid. */
export async function cancelInfo(vaultId: string, requestId: number, token: unknown) {
  if (!isAddr(vaultId) || !Number.isInteger(requestId)) throw bad("BAD_INPUT", "Malformed link.");
  const vault = lc(vaultId);
  const r = (await db.query("SELECT request_id, asset, amount::text, to_address, requested_at, unlock_at, expires_at, status, fast, cancel_token_hash, cancel_used_at FROM vault_requests WHERE vault=$1 AND request_id=$2", [vault, requestId])).rows[0];
  if (!r || !tokenMatches(token, r.cancel_token_hash)) throw linkInvalid();
  const v = (await db.query("SELECT state FROM vaults WHERE id=$1", [vault])).rows[0];
  return { vault, requestId, asset: r.asset, amount: r.amount, to: r.to_address, requestedAt: Number(r.requested_at), unlockAt: Number(r.unlock_at),
    expiresAt: Number(r.expires_at), fast: r.fast, status: reqStatus(r, now()), cancelledViaLink: r.cancel_used_at != null, vaultState: v?.state ?? "normal" };
}

/** Cancel exactly one pending request with its single-use token. Idempotent: a repeat reports the request's current state. */
export async function cancelWithToken(vaultId: string, requestId: number, token: unknown) {
  if (!isAddr(vaultId) || !Number.isInteger(requestId)) throw bad("BAD_INPUT", "Malformed link.");
  const vault = lc(vaultId);
  return exclusive(() => tx(async (c) => {
    const r = (await c.query("SELECT status, expires_at, cancel_token_hash, cancel_used_at FROM vault_requests WHERE vault=$1 AND request_id=$2 FOR UPDATE", [vault, requestId])).rows[0];
    if (!r || !tokenMatches(token, r.cancel_token_hash)) throw linkInvalid();
    const t = now();
    const st = reqStatus(r, t);
    if (st !== "pending") return { status: st, already: true, cancelledViaLink: r.cancel_used_at != null };
    await c.query("UPDATE vault_requests SET status='cancelled', cancel_used_at=$3 WHERE vault=$1 AND request_id=$2", [vault, requestId, t]);
    const ev = await event(c, vault, "WithdrawalCancelled", { requestId, via: "alert_link" });
    notify(ev);
    return { status: "cancelled", already: false, cancelledViaLink: true };
  }));
}
