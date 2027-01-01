# SAMURAI GAMING CLUB

Cross-platform iOS and Android app built with Expo + React Native. Current stage: development foundation, not a production release.

## Current functionality
- Black and gold interface.
- 37 PCs: STANDARD 01–12, VIP 01–16, BOOTCAMP 01–05, DUO 01-A/B and DUO 02-A/B.
- Phone number sign-in with one-time SMS code through Supabase Auth.
- Customer PC selection and free booking request.
- Manual admin confirmation.
- 15-minute arrival window after confirmation.
- Customer “Я НА МЕСТЕ!” action.
- Admin booking list, including pending, confirmed, and arrived requests.
- Admin cancellation and completion controls for bookings, plus PC maintenance mode.
- Food menu, shopping cart, order submission, order history, and admin order status workflow.
- In-app admin alerts for new booking requests, customer arrival, and food orders while the admin panel is open.
- Supabase row-level security and protection against duplicate active bookings.

Food ordering is now included. The initial menu and prices are seeded by `supabase-food-orders.sql` in rubles; update the seed values in that migration before applying it if the club changes its price list.

## Connected Supabase project status

The connected Supabase project `Samurai` has the base schema plus the food-order, admin-tools, push-token, cron, and security-grants migrations applied. The app config contains only the public Supabase URL and publishable client key; no service-role key is stored in the repository. The database contains all 37 PCs and 13 menu items. The `samurai-expire-confirmed-bookings` cron job is active every minute. The `notify-admins` Edge Function is deployed and active with JWT verification enabled. Push delivery still requires an admin account, an Android device token, and a real-device test.

## Required configuration
1. Install Node.js LTS on a computer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` to the Supabase project URL and publishable key.
5. Run `supabase-schema.sql` in the Supabase SQL Editor (only if the base schema has not already been applied).
6. For a fresh project only, apply `supabase-food-orders.sql` to create the menu and food-order tables and functions.
7. For a fresh project only, apply `supabase-admin-tools.sql` to enable booking cancellation, completion, and PC maintenance controls.
8. For a fresh project only, apply `supabase-push-notifications.sql` to allow trusted admin devices to register Expo push tokens.
9. For a fresh project only, apply `supabase-cron.sql` to expire unclaimed confirmations every minute.
10. Apply `supabase-security-grants.sql` to restrict security-definer functions to intended callers.
11. Deploy `supabase/functions/notify-admins/index.ts` as the Supabase Edge Function `notify-admins`.
11. Set `EXPO_PUBLIC_EAS_PROJECT_ID` after creating/linking the Expo EAS project; build a preview app and grant notification permission on the admin Android device.
12. Enable Phone Auth and configure a working SMS provider in Supabase.
13. Run `npx expo start` and open the project with Expo Go for a development preview.

Never place a Supabase service-role or secret key in this app or in any `EXPO_PUBLIC_*` variable.

## Admin setup
After the intended admin user has signed in once, assign the admin role in the Supabase SQL Editor:

```sql
update public.profiles
set role = 'admin'
where phone = '+7XXXXXXXXXX';
```

Only assign this role to trusted staff.

## Build profiles
The repository includes `eas.json` with development, preview, and production profiles. EAS builds still require an Expo account and the appropriate Apple / Google developer setup.

## Still required before public launch
- Verify SMS delivery and authentication on real devices.
- Supabase migrations and the expiry cron job are already applied to the connected `Samurai` project; repeat only when setting up a separate project.
- Configure the EAS project ID, register an admin Android push token, and test push delivery on a physical Android device.
- Add customer lookup and reports.
- Add privacy policy, terms, support contacts, store listing text, and store screenshots.
- Test booking collisions, expiry, permissions, and both mobile platforms.
- Produce signed production builds and complete App Store / Google Play review.

## Important
The project has not yet been built or tested on physical iOS and Android devices. Do not treat the current repository as a production-ready release.
