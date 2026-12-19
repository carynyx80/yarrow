// Homepage: how Private Cash breaks the on-chain link, and exactly who can see what.
import { motion, useReducedMotion } from "motion/react";
import { brand } from "@pkg/shared/src/brand";

type Stage = { n: string; title: string; where: string; tint: string; points: string[]; glyph: React.ReactNode };

const G = (d: string) => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;

const STAGES: Stage[] = [
  { n: "01", title: "Your device", where: "In your browser", tint: "#FF6363", glyph: G("M5 4h14v12H5zM9 20h6M12 16v4"),
    points: ["Creates a secret note for a fixed amount", "Keeps the note encrypted on this device", "Builds the zero-knowledge proof locally"] },
  { n: "02", title: "Shielded pool", where: "Fixed-amount pools", tint: "#A78BFA", glyph: G("M12 3v4M6 9l6-2 6 2M6 9v5M18 9v5M4 18h4M10 18h4M16 18h4M6 14v4M12 7v11M18 14v4"),
    points: ["Only a commitment of the note is stored", "Commitments sit in a Merkle tree", "Every deposit of one size looks the same"] },
  { n: "03", title: `${brand.name} server`, where: "Checks, never learns", tint: "#56C2FF", glyph: G("M4 5h16v5H4zM4 14h16v5H4zM8 7.5h.01M8 16.5h.01"),
    points: ["Verifies the Groth16 proof", "Records a nullifier so a note spends once", "Cannot tell which deposit was spent"] },
  { n: "04", title: "Fresh address", where: "Paid on-chain", tint: "#59D499", glyph: G("M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7zM9 12l2 2 4-4"),
    points: ["A new or private receiving address", "Paid from the public company wallet", "No on-chain link back to your deposit"] },
];

type Row = { who: string; sees: string[]; never: string[] };
const ROWS: Row[] = [
  { who: "Anyone on the public chain", sees: ["Your deposit into the company wallet", "A payout from the company wallet to a new address"], never: ["Which deposit a payout came from"] },
  { who: `The ${brand.name} server`, sees: ["Deposits: the sending address and amount", "Withdrawals: a nullifier and the receiving address", "Your IP address when you connect, like any website"], never: ["Which deposit a withdrawal spends", "Your note secret or your keys"] },
];

export function PrivacyArchitecture() {
  const reduce = useReducedMotion();
  const appear = (i: number) => (reduce ? {} : { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "-80px" }, transition: { duration: 0.7, delay: 0.12 * i, ease: [0.2, 0.8, 0.2, 1] as const } });
  return (
    <section className="relative overflow-hidden border-t border-line" aria-labelledby="privacy-arch">
      <div aria-hidden className="absolute left-1/2 top-24 h-[380px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,99,99,.14),transparent)] blur-2xl" />
      <div className="relative mx-auto max-w-[1204px] px-5 py-28 sm:px-6">
        <motion.div className="mx-auto max-w-3xl text-center" {...appear(0)}>
          <div className="eyebrow">Architecture of privacy</div>
          <h2 id="privacy-arch" className="display-l text-grad mt-3">The link breaks in the middle.</h2>
          <p className="body-l mx-auto mt-4 max-w-2xl text-muted">
            Your deposit and your withdrawal are both public. What a zero-knowledge proof hides is the line between them. Here is where every piece lives.
          </p>
        </motion.div>

        {/* flow */}
        <div className="relative mt-16">
          <svg aria-hidden className="pointer-events-none absolute inset-x-0 top-[44px] hidden h-2 w-full lg:block" preserveAspectRatio="none" viewBox="0 0 100 2">
            <defs><linearGradient id="pa-line" x1="0" x2="1"><stop offset="0" stopColor="#FF6363" /><stop offset=".5" stopColor="#56C2FF" /><stop offset="1" stopColor="#59D499" /></linearGradient></defs>
            <line x1="6" y1="1" x2="94" y2="1" stroke="url(#pa-line)" strokeOpacity=".35" strokeWidth=".25" strokeDasharray="1 1" vectorEffect="non-scaling-stroke" />
            {!reduce && <circle r=".9" cy="1" fill="#fff"><animate attributeName="cx" values="6;94" dur="4.5s" repeatCount="indefinite" /><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.1;.9;1" dur="4.5s" repeatCount="indefinite" /></circle>}
          </svg>
          <ol className="relative grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {STAGES.map((s, i) => (
              <motion.li key={s.n} className="stone relative p-6" {...appear(i + 1)}>
                <div className="flex items-center gap-3">
                  <span className="relative flex h-11 w-11 items-center justify-center rounded-[12px] border" style={{ color: s.tint, borderColor: `${s.tint}55`, background: `${s.tint}14` }}>{s.glyph}</span>
                  <div><div className="mono text-[12px] text-faint">{s.n}</div><div className="font-semibold">{s.title}</div></div>
                </div>
                <div className="label mt-4 text-faint">{s.where}</div>
                <ul className="mt-2 space-y-2">
                  {s.points.map((p) => <li key={p} className="flex gap-2 text-[14px] leading-6 text-muted"><span className="mt-2.5 h-1 w-1 shrink-0 rounded-full" style={{ background: s.tint }} />{p}</li>)}
                </ul>
                {i === 1 && <div className="mt-4 rounded-[10px] border border-dashed border-line-strong px-3 py-2 text-[12px] text-faint">The proof shows "I own one of these notes", not which one.</div>}
              </motion.li>
            ))}
          </ol>
        </div>

        {/* who sees what */}
        <motion.div className="stone mt-10 overflow-hidden" {...appear(2)}>
          <div className="grid grid-cols-[1fr] divide-y divide-line md:grid-cols-[1.1fr_1.5fr_1.2fr] md:divide-y-0">
            <div className="label hidden border-b border-line px-6 py-4 text-faint md:block">Who</div>
            <div className="label hidden border-b border-line px-6 py-4 text-faint md:block">Can see</div>
            <div className="label hidden border-b border-line px-6 py-4 text-faint md:block">Cannot see</div>
            {ROWS.map((r) => (
              <div key={r.who} className="contents">
                <div className="px-6 pb-2 pt-5 font-semibold md:border-b md:border-line md:py-5">{r.who}</div>
                <ul className="space-y-1.5 px-6 py-2 md:border-b md:border-line md:py-5">{r.sees.map((x) => <li key={x} className="flex gap-2 text-[14px] text-muted"><span className="text-warn" aria-hidden>●</span>{x}</li>)}</ul>
                <ul className="space-y-1.5 px-6 pb-5 pt-2 md:border-b md:border-line md:py-5">{r.never.map((x) => <li key={x} className="flex gap-2 text-[14px] text-muted"><span className="text-safe" aria-hidden>●</span>{x}</li>)}</ul>
              </div>
            ))}
          </div>
          <div className="grid gap-4 p-6 text-[13px] leading-6 text-faint md:grid-cols-3">
            <p><span className="font-semibold text-muted">Crowd size matters.</span> Privacy grows with the number of deposits of the same size. A quiet pool, or withdrawing right after you deposit, makes guessing easier.</p>
            <p><span className="font-semibold text-muted">Custodial.</span> Funds sit in the company wallet and the operator could refuse a payout. The ledger and reserves are public on the Proof page.</p>
            <p><span className="font-semibold text-muted">Network.</span> The server sees your IP address. Use a VPN or Tor if that matters to you. The proof system is unaudited and its setup was run by the operator.</p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
