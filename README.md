# Amicure Pharma — Delivery Partner Portal

The **Amicure Pharma Delivery Partner Portal** is a mobile-first Progressive Web App (PWA) for verified hyperlocal pharmacy delivery partners (`rider` role). It shares the Amicure Pharma design system (Light & Dark modes) and integrates with the shared Amicure Pharma backend.

## Features

- **Onboarding & Authentication:** Mobile OTP sign-in, rotating session management, and KYC document submission (`pending`, `approved`, `suspended` states).
- **Availability & Dispatch:** Online/offline duty toggle, 45-second delivery offer acceptance/rejection, and atomic assignment locking.
- **Verified Fulfilment & Custody:** Ordered pharmacy pickup verification, 6-digit customer handover OTP, server-verified prescription readiness gates (`READY_FOR_PICKUP`, `ON_HOLD`), and immutable COD cash ledger tracking.
- **Delegated Community & Lab Logistics (V4):** Feature-flagged support (`FLAG_V4_COMMUNITY_TASKS`, disabled by default) for sealed NGO pickups and qualified lab courier transport with strict data minimization.
- **PWA & Theme Support:** Installable manifest, offline-safe service worker (excluding API/socket routes), and 3-way Light / Dark / System appearance switcher.

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Zustand, React Router, Lucide Icons
- **Backend Integration:** Shared Express.js / TypeScript API (`/api/v2/rider`)

## Local Development

```bash
npm install
npm run dev
```

The development server runs at `http://localhost:5175` and proxies `/api` and `/socket.io` requests to the shared backend.

## Build & Typecheck

```bash
npm run typecheck
npm run build
```
