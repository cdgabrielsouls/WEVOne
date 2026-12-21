# WEVOne

WEVOne is a community portal for Wood Estate Village Phase 1. The project is
being built in phases. The current version includes the Phase 1 public
experience, Phase 2 email-verified resident registration and HOA approval,
Phase 3 village map, Phase 4 billing workflows, and Phase 5 online payments.

## Requirements

- Node.js 22.18 or newer
- npm

## Local setup

```sh
npm install
cp .env.example .env
npm run db:migrate -- --name init
npm run db:seed
```

For resident registration, add the Brevo SMTP login and SMTP key plus a
verified sender address to `.env` as `BREVO_SMTP_USER`, `BREVO_SMTP_KEY`, and
`BREVO_FROM_EMAIL`. The SMTP key is different from a Brevo API key. Without
these settings, residents cannot request verification codes. For a local demo
only, set `DEMO_REGISTRATION_ENABLED=true` in `.env` to skip email verification;
applications still need admin approval. This bypass is disabled in production.
Restart the API after changing `.env`.

The free demo deployment temporarily allows applications without email
verification when SMTP is unavailable. Each such application must include proof
documents and remains pending until the HOA manually confirms the applicant’s
identity and email. No approval/rejection email can be delivered until SMTP is
configured. Set `ALLOW_UNVERIFIED_REGISTRATION=false` to require email
verification again; configuring SMTP also automatically restores verification.

The SQLite database is stored at `server/prisma/dev.db`. The seed script prints
the demo credentials and one-time activation codes in the terminal. Rerunning
the seed resets the demo passwords and regenerates unused sample activation
codes.

Start the API and client in separate terminals:

```sh
npm run dev:server
```

```sh
npm run dev
```

Both bind to localhost. The Vite client proxies `/api` requests to the local
Express API.

## Demo accounts

These are local-only defaults from `.env.example`; change them before using
anything beyond localhost:

- Admin: `admin@wevone.local`
- Staff: `staff1@wevone.local` or `staff2@wevone.local`
- Resident: `resident01@example.test` (must change the temporary password after
  first sign-in)

The passwords are set by `SEED_ADMIN_PASSWORD`, `SEED_STAFF_PASSWORD`, and
`SEED_RESIDENT_PASSWORD` in `.env`. Other sample residents start inactive and
can be activated with their house number and one-time code printed by the
seed.

## Phase 2 behavior

- Residents register in WEVOne by verifying their email with a 6-digit code,
  then submitting their name, optional phone number, 8-digit house number, and
  password. Verification codes expire after 10 minutes and allow at most five
  attempts.
- A submitted application stays pending until an administrator approves it.
  Only approved applications become resident accounts and can sign in.
- If SMTP is unavailable and `ALLOW_UNVERIFIED_REGISTRATION=true`, applicants
  can submit without email verification only with at least one proof document.
  The admin review page flags unverified emails and requires explicit
  confirmation before approval. This option is disabled by default.
- House numbers are exactly eight digits (for example, `12345678`). A unique
  database reservation prevents duplicate pending applications, and the
  household constraint prevents more than one account per house.
- Administrators review applications from the Admin workspace. Approval or
  rejection sends an email notice through Brevo SMTP. If delivery fails, the
  admin screen reports that the decision was saved but the notice was not sent.
  Rejected applications release their email and house number so the resident
  can apply again.
- Administrators can activate or disable resident accounts. Deleting a
  resident removes their profile, private concerns, notifications, push
  subscriptions, signup records, and map pin while retaining the household and
  its dues/payment history.
- The legacy activation page remains available only for previously
  administrator-provisioned accounts and seeded demo residents.
- Passwords use bcrypt. The JWT is held in an `httpOnly`, `SameSite=Lax`
  cookie; the JWT secret is read only by the server.
- Login, verification, and registration endpoints are rate-limited. Codes are
  stored as keyed hashes and registration tokens expire after one hour.
- Admin, staff, and resident endpoints enforce roles on the server.
- Newly issued or reset temporary passwords must be changed before accessing
  protected application areas.
- Seed money values are stored as integer centavos (for example, ₱500 is
  `50000` centavos). Seeded bills, announcements, and map coordinates are
  clearly marked as sample data.

## Phase 3 behavior

- The public village map uses Leaflet with OpenStreetMap street tiles and an
  optional Esri satellite layer. Map tiles require an internet connection.
- Seeded house coordinates are placeholders near the default map center, not
  verified Wood Estate Village locations. Administrators can replace them in
  the map editor.
