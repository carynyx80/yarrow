# Feature work: rules for parallel agents

Yarrow is a live product (https://www.yarrow.ink) on Robinhood Chain mainnet (chain 4663) in **custodial off-chain mode**.
Real users can deposit real money, so correctness and honesty matter more than flash. Four agents work **at the same time**
in this one checkout, so stay strictly inside your own files.

## Codebase orientation (read before coding)
- `README.md`: overview and env vars.
- API (Fastify, raw SQL, `node --import tsx apps/api/src/server.ts`): `apps/api/src/`, which holds `server.ts` (routes), `db.ts` (pool, `tx()`, migrations),
  `pool.ts` (shielded pool), `payouts.ts` (payout queue), `safe.ts` (Safe vaults), `alerts.ts` (webhook alerts), `stealth.ts`, `ledger.ts` (hash-chained events),
  `chain.ts` (RPC), and `util.ts` (`ApiError`, `bad`, `exclusive` mutex).
- Shared: `packages/shared/src/` (`brand.ts`, `params.ts`, `messages.ts`, `copy.ts`, `tokens.ts`), `packages/notes`, `packages/pq`.
- Web (Vite + React 19 + Tailwind v4 + motion): `apps/web/src/`, which holds `main.tsx` (routes), `components/ui.tsx` (Button, Card, Drawer, Field, Input, Badge, Step,
  Meter, toasts…), `components/Shell.tsx`, `lib/` (`api.ts` useApi, `wallet.tsx`, `vault.ts` encrypted local notes, `safeOps.ts`, `audio.ts` procedural sounds, `format.ts`).
- Look at how existing pages are written (e.g. `pages/SafeDetail.tsx`, `pages/CashSend.tsx`) and match their style exactly: same components, type classes
  (`display-l`, `display-m`, `body-l`, `eyebrow`, `mono`, `label`), spacing and tone. Keep the UI clean: fewer elements, clear hierarchy.
- Tests: vitest, in `tests/*.test.ts`. `tests/api.test.ts` shows how to drive the API in-process with real signatures.

## Extension points (already wired in; use them)
- DB migrations: append `{ name, sql }` entries to **your** file `apps/api/src/migrations/<yours>.ts`. Names must be unique, e.g. `"safe_v2_001_limits"`.
- HTTP routes: fill `register(app)` in **your** `apps/api/src/routes/<yours>.ts` (it's already registered in server.ts before the static web app).
- Shared constants and message formats: **your** `packages/shared/src/<yours>.ts`.
- Pages: `apps/web/src/pages/PayLink.tsx` (route `/pay/:id`) and `apps/web/src/pages/SafeCancel.tsx` (route `/safe/:vault/cancel`) are stubs that already have routes.

## Rules
- **Only edit the files your brief assigns to you.** If you truly need a one-line hook in a file you don't own, don't edit it. Describe the exact change in your
  final report and the lead will apply it. (`server.ts`, `db.ts`, `main.tsx` and `Shell.tsx` belong to the lead.)
- Don't run `git commit`, `git push`, any deploy, or anything against Railway or the live site. The lead integrates and deploys.
- Don't run `npm install` without listing the package in your report. If you must add one, use `npm install --no-save` only to test, and report it.
- Isolation for testing:
  - Your test DB: `TEST_DATABASE_URL=postgres://cairn:cairn@localhost:5432/<yours_test> npx vitest run tests/<yours>.test.ts`
  - Your dev API: `PORT=<yours> DATABASE_URL=postgres://cairn:cairn@localhost:5432/<yours_dev> SAFE_SETUP_FEE_RAW=0 WEB_DIST=<your dist> node --import tsx apps/api/src/server.ts`
  - Web build to your own dir (never the shared `apps/web/dist`): `npx vite build --config apps/web/vite.config.ts --outDir <your dist> --emptyOutDir`
  - Browser checks: Playwright is at `/opt/node-tools/node_modules/playwright/index.mjs` (import it by that absolute path). Use a string init script for any mock wallet
    (see `/tmp/claude-0/s/483183096218/scratchpad/init.js` for a working EIP-1193 mock that signs via an exposed `__sign`).
  - Stop any server you started when you're done.
- Type-check: `npx tsc --noEmit -p .` must show no new errors in your files (an existing error in `tests/api.test.ts` line 84 is known).
- Run the full existing suite at the end against your test DB (`TEST_DATABASE_URL=… npx vitest run`) to prove nothing regressed.
- Honesty (hard rule, all user-facing text): never "fully post-quantum", "quantum-proof", "quantum-safe", "unhackable", "untraceable", "anonymous",
  "guaranteed", "risk-free", "insured", "bank-grade". Be precise about what a feature does and doesn't protect against. Never invent numbers.
- Secrets only come from env vars. Never log them.
- Final report: files changed, the API added, the DB changes, how you tested (with the results), anything the lead must wire or set (env vars, one-line hooks), and risks.
