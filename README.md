# Slice Station

Pizza ordering app with Supabase Auth and Postgres for customer accounts, profiles, and orders. The cart is kept in the user's browser; account and order records are stored in Supabase.

## Set up Supabase

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql).
3. Copy the project URL and the project's **publishable key** (or legacy `anon` key) from **Project Settings → API** into `config.js`.
4. In **Authentication → URL Configuration**, set the site URL to your app's URL and add that URL to the redirect allow list. For local testing, use a local web server rather than opening `index.html` directly.
5. Register an account through the app. If email confirmation is enabled, confirm the email before logging in.

Only the Supabase URL and publishable/anon key belong in `config.js`; these values are intended to be public. **Never put a `service_role` or secret key in this frontend repository.** Row Level Security in the SQL schema limits customers to their own profile and orders.

To enable the Admin dashboard, find the account's UUID in **Authentication → Users**, then run this in the SQL Editor, replacing the example UUID:

```sql
insert into private.admin_users (user_id)
values ('00000000-0000-0000-0000-000000000000');
```

The admin registry is not readable or writable from the browser. Admins can read all profiles and orders; customers can only access their own records.

## Prototype limitations

Payments are simulated. Order prices are calculated by the browser, so this prototype is not suitable for real payment processing or trusted fulfillment without server-side price validation and a payment provider.
