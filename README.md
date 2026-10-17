# BloodLink

BloodLink is a React Native application for patient blood requests and hospital request and inventory management.

## Phase 1 status

The Expo Router and TypeScript foundation is in place with separate Patient and Hospital route groups, in-memory role-aware route guards, shared UI primitives, login layouts, and first-pass patient and hospital landing screens. Authentication is presentation-only in this phase; submitting sign-in forms explains that Supabase is not connected and does not authenticate or create a session. The portal preview actions are clearly labeled and exist only to explore the UI shell. A small config reader checks for public Supabase values, but no Supabase client or backend operation is configured yet.

The current Figma file did not contain the first two onboarding steps or the second blood-request form step. This phase uses a role chooser as an entry point and does not recreate or imply those missing designs. Patient registration and password recovery remain for later work.

## Start

```sh
npm install
npm start
```

Use `npm run typecheck` to run the TypeScript check.

## Android development build

This project is configured for an installable Android development APK through EAS Build. Expo Go does not load this SDK 58 project when the installed Expo Go client is SDK 57; install the project-specific development APK instead. From Windows CMD, after signing in to an Expo account:

```bat
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile development
```

The first build may ask to create or link an EAS project and configure Android signing credentials. Download the APK from the EAS build page and install it on the phone, or connect the phone with USB debugging and run `adb install -r "C:\path\to\BloodLink.apk"`. After installation, run `npm run start:dev-client` from this project with the phone and PC on the same network, then open the BloodLink development app on the phone. If local network discovery is blocked, run `npx expo start --dev-client --tunnel` instead.

## Configuration

Copy `.env.example` to `.env` when Supabase setup begins. Only the public project URL and anon key belong in the mobile app; never add a service-role key here. No Supabase client or backend operation is configured in Phase 1.

## Current limitations

- Sign-in, registration, verification, requests, inventory, maps, notifications, and AI extraction are not backed by services in Phase 1.
- Secondary tab routes are navigation placeholders until Phase 2.
- The Figma prototype did not provide verifiable navigation connections; routes in this project follow the approved logical flow and are implementation decisions.
