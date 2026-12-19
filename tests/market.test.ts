// Agent marketplace: rule engine, sign-in, autonomous publishing, Safe automation agents, and a real on-chain
// payment through YarrowRevenueSplitter on a local anvil chain (skipped when anvil is not installed).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, execSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { createWalletClient, createPublicClient, http, type Hex } from "viem";
import { parseRules, evaluate, splitOf, sessionMessage } from "../packages/shared/src/market";
import { ownerMessage } from "../packages/shared/src/messages";
import { COMPANY_WALLET } from "../packages/shared/src/params";
import { splitterArtifact } from "../packages/shared/src/splitter-artifact";

const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const now = () => Math.floor(Date.now() / 1000);
const anvilBin = process.env.ANVIL_BIN ?? (() => { try { return execSync("command -v anvil", { encoding: "utf8" }).trim(); } catch { return ""; } })();
const PORT = 18545;
let anvil: ChildProcess | null = null;
if (anvilBin) process.env.RPC_URL_PRIMARY = `http://127.0.0.1:${PORT}`;

// Imported after RPC_URL_PRIMARY is set so the server's chain client talks to anvil.
let db: typeof import("../apps/api/src/db")["db"];
let market: typeof import("../apps/api/src/market");
let safe: typeof import("../apps/api/src/safe");

