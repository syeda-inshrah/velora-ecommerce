# QA report

Local demo mode, 20 and 21 December 2026, Node 20.20 on WSL2. No network provider was configured.

## Results

| Check | Result |
|---|---|
| Production build with type check (final code) | Pass |
| Lint | Pass: whole project on 20 December, changed folders again on the final code |
| Unit, database and assistant tests | Pass, 60 of 60. Server code has not changed since |
| Browser tests, final build | Pass, 8 of 8 run: search and filters, sold out, admin product edit, chat note, order form in chat, wrong sign-in, API security, day scene |
| Browser tests, reused from the build before | Pass, 4: chat to cart, checkout to tracking to admin, 360 px layout and accessibility, phone keyboard focus. Only the number of day frames changed after it |
| `npm audit` (production packages) | 0 known vulnerabilities |
| Secrets search | No secret outside `.env.local`. Admin pages redirect visitors to sign-in |

## Not run again

- **Layout and accessibility at 390, 768, 1024 and 1440 px** passed on earlier builds. Small phone and tablet style changes came later (filter spacing, product picture order). They were checked again at 360 px only.
- **The complete 16-test browser suite** has not been run in one go on the final build. Every test in it has passed, across three builds. Run `npm run build && npm run test:e2e` to do it.
- **No preview recording** was made. `docs/screenshots` was captured before the final pictures and the last style fixes. Run `npm run screenshots` to refresh it.

- **Final pictures** were added after the browser tests. They were checked once by eye, and the main pages and two sample pictures load from the preview. File names and page code did not change.

## Database move to Postgres (21 December)

The Vercel error `ENOENT: mkdir '/var/task/data'` came from the SQLite file being opened on Vercel's read-only disk. SQLite was replaced by Postgres: Neon through `DATABASE_URL` in production, PGlite in `data/pglite` locally. The UI, animations and features did not change.

| Check | Result |
|---|---|
| Type check and lint | Pass |
| Unit and database tests on PGlite | Pass, 60 of 60 |
| Race test: six processes buy the last three pens through the production `pg` driver | Pass: three orders, three refusals, stock 0 |
| Production build | Pass |
| Browser tests for every database flow (9): search, sold out, chat to cart, checkout to tracking to admin, product edit, chat note, private order lookup, sign-in, API security | Pass, 9 of 9 |
| `db:migrate` run twice over the `pg` driver against a Postgres-compatible server | First run created the schema, 12 products and 9 sample orders. The second changed nothing |
| Vercel without `DATABASE_URL` | Refuses with a clear message instead of writing to disk |
| Existing local data | Copied from `data/velora.db` into PGlite: 9 orders, admin account and password, chats. The SQLite file was not changed |
| `npm audit` (production) | 0 known vulnerabilities |

Not tested: a real Neon database (no connection string was provided) and a real Vercel deployment. The Postgres-compatible server used for these tests is PGlite behind a socket, not Neon itself. Layout and day-scene browser tests were not rerun, since no page or style changed.

## Neon production database (21 December)

| Check | Result |
|---|---|
| Connection from `.env.local` (pooled endpoint, SSL) | Connected to `neondb`, Postgres 18.7 |
| `npm run db:migrate`, first run | Applied `001_init.sql`, added 12 products and 9 sample orders |
| `npm run db:migrate`, second run | Changed nothing |
| Cart, checkout, replay, stock, tracking, admin status change, receipt and assistant on Neon | All worked inside one transaction that was then rolled back. Neon afterwards: still 9 orders, pen stock 3 |
| Production build | Pass |
| Built app against Neon over HTTP | Health ok, store pages 200, admin redirects without sign-in, wrong password refused |

The production admin account was created on Neon and checked: sign-in and sign-out work, and a wrong password is refused.

Not done: Vercel's settings could not be read from this computer.

## Acceptance tests from the specification

| Requirement | Covered by |
|---|---|
| "ceramic" search in any case, filters narrow and clear, sold out cannot be added | Unit and browser |
| Gift under $60: in stock, within budget, real price and link | Assistant and browser |
| Cart changes only after the shopper confirms, totals from the server, survives a reload | Database, assistant and browser |
| Stock taken once, a replay creates nothing, the last items cannot be oversold | Database. Six separate processes compete for three pens: three orders, stock 0 |
| Tracking needs the right reference and email, and a wrong one reveals nothing | Database and browser |
| Admin status change is visible in tracking, signed-out access refused | Database and browser |
| Prompt injection refused, AI failure falls back, a note reaches the admin | Assistant and browser |
| Emails saved and not sent, no request leaves the computer | Database and browser. Every browser test fails on any external request or console error |
| 360, 390, 768, 1024 and 1440 px: no sideways scroll, no WCAG A or AA violations found by axe | Browser, seven pages per width |
| Keyboard focus stays in the open panel and returns on close | Browser |

## Bugs found by testing and fixed

- "A throw under $20" offered the $118 throw and ignored the budget.
- Phone numbers with brackets were not removed from saved chat messages.
- Shop filters waited for the server before showing a click, and two quick changes could lose the first.
- Pressing View cart inside the chat closed the cart as soon as it opened.
- Panels ran 15 px off the left edge in narrow windows with a visible scrollbar.
- Header text stayed ivory on ivory just after the night scene.
- Category counts had too little contrast, and the chat button covered the order total at checkout on phones.

## External integrations

| Integration | Status |
|---|---|
| Groq | Adapter and fallback tested with simulated replies. Not tested against the live service: no key was provided |
| SMTP email | Recipient lock and failure handling tested. No message has been sent |
| n8n webhook | Built, off by default. Not tested against a real n8n |
| Payments, shipping | Not included, by specification |

## Known limits

- Rate limits use the forwarded client address. Without a trusted proxy that address can be faked, so login and tracking also limit by email and by reference.
- The automated accessibility checks do not replace a test with a screen reader.
- Safari and Firefox were not tested.

## Deviations from the specification

- The folder is `velora-ecommerce`, as provided, instead of `velora-commerce`.
- Checkout asks only for a name and an email. It stores no address.
- Nine sample orders are seeded so the dashboard is not empty. They are marked "Sample" in the admin.
- The day scene uses 14 desktop and 6 phone frames, fewer than the 24 and 12 first planned, to shorten rendering. The animation itself is unchanged. `docs/IMAGES.md` explains how to render more.
