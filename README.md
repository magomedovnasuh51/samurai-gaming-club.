# SAMURAI GAMING CLUB — mobile app foundation v0.2

Cross-platform iOS / Android app built with Expo + React Native. This is an in-progress development build, not a production release.

## Included in v0.2
- Black / gold booking interface.
- 37-PC inventory: STANDARD 01–12, VIP 01–16, BOOTCAMP 01–05, DUO 01-A/B and 02-A/B.
- Phone OTP sign-in using Supabase Auth.
- Persistent login session.
- Customer booking list and “Я на месте!” action.
- Admin-only booking list and manual confirmation action (role is assigned in Supabase).
- Supabase schema with role-based access, active-booking collision protection, 15-minute confirmation hold, and PC status synchronization.

## Still required before launch
- Connect a real Supabase project and configure an SMS provider.
- Schedule `expire_confirmed_bookings()` every minute.
- Configure push notifications to the admin's Android device.
- Finish admin workflows (cancel, complete, maintenance mode, customer lookup, reports).
- Add food catalogue and ordering using the final approved menu/prices.
- Decide reservation start/duration rules if timed slots are needed.
- Add privacy policy, terms, support contacts, store screenshots and store listing text.
- Test on real iPhone and Android devices, then build signed store binaries.

## Setup
1. Install Node.js LTS.
2. In this folder run `npm install`.
3. Create a Supabase project.
4. Run `supabase-schema.sql` in the Supabase SQL Editor.
5. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
6. Configure Phone Auth and a supported SMS provider in Supabase.
7. Run `npx expo start` and scan the QR code with Expo Go for a development preview.

Never put the Supabase service-role key in the mobile app. Admin access is determined by the `profiles.role` field and checked server-side by RPC functions.
