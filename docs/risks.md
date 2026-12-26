# Initial risk list

| ID | Risk | Effect | Response in the design |
|---|---|---|---|
| R1 | The reply to a change is lost | The user does not know if the trade happened and may repeat it | Stable operation ID, stored outcome, outcome check (S3, S4, S8) |
| R2 | Saved data is old | The user trusts an old rate or balance | Every saved copy shows its date; changes need the server (S2, S5) |
| R3 | The rate changes before the user confirms | The user trades at an unexpected rate | The request names the rate; an old rate is rejected (S15) |
| R4 | Two devices trade at the same time | The same money is spent twice | Account lock and a database rule against negative balances (S10) |
| R5 | The NBP API is unavailable | No new rates | Last stored rates with their date; no trading after 24 hours without a successful check (S14) |
| R6 | An older reply arrives after a newer one | The screen returns to an old balance | Account version; older snapshots are ignored (S13) |
| R7 | The phone is lost or shared | Another person reads account data | Token in SecureStore, saved data deleted at logout, sessions expire |
| R8 | The work falls behind schedule | M2 or M3 is incomplete | One read and one write path first, then the other functions |

## User journeys

| ID | Journey | Connection |
|---|---|---|
| J1 | Register, add simulated money, buy EUR, open History | Normal |
| J2 | Sign in, look at past USD rates, sell USD, check Wallets | Normal |
| J3 | Buy EUR; the reply is lost after the server saved the purchase. The app shows "Unconfirmed", asks for the outcome and shows the one purchase | Interrupted (S3) |
| J4 | Open Wallets, then lose the connection. The app shows the saved copy with its time and blocks adding money; after reconnecting it synchronises | Interrupted (S1, S2, S11) |
