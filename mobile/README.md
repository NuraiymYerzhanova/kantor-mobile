# Mobile app

React Native (Expo SDK 58) and TypeScript. Setup is in the main README.

| Folder | Content |
|---|---|
| `App.tsx` | Start of the app, tabs, signed-in state |
| `src/api/` | `ApiClient` (all network calls, timeouts), `SessionManager`, `useData` (loading, data, error) |
| `src/screens/` | Sign-in, rates, past rates, wallets, adding money, history |
| `src/ui/` | Shared buttons, fields, messages, number and date format |

If the phone cannot find the service, start Expo with the address of your computer:
`EXPO_PUBLIC_API_URL=http://192.168.1.20:4000/api/v1`
