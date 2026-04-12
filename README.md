# Typetition
Real-time, browser-based typing competitions with private rooms, spectator view, and live race results.

- Live demo: https://typetition.vercel.app/
- Tech: Next.js 16 (App Router), React 19, Firebase Auth/Firestore, Tailwind CSS v4

## Features
- Create or join private rooms with short codes or shared links
- Google sign-in or guest access with custom display names
- Lobby management (kick/demote, spectators) and automatic room expiry
- Live countdowns, real-time typing races, and race results
- Clipboard-friendly room link sharing

## Architecture at a glance
- **Frontend**: Next.js App Router with client components for auth/rooms, tailwind v4 for styling
- **Backend**: Firebase Auth + Firestore for room state, members, spectators, and race data
- **Config**: `next.config.ts` enables React compiler and dev host overrides

## Getting started
Prerequisites: Node 20+ and npm.

1) Install dependencies
```bash
npm install
```

2) Configure environment
Create `.env.local` with your Firebase project values:
```
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
# Optional if using a named Firestore database
NEXT_PUBLIC_FIREBASE_DATABASE_ID=
# Optional: comma-separated extra dev origins for HMR
NEXT_DEV_ALLOWED_ORIGINS=
```

3) Run the dev server
```bash
npm run dev
```
App runs at http://localhost:3000.

## Testing and quality
- Lint: `npm run lint`
- Unit tests (Jest): `npm test`
- Combined check: `npm run check`

## Deployment
Deploy on Vercel (recommended). Set the same environment variables in your Vercel project, then:
```bash
npm run build
npm start
```

## Scripts
- `npm run dev` - start Next.js in development
- `npm run build` - production build
- `npm run start` - run the built app
- `npm run lint` - ESLint
- `npm test` - Jest suite
- `npm run check` - lint then tests
