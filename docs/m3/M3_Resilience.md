---
title: "KantorMobile: M3 network-resilient application"
---

Nuraiym Yerzhanova, student ID 47151, group L2026_20. Network Issues in Mobile Systems 2026/2027.

**Repository:** https://github.com/NuraiymYerzhanova/kantor-mobile, demonstrated revision: tag **m3**

The app now buys and sells currency and stays correct when the connection is slow, lost or restored. All 17 network scenarios passed. In every one, the server's own records were the proof where a change was involved.

## Design choices

| Topic | Choice | Reason |
|---|---|---|
| Timeout | 5 s for a read, 10 s for a change, 3 s for a connection check | A slow connection still works. Giving up early on a change would leave the user with an unknown result. |
| Retry of reads | 3 attempts at most, after 1 s and 2 s | A read changes nothing, so repeating it is safe. The saved copy stays visible during the wait. |
| Retry of changes | Never blindly. The app asks for the outcome after 1, 2 and 4 s. Only the answer 404 leads to a second sending, with the same ID. | A timeout does not show whether the server did the work. |
| Duplicate protection | The app creates one ID for each intention and saves it before sending. The service stores one outcome for each ID, in the same database transaction as the balances. | A repeated request finds the stored outcome and changes nothing. |
| Consistency | The service locks the account, checks the rules, and changes both wallets and the history together | Competing requests run one after another. The database also refuses a negative balance. |
| Saved copies | SQLite on the phone: rates, wallets, latest 50 transactions, viewed past rates. Each has its time and is marked as old after 15 minutes. | The user can read offline and can judge the age of the data. |
| Offline rule | Reading works. Funding, buying and selling are blocked, with the reason shown. | The rate may change before a queued trade is sent, so the user must confirm it online. |
| Synchronisation | 1. Settle the unconfirmed change. 2. Refresh wallets and history. 3. Refresh rates. | The balances are only final after the unknown change is settled. |
| Older replies | Every answer has the account version. A lower version never replaces a higher one. | A delayed answer cannot bring back an old balance. |

## Network test matrix

The tests run the real app logic, web service, database and SQLite. A small tool between the app and the service (`service/tools/BadNetwork.ts`) loses or delays messages on purpose. NBP is replaced by a stand-in with invented rates. The waiting times are divided by 10 during the test and shown here as real times, so they differ slightly from run to run.

| ID | Scenario | Expected result | Observed result | Evidence | Defect | Passed |
|---|---|---|---|---|---|---|
| S1 | No connection before a change | The change is blocked and nothing is sent | Blocked with the reason OFFLINE. 0 requests sent. Server balance still 1000.00 PLN | No change reached the network. Server database checked | - | Yes |
| S2 | App opened offline | Saved data with its date appears within 3 s | Signed in, 1000.00 PLN shown with its date after 1 ms, without the network | No change reached the network. App state checked | - | Yes |
| S3 | Reply lost after the server saved the change | Shown as unconfirmed, then the stored outcome. One transaction | Unconfirmed first, COMPLETED after 11.1 s. The trade was sent once. Server: 568.80 PLN, 100.00 EUR, 1 trade | Network log: POST /trades -> 201, but the REPLY WAS LOST; GET /wallets -> 200; GET /operations/ID -> 200. Server database checked | D2 | Yes |
| S4 | Connection lost before the server received the change | Outcome check says 404, the same ID is sent again. One transaction | Request lost, 404 received, same ID sent again, 201. Server: 1 trade | Network log: POST /trades LOST before the service; GET /operations/ID -> 404; POST /trades -> 201. Server database checked | - | Yes |
| S5 | Read timeout | At most 3 attempts. The saved copy stays on the screen | 3 attempts, gave up after 18.1 s. The copy with 1000.00 PLN stayed | No change reached the network. App state checked | - | Yes |
| S6 | Slow reply (3 s read, 8 s change) | The result arrives. No timeout and no repeated request | Read finished after 3.1 s, change after 8.2 s. Each was sent once | Network log: GET /wallets -> 200 (slow); POST /trades -> 201 (slow). Server database checked | - | Yes |
| S7 | First read fails, second succeeds | New data without an error message | First answer 503, second attempt 200. No error reached the user | Network log: GET /wallets answered with 503; GET /wallets -> 200. App state checked | - | Yes |
| S8 | Same change sent 10 times with one ID | One transaction. One 201 and nine 200 answers | 1 × 201 and 9 × 200. Server: 568.80 PLN, 100.00 EUR, 1 trade | Network log: POST /trades -> 201; POST /trades -> 200. Server database checked | - | Yes |
| S9 | Same ID with different content | Refused with 422. Nothing changes | 422 OPERATION_ID_REUSED. Server: still 1 trade | Network log: POST /trades -> 201; POST /trades -> 422. Server database checked | - | Yes |
| S10 | Two devices spend the same balance at the same time | One success, one rejection. The balance is not negative | One COMPLETED, one INSUFFICIENT_FUNDS. Server: 68.80 PLN, 100.00 EUR | Network log: GET /wallets -> 200; POST /trades -> 201; POST /trades -> 409. Server database checked | - | Yes |
| S11 | Connection returns | Phone and server show the same data within 10 s | The app noticed by itself. New balance after 4.2 s, synchronisation finished after 4.3 s | Network log: GET /wallets -> 200. App state checked | D5 | Yes |
| S12 | App closed while a change is unconfirmed | The saved ID leads to the final outcome after the restart | After the restart: UNCONFIRMED, then COMPLETED. Not sent again. Server: 1 trade | Network log: POST /trades -> 201, but the REPLY WAS LOST; GET /operations/ID -> 200. Server database checked | - | Yes |
| S13 | Older reply arrives after a newer one | The newer balance stays | Old answer (version 1) ignored, version 2 kept: 568.80 PLN | Network log: GET /wallets -> 200; POST /trades -> 201. App state checked | - | Yes |
| S14 | NBP unavailable | Stored rates stay readable. Trading stops after 24 hours without a check | Rates of 2026-01-08 still shown. After 25 hours the trade was refused. Server: 0 trades | Network log: POST /trades -> 503. Server database checked | D4, D6 | Yes |
| S15 | Rate changes before the user confirms | Rejected with RATE_CHANGED. The user must confirm the new rate | RATE_CHANGED, balance unchanged. After a new confirmation: bought at 4.4000 | Network log: POST /trades -> 409; GET /wallets -> 200; POST /trades -> 201. Server database checked | - | Yes |
| S16 | Long outage while a change is unconfirmed | Stays unconfirmed, new changes are blocked, settled after reconnection | Unconfirmed during the outage, second change blocked. After reconnection: COMPLETED, 1 trade | Network log: POST /trades -> 201, but the REPLY WAS LOST; GET /operations/ID blocked; GET /operations/ID -> 200; GET /wallets -> 200. Server database checked | D3 | Yes |
| S17 | Sign-out with an unconfirmed change | Saved data is deleted. The outcome is found at the next sign-in | No saved data after sign-out. After sign-in: COMPLETED, 1 trade | Network log: POST /trades -> 201, but the REPLY WAS LOST; GET /operations/ID -> 200; GET /wallets -> 200. Server database checked | - | Yes |

