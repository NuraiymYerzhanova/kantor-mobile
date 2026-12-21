# KantorMobile: Mobile Currency Exchange System

Project for *Network Issues in Mobile Systems 2026-2027* (Project A) by Nuraiym Yerzhanova, group L2026_20.
Users sign up, add **simulated** money, see NBP exchange rates and, from M3, buy and sell currency.
The app is designed to stay correct when the mobile connection is slow, lost or restored.

**Status: M2, working client/server prototype.** Functions and known gaps: `docs/m2/M2_Prototype.md`.

| Part | Technology | Folder |
|---|---|---|
| Mobile app | React Native (Expo), TypeScript, SecureStore | `mobile/` |
| Web service | Node.js 22+, Express, TypeScript | `service/` |
| Database | PostgreSQL | `service/db/migrations/` |
| External data | NBP Web API, table C | - |

## Setup

You need **Node.js 22 or newer** (https://nodejs.org). Check with `node --version`.

### 1. Start the web service

    cd service
    npm install
    npm start

Open http://localhost:4000/api/v1/health. It should show `{"status":"ok"}`.
The terminal should also say `NBP rates checked.`

No database installation is needed: the service starts a built-in PostgreSQL (PGlite) and keeps
its data in `service/data`. To use a separate PostgreSQL server, copy `.env.example` to `.env` and
set `DATABASE_URL`. The tables are created automatically.

### 2. Start the app (in a second terminal)

    cd mobile
    npm install
    npx expo start

- **Phone:** install Expo Go and scan the QR code. The phone and the computer must be on the same
  Wi-Fi. If Windows asks, allow Node.js on private networks.
- **Browser:** press `w` in the terminal. This version is only for development.

If the phone shows "Cannot reach the service", open `http://<computer address>:4000/api/v1/health`
in the phone's browser. If that fails too, the firewall or the Wi-Fi network is blocking it.

## Tests

    cd service
    npm test                # 12 tests of the whole API
    npm run typecheck
    npm run design-check    # 10 checks of the database design from M1

    cd ../mobile
    npm run typecheck

The API tests use a small stand-in for NBP with invented rates, so they do not need the internet.

## Show a failure

- **Service not reachable:** stop the service with Ctrl+C, then press Refresh in the app.
- **NBP not available:** set `NBP_BASE_URL=http://localhost:9` in `service/.env` and restart the service.
  Current rates still come from the database. Past rates show a clear message.

The full network-failure demonstration is part of M3.

## Documents
- M1 design report and editable diagrams: `docs/m1/`
- M2 function list and known gaps: `docs/m2/`
- API contract: `docs/api/openapi.yaml`
- Risk list: `docs/risks.md`

## Assumptions
- All money is virtual. The app is not connected to any bank.
- Rates come from https://api.nbp.pl. PLN is the base currency.
- Secrets go in `service/.env`, which Git ignores.
- Plain HTTP is used only on the local network during development.
