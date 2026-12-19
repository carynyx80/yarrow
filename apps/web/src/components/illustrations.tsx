// Original illustrations for the landing and How it works pages.
// Inline SVG so they follow the active theme (CSS variables) and stay sharp at any size.
import type { ReactNode } from "react";
import { STEM, BRANCH_FROM, BRANCHES, FLORETS, LEAF } from "./Mark";

const A = "var(--accent)", AS = "var(--accentStrong)", L = "var(--line)", LS = "var(--lineStrong)", S = "var(--surface)",
  R = "var(--raised)", BG = "var(--bg)", T = "var(--text)", M = "var(--textMuted)", F = "var(--textFaint)", SAFE = "var(--safe)", W = "var(--warn)", D = "var(--danger)", I = "var(--info)";
const mono = { fontFamily: "var(--font-mono)" } as const;
const ui = { fontFamily: "var(--font-ui)" } as const;

function Frame({ label, w = 560, h = 360, children }: { label: string; w?: number; h?: number; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="h-auto w-full" fill="none">
      <title>{label}</title>
      <defs>
        <linearGradient id="fadeA" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={A} stopOpacity=".22" /><stop offset="1" stopColor={A} stopOpacity="0" /></linearGradient>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill={A} /></marker>
        <marker id="arrowM" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill={M} /></marker>
      </defs>
      {children}
    </svg>
  );
}
const Box = ({ x, y, w, h, r = 14, fill = S, stroke = L, children }: { x: number; y: number; w: number; h: number; r?: number; fill?: string; stroke?: string; children?: ReactNode }) =>
  <g><rect x={x} y={y} width={w} height={h} rx={r} fill={fill} stroke={stroke} />{children}</g>;
const Txt = ({ x, y, c = M, s = 12, a = "start", m, w = 500, children }: { x: number; y: number; c?: string; s?: number; a?: "start" | "middle" | "end"; m?: boolean; w?: number; children: ReactNode }) =>
  <text x={x} y={y} fill={c} fontSize={s} textAnchor={a} fontWeight={w} style={m ? mono : ui}>{children}</text>;
const Lock = ({ x, y, c = A }: { x: number; y: number; c?: string }) => (
  <g transform={`translate(${x} ${y})`}><rect x="0" y="8" width="16" height="12" rx="3" fill={c} /><path d="M4 8V5a4 4 0 0 1 8 0v3" stroke={c} strokeWidth="2" /></g>
);

/** Landing hero: a yarrow plant on a ridge, chain blocks behind, a protective ring. */
export function HeroArt() {
  return (
    <Frame label="A yarrow flower inside a protective ring" w={560} h={440}>
      <circle cx="280" cy="220" r="178" stroke={A} strokeOpacity=".35" />
      <circle cx="280" cy="220" r="150" stroke={L} strokeDasharray="2 6" />
      {Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2, r1 = 184, r2 = i % 4 === 0 ? 198 : 190;
        return <line key={i} x1={280 + Math.cos(a) * r1} y1={220 + Math.sin(a) * r1} x2={280 + Math.cos(a) * r2} y2={220 + Math.sin(a) * r2} stroke={A} strokeOpacity={i % 4 === 0 ? ".6" : ".3"} />; })}
      <path d="M70 330 C160 300 220 312 280 306 C350 300 420 296 490 326 L490 360 L70 360Z" fill="url(#fadeA)" />
      <path d="M70 330 C160 300 220 312 280 306 C350 300 420 296 490 326" stroke={A} strokeOpacity=".5" />
      <g transform="translate(280 214) scale(3) translate(-32 -34)">
        <line x1={STEM.x} y1={STEM.top} x2={STEM.x} y2={STEM.bottom + 6} stroke={A} strokeWidth="2.6" strokeLinecap="round" />
        {BRANCHES.map((f, i) => <line key={i} x1={BRANCH_FROM.x} y1={BRANCH_FROM.y} x2={f.x} y2={f.y} stroke={A} strokeWidth="1.6" strokeLinecap="round" strokeOpacity=".75" />)}
        <path d={LEAF} stroke={A} strokeWidth="1.8" strokeLinecap="round" strokeOpacity=".7" />
        {FLORETS.map((f, i) => <circle key={i} cx={f.x} cy={f.y} r={f.r} fill={A} fillOpacity={f.o} />)}
      </g>
    </Frame>
  );
}

