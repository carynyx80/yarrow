// Safe guardian: alert channels (email, browser push, webhook) with owner-signed add/remove and a test alert.
import { useEffect, useState } from "react";
import type { Hex } from "viem";
import { Card, Eyebrow, Button, Badge, Drawer, Field, Input, useToast } from "./ui";
import { useApi } from "../lib/api";
import { ownerAction, normaliseTarget, browserPushSubscription, currentEndpointHash, pushSupported, type GuardianView, type GuardianSub } from "../lib/safeOps";
import { play } from "../lib/audio";

type Sign = (m: string) => Promise<Hex>;
const NAMES = { email: "Email", push: "Browser push", webhook: "Webhook" } as const;
const UNAVAILABLE = { email: "Email alerts aren't enabled on this server yet.", push: "Push alerts aren't enabled on this server yet.", webhook: "" } as const;

export function useGuardian(vault: string) {
  return useApi<GuardianView>(`/v1/safe/${vault}/guardian`, 30_000);
}

export function GuardianCard({ vault, isOwner, sign, onChanged }: { vault: string; isOwner: boolean; sign: Sign; onChanged: () => void }) {
  const g = useGuardian(vault);
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const subs = g.data?.subscriptions ?? [];
  const test = async () => {
    setBusy(true);
    try { await ownerAction(sign, vault, "guardian_test", "guardian_test", {}); toast({ text: "Test alert sent to every channel.", tone: "safe" }); play("chime"); onChanged(); }
    catch (e) { toast({ text: (e as Error).message, tone: "danger" }); play("error"); }
    finally { setBusy(false); }
  };
  return (
    <>
    <Card className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3">
        <div><Eyebrow>Guardian</Eyebrow><p className="mt-2 text-[14px] text-muted">Alerts the moment the owner key is used. Withdrawal alerts carry a one-tap cancel link that works without a wallet.</p></div>
        {subs.length > 0 ? <Badge tone="safe">on</Badge> : <Badge tone="warn">off</Badge>}
      </div>
      <ul className="mt-4 divide-y divide-line">
        {(["email", "push", "webhook"] as const).map((ch) => {
          const n = subs.filter((s) => s.channel === ch).length;
          const avail = g.data?.channels[ch] ?? ch === "webhook";
          return (
            <li key={ch} className="flex items-center justify-between gap-3 py-2.5">
              <span>{NAMES[ch]}</span>
              {g.loading ? <span className="mono-s text-faint">…</span>
                : !avail ? <span className="mono-s text-faint">not on this server</span>
                : n ? <span className="mono-s text-safe">{n} active</span> : <span className="mono-s text-faint">none</span>}
            </li>
          );
        })}
      </ul>
      {isOwner && <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Manage alerts</Button>
        <Button size="sm" variant="ghost" busy={busy} disabled={!subs.length} onClick={test}>Send test alert</Button>
      </div>}
    </Card>
    <GuardianDrawer open={open} onClose={() => setOpen(false)} vault={vault} g={g.data} sign={sign} reload={() => { g.reload(); onChanged(); }} />
    </>
  );
}

