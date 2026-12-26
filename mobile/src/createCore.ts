import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { AppCore } from './core/AppCore';
import { openStore } from './storage/openStore';
import { tokenStore } from './storage/tokenStore';

/** In development the service runs on the same computer as Expo, so its address is known. */
function serviceAddress(): string {
  const chosen = process.env.EXPO_PUBLIC_API_URL;
  if (chosen) return chosen;
  const computer = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${computer}:4000/api/v1`;
}

/** Connects the app logic to the real phone: its storage, its random numbers and its network address. */
export const createCore = () =>
  new AppCore({ baseUrl: serviceAddress(), store: openStore(), tokens: tokenStore, newId: randomUUID });
