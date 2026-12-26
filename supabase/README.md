# Supabase — Tax CRM

## 1. Database

Open the Supabase Dashboard → **SQL Editor** → New query, paste the full
contents of [`schema.sql`](./schema.sql) and run it. This creates:

- `profiles`, `tax_forms`, `documents`, `leads` tables
- Row Level Security policies (owner + staff access; anonymous lead inserts)
- a trigger that auto-creates a profile when a user signs up
- the private `tax-documents` storage bucket and its policies

## 2. Auth settings (for local dev)

Dashboard → **Authentication → Providers → Email**: for fast local testing you
may disable *"Confirm email"* so sign-up logs you straight in. Re-enable it for
production.

## 3. Make yourself a preparer

After signing up once through the app, run in the SQL editor:

```sql
update public.profiles set role = 'preparer' where email = 'you@example.com';
```

Roles: `client` (default), `preparer`, `admin`.

## 4. Email Edge Function (optional but required for emailing PDFs)

The app calls a function named `send-tax-email`. Until it is deployed, the app
still downloads the PDF and saves the record — it just skips the email.

```bash
# one-time
supabase login
supabase link --project-ref ncjicryfnutglupcgpqt

# secrets (Resend account → API key, and a verified sender domain)
# BRAND_NAME is the only brand text baked into the function — set it per
# deployment/location (see src/environments for the frontend equivalent).
supabase secrets set RESEND_API_KEY=re_xxxxx
supabase secrets set MAIL_FROM="Your Business Name <noreply@yourdomain.com>"
supabase secrets set BRAND_NAME="Your Business Name"

# deploy
supabase functions deploy send-tax-email --no-verify-jwt
```

## 5. Payment notices (`send-billing-notice`)

Sends the notices from **CRM → Cobros** (`/preparer/billing`) and from each
client's file (`/preparer/clients/:id`). Run
[`migration-billing.sql`](./migration-billing.sql) first, then deploy it:

```bash
supabase functions deploy send-billing-notice --project-ref ncjicryfnutglupcgpqt
```

That alone gives you **test mode**: while `RESEND_API_KEY` is missing or is not
an `re_...` key, notices go out through FormSubmit — the same service the public
forms use — to the staff member who sends them, never to the client. The first
time, FormSubmit emails that person an *Activate Form* link.

To send to clients for real, set the Resend secrets:

```bash
supabase secrets set RESEND_API_KEY=re_xxxxx --project-ref ncjicryfnutglupcgpqt
supabase secrets set MAIL_FROM="Your Business Name <notices@yourdomain.com>" --project-ref ncjicryfnutglupcgpqt
```

- Do **not** add `--no-verify-jwt`: only signed-in staff may call it.
- `MAIL_FROM` must use a domain verified in Resend. Without it the function
  falls back to `onboarding@resend.dev`, which only delivers to the email
  address that owns the Resend account.
- Sending to several clients calls the function once per client, one after the
  other. Resend's free plan allows 100 emails per day: past that the rest fail
  with the reason, and the CRM can retry only those the next day.
- Without the CLI: Dashboard → Edge Functions → **Deploy a new function** →
  **Via Editor**, name it `send-billing-notice`, paste
  [`functions/send-billing-notice/index.ts`](./functions/send-billing-notice/index.ts)
  and add the two secrets under Edge Functions → Secrets.
- Text messages are built but off. The option turns on by itself in the CRM once
  `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` are set. The number
  has to be registered for A2P 10DLC first, or US carriers block the messages.

## 6. Security reminder

`profiles`, `tax_forms` and `leads` hold SSN and US bank details. RLS limits who
can read them, but for production add column encryption (Supabase Vault /
pgsodium) and review IRS Pub. 4557 / FTC Safeguards Rule obligations. Also
consider **not** collecting SSN/bank on the public (anonymous) landing form.