function GuardianDrawer({ open, onClose, vault, g, sign, reload }: { open: boolean; onClose: () => void; vault: string; g: GuardianView | null; sign: Sign; reload: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [email, setEmail] = useState(""), [hook, setHook] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => { if (open) currentEndpointHash().then(setMine, () => setMine(null)); }, [open, g]);
  const subs = g?.subscriptions ?? [];

  const run = async (label: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(label); setErr(null);
    try { await fn(); toast({ text: ok, tone: "safe" }); play("step"); reload(); }
    catch (e) { setErr((e as Error).message); play("error"); }
    finally { setBusy(null); }
  };
  const subscribe = (channel: "email" | "webhook" | "push", target: string, extra: Record<string, unknown> = {}) =>
    ownerAction<{ id: number; secret?: string }>(sign, vault, "guardian_subscribe", "guardian_subscribe", { channel, target: normaliseTarget(channel, target) }, extra);
  const remove = (s: GuardianSub) => run(`rm${s.id}`, () => ownerAction(sign, vault, "guardian_unsubscribe", "guardian_unsubscribe", { subscription: s.id }), `${NAMES[s.channel]} alert removed.`);

  const list = (ch: GuardianSub["channel"]) => {
    const xs = subs.filter((s) => s.channel === ch);
    if (!xs.length) return null;
    return <ul className="mt-3 space-y-2">{xs.map((s) => (
      <li key={s.id} className="flex items-center justify-between gap-3 rounded-[10px] border border-line px-3 py-2">
        <span className="min-w-0">
          <span className="mono block truncate text-[13px]">{s.label}{s.endpointHash && s.endpointHash === mine ? " (this browser)" : ""}</span>
          <span className="mono-s text-faint">{s.lastStatus === "failed" ? <span className="text-danger">last delivery failed</span> : s.lastSentAt ? `last sent ${new Date(s.lastSentAt).toLocaleString()}` : "no alerts sent yet"}</span>
        </span>
        <Button size="sm" variant="ghost" busy={busy === `rm${s.id}`} onClick={() => remove(s)}>Remove</Button>
      </li>))}</ul>;
  };
  const section = (ch: GuardianSub["channel"], children: React.ReactNode) => (
    <section className="border-t border-line pt-5 first:border-0 first:pt-0">
      <div className="flex items-center justify-between"><h3 className="font-semibold">{NAMES[ch]}</h3>{g && !g.channels[ch] && <Badge>unavailable</Badge>}</div>
      {g && !g.channels[ch] ? <p className="mt-2 text-[14px] text-muted">{UNAVAILABLE[ch]}</p> : children}
      {list(ch)}
    </section>
  );
  const pushOnHere = !!mine && subs.some((s) => s.endpointHash === mine);

  return (
    <Drawer open={open} onClose={onClose} title="Guardian alerts">
      <div className="space-y-5">
        <p className="text-[14px] text-muted">You'll hear about withdrawal requests, owner and delay change proposals, spending-limit increases, removed alert channels and sweeps, plus reminders at 50% and 90% of each delay. Adding or removing a channel needs your owner signature.</p>
        {section("email", (
          <div className="mt-3 flex gap-2">
            <Input type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email address" />
            <Button busy={busy === "email"} disabled={!/^\S+@\S+\.\S+$/.test(email)} onClick={() => run("email", async () => { await subscribe("email", email); setEmail(""); }, "Email alerts on.")}>Add</Button>
          </div>
        ))}
        {section("push", (
          !pushSupported() ? <p className="mt-2 text-[14px] text-muted">This browser does not support push notifications. On iPhone, add Yarrow to your Home Screen first.</p>
            : pushOnHere ? <p className="mt-2 text-[14px] text-safe">This browser gets push alerts.</p>
            : <div className="mt-3"><Button variant="ghost" busy={busy === "push"} onClick={() => run("push", async () => {
                const s = await browserPushSubscription(g!.vapidPublicKey!);
                await subscribe("push", s.endpoint, { keys: s.keys });
                setMine(await currentEndpointHash());
              }, "Push alerts on for this browser.")}>Turn on for this browser</Button></div>
        ))}
        {section("webhook", (<>
          <Field label="HTTPS URL" hint="Signed POST (HMAC-SHA256 of the body in x-signature-sha256). Includes cancelUrl for withdrawal requests.">
            <div className="flex gap-2">
              <Input className="mono" placeholder="https://" value={hook} onChange={(e) => setHook(e.target.value)} />
              <Button busy={busy === "hook"} disabled={!hook.startsWith("https://")} onClick={() => run("hook", async () => { const r = await subscribe("webhook", hook); setSecret(r.secret ?? null); setHook(""); }, "Webhook added.")}>Add</Button>
            </div>
          </Field>
          {secret && <div className="mt-3 rounded-[10px] border border-safe/40 p-3"><div className="label text-safe">Signing secret, shown once</div><div className="mono mt-1 break-all text-[13px]">{secret}</div></div>}
        </>))}
        {err && <p className="text-danger" role="alert">{err}</p>}
      </div>
    </Drawer>
  );
}
