// Long-form copy. Names come from brand.ts so a rename flows everywhere.
import { brand } from "./brand";
import { COMPANY_WALLET } from "./params";
const N = brand.name;

export const copy = {
  modeBanner: `${N} is a custodial service. Deposits are held in the company wallet, and a public ledger records what each user is owed. Please read the trust model before you deposit.`,
  noteBearer: "A note works like cash. Anyone who holds it can withdraw it, and nobody, including us, can restore a lost note.",
  pqHonest: "The Safe's recovery key uses hash based signatures, which are designed to resist quantum computers. Private Cash proofs and ordinary wallet keys do not have that protection.",
  docs: {
    index: {
      title: "How it works",
      body: [
        `${N} has two parts. Private Cash breaks the link between a deposit and a withdrawal using zero-knowledge proofs. The Safe holds savings behind a withdrawal delay, with an offline recovery key that can freeze and sweep everything if your wallet key is stolen.`,
        `Settlement is off-chain. Every deposit is a normal, publicly visible transfer to the company wallet ${COMPANY_WALLET} on ${brand.chain.name}. ${N}'s server checks that transfer on chain and records it in an append-only, hash-chained ledger. Withdrawals are paid from the same wallet.`,
        "There are no smart contracts. That makes the service simpler and cheaper to run, and it also means you trust the operator to pay out. The Proof page shows, live, whether the wallet's on-chain balances cover everything the ledger owes.",
      ],
    },
    why: {
      title: "Why this exists",
      body: [
        "People already hold dollars, ether, bitcoin and tokenized stocks on Robinhood Chain. Two things are missing: a way to pay someone without publishing your whole history to them, and savings that a stolen key cannot drain in one transaction.",
        `${N} brings both to a phone browser. Fixed-size private notes finish their proof in seconds. A Safe gives you a delay and an alarm, and a recovery key built only from hash functions, the kind of signature a quantum computer does not break.`,
      ],
    },
    trust: {
      title: "Trust model",
      rows: [
        ["Who holds my deposited assets?", `The company wallet ${COMPANY_WALLET}. This is custodial: the operator controls that wallet's key.`],
        ["What stops the operator from refusing a withdrawal?", "Nothing technical. The rules (delays, proofs, recovery) are enforced by the server, and every ledger entry is hash-chained and published so misbehaviour is visible. On-chain enforcement would need contracts, which this mode does not deploy."],
        ["Who can spend a shielded note?", "Only someone who presents a valid zero-knowledge proof for an unspent note. The server verifies the proof without learning which deposit it came from."],
        ["Who can move my Safe balance?", "Your owner wallet, after the delay you chose, or your offline recovery key (freeze and sweep), at any time."],
        ["What does the server see?", "Public deposit transfers, the commitments you register, proofs, nullifier hashes, payout addresses, Safe actions you sign, and your IP address. Not which deposit a withdrawal spends, and never your note secrets or recovery words."],
        ["What is post-quantum?", "Only the Safe's recovery signatures. Not the shielded proofs, not wallet keys."],
        ["If I lose my note backup?", "The note is gone. Nobody can restore it."],
        ["If I lose my owner wallet?", "Use the recovery key to sweep the Safe to a new address."],
      ],
    },
    security: {
      title: "Security",
      body: [
        "Recovery signatures are WOTS+ one-time signatures (Winternitz parameter 16) under a height-10 Merkle tree: 1,024 single-use keys per recovery root, built only from keccak256. A quantum computer weakens hash functions only quadratically, which leaves roughly 128-bit security. Each one-time key signs exactly one message; the server records used keys and refuses reuse.",
        "Shielded withdrawals use Groth16 proofs on the BN254 curve. Shor's algorithm breaks BN254, so a large enough quantum computer could forge proofs and claim notes. That risk is not mitigated; deposit caps limit exposure.",
        "Proof soundness depends on the trusted setup. This deployment's setup was run by the operator: phase 1 and phase 2 each had two contributions followed by a public random beacon (a finalized Robinhood Chain block hash). It is not a multi-party ceremony; a party who kept all contribution secrets could forge proofs. A public multi-party ceremony is planned before deposit caps rise.",
        "Proving files are pinned by SHA-256; the browser refuses to prove if they change. Notes and stealth keys are encrypted in your browser with AES-256-GCM under a key derived from your passphrase (PBKDF2-SHA-256, 600,000 iterations).",
        "Not audited. No audit report exists yet.",
      ],
    },
    privacy: {
      title: "Privacy",
      body: [
        "Your anonymity set is the number of deposits of the same denomination. A withdrawal from a pool with three deposits hides you among three; the app shows the size before you send.",
        "Deposit and payout addresses are public on chain. Privacy means the link between a particular deposit and a particular payout is hidden, not that using the service is hidden.",
        "Stealth receiving: you share a meta-address once; each payment lands at a fresh one-time address that only your viewing key can recognise. Your browser downloads the public announcement list and checks it locally, so the server does not learn which payments are yours until you move them.",
        "Timing and amounts leak. Withdrawing right after depositing, or splitting an unusual amount, makes linking easier. Wait, and use common denominations.",
        "The server sees your IP address. Use a network you are comfortable with.",
      ],
    },
    safe: {
      title: "The Safe",
      body: [
        "A Safe is a balance on the ledger tied to your wallet address (the owner) and a recovery root. Owner withdrawals are requested, wait out your delay (1 hour to 7 days), and then have a 72-hour window to execute.",
        "If someone steals your wallet key and requests a withdrawal, you see it in the app and on your alert webhook. During the delay, open the Safe on a clean device, load your 24 recovery words, and sign a sweep. Every pending request is cancelled, the Safe freezes, and all balances are paid to the fresh address you chose.",
        "A stolen owner key cannot shorten the delay quickly (decreases wait at least 48 hours), cannot replace the recovery key (rotation needs a recovery signature), and cannot redirect a sweep (the signature binds the recipient).",
        "Limits: if you miss the alert until the delay ends, the attacker can execute. If the attacker also has your recovery words, recovery fails. Choose a longer delay for larger savings.",
      ],
    },
    risk: {
      title: "Risks",
      body: [
        "Custodial settlement: assets sit in the company wallet. Operator failure, key loss or misconduct can lose funds.",
        "Lost notes or lost recovery words cannot be restored by anyone.",
        "Shielded proofs are not post-quantum. Delays reduce theft risk; they do not remove it.",
        "Stock tokens carry issuer risk and can be paused or restricted by their issuer.",
        "Unaudited software. Privacy tools carry legal and sanctions risk in some places; you are responsible for complying with the law where you live.",
      ],
    },
    terms: {
      title: "Terms",
      body: [
        `${N} is experimental software offered as is, without warranty. By depositing you accept the custodial settlement model described under Trust and the risks described under Risks.`,
        "Do not use the service to move proceeds of crime or to evade sanctions. The operator may decline to pay out where the law requires it.",
        brand.legal.notAffiliated,
      ],
    },
    notBuilt: [
      "No smart contracts in this mode; settlement is off-chain and custodial.",
      "No bridge, no privacy for stock tokens (they live only in the Safe), no fiat on-ramp, no email accounts.",
      "No token yet. The token, staking and buyback stage is not live.",
      "Email and push alerts need provider keys and are off; webhook alerts work today.",
    ],
  },
};
