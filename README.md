# Home Butler

Keep track of everything about your home, the way a butler would.

Live at **https://kasabutler.github.io/home-butler/** once it's set up (see below).

This first version covers sign-in and property ownership:

- **Email code sign-in.** Enter an email, get a code by email. New people then give their name and phone.
- **Your homes.** Signed-in people see the homes they own now and used to own. With none, they go straight to
  adding one.
- **Adding a property.** Addresses are standardized (`12 Oak Street` = `12 oak st.`), so a known address is
  attached to the existing property instead of being added twice.
- **Ownership transfer.** A new owner can always add a property. They see records dated from their own start date
  on. Earlier records appear only if the previous owner shares them: in advance when moving out, or by answering a
  request. The request shows up for the previous owner in the app, and by email and text once the notify function
  is set up. Requests expire after 30 days.

Full spec, with open questions: [Login and Property Association Spec](https://claude.ai/artifact/Kit1P82TPRQTPApHDnzpz8).

## How it's built

A plain React app (Vite) that runs in the browser and is published on GitHub Pages, with Supabase for sign-in and
the database. All the ownership rules live in the database, in `supabase/setup.sql`, as functions the app calls; the
tables themselves are closed to the app, so nobody can read records they shouldn't by calling Supabase directly.

| Path | What |
| --- | --- |
| `supabase/setup.sql` | Tables, access rules, address matching, and every rule as a database function |
| `supabase/functions/notify-release/` | Emails and texts a previous owner when a new owner asks for their records |
| `src/` | The screens |
| `tests/` | Rule tests: run `setup.sql` on a local Postgres and check each case |
| `.github/workflows/` | Publish to GitHub Pages; run the tests |

## Setting it up

1. **Create a Supabase project** for Home Butler at [supabase.com](https://supabase.com/dashboard).
2. **Set up the database:** Supabase dashboard -> SQL Editor -> New query -> paste all of `supabase/setup.sql` -> Run.
   It's safe to run again after updates.
3. **Send codes, not links:** Authentication -> Emails -> Templates. Edit both **Confirm signup** (sent the
   first time someone signs in with a new email) and **Magic Link** (sent after that) so the message shows
   `{{ .Token }}` (for example "Your Home Butler code is {{ .Token }}"). Keep the code length at 6 under
   Authentication -> Providers -> Email, or longer if you like; the app accepts 6 to 10 digits.
4. **Connect the app:** put the Project URL and the anon / publishable key (Project Settings -> API) in
   `src/config.js`. They're meant to be public. Never use the service_role or secret key.
5. **Publish:** GitHub repo -> Settings -> Pages -> Source: **GitHub Actions**. Every change to `main` publishes.
6. **Optional, emails and texts to previous owners:** deploy `supabase/functions/notify-release`
   (`supabase functions deploy notify-release`, or Dashboard -> Edge Functions -> Deploy a new function and paste
   `index.ts`). Add secrets `RESEND_API_KEY` (and `EMAIL_FROM`) for email, `TWILIO_ACCOUNT_SID`,
   `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` for texts. Without them, the request still shows up in the app for the
   previous owner.

## Running it on your computer

```bash
npm install
npm run dev
```

Then open the address it prints. It uses the Supabase project in `src/config.js`.

## Tests

```bash
createdb home_butler_test   # once, with a local Postgres
npm test
```

The tests run `supabase/setup.sql` on `TEST_DATABASE_URL` (default
`postgres://postgres@localhost:5432/home_butler_test`) with a small stand-in for Supabase's sign-in, and wipe it
each run.
