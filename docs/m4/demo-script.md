# KantorMobile – Live Demonstration Script

Time: about 8 minutes. Two windows are visible: the phone (or the browser version) and the service window.

## Before the demonstration

1. In `service`: `npm install`, then `npm run demo`. Wait for "NBP rates checked."
   The service runs on port 4001 behind BadNetwork on port 4000.
   Typing a number in this window changes the network:
   `1` normal · `2` slow · `3` offline · `4` lose request · `5` lose reply · `6` reject · `r` show the database records.
2. In `mobile`: `npm install`, then `npx expo start`. Open the app in Expo Go
   (same Wi-Fi), or press `w` for the browser version.
3. Have a fresh email ready, for example `demo1@example.test`.

## Steps

| # | Do this | Say this | You should see |
|---|---------|----------|----------------|
| 1 | Register, Wallets → Add simulated money 1000 → Rates → EUR → Buy 100 → History | "The normal path: phone, service, database." | Green confirmations; History shows the funding and the purchase |
| 2 | Type `3`. Open Wallets, tap Refresh. Try Add simulated money. | "Offline, I can still read the saved copy with its time. Changes are blocked." | Dark Offline banner, saved balances, blocked button with the reason |
| 3 | Close the app and open it again (still `3`) | "The data is stored on the phone." | Same balances with the same time |
| 4 | Type `1`. Wait a few seconds. | "The app notices the connection and synchronises by itself." | "Synchronised at HH:MM" |
| 5 | Type `5`. Buy 10 EUR. | "The service saves the purchase but the reply is lost. The phone does not know the result." | Yellow "Unconfirmed", then the confirmed result. The service window shows REPLY WAS LOST and GET /operations/… |
| 6 | Type `4`. Buy 20 EUR. | "Now the request itself is lost. The outcome check gets 404, so the app sends it again with the same operation ID." | One confirmed purchase. The service window shows REQUEST LOST, 404, then 201 |
| 7 | Type `2`. Buy 1 EUR. | "A slow connection still gives one result, because a change waits up to 10 s." | "Waiting for the service", then one result after about 8 s |
| 8 | Type `1`. Open History. Then type `r` in the service window. | "Each purchase appears exactly once. Here is the server's own record in the database." | 10, 20 and 1 EUR once each, in History and in the database table. "Operation IDs with more than one transaction: 0" |

## If something goes wrong

- Phone cannot connect: check that the phone and the computer use the same Wi-Fi, then open `http://<computer address>:4000/api/v1/health` in the phone's browser. The app uses the computer that runs Expo; `EXPO_PUBLIC_API_URL` can set another address.
- No rates at start: the computer has no internet connection to NBP. Connect it and restart `npm run demo`.
- Backup without any network: run `npm run network-test` in `mobile`. It shows all 17 scenarios with a stand-in for NBP.
