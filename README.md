# Velora Commerce

A fictional home, desk, wellness and travel store with a working shopping assistant, made by Axonvia as a local demonstration. Catalogue, cart, checkout, orders, stock, chat and admin all run on a real database. No payment is taken, nothing is shipped and no email leaves the computer by default.

## Run it

Needs Node 20.19 or newer (below 23), on Linux, macOS or WSL.

```bash
npm install
npm run db:setup        # creates .env.local with a random secret, the local database and the sample data
npm run admin:create    # creates admin@velora.example and prints its password once
npm run build
npm start               # http://localhost:3500
```

`npm run dev` starts the development server on the same port.

Locally the database is [PGlite](https://pglite.dev), Postgres compiled to WebAssembly, stored in `data/pglite`. It needs no server, and it is the same Postgres dialect Neon runs in production. Only one process may open that folder at a time, so stop `npm start` or `npm run dev` before running a `db:` command against it.

## Test accounts

- **Admin:** `npm run admin:create -- you@example.com` creates an account or replaces its password. Set `ADMIN_PASSWORD` to choose the password yourself (12 characters or more). Only a hash is stored.
- **Shoppers** have no accounts. Use "Fill in sample details" at checkout.

## Commands

| Command | What it does |
|---|---|
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm test` | Unit and database tests, with no network |
| `npm run test:e2e` | Browser tests on port 3510 with their own database. Run `npm run build` first |
| `npm run db:migrate` | Applies pending migrations, then adds missing products and, into an empty store only, the sample orders. Never deletes or overwrites data, so it is safe to repeat. Add `-- --no-seed` to skip seeding |
| `npm run db:reset -- --yes` | Restores the sample data and deletes all demo activity. Admin accounts stay. Asks for `--yes` because it cannot be undone |
| `npm run db:import-sqlite` | One-time copy of an old SQLite demo file (`data/velora.db`) into an empty database. Never changes the SQLite file |
| `npm run screenshots` | Saves desktop and phone screenshots of the running preview to `docs/screenshots` |

## How it works

- **Stack:** Next.js 16, React 19, TypeScript and Postgres: Neon in production through `DATABASE_URL` (the `pg` driver), PGlite locally when `DATABASE_URL` is empty. Migrations are plain SQL in `migrations/`. Locally they run on first use. In production they run only through `npm run db:migrate`, so a deploy never changes the schema by itself.
- **Checkout** is a single transaction: it checks prices and stock, takes the stock, saves the order with price snapshots and writes the receipt. A repeated request with the same key returns the first order.
- **Tracking** needs the order reference and its email. Wrong references and wrong emails get the same answer, and attempts are limited.
- **Assistant:** a rules engine answers from the catalogue and an approved policy list, with no network. It can suggest a cart change, but only the shopper's click makes it. Order lookups go straight to the order endpoint and are never part of the chat.
- **Personal recommendations** use this browser's cart, demo orders and opened products. Each one says which of these earned it.
- **Emails** are saved under Admin, Emails. Their status is "Saved, not sent" unless SMTP is configured.
- **Images** were modelled and rendered for this project by `assets/studio/studio.py` (Blender's Python module). None are stock or third-party.

## Configuration

Everything is in `.env.example`. The defaults need no account anywhere.

| Variable | Purpose |
|---|---|
| `DEMO_MODE` | Checkout works only when this is exactly `true` |
| `DATABASE_URL` | Empty locally (PGlite in `PGLITE_DIR`, default `data/pglite`). In production, the Neon **pooled** connection string. Required on Vercel: without it the app refuses to start rather than store data on a temporary disk |
| `DATABASE_POOL_MAX` | Connections per server instance, default 3 |
| `AUTH_SECRET` | 32 characters or more. Changing it breaks tracking for existing demo orders |
| `APP_ORIGIN` | Public address. An `https:` address turns on secure cookies |
| `AI_PROVIDER`, `GROQ_API_KEY`, `GROQ_MODEL` | Set the provider to `groq` to let a model phrase answers. Any error, limit, timeout or unverified price falls back to the rules |
| `EMAIL_TRANSPORT`, `SMTP_*`, `DEMO_TEST_RECIPIENT` | `smtp` sends every message to the one test recipient, never to the address a shopper typed |
| `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` | Optional signed order event. `x-velora-signature` is `sha256=` plus the HMAC-SHA256 of `timestamp.body` |

## Demo script (about 75 seconds)

1. **Home (15 s).** Scroll slowly. The sun crosses the table, then the candle takes over. "Same table, one day. Every picture here was made for this store."
2. **Ask (15 s).** Open Ask Velora and choose "Find a gift under $60". "These are live prices and live stock."
3. **Confirm (10 s).** Type "add two orrin mugs to my cart", then press Add to cart. "It suggests. The shopper decides."
4. **Check out (10 s).** Fill in sample details and place the demo order. "No card, no payment."
5. **Track (10 s).** Copy the reference into Orders.
6. **Admin (15 s).** Sign in, open Orders, press Start processing, then Mark shipped. Show Emails and the overview.

## Deploying to Vercel with Neon

Nothing here has been deployed by this project. Each step below is for the owner to run.

1. **Create a Neon database** (free tier), or add Neon from the Vercel Marketplace, which fills `DATABASE_URL` for you. Use the **pooled** connection string (its host contains `-pooler`) and keep `?sslmode=require`.
2. **Set these in Vercel**, Project, Settings, Environment Variables, for Production:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | `postgresql://USER:PASSWORD@ep-xxxx-pooler.REGION.aws.neon.tech/neondb?sslmode=require` |
   | `AUTH_SECRET` | 64 random hex characters: `openssl rand -hex 32` |
   | `DEMO_MODE` | `true` |
   | `APP_ORIGIN` | `https://your-project.vercel.app` (your real address) |
   | `AI_PROVIDER` | `rules` |
   | `EMAIL_TRANSPORT` | `outbox` |

   Leave `PGLITE_DIR` unset there. Groq, SMTP and n8n stay off until you approve them.
3. **Create the tables and products** from your computer, once, before or right after the first deploy:

   ```bash
   DATABASE_URL='<Neon connection string>' npm run db:migrate
   DATABASE_URL='<Neon connection string>' ADMIN_PASSWORD='<12+ characters>' npm run admin:create
   ```

   Neon's direct (non-pooled) string also works here and is the safer choice for schema changes. Running `db:migrate` again later only applies new migrations.
4. **Optional, to keep the local demo data:** `DATABASE_URL='<Neon connection string>' npm run db:import-sqlite` copies `data/velora.db` into Neon. It refuses to run if Neon already has demo orders or an admin, so run it straight after step 3's migrate, before `admin:create`.
5. **Redeploy.** `/api/health` answers `{"status":"ok"}` once the database is reachable and migrated.

## Before any deployment

These need a decision first:

- **HTTPS and a trusted proxy** that sets `X-Forwarded-For`, because rate limits use it.
- **Backups:** Neon keeps a restore window on its plans; check how long on the day. Decide when old demo data is deleted.
- **Current limits and prices** of the host, Groq and any email provider, checked on the day. Free tiers change.
- **Owner approval** for live AI, real email and public access.
