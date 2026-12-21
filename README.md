# KantorMobile: Mobile Currency Exchange System

Project for *Network Issues in Mobile Systems 2026-2027* (Project A) by Nuraiym Yerzhanova, group L2026_20.
Users sign up, add **simulated** money, see NBP exchange rates, and buy and sell currency.
The app is designed to stay correct when the mobile connection is slow, lost or restored.

**Status: M1, analysis and design.** The web service and mobile app are not built yet.

| Part | Technology | Folder |
|---|---|---|
| Mobile app | React Native (Expo), TypeScript, SQLite, SecureStore | `mobile/` |
| Web service | Node.js 22+, Express, TypeScript | `service/` |
| Database | PostgreSQL 16+ | `service/db/migrations/` |
| External data | NBP Web API, table C | - |

## M1 documents
- Design report: `docs/m1/`
- Editable diagrams: `docs/m1/diagrams/*.drawio` (open at https://app.diagrams.net)
- API contract: `docs/api/openapi.yaml`
- Risk list: `docs/risks.md`

## Check the database design
Needs Node.js 22 or newer. No database installation is needed.

    cd service
    npm install
    npm run design-check

This loads the real schema into an embedded PostgreSQL and runs 10 checks, including a
repeated request, a crash before commit and a rejected overspend.

## Journeys
Normal: (1) sign in, add funds, buy EUR, see it in the history. (2) View current and past rates.
Interrupted: (1) the connection drops after "Buy" is sent (scenarios S3 and S4 in the report).
(2) The app is opened offline to see saved wallets (scenario S2).

## Assumptions
- All money is virtual. The app is not connected to any bank.
- Rates come from https://api.nbp.pl. Test rates in the design check are invented.
- Secrets go in `service/.env`, which Git ignores.

## Setup and network-failure demonstration
Added with the working prototype (M2) and the network tests (M3).