- The map API returns only house numbers to guests, residents, and staff.
  Resident responses identify only the caller's own household for highlighting;
  homeowner name, email, phone, and payment status are returned only to
  administrators.
- Administrators can place, move, relabel, and delete markers for active
  resident accounts. Editor endpoints require an active admin session and
  record changes in the audit log.

## Useful commands

```sh
npm run build
npm run lint
npm run typecheck:server
npm run db:studio
```

## Android and iOS apps

Capacitor packages the WEVOne web client in native Android and iOS projects.
The native apps load the production site configured in `capacitor.config.ts`,
so API requests and cookie-based sign-in continue to use the same origin.

- Android builds require Android Studio and its Android SDK. Run
  `npm run android:build` to build a debug APK; open the native project with
  `npx cap open android`.
- iOS builds require macOS with Xcode installed. Run `npm run ios:sync` to
  build the web client and sync the iOS project, then `npm run ios:open` to
  open it in Xcode. Select a simulator or signing team there to run or archive
  the app. `npm run ios:run` syncs and starts a selected simulator/device.
- After changing the web app, run the matching `android:sync` or `ios:sync`
  command before building or running the native app.

## Phase 4 behavior

- Residents can review their household monthly dues and successful payment
  receipts.
- Administrators can update the monthly association dues amount and generate a
  flat monthly dues bill for each household. Existing bills are left unchanged.
- Staff and administrators can review outstanding dues and staff can record a
  full cash payment for an unpaid bill.
  The server prevents duplicate payments, marks the bill paid, assigns a receipt
  number, and records the action in the audit log.
- Billing amounts are stored as integer centavos. Sample seed bills are marked
  as sample data; rates changed in the admin screen apply to newly generated
  bills only.

## Phase 5 payment behavior

- Residents can start hosted checkout for GCash, Maya, cards, or QR Ph from an
  unpaid bill. PayMongo Checkout Sessions are created only by the Express API;
  the secret key is never sent to the browser.
- With no `PAYMONGO_SECRET_KEY`, the app automatically uses a local mock
  checkout with separate authorize and fail actions. Mock results are recorded
  server-side and never inferred from URL parameters.
- PayMongo integration accepts `sk_test_...` keys only. Set
  `PAYMONGO_SECRET_KEY` in `.env` to enable it. `APP_BASE_URL` controls the
  success and cancel return URLs (default `http://localhost:5173`).
- For webhook confirmation, expose the local API through an HTTPS tunnel,
  register `https://<your-tunnel>/api/payments/paymongo-webhook` in the
  PayMongo test-mode dashboard, subscribe to
  `checkout_session.payment.paid`, and set the endpoint's signing secret as
  `PAYMONGO_WEBHOOK_SECRET`. Signature verification uses the raw request body.
- If webhook delivery is unavailable on localhost, the resident payment
  result page asks the API to retrieve the Checkout Session and confirm a paid
  payment. The redirect itself is never treated as proof of payment.
- Successful payments are idempotently applied to the bill, get a WEVOne
  receipt number, create an in-app notification, and write an audit entry.
  Pending attempts are reused to prevent a second charge; mock failure restores
  the bill to unpaid or overdue.

## Phase 6 behavior

- The landing page displays the latest pinned/new community announcements.
- Residents can open announcement and notification pages. Every payment,
  account, and HOA announcement notice is stored as an in-app notification.
- Administrators can create, list, update, and delete announcements.
  Creating an announcement adds one in-app notification for each active resident
  and writes an audit log entry.
- Browser push notifications for announcements, concern status changes, and
  server-side bill reminders are optional. Generate VAPID keys with
  `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in `.env`. Residents can enable push
  from the Notifications page when keys are configured.
- For iPhone testing over a LAN, use HTTPS and trust the local certificate on
  the device. Plain `http://<computer-ip>` is not a secure origin and cannot
  register Web Push. Set `WEVONE_LAN_PUSH=true` to enable the PWA service worker
  during Vite development; keep VAPID private keys on the API only.
- The API checks unpaid monthly dues hourly and sends reminders 7, 3, and 1 day
  before their due date and on the due date. These reminders are stored in-app
  and sent as browser push when configured.
- After a resident enables browser notifications, WEVOne caches outstanding bill
  due dates on that device. The installed PWA checks them locally, including
  when it is reopened offline; it can’t guarantee an alert while fully closed
  and offline. Local alerts use the last successfully synced bill status.
