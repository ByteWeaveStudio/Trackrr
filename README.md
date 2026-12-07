# Trackrr

Project finance management for freelancers, agencies and small businesses: revenue, expenses, receivables, payables and profitability per project.

## Stack

- **Web** — Vite + React 19 + TypeScript, React Router, Tailwind v4, Radix primitives, React Hook Form + Zod
- **Backend** — Firebase **Spark (free) plan**: Auth + Cloud Firestore (asia-south1) + Hosting. No Cloud Functions or Storage — invariants are enforced by Firestore security rules.
- **Shared** — `packages/core`: money utilities (integer minor units), domain types, Zod schemas, permission helpers

```
apps/web          React SPA
packages/core     shared domain logic
tests/rules       Firestore security-rules tests (emulator)
firestore.rules   firestore.indexes.json   firebase.json
```

## Local development

Requires Node 22, Java 21+ (for emulators) and the Firebase CLI.

```bash
npm install
cp apps/web/.env.example apps/web/.env.local   # already present if you used the setup script
npm run emulators      # terminal 1 — Auth + Firestore emulators, UI at http://localhost:4000
npm run dev            # terminal 2 — app at http://localhost:5173
```

With `VITE_USE_EMULATORS=true` (default) the app talks only to the local emulators; emulator data is saved to `.emulator-data/` on exit. Set it to `false` to use the real `trackrr-48080` project.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run emulators` | Start emulators (data persisted to `.emulator-data/`) |
| `npm test` | Unit tests for `packages/core` |
| `npm run test:rules` | Firestore rules tests against the emulator |
| `npm run test:all` | All of the above |
| `npm run typecheck` | Typecheck all packages |
| `npm run build` | Production build of the web app |

## Firebase project (`trackrr-48080`)

Done:
- Firestore `(default)` database in **asia-south1**, rules and indexes deployed
- Web app registered; its public config is built into `apps/web/src/lib/firebase.ts` (`VITE_FIREBASE_*` env vars override it)

Still needed before using the real project:
1. **Authentication → Sign-in method** (console): enable *Email/Password* and *Google*.
2. `firebase deploy --only firestore` whenever `firestore.rules` or `firestore.indexes.json` change.

Spark limits to keep in mind: 50k reads / 20k writes per day across all users.

## Deploying (GitHub Pages)

Live at **https://byteweave.studio/Trackrr/**. Every push to `main` runs `.github/workflows/deploy-pages.yml`:
tests → build with `PAGES_BASE=/Trackrr/` → copy `index.html` to `404.html` (SPA fallback) → publish.

One-time setup:
1. GitHub repo → **Settings → Pages → Source: GitHub Actions**. No secrets or variables are needed.
2. Firebase console → **Authentication → Settings → Authorized domains**: add `byteweave.studio`.
3. Google Cloud console → **APIs & Services → Credentials** → browser API key → restrict HTTP referrers to
   `https://byteweave.studio/*` and `http://localhost:*/*`.

The workflow only publishes the static site; Firestore rules are deployed separately (see above).

## Conventions

- Money is always integer minor units + ISO currency code. Use `parseToMinor` / `formatMoney` / `toBase` from `@trackrr/core`; never do float arithmetic on amounts.
- Tenant data lives under `orgs/{orgId}/…`. Every new collection needs rules **and** rules tests, including abuse cases.
- No server code: multi-document invariants (org bootstrap, invoice numbering, `amountPaid`, audit entries) are written in one client batch/transaction and verified in rules with `getAfter` / `existsAfter`.
- Attachments are external links, not uploads.
