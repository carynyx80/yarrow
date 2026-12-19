# Yarrow

Private cash and a delayed-withdrawal Safe for Robinhood Chain (chain id 4663). Live at https://www.yarrow.ink.

**This build runs off-chain and is custodial.** No contracts are deployed. State lives in
an operator ledger (Postgres). Deposits are real on-chain transfers to the company wallet
`0xd1e694a15f9d988b1e08004b4169c5485b69c153`. The server verifies each one over RPC and
binds it to a commitment or Safe with a 36-byte calldata tag. Payouts are sent from that
wallet: automatically if `PAYOUT_PRIVATE_KEY` is set, and through the `/operator` console
otherwise. Users trust the operator to keep funds and to pay out.

Withdrawal proofs are real Groth16 proofs (circom 2.1.9, 6,023 constraints). They are
generated in the browser and checked on the server. The Safe's recovery path uses WOTS+
hash-based signatures. The pool's zk layer is not post-quantum.

## Layout

| Path | What |
| --- | --- |
| `packages/shared/src/brand.ts` | All brand strings and colours (swap here to rebrand) |
| `packages/shared/src/params.ts` | Company wallet, fees, Safe parameters |
| `packages/pq` | WOTS+ signer/verifier and mnemonic |
| `packages/notes` | Poseidon tree, notes, stealth addresses, encryption |
| `apps/api` | Fastify API + ledger + chain verification + static hosting |
| `apps/web` | Vite/React app |
| `circuits/` | Withdraw circuit and verification key |
| `public/zk/` | Pinned wasm / zkey / vkey (sha256 in `zk-artifacts.ts`) |

## Run

```
npm ci
npm run build
DATABASE_URL=postgres://… npm start   # PORT defaults to 8080
npm test                              # needs a cairn_test database
```

### Environment

| Var | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres (required); `DATABASE_SSL=1` for TLS |
| `OPERATOR_TOKEN` | Bearer token for `/operator` (≥ 24 chars) |
| `PAYOUT_PRIVATE_KEY` | Optional. Key for the company wallet, enables automatic payouts |
| `RPC_URL_PRIMARY` / `RPC_URL_SECONDARY` | Optional RPC overrides |
| `SITE_URL` | Public URL used in alert links |
| `SAFE_SETUP_FEE_RAW` | Optional override of the Safe setup fee (USDG base units) |

## Naming

The project was first built as "Cairn" and renamed to Yarrow. User-facing names come from `brand.ts`.
A few internal protocol constants keep the original string on purpose, because changing them would change
signatures and test vectors: the WOTS+ domain tags (`cairn/pq/v1/...`), the empty-leaf seed (`cairn-empty`),
the calldata tags (`ca1f000x`) and the browser storage name (`cairn-local`). Old `cairnnote-v1-` notes and
`.cairnbundle` / `.cairnbackup` files are still accepted.

## Trusted setup

The Hermez ptau was unreachable from the build environment, so the operator ran its own
powers-of-tau (2^13) and phase-2 ceremony (`scripts/ceremony.sh`). That is two
contributions per phase, followed by a beacon set to the hash of Robinhood Chain block
141460152 (`dc603f2f…199f8c`). One party ran every contribution, so the setup is only as
trustworthy as the operator. Re-run a multi-party ceremony before holding meaningful value.

Unaudited. Yarrow is an independent project, not affiliated with Robinhood or any issuer.
