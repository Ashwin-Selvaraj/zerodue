# ZeroDue

> **Track every rupee. Clear every loan.**

ZeroDue is a personal, mobile-first expense and loan tracker for India (INR only, `₹1,29,300` grouping, `DD MMM YYYY` dates, IST). It tracks income, expenses, loans, recurring bills and a monthly cash waterfall, and captures bank/UPI payment SMS on Android for one-tap categorisation.

| App               | Stack                                                     | Role                                                                          |
| ----------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `apps/web`        | Next.js (App Router), TypeScript, Tailwind, PWA, Web Push | UI only — all data goes through the API                                       |
| `apps/api`        | NestJS, TypeScript, PostgreSQL + Prisma, JWT, scheduler   | REST API, auth, reminders, push, SMS ingest                                   |
| `apps/mobile`     | Flutter (Android)                                         | SMS capture, forwards to `POST /ingest/sms`, category quick-pick notification |
| `packages/shared` | TypeScript                                                | Types, DTOs, categories, INR formatting, loan/amortisation math               |
| `packages/config` | ESLint, Prettier, tsconfig                                | Shared tooling config                                                         |

## Repository layout

```
zerodue/
├── apps/
│   ├── web/        Next.js PWA
│   ├── api/        NestJS service ("ZeroDue API")
│   └── mobile/     Flutter Android companion (own pubspec; not in pnpm workspace)
├── packages/
│   ├── shared/     @zerodue/shared
│   └── config/     @zerodue/config
├── docker-compose.yml   PostgreSQL for local dev
├── .env.example         all env vars, grouped per app
├── turbo.json           Turborepo pipeline
└── pnpm-workspace.yaml  web, api, packages/* (mobile excluded)
```

## Prerequisites

- Node.js ≥ 20 (`.nvmrc` pins 22) and pnpm 10 (`corepack enable`)
- Docker (for local PostgreSQL)
- Flutter stable + Android SDK (only for `apps/mobile`)

## Setup

```bash
pnpm install
cp .env.example .env                  # API reads this; set the two JWT secrets (see below)
echo 'NEXT_PUBLIC_API_URL=http://localhost:4000' > apps/web/.env.local
pnpm db:up                            # PostgreSQL via Docker Compose (or use any local Postgres 16)
pnpm --filter @zerodue/api prisma:migrate   # applies migrations to the dev database
pnpm dev                              # web :3000 + api :4000
```

Using a local Postgres instead of Docker: create a `zerodue` role and `zerodue` + `zerodue_test` databases matching `DATABASE_URL` in `.env`.

Generate secrets and VAPID keys:

```bash
openssl rand -base64 48               # JWT_ACCESS_SECRET / JWT_REFRESH_SECRET
npx web-push generate-vapid-keys      # VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (M5)
```

**Faster screens (and the phone).** `pnpm dev` compiles each screen the first time you open it and sends large unoptimised files, so moving between tabs can take seconds, especially over Wi-Fi to a phone. For everyday use, or for testing on your phone, stop `pnpm dev` and run `pnpm serve` instead: it builds both apps once, then starts them in production mode on the same ports (3000 and 4000), where screens open in a few milliseconds. Re-run it after you change code. `NEXT_PUBLIC_API_URL` is read when the web app is built, so change it in `apps/web/.env.local` before running `pnpm serve`.

Open <http://localhost:3000>, choose **Create an account**, and sign in. Set `ALLOW_SIGNUP=false` once your account exists.

## Scripts

| Command                       | What it does                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| `pnpm dev`                    | Runs web (`:3000`) and api (`:4000`) together; `shared` is built first                                 |
| `pnpm build`                  | Builds shared, api and web                                                                             |
| `pnpm test`                   | Runs unit tests (vitest for shared/web, jest for api)                                                  |
| `pnpm test:e2e`               | API end-to-end tests against the `zerodue_test` database (needs Postgres and migrations applied to it) |
| `pnpm test:browser`           | Playwright tests in a real browser, phone and desktop (run `pnpm build` first; see `apps/e2e`)         |
| `pnpm lint`                   | ESLint across all packages                                                                             |
| `pnpm format`                 | Prettier write                                                                                         |
| `pnpm db:up` / `pnpm db:down` | Start / stop local PostgreSQL                                                                          |

## Running each app

**API** — `pnpm --filter @zerodue/api dev`, then `curl localhost:4000/health`. Swagger UI is at <http://localhost:4000/docs> (OpenAPI JSON at `/docs/openapi.json`).

