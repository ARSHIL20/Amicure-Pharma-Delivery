# Amicure Pharma — Delivery Partner Portal

Hyperlocal medicine ordering and delivery platform — **Delivery Partner (Rider) Portal**.

## Requirements

- **Node.js**: `>= 22.13.0`
- **npm**: `>= 9.0.0`

## Installation

```bash
npm ci
```

## Development

```bash
npm run dev
```

- **Development port**: `5175` (`http://localhost:5175`)
- **API & WebSocket proxy**: `/api` and `/socket.io` -> `RIDER_API_TARGET` (default: `http://127.0.0.1:3000`)

## Production Build & Typecheck

```bash
npm run typecheck
npm run build
```

- **Build output directory**: `dist`

## Environment Variables

Copy `.env.example` to `.env` or set in your shell (Vite reads `process.env` in `vite.config.ts`):

- `RIDER_API_TARGET` — Backend rider API target (default: `http://127.0.0.1:3000`)
- `VITE_DEV_AUTH_MOCK` — Set to `on` only to enable the development-only auth mock middleware (default: `off`, real backend auth)

## Authentication & Backend

- Real backend authentication (`/api/v2/rider`) is enabled by default.
- Production builds never include mock authentication.

## Troubleshooting

- **Port 5175 in use**: `strictPort: true` is enabled; free port `5175` before starting `npm run dev`.
- **API connection refused**: Ensure the centralized Amicure backend is running on `RIDER_API_TARGET` (`http://127.0.0.1:3000`).
