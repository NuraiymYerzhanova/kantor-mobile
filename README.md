# KantorMobile: Mobile Currency Exchange System

Project for *Network Issues in Mobile Systems 2026-2027* (Project A) by Nuraiym Yerzhanova, group L2026_20.
Users sign up, add **simulated** money, see NBP exchange rates, and buy and sell currency.
The app stays correct when the mobile connection is slow, lost or restored.

**Status: M4, final system.** Final report, user manual and demonstration script: `docs/m4/`.

| Part | Technology | Folder |
|---|---|---|
| Mobile app | React Native (Expo), TypeScript, SQLite, SecureStore | `mobile/` |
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
    npm test                  # 21 tests of the whole API
    npm run load-check        # response time with 20 users
    npm run design-check      # 10 checks of the database design from M1

    cd ../mobile              # needs npm install in both folders
    npm run network-test      # 17 network scenarios, writes docs/m3/network-test-results.md

`npm run typecheck` works in both folders. All tests use a stand-in for NBP with invented rates,
so they do not need the internet.

## Network-failure demonstration

Stop the service and start it with a connection that you can damage:

    cd service
    npm run demo

The app needs no change. Type a number in this window and press Enter:

| Number | Effect | What to show in the app |
|---|---|---|
| 1 | Normal | - |
| 2 | Slow: 3 s for a read, 8 s for a change | One result after a wait |
| 3 | Offline until you type another number | Saved data stays, changes are blocked, reconnects by itself |
| 4 | The next change is lost before the service | Unconfirmed, then sent again with the same ID |
| 5 | The next change is done, but its reply is lost | Unconfirmed, then confirmed. Not done twice |
| 6 | The next read gets an error | Repeated by itself |
| r | Shows the latest 10 changes straight from the database, and how many operation IDs have more than one transaction (should be 0) | The server's own record of each result |

The window lists every message, including the lost ones. On a phone, airplane mode shows the same
offline behaviour.

**NBP not available:** set `NBP_BASE_URL=http://localhost:9` in `service/.env` and restart.

## Documents
- M1 design report and editable diagrams: `docs/m1/`
- M2 function list and known gaps: `docs/m2/`
- M3 design choices and test matrix: `docs/m3/`
- M4 final report, user manual, demonstration script, as-built diagrams and screenshots: `docs/m4/`
- API contract: `docs/api/openapi.yaml`
- Risk list: `docs/risks.md`

## Assumptions
- All money is virtual. The app is not connected to any bank.
- Rates come from https://api.nbp.pl. PLN is the base currency.
- Secrets go in `service/.env`, which Git ignores.
- Plain HTTP is used only on the local network during development.