beforeAll(async () => {
  if (anvilBin) {
    anvil = spawn(anvilBin, ["--port", String(PORT), "--chain-id", "4663", "--silent"], { stdio: "ignore" });
    for (let i = 0; i < 50; i++) {
      try { await createPublicClient({ transport: http(`http://127.0.0.1:${PORT}`) }).getBlockNumber(); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
    }
  }
  const d = await import("../apps/api/src/db");
  db = d.db;
  market = await import("../apps/api/src/market");
  safe = await import("../apps/api/src/safe");
  await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await d.migrate();
}, 30000);
afterAll(() => { anvil?.kill(); });

async function session(pk: Hex) {
  const acct = privateKeyToAccount(pk);
  const issuedAt = now(), nonce = randomBytes(16).toString("hex");
  const signature = await acct.signMessage({ message: sessionMessage(acct.address, issuedAt, nonce, "Yarrow") });
  const s = await market.signIn({ address: acct.address, issuedAt, nonce, signature });
  return { ...s, auth: `Bearer ${s.token}` };
}

describe("rule engine", () => {
  it("validates rules and lets cancel beat alert", () => {
    expect(() => parseRules([])).toThrow();
    expect(() => parseRules([{ action: "alert" }])).toThrow(/condition/);
    expect(() => parseRules([{ action: "nuke", minAmount: "1" }])).toThrow();
    expect(() => parseRules([{ action: "alert", minAmount: "1" }])).toThrow(/exactly one asset/);
    const rules = parseRules([
      { action: "alert", minAmount: "1000", assets: [USDG] },
      { action: "cancel", notTo: ["0x00000000000000000000000000000000000000BB"] },
    ]);
    expect(rules[1].notTo).toEqual(["0x00000000000000000000000000000000000000bb"]);
    const at = Date.UTC(2026, 0, 1, 3) / 1000;
    expect(evaluate(rules, { asset: USDG, amount: 5000n, to: "0x00000000000000000000000000000000000000bb", at })).toEqual({ action: "alert", rule: 0 });
    expect(evaluate(rules, { asset: USDG, amount: 5000n, to: "0x00000000000000000000000000000000000000cc", at })).toEqual({ action: "cancel", rule: 1 });
    expect(evaluate(rules, { asset: USDG, amount: 10n, to: "0x00000000000000000000000000000000000000bb", at }).action).toBeNull();
    const night = parseRules([{ action: "cancel", hoursUtc: [22, 6] }]);
    expect(evaluate(night, { asset: USDG, amount: 1n, to: USDG, at }).action).toBe("cancel");
    expect(evaluate(night, { asset: USDG, amount: 1n, to: USDG, at: at + 9 * 3600 }).action).toBeNull();
  });
  it("splits 90/10 rounding in the expert's favour", () => {
    expect(splitOf(1_000_000n)).toEqual({ fee: 100_000n, expert: 900_000n });
    expect(splitOf(9n)).toEqual({ fee: 0n, expert: 9n });
  });
});

describe("marketplace", { timeout: 120000 }, () => {
  it("signs in once per nonce and publishes agents live at once", async () => {
    const pk = generatePrivateKey();
    const s = await session(pk);
    expect(await market.sessionAddress(s.auth)).toBe(s.address);
    await expect(market.sessionAddress("Bearer " + "0".repeat(64))).rejects.toMatchObject({ code: "SIGN_IN" });
    await expect(market.publish(s.address, { kind: "assistant", name: "X", tagline: "t", description: "d", price: "0", billing: "once", config: {} })).rejects.toMatchObject({ code: "BAD_INPUT" });
    const a = await market.publish(s.address, { kind: "assistant", name: "Tax helper", tagline: "Plain answers on crypto tax basics", description: "Explains cost basis and record keeping.", price: "2000000", billing: "monthly", config: { instructions: "Answer crypto tax questions in plain English, and suggest a professional for specifics." } });
    expect(a.status).toBe("live");
    const pub = await market.getAgent(a.id);
    expect(pub).not.toHaveProperty("config"); // assistant instructions stay private
    expect((await market.listAgents({})).map((x) => x.id)).toContain(a.id);
    await market.setListed(s.address, a.id, false);
    expect((await market.listAgents({})).map((x) => x.id)).not.toContain(a.id);
    await market.operatorDelist(a.id, "Test removal");
    await expect(market.setListed(s.address, a.id, true)).rejects.toMatchObject({ code: "DELISTED" });
  });

  it("a free automation agent installed on a Safe cancels a withdrawal to an unknown address", async () => {
    const expert = await session(generatePrivateKey());
    const agent = await market.publish(expert.address, { kind: "automation", name: "Allowlist guard", tagline: "Cancels withdrawals to unknown addresses", description: "Cancels any withdrawal whose destination is not on the list.", price: "0", billing: "once", config: { rules: [{ action: "cancel", notTo: ["0x00000000000000000000000000000000000000bb"] }] } });
    expect(agent.config).toBeTruthy(); // automation rules are public

    const ownerPk = generatePrivateKey(), owner = privateKeyToAccount(ownerPk);
    const vault = "0x" + randomBytes(20).toString("hex");
    await db.query("INSERT INTO vaults (id, owner, delay, recovery_root) VALUES ($1,$2,3600,$3)", [vault, owner.address.toLowerCase(), "0x" + "11".repeat(32)]);
    await db.query("INSERT INTO vault_balances VALUES ($1,$2,$3)", [vault, USDG, "9000000"]);
    const sign = async (a: Parameters<typeof ownerMessage>[0]) => { const issuedAt = now(); return { issuedAt, signature: await owner.signMessage({ message: ownerMessage(a, issuedAt, "Yarrow") }) }; };

    const ins = await safe.ownerAction("agent_install", { vault, agent: agent.id, ...(await sign({ action: "agent_install", vault, nonce: 0, agent: agent.id })) });
    expect((await market.installsOf(vault)).map((x) => x.agentId)).toEqual([agent.id]);

    const ok = await safe.ownerAction("request", { vault, asset: USDG, amount: "1000000", to: "0x00000000000000000000000000000000000000bb", ...(await sign({ action: "request_withdrawal", vault, nonce: 1, asset: USDG, amount: "1000000", to: "0x00000000000000000000000000000000000000bb" })) });
    expect(ok).not.toHaveProperty("cancelledBy");
    const bad = await safe.ownerAction("request", { vault, asset: USDG, amount: "1000000", to: "0x00000000000000000000000000000000000000cc", ...(await sign({ action: "request_withdrawal", vault, nonce: 2, asset: USDG, amount: "1000000", to: "0x00000000000000000000000000000000000000cc" })) });
    expect(bad).toMatchObject({ cancelledBy: { agent: agent.id, rule: 1 } });
    const st = await db.query("SELECT status FROM vault_requests WHERE vault=$1 ORDER BY request_id", [vault]);
    expect(st.rows.map((r) => r.status)).toEqual(["pending", "cancelled"]);

    await safe.ownerAction("agent_remove", { vault, install: (ins as { install: number }).install, ...(await sign({ action: "agent_remove", vault, nonce: 3, install: (ins as { install: number }).install })) });
    expect(await market.installsOf(vault)).toEqual([]);
  });

  it("a paid agent needs an order; assistants report unavailable without an API key", async () => {
    const expert = await session(generatePrivateKey());
    const buyer = await session(generatePrivateKey());
    const a = await market.publish(expert.address, { kind: "assistant", name: "Safe coach", tagline: "Helps you set delays and limits", description: "Talks you through Safe settings.", price: "5000000", billing: "once", config: { instructions: "Help users choose Safe delays and spending limits. Never ask for keys." } });
    await expect(market.chat(buyer.address, a.id, "hi")).rejects.toMatchObject({ code: "NOT_PAID" });
    await expect(market.createOrder(buyer.address, a.id)).rejects.toMatchObject({ code: "NO_SPLITTER" });
    const saved = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
    await expect(market.chat(expert.address, a.id, "hi")).rejects.toMatchObject({ code: "ASSISTANT_UNAVAILABLE" });
    if (saved) process.env.ANTHROPIC_API_KEY = saved;
    expect((await market.stats()).paidOrders).toBe(0);
  });

  it.skipIf(!anvilBin)("verifies the deployed splitter and confirms a real 90/10 payment", async () => {
    const rpc = `http://127.0.0.1:${PORT}`;
    const pub = createPublicClient({ transport: http(rpc) });
    const anvilChain = { id: 4663, name: "anvil", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } } as const;
    // anvil's first default account: a public test key, holds test ETH only on the local chain.
    const buyerPk = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as Hex;
    const wallet = createWalletClient({ account: privateKeyToAccount(buyerPk), chain: anvilChain, transport: http(rpc) });

    // Minimal ERC-20 placed at the real USDG address on the local chain.
    const solc = (await import("solc")).default;
    const src = `pragma solidity 0.8.28; contract T { mapping(address=>uint256) public balanceOf; mapping(address=>mapping(address=>uint256)) public allowance;
      function mint(address a, uint256 v) external { balanceOf[a] += v; }
      function approve(address s, uint256 v) external returns (bool) { allowance[msg.sender][s] = v; return true; }
      function transferFrom(address f, address t, uint256 v) external returns (bool) { allowance[f][msg.sender] -= v; balanceOf[f] -= v; balanceOf[t] += v; return true; } }`;
    const out = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { "T.sol": { content: src } }, settings: { evmVersion: "paris", outputSelection: { "*": { "*": ["abi", "evm.deployedBytecode.object"] } } } })));
    const T = out.contracts["T.sol"].T;
    await pub.request({ method: "anvil_setCode" as never, params: [USDG, "0x" + T.evm.deployedBytecode.object] as never });

    const hash = await wallet.deployContract({ abi: splitterArtifact.abi, bytecode: splitterArtifact.bytecode as Hex, args: [USDG as Hex, COMPANY_WALLET as Hex] });
    const splitter = (await pub.waitForTransactionReceipt({ hash })).contractAddress!;
    await expect(market.registerSplitter("0x000000000000000000000000000000000000dEaD")).rejects.toMatchObject({ code: "NO_CODE" });
    await expect(market.registerSplitter(USDG)).rejects.toMatchObject({ code: "CODE_MISMATCH" });
    expect((await market.registerSplitter(splitter)).address).toBe(splitter.toLowerCase());

    const expert = await session(generatePrivateKey());
    const buyer = await session(buyerPk);
    const a = await market.publish(expert.address, { kind: "assistant", name: "Paid coach", tagline: "Paid assistant for tests", description: "Used by the payment test.", price: "10000000", billing: "monthly", config: { instructions: "Answer briefly about Safe settings, never ask for keys." } });
    const order = await market.createOrder(buyer.address, a.id);
    expect(order).toMatchObject({ amount: "10000000", fee: "1000000", toExpert: "9000000" });

    await wallet.writeContract({ address: USDG as Hex, abi: T.abi, functionName: "mint", args: [buyer.address, 50_000_000n] });
    await wallet.writeContract({ address: USDG as Hex, abi: T.abi, functionName: "approve", args: [splitter, 10_000_000n] });
    // Paying the wrong amount does not confirm the order.
    const wrong = await wallet.writeContract({ address: splitter, abi: splitterArtifact.abi, functionName: "pay", args: [("0x" + randomBytes(32).toString("hex")) as Hex, expert.address as Hex, 1_000_000n] });
    await pub.waitForTransactionReceipt({ hash: wrong });
    await expect(market.confirmOrder(buyer.address, order.orderId, wrong)).rejects.toMatchObject({ code: "TX_NOT_PAYMENT" });

    await wallet.writeContract({ address: USDG as Hex, abi: T.abi, functionName: "approve", args: [splitter, 10_000_000n] });
    const payTx = await wallet.writeContract({ address: splitter, abi: splitterArtifact.abi, functionName: "pay", args: [order.orderId as Hex, expert.address as Hex, 10_000_000n] });
    await pub.waitForTransactionReceipt({ hash: payTx });
    const paid = await market.confirmOrder(buyer.address, order.orderId, payTx);
    expect(paid.status).toBe("paid");
    expect(paid.periodEnd).toBeTruthy();
    const bal = (who: string) => pub.readContract({ address: USDG as Hex, abi: T.abi, functionName: "balanceOf", args: [who] });
    expect(await bal(expert.address)).toBe(9_000_000n + 900_000n); // 90% of this order, plus 90% of the 1 USDG test above
    expect(await bal(COMPANY_WALLET)).toBe(1_000_000n + 100_000n);
    expect(await market.hasAccess(db, buyer.address, { id: a.id, price: "10000000", expert: expert.address })).toBe(true);
    expect((await market.stats()).paidOrders).toBe(1);
    // The same transaction cannot confirm a second order.
    const order2 = await market.createOrder(buyer.address, a.id);
    await expect(market.confirmOrder(buyer.address, order2.orderId, payTx)).rejects.toMatchObject({ code: "TX_NOT_PAYMENT" });
  });
});
