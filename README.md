# Home Butler

Keep track of everything about your home, the way a butler would.

This first version covers sign-in and property ownership:

- **Email PIN login.** Enter an email, get a 6-digit code (expires in 10 minutes, 5 tries, one resend per minute).
  New people then give their name and phone.
- **Property selection.** Signed-in users see their homes. With none, they are sent to add one.
- **Adding a property.** Addresses are standardized (`12 Oak Street` = `12 oak st.`), so a known address is
  attached to the existing property instead of duplicated.
- **Ownership transfer.** A new owner can always associate with a property. They see records dated from their own
  start date on. Earlier records appear only if the previous owner releases them, either in advance when moving out
  or by answering the email and text Home Butler sends them. Requests expire after 30 days.

The full spec, with open questions, is in the project's
[Login and Property Association Spec](https://claude.ai/artifact/Kit1P82TPRQTPApHDnzpz8).

## Stack

Next.js 16 (React 19, App Router, server actions), Postgres via [`postgres`](https://github.com/porsager/postgres),
Tailwind CSS, Vitest.

## Run it locally

```bash
npm install
cp .env.example .env.local        # then edit DATABASE_URL
createdb home_butler
npm run db:migrate
npm run dev
```

Without `SMTP_URL` or Twilio settings, emails (including the sign-in code) and texts print to the terminal running
`npm run dev`.

## Tests

```bash
createdb home_butler_test         # once
npm test
```

Tests run against `TEST_DATABASE_URL` (default `postgres://postgres@localhost:5432/home_butler_test`) and wipe it
each run.

## Where things live

| Path | What |
| --- | --- |
| `db/migrations/` | SQL schema |
| `src/lib/auth.ts` | PINs, sessions, signup |
| `src/lib/properties.ts` | Association rules, release requests, record visibility |
| `src/lib/address.ts` | Address standardization used to match properties |
| `src/app/` | Screens and server actions |
| `tests/` | Rule and login tests |
