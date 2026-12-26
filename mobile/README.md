# Mobile app

React Native (Expo SDK 58) and TypeScript. Setup is in the main README.

| Folder | Content |
|---|---|
| `src/core/` | The app logic without screens: `ApiClient`, `RetryPolicy`, `ConnectionMonitor`, `DataRepository`, `OperationManager`, `SyncManager`, `LocalStore`, `SessionManager`, `AppCore` |
| `src/storage/` | SQLite and SecureStore on the phone, browser storage for development |
| `src/screens/` | Sign-in, rates, past rates, buying and selling, wallets, history |
| `src/ui/` | Status banner, buttons, messages, formats |
| `test/` | The network-failure scenarios |

If the phone cannot find the service, start Expo with the address of your computer:
`EXPO_PUBLIC_API_URL=http://192.168.1.20:4000/api/v1`