/** Step 1: deposit to the company wallet, tagged with a commitment. */
export function DepositArt() {
  return (
    <Frame label="Your wallet sends a fixed amount to the company wallet; the transaction carries a tag that binds it to your note">
      <Box x={28} y={110} w={150} h={140}>
        <Txt x={46} y={140} c={F} s={11} w={700}>YOUR WALLET</Txt>
        <rect x="46" y="154" width="114" height="28" rx="8" fill={R} stroke={L} />
        <Txt x={58} y={173} c={T} s={13} m>100 USDG</Txt>
        <rect x="46" y="194" width="80" height="8" rx="4" fill={L} /><rect x="46" y="210" width="56" height="8" rx="4" fill={L} />
      </Box>
      <path d="M186 180 H372" stroke={A} strokeWidth="2" markerEnd="url(#arrow)" />
      <Box x={204} y={118} w={150} h={44} r={10} fill={R} stroke={LS}>
        <Txt x={216} y={136} c={F} s={10} w={700}>PRIVATE TAG</Txt>
        <Txt x={216} y={152} c={A} s={12}>Links it to your note</Txt>
      </Box>
      <Txt x={279} y={208} c={M} s={11} a="middle">One token transfer</Txt>
      <Box x={382} y={96} w={150} h={168}>
        <Txt x={400} y={126} c={F} s={11} w={700}>COMPANY WALLET</Txt>
        <Txt x={400} y={144} c={M} s={11}>Verified on chain</Txt>
        {[0, 1, 2, 3].map((i) => <g key={i}><rect x="400" y={160 + i * 22} width="114" height="16" rx="5" fill={i === 3 ? A : R} fillOpacity={i === 3 ? 0.25 : 1} stroke={i === 3 ? A : L} />
          <Txt x={408} y={172 + i * 22} c={i === 3 ? T : F} s={10} m>{i === 3 ? "Your deposit" : "Deposit"}</Txt></g>)}
      </Box>
      <Txt x={280} y={316} c={F} s={12} a="middle">Yarrow checks the transfer on Robinhood Chain before it counts your deposit.</Txt>
    </Frame>
  );
}

/** Step 2: the note stays in your browser, encrypted. */
export function NoteArt() {
  return (
    <Frame label="A note made of a secret and a nullifier, stored encrypted in your browser">
      <Box x={60} y={64} w={300} h={200} r={18} fill={S} stroke={LS}>
        <Txt x={84} y={98} c={F} s={11} w={700}>PRIVATE NOTE</Txt>
        <Txt x={84} y={128} c={T} s={15} w={600}>100 USDG</Txt>
        <line x1="84" y1="146" x2="336" y2="146" stroke={L} />
        <Txt x={84} y={172} c={M} s={11}>Secret</Txt><rect x="160" y="160" width="170" height="16" rx="5" fill={R} />
        <Txt x={84} y={200} c={M} s={11}>Spend key</Txt><rect x="160" y="188" width="170" height="16" rx="5" fill={R} />
        <Txt x={84} y={236} c={A} s={11}>Kept only in your browser</Txt>
      </Box>
      <path d="M360 164 H410" stroke={M} strokeDasharray="4 4" markerEnd="url(#arrowM)" />
      <Box x={418} y={104} w={112} h={120} r={16} fill={R} stroke={LS}>
        <rect x="446" y="122" width="56" height="40" rx="6" fill={S} stroke={L} /><line x1="446" y1="132" x2="502" y2="132" stroke={L} />
        <Lock x={466} y={170} />
        <Txt x={474} y={212} c={M} s={10} a="middle">Encrypted</Txt>
      </Box>
      <Txt x={474} y={248} c={F} s={11} a="middle">On this device</Txt>
      <Txt x={280} y={314} c={F} s={12} a="middle">Whoever holds the note can withdraw it, so keep a backup.</Txt>
    </Frame>
  );
}

/** Step 3: equal-size deposits sit in a Merkle tree. */
export function PoolArt() {
  const leaves = Array.from({ length: 8 }, (_, i) => 52 + i * 64);
  return (
    <Frame label="Identical deposits become leaves of a Merkle tree; a single root summarises them all">
      <circle cx="280" cy="56" r="14" fill={A} />
      {[0, 1].map((i) => <line key={i} x1="280" y1="76" x2={152 + i * 256} y2="118" stroke={LS} />)}
      {[0, 1].map((i) => <circle key={i} cx={152 + i * 256} cy="128" r="11" fill={R} stroke={A} />)}
      {[0, 1, 2, 3].map((i) => <line key={i} x1={152 + Math.floor(i / 2) * 256} y1="139" x2={84 + i * 128} y2="180" stroke={LS} />)}
      {[0, 1, 2, 3].map((i) => <circle key={i} cx={84 + i * 128} cy="188" r="9" fill={R} stroke={A} strokeOpacity=".7" />)}
      {leaves.map((x, i) => <line key={i} x1={84 + Math.floor(i / 2) * 128} y1="197" x2={x + 20} y2="234" stroke={LS} />)}
      {leaves.map((x, i) => (
        <g key={i}>
          <circle cx={x + 20} cy="256" r="20" fill={i === 5 ? A : S} fillOpacity={i === 5 ? 0.3 : 1} stroke={i === 5 ? A : LS} />
          <Txt x={x + 20} y={260} c={i === 5 ? T : M} s={10} a="middle" m>100</Txt>
        </g>
      ))}
      <Txt x={280} y={316} c={F} s={12} a="middle">Every deposit in a pool is the same size, so no amount stands out.</Txt>
    </Frame>
  );
}