**Web** — `pnpm --filter @zerodue/web dev`, open <http://localhost:3000>.

**Mobile** — Flutter is managed separately from pnpm (Flutter 3.47 stable; the Android project in `apps/mobile/android` is committed).

```bash
cd apps/mobile
flutter pub get
flutter analyze && flutter test   # the reader is tested against packages/shared/src/sms/fixtures.json
flutter build apk --debug         # needs the Android SDK; CI builds it and attaches the APK to each run
```

## Loading your own starting data

Describe your accounts, bills, loans and goals in a JSON file (in rupees) and load them into a running API. Start from [`apps/api/seed/profile.example.json`](apps/api/seed/profile.example.json) and save your copy as `apps/api/seed/profile.local.json`; files ending in `.local.json` are git-ignored, so real figures stay off GitHub.

```bash
SEED_PASSWORD='your-password' pnpm --filter @zerodue/api seed -- --profile seed/profile.local.json --email you@example.com
```

The user is created if needed, and everything goes through the same sync endpoint the app uses, so the app picks it up on its next sync. If the account already has loans or bills the seed stops without changing anything; pass `--force` to overwrite them.

## Reminders and notifications

The API checks every minute for bills that are due soon and creates a reminder for each lead time you chose on the bill (for example 3 days and 1 day before), plus one the day after if it is still unpaid. Reminders show on Home whether or not push is set up. They go out at 9 am India time.

To also get them as phone or desktop notifications:

```bash
npx web-push generate-vapid-keys   # once; put the two keys in .env as VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY
```

Then open the **built** app over HTTPS (or `localhost`), go to **More → Notifications → Turn on notifications**. Notifications need the service worker, which only runs in production builds, so they will not work against `pnpm dev`. On an iPhone the app must first be added to the home screen. The notification's **Mark paid** and **Remind me later** buttons work without opening the app (the worker signs itself in with your session cookie, so keep the API and web on subdomains of one domain). Set `SCHEDULER=false` on any second API instance so jobs don't run twice.

## Capturing payments from messages (Android)

The API side is ready: **More → Phone capture → Pair a phone** shows a QR and an 8-character code (valid 5 minutes). The phone trades it for a device token that can only send payment messages, categorise them and read the inbox, so a lost phone cannot read your history. Remove a phone from the same card and its token stops working at once.

Each message becomes a transaction waiting in **Inbox**; the phone's notification (or the Inbox) gives it a category in one tap, and "always use this for this merchant" remembers it. The same payment often arrives twice (the bank's message and the UPI app's): a shared UPI reference joins them, otherwise the same direction, amount and account within 10 minutes does, unless both are the same kind of message. **Test a message** on the same card shows exactly how a pasted message is read. On the phone, the inbox shows your quick-pick categories as buttons and **More…** lists every other category.

**One app on the phone.** The Android app's **App** tab shows the ZeroDue web app inside it, so one install gives you the whole UI plus SMS capture underneath. The pairing QR carries the web app's address (on the usual dev setup, API on `:4000` and web on `:3000`, typing the API address is enough, and the app guesses the web one). Otherwise the app asks for it, and **Captures → Web app address** changes it. You sign in once inside it and stay signed in. Back goes back a page, other websites do not open there, and the web app sees `ZeroDueApp` in its user agent. This is a prototype with known gaps: **file downloads** (CSV and encrypted backup) do not work inside the web view yet, and there is no service worker or web push over plain `http`. The debug build allows plain `http` for a home network; a release build needs an `https` address.

The message reader lives in `packages/shared/src/sms/parser.ts`; `fixtures.json` beside it is the list of messages and expected results that the Android app's Dart copy must also pass. The example messages are modelled on typical bank formats, not copied from real ones: paste a few of yours into **Test a message** and add any that read wrong as fixtures.

## Export, backup and app lock

**More → Your data** works from the copy on the device, so it works offline.

- **CSV**: transactions for this or last month, this or last financial year (Apr–Mar), or everything. Amounts are plain rupees (`1299.50`), dates are IST, and text that a spreadsheet would run as a formula is defused. Payments you marked as not real are left out.
- **Encrypted backup**: every record in one file, sealed with a passphrase (at least 10 characters) using PBKDF2-SHA256 (600,000 rounds) and AES-256-GCM. The passphrase cannot be recovered, so keep it somewhere safe.
- **Restore**: choose a backup (or a plain export), see how many records are new, different or already there, then restore only what is missing or also put back the ones that differ. Restored records go through the normal save path, so they sync like anything you typed. Bill due dates are rebuilt from your bills rather than restored.
- **Download all data**: the same records as readable JSON. It is not encrypted.

