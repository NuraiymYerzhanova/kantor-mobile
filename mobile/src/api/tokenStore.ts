import * as SecureStore from 'expo-secure-store';

// iOS and Android: encrypted storage of the phone.
const KEY = 'kantor.session';
export const tokenStore = {
  read: () => SecureStore.getItemAsync(KEY),
  save: (value: string) => SecureStore.setItemAsync(KEY, value),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