/** Step 4: zero-knowledge withdrawal to a fresh address. */
export function WithdrawArt() {
  return (
    <Frame label="Your browser builds a zero-knowledge proof; the server verifies it and pays a fresh address without learning which deposit it was">
      <Box x={24} y={112} w={140} h={120}>
        <Txt x={42} y={142} c={F} s={11} w={700}>YOUR BROWSER</Txt>
        <rect x="42" y="156" width="104" height="22" rx="6" fill={R} /><Txt x={52} y={171} c={M} s={10}>Your note</Txt>
        <Txt x={42} y={208} c={A} s={11} w={600}>Builds a proof</Txt>
      </Box>
      <path d="M170 172 H226" stroke={A} strokeWidth="2" markerEnd="url(#arrow)" />
      <g transform="translate(280 172)">
        <circle r="46" fill={S} stroke={A} />
        <circle r="36" stroke={A} strokeOpacity=".4" strokeDasharray="3 4" />
        <path d="M-14 0 l10 10 l20 -22" stroke={SAFE} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <Txt x={280} y={244} c={M} s={11} a="middle">Proof checked</Txt>
      <Txt x={280} y={262} c={F} s={10} a="middle">Note marked as spent</Txt>
      <path d="M334 172 H390" stroke={A} strokeWidth="2" markerEnd="url(#arrow)" />
      <Box x={396} y={112} w={140} h={120}>
        <Txt x={414} y={142} c={F} s={11} w={700}>FRESH ADDRESS</Txt>
        <rect x="414" y="156" width="104" height="22" rx="6" fill={R} /><Txt x={424} y={171} c={T} s={10} m>99.75 USDG</Txt>
        <Txt x={414} y={208} c={M} s={11}>After 0.25% fee</Txt>
      </Box>
      <path d="M94 240 C 94 312, 466 312, 466 240" stroke={D} strokeOpacity=".7" strokeDasharray="5 6" />
      <g transform="translate(280 300)"><circle r="12" fill={BG} stroke={D} /><path d="M-5 -5 L5 5 M5 -5 L-5 5" stroke={D} strokeWidth="2" /></g>
      <Txt x={280} y={340} c={F} s={12} a="middle">The proof shows you own a deposit without revealing which one.</Txt>
    </Frame>
  );
}

/** Safe: request, wait out the delay, execute (or cancel). */
export function SafeDelayArt() {
  const steps = [{ x: 70, t: "Request", c: A }, { x: 280, t: "Delay", c: W }, { x: 490, t: "Execute", c: SAFE }];
  return (
    <Frame label="A Safe withdrawal is requested, waits out a delay you chose, then executes; you can cancel during the delay">
      <line x1="70" y1="150" x2="490" y2="150" stroke={LS} strokeWidth="2" />
      <line x1="70" y1="150" x2="330" y2="150" stroke={A} strokeWidth="3" />
      {steps.map((s) => (
        <g key={s.t}><circle cx={s.x} cy="150" r="14" fill={BG} stroke={s.c} strokeWidth="2" /><circle cx={s.x} cy="150" r="5" fill={s.c} />
          <Txt x={s.x} y={s.t === "Delay" ? 230 : 196} c={T} s={13} a="middle" w={600}>{s.t}</Txt></g>
      ))}
      <g transform="translate(280 150)">
        <circle r="54" stroke={L} strokeWidth="6" fill="none" />
        <circle r="54" stroke={W} strokeWidth="6" fill="none" strokeDasharray={`${2 * Math.PI * 54 * 0.6} 999`} transform="rotate(-90)" strokeLinecap="round" />
        <circle r="40" fill={S} />
        <Txt x={0} y={-2} c={T} s={15} a="middle" w={600}>24 hours</Txt>
        <Txt x={0} y={16} c={F} s={10} a="middle">left</Txt>
      </g>
      <Txt x={70} y={214} c={F} s={11} a="middle">You sign</Txt>
      <Txt x={280} y={248} c={F} s={11} a="middle">You choose 1 hour to 7 days</Txt>
      <Txt x={490} y={214} c={F} s={11} a="middle">Funds are paid</Txt>
      <path d="M262 260 C 240 290, 200 296, 160 296" stroke={D} strokeDasharray="4 5" markerEnd="url(#arrowM)" />
      <Box x={40} y={278} w={118} h={36} r={18} fill={S} stroke={D}><Txt x={99} y={301} c={D} s={12} a="middle" w={600}>Cancel</Txt></Box>
      <Txt x={360} y={302} c={M} s={12} a="middle">A stolen key can't pay out instantly.</Txt>
    </Frame>
  );
}

