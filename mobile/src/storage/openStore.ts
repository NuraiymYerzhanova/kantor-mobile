import { openDatabaseAsync } from 'expo-sqlite';
import { LocalStore } from '../core/LocalStore';

export const openStore = () => new LocalStore(openDatabaseAsync('kantor.db'));