- Residents can submit concerns privately to the HOA. Staff and administrators
  can review submissions, update their status, and residents receive an in-app
  notification and browser push for each status change. Administrators can
  export concerns for operational reporting.
- Invalid or expired push subscriptions are removed when the provider returns
  404 or 410. If VAPID keys are absent, in-app notifications still work normally.

## Phase 7 behavior

- The admin dashboard shows the monthly collection rate, total collected,
  unpaid count, household/account counts, six-month collection chart, payment
  method totals, and audit activity count.
- Administrators can export payment activity as UTF-8 CSV for reconciliation.
- Administrators can review the latest 200 audit log entries.
- The client manifest and service worker make WEVOne installable as a PWA.
  Localhost registration is available through the Vite build; production
  installs should use HTTPS.
- Signed-in users can enable a saved dark theme from Settings.
- Run focused role and payment guard tests with `npm test`.

## Netlify deployment

Netlify builds and hosts the Vite/PWA frontend and proxies `/api/*` requests
through `netlify/functions/api.mts`. Set `WEVONE_API_ORIGIN` in the Netlify
site's environment variables to the origin of the separately hosted Express
API (for example, `https://api.example.com`, without `/api`). The API host must
provide persistent database storage and set `APP_BASE_URL` to the Netlify site
origin. Configure production credentials, email, payment, and VAPID settings
on the API host; do not put server secrets in Netlify's `VITE_*` variables.

## Vercel deployment

Vercel builds and hosts the Vite/PWA frontend using `vercel.json`. Client-side
routes fall back to `index.html`, and `/api/*` is proxied to the Render API at
`https://wevone-api.onrender.com`. The production URL is
`https://wevone.vercel.app`. In the deployment repository, set the
Vercel project Root Directory to `apps/wevone`. On Render, create a Blueprint
using `apps/wevone/render.blueprint.yaml`. If Render assigns a different
service URL, update the API rewrite in `vercel.json`. Set `APP_BASE_URL` on
Render to the Vercel production URL. Keep server secrets on Render; do not add
them to Vercel's `VITE_*` variables.

The included `render.blueprint.yaml` is configured for a no-cost demo API.
Render's free service can sleep when idle, and its `/tmp` SQLite database is
ephemeral: data can be lost after a restart or redeploy, and hourly reminders
are not reliable. Do not use this setup for real resident or payment records.
For production, change the service to a paid always-on plan, attach a persistent
disk at `/var/data`, and set `DATABASE_URL=file:/var/data/wevone.db`. Set
`APP_BASE_URL` to the frontend's HTTPS origin, and provide Brevo SMTP and VAPID
values as Render environment variables. Generate a VAPID key pair with
`npx web-push generate-vapid-keys`; keep the private key only in Render's
environment settings. Set `VAPID_SUBJECT` to a real contact address.
After Render creates the API, set `WEVONE_API_ORIGIN` on the Netlify site to
the Render service origin, without `/api`, then redeploy the Netlify site.

Do not run the demo seed script against production. To create demo role accounts
without Render Shell access, set `BOOTSTRAP_ADMIN_EMAIL`,
`BOOTSTRAP_ADMIN_NAME`, and `BOOTSTRAP_ADMIN_PASSWORD` in the Render service's
Environment settings. To also recreate a demo staff account after the free
database is reset, set `BOOTSTRAP_STAFF_EMAIL`, `BOOTSTRAP_STAFF_NAME`, and
`BOOTSTRAP_STAFF_PASSWORD`. Redeploy after setting these variables. Startup
creates each configured account if its email is unused and never changes an
existing account. Keep these variables set if you want the accounts recreated
after a database reset; use private, non-reused passwords because they are
stored in the service's environment settings. If an account with that email
already exists, its password is not reset; use a different, unused email for a
new bootstrap account.

The admin can also create additional staff accounts from the admin dashboard.
Each dashboard-created account is given a randomly generated temporary
password that must be changed at first sign-in. Share it directly with that
staff member.

The free Render service uses an ephemeral SQLite database. Accounts and other
data can be lost when the service restarts or redeploys. The bootstrap
environment settings can recreate the demo admin and staff accounts at startup,
but do not preserve other application data.

On iPhone/iPad, publish the site over HTTPS, open it in Safari, use Share >
Add to Home Screen, launch the installed WEVOne app, sign in, and enable browser
notifications from the Notifications page. Accept the iOS permission prompt.
The API must remain running for server-side reminders and online push; residents
must enable notifications on each device/browser. On-device deadline reminders
work offline while the installed PWA is open or reopened, using the last bill
status synced on that device.