**More → App lock** asks for a 4–12 digit PIN when the app opens, after it has been away or untouched for the time you pick, and on **Lock now**. After five wrong tries each further one waits longer (30 seconds, doubling, up to an hour). It keeps casual eyes out; it does not encrypt what is stored in the browser. If you forget the PIN, signing out resets it (and removes the local copy, which downloads again when you sign back in).

The backup format and its tests live in `packages/shared/src/backup/`.

**More → Import statement** reads a CSV exported from a bank. It finds the title row and the date, description, money-out and money-in columns by itself (you can correct any of them), shows every payment before anything is saved, and skips ones you already have: a payment counts as the same when the direction and amount match on the same day or a day either side, and a differing UPI reference rules it out. Imported payments that no rule can file wait in the **Inbox** for a category. Amounts in Indian grouping, `Dr`/`Cr` markers, brackets and signs are understood. Excel files (`.xls`, `.xlsx`) are not read directly yet: save the statement as CSV first. The reader is in `packages/shared/src/statement/`; a layout preset for a specific bank is a small addition once there is a real sample of its file.

## Deploy

**On a server with HTTPS:** follow [deploy/README.md](deploy/README.md) (Caddy, Postgres backups, updates, signing the Android release). It uses `deploy/docker-compose.prod.yml`.

**Whole stack with Docker Compose (local or LAN, plain http)** — put real `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in `.env`, then `docker compose up --build`. This starts Postgres, the API (applies migrations on start) and the web app. Behind HTTPS set `COOKIE_SECURE=true`, `WEB_ORIGIN` to the web origin, and rebuild web with `NEXT_PUBLIC_API_URL` pointing at the API. Put the web app and API on subdomains of one domain (`app.example.com`, `api.example.com`) so the refresh cookie stays same-site. The Dockerfiles are not yet exercised locally (CI builds them).

**API (without Docker)** — run PostgreSQL, set the env vars from `.env.example` (production secrets, `WEB_ORIGIN` = your PWA origin), then `pnpm --filter @zerodue/api build`, `pnpm --filter @zerodue/api prisma:deploy` and `pnpm --filter @zerodue/api start` behind HTTPS (Caddy/nginx). In production the API refuses to start with placeholder secrets.

**Web** — set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, then `pnpm --filter @zerodue/web build && pnpm --filter @zerodue/web start`, or deploy to any Node/Next host. The PWA requires HTTPS.

**Mobile** — personal use, **sideloaded APK**: `flutter build apk --release` (pair by scanning the QR code shown in the web app, or type the server address and code). Release builds only talk to HTTPS servers; debug builds also allow plain http for a server on your own network. Signing is described in [deploy/README.md](deploy/README.md). Google Play restricts `READ_SMS`/`RECEIVE_SMS`, so Play Store distribution is out of scope.

## Conventions

- **Commits**: [Conventional Commits](https://www.conventionalcommits.org/), enforced by commitlint + husky. Scopes: `web`, `api`, `mobile`, `shared`, `config`, `ci`, `deps`, `docs`, `repo` — e.g. `feat(api): add device pairing`.
- **Money**: integer paise only, never floats. Display with `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })`. All money logic lives in `packages/shared`.
- **Dates**: `DD MMM YYYY`, timezone `Asia/Kolkata`.

## CI

`.github/workflows/ci.yml`: **web-api** runs `pnpm lint`, `pnpm test`, API e2e tests (Postgres service) and `pnpm build`; **docker** builds the api and web images; **mobile** runs `flutter analyze` and `flutter test`.

## Milestones

| #   | Milestone                                                                           |
| --- | ----------------------------------------------------------------------------------- |
| M0  | Assumptions & design (architecture, Prisma schema, API spec, wireframes)            |
| M1  | Foundations (auth, Prisma, Swagger, PWA shell, INR utils)                           |
| M2  | Finance engine in `packages/shared` + golden tests                                  |
| M3  | Core tracking (transactions, categories, recurring, offline sync)                   |
| M4  | Loans, planner, dashboard, seed data                                                |
| M5  | Reminders & web push                                                                |
| M6  | Automatic SMS capture (Flutter + `/ingest/sms`)                                     |
| M7  | Import/export & privacy (export, backup, lock, CSV import done; ICICI .xls pending) |
| M8  | Hardening, CI APK build, deployment                                                 |

## Privacy

Your data stays on infrastructure you control: self-hosted API and database, no third-party analytics, sensitive values redacted from logs.
