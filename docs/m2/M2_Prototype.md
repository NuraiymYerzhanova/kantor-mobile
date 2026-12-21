---
title: "KantorMobile: M2 working client/server prototype"
---

Nuraiym Yerzhanova, student ID 47151, group L2026_20. Network Issues in Mobile Systems 2026/2027.

**Repository:** https://github.com/NuraiymYerzhanova/kantor-mobile, demonstrated revision: tag **m2**

The mobile app, web service and database work together. A user can register, sign in, add simulated money, and see wallets, history, and current and past NBP rates.

## Setup notes

Node.js 22 or newer is required. No database installation is needed.

1. In the `service` folder, run `npm install` and then `npm start`.
2. Open http://localhost:4000/api/v1/health to check that the service runs.
3. In the `mobile` folder, run `npm install` and then `npx expo start`.
4. Scan the QR code with Expo Go. The phone and the computer must be on the same Wi-Fi.

The README has more detail, including a separate PostgreSQL server and help with connection problems.

## Implemented functions

| ID | Function | How it works in M2 |
|---|---|---|
| F1 | Registration | Creates the account and an empty PLN wallet. Passwords are stored as Argon2id hashes. |
| F2 | Login | Returns a session for 7 days. The app keeps it in SecureStore. |
| F3 | Logout | Ends the session in the service and removes it from the phone. |
| F4 | Simulated funding | Adds 1.00 to 10,000.00 PLN. This is the database-backed change. |
| F5 | Current rates | Bid and ask rates of 12 currencies from NBP table C, with the NBP date. |
| F6 | Past rates | Rates of one currency for the last 7, 30 or 93 days. |
| F9 | Wallet balances | An authenticated read, with the time of the data. |
| F10 | Transaction history | Newest first, loaded in pages. |
| F14 | Duplicate protection | Works for funding: the same operation ID has one effect. |
| F19 | NBP failure | Stored current rates stay readable. Past rates show a clear message. |

**Access control.** Every route except registration, login and the health check needs a valid session. The user ID always comes from the session, so a user cannot ask for another user's data.

**External data.** Only the class NbpClient talks to NBP. The service checks the current table at the start and every 30 minutes, and stores it. If NBP does not answer within 5 seconds, the failure is recorded and the stored rates stay in use.

## Tests

| Test | What it covers | Result |
|---|---|---|
| API tests (`npm test`) | Registration, login, rejected access, funding, ten identical requests at once, history, rates, NBP failure | 12 of 12 passed |
| Database design check | The rule for changes from M1 | 10 of 10 passed |
| App, service and database together | 17 steps in the browser version of the app, including a lost reply, a stopped service and a slow answer | 17 of 17 passed |

The tests use a stand-in for NBP, so the result does not depend on the internet or on the day.

## Known gaps

| Gap | Planned |
|---|---|
| Buying and selling (F7, F8) | M3, Week 9 |
| Automatic retry of reads (F13). The user presses "Try again" now. | M3, Week 10 |
| Recovery of an unconfirmed change after the app is closed (F15). Now it works only while the screen stays open. | M3, Weeks 10 to 12 |
| Saved copies and offline mode (F11, F16, F17) | M3, Week 11 |
| Synchronisation after reconnection (F18) | M3, Week 12 |
| Limit on repeated login attempts | M3 |
| HTTPS. The prototype uses HTTP on the local network only. | Before any public use |

## Changes since M1

- The service can use a built-in PostgreSQL (PGlite), so it starts without a database installation. The SQL schema has not changed.
- After a timeout, the app sends the same request again with the same operation ID instead of asking for the outcome first. This is safe, because the service accepts each ID once. The outcome check from the design comes with M3.