S1 to S15 are the scenarios from the M1 report. S16 and S17 were added in M3. **Evidence** lists the messages that the BadNetwork tool recorded and says whether the server's own database was checked. **Defect** refers to the table of defects below.

**Repeat the tests:** run `npm install` in `service` and in `mobile`, then `npm run network-test` in `mobile`. The results are written to `docs/m3/network-test-results.md`.

## Other tests

| Test | Command | Result |
|---|---|---|
| Web service | `npm test` in `service` | 21 of 21 passed |
| Response time (N1) | `npm run load-check` in `service` | 20 users, 1200 requests: 95% within 61 ms. The limit is 500 ms. |
| Complete app in the browser | Scripted run through `npm run demo` | 14 of 14 steps passed: buy, sell, too low balance, lost reply, lost request, slow, offline, reopened offline, reconnection, history, sign-out |

## Defects found and corrected

| ID | Defect | Found in | Correction |
|---|---|---|---|
| D1 | The service allowed HTTP caching, so a phone could have shown old data as new | Browser run | Answers now carry "no-store". A test checks it. |
| D2 | After a lost reply, the "Unconfirmed" message disappeared too quickly to read | S3, browser run | The first outcome check waits 1 s |
| D3 | If the connection returned just as the last outcome check failed, the change could stay unconfirmed | S16, code review | Synchronisation checks once more when the connection is back |
| D4 | NBP and the app had the same 5 s limit, so the app could time out before the service explained the problem | Code review | The service waits 4 s for NBP |
| D5 | The app showed that synchronisation was running, but not how it ended (Lab 12) | Requirements review | A message shows the time of a finished synchronisation, or offers "Try again" when it failed |
| D6 | With rates older than 24 hours, the Buy button stayed active and only the service refused the trade | Requirements review | The button is disabled and the reason is shown |

## Live demonstration

Start the service with `npm run demo` instead of `npm start`, and the app as usual. Type a number in the service window:

1. **3, offline:** open Wallets and press Refresh. The saved copy stays, and "Add simulated money" is blocked. Type 1, and the app reconnects by itself.
2. **5, lose-reply:** buy 10 EUR. The service window shows that the reply was lost. The app shows "Unconfirmed", then the confirmed result. History has one purchase.
3. **4, lose-request:** buy 20 EUR. The app sends the same ID again. History has one purchase.
4. **2, slow:** buy 1 EUR. The app waits about 8 s and shows one result.

## Known limitations

- HTTPS is not set up. The app uses HTTP on the local network only.
- The browser version of the app uses browser storage instead of SQLite. It is for development only.
- The service has to run on one computer. The limit of 10 wrong passwords is kept in memory and starts again after a restart.
- An unconfirmed change is checked while the app is open. The app does not work in the background.

## Changes since M1 and M2

- The first outcome check waits 1 s instead of starting at once (D2).
- The service waits 4 s for NBP instead of 5 s (D4).
- The class `AppCore` was added. It connects the parts, so the tests can run the app without a phone.
- The abstract class `DataScreen` from the M1 class diagram became a shared React hook, `useSnapshot`. It has the same role: show the saved copy, then refresh it.
- `MoneyCalculator` and `AuthGuard` are modules of functions, not classes.
- The outcome check, which was missing in M2, now works as designed.