/** Safe: post-quantum recovery key freezes and sweeps. */
export function RecoveryArt() {
  return (
    <Frame label="A 24-word recovery key signs with hash-based signatures to freeze the Safe and sweep funds to a backup address">
      <Box x={24} y={70} w={176} h={186}>
        <Txt x={42} y={98} c={F} s={11} w={700}>RECOVERY WORDS</Txt>
        {Array.from({ length: 12 }, (_, i) => <g key={i}><rect x={42 + (i % 3) * 50} y={112 + Math.floor(i / 3) * 30} width="44" height="22" rx="6" fill={R} stroke={L} />
          <Txt x={64 + (i % 3) * 50} y={127 + Math.floor(i / 3) * 30} c={F} s={9} a="middle" m>{i + 1}</Txt></g>)}
        <Txt x={42} y={246} c={M} s={10}>Kept offline</Txt>
      </Box>
      <path d="M206 160 H246" stroke={A} strokeWidth="2" markerEnd="url(#arrow)" />
      <g transform="translate(254 98)">
        {[0, 1, 2].map((r) => <g key={r}>{Array.from({ length: 6 }, (_, i) => <rect key={i} x={i * 14} y={r * 42} width="10" height="10" rx="2" fill={A} fillOpacity={0.25 + i * 0.13} />)}
          <path d={`M0 ${r * 42 + 20} H80`} stroke={LS} strokeDasharray="2 3" /></g>)}
        <Txt x={40} y={142} c={A} s={11} a="middle">Signs</Txt>
      </g>
      <path d="M346 160 H386" stroke={A} strokeWidth="2" markerEnd="url(#arrow)" />
      <Box x={392} y={70} w={146} h={80}>
        <g transform="translate(410 92)"><path d="M12 0 V36 M0 6 L24 30 M24 6 L0 30 M-2 18 H26" stroke={I} strokeWidth="2.4" strokeLinecap="round" /></g>
        <Txt x={448} y={106} c={T} s={13} w={600}>Freeze</Txt>
        <Txt x={448} y={124} c={F} s={10}>Stops requests</Txt>
      </Box>
      <Box x={392} y={170} w={146} h={86}>
        <Txt x={410} y={196} c={T} s={13} w={600}>Sweep</Txt>
        <Txt x={410} y={214} c={F} s={10}>Moves funds to</Txt>
        <Txt x={410} y={228} c={F} s={10}>your backup</Txt>
        <path d="M410 242 H520" stroke={SAFE} strokeWidth="2" markerEnd="url(#arrow)" />
      </Box>
      <Txt x={280} y={312} c={F} s={12} a="middle">Your recovery words never leave your hands.</Txt>
    </Frame>
  );
}

/** Proof of reserves: held on-chain vs owed in the ledger. */
export function ReservesArt() {
  return (
    <Frame label="A balance weighing what the company wallet holds on-chain against what the ledger owes">
      <line x1="280" y1="80" x2="280" y2="270" stroke={LS} strokeWidth="3" />
      <path d="M240 276 H320" stroke={LS} strokeWidth="4" strokeLinecap="round" />
      <line x1="120" y1="104" x2="440" y2="96" stroke={A} strokeWidth="3" strokeLinecap="round" />
      <circle cx="280" cy="100" r="7" fill={A} />
      <path d="M120 104 L80 180 H160 Z" stroke={LS} fill="none" /><path d="M440 96 L400 172 H480 Z" stroke={LS} fill="none" />
      <path d="M70 180 H170 a10 10 0 0 1 -10 12 H80 a10 10 0 0 1 -10 -12Z" fill={A} fillOpacity=".3" stroke={A} />
      <path d="M390 172 H490 a10 10 0 0 1 -10 12 H400 a10 10 0 0 1 -10 -12Z" fill={R} stroke={LS} />
      {[0, 1, 2].map((i) => <rect key={i} x={90 + i * 22} y={164 - (i % 2) * 8} width="18" height={14 + (i % 2) * 8} rx="3" fill={A} fillOpacity={0.6 + i * 0.12} />)}
      <rect x="420" y="160" width="40" height="10" rx="3" fill={LS} />
      <Txt x={120} y={222} c={T} s={13} a="middle" w={600}>Held on-chain</Txt>
      <Txt x={120} y={240} c={F} s={11} a="middle">In the company wallet</Txt>
      <Txt x={440} y={214} c={T} s={13} a="middle" w={600}>Owed</Txt>
      <Txt x={440} y={232} c={F} s={11} a="middle">To all users</Txt>
      <Txt x={280} y={318} c={F} s={12} a="middle">Both sides are public and checked live.</Txt>
    </Frame>
  );
}
