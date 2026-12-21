import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ApiClient } from './src/api/ApiClient';
import { SessionManager } from './src/api/SessionManager';
import type { User } from './src/api/types';
import { AuthScreen } from './src/screens/AuthScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { RatesScreen } from './src/screens/RatesScreen';
import { WalletScreen } from './src/screens/WalletScreen';
import { colors, styles } from './src/ui/components';

const TABS = { Rates: RatesScreen, Wallets: WalletScreen, History: HistoryScreen };
type Tab = keyof typeof TABS;

export default function App() {
  const api = useMemo(() => new ApiClient(), []);
  const sessions = useMemo(() => new SessionManager(api), [api]);
  const [user, setUser] = useState<User | null>(null);
  const [starting, setStarting] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('Rates');

  useEffect(() => {
    api.onSessionEnded = () => {
      void sessions.forget();
      setUser(null);
      setNotice('Your session has ended. Please sign in again.');
    };
    void sessions.restore().then(setUser).finally(() => setStarting(false));
  }, [api, sessions]);

  async function signOut() {
    await sessions.logout();
    setNotice(null);
    setUser(null);
  }

  const Screen = TABS[tab];
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.page }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {starting ? <ActivityIndicator color={colors.main} style={{ flex: 1 }} /> : !user ? (
            <ScrollView keyboardShouldPersistTaps="handled">
              <AuthScreen sessions={sessions} notice={notice}
                onSignedIn={(next) => { setNotice(null); setTab('Rates'); setUser(next); }} />
            </ScrollView>
          ) : (
            <>
              <View style={[styles.row, { backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.line }]}>
                <Text numberOfLines={1} style={[styles.strong, { flex: 1 }]}>{user.displayName}</Text>
                <Pressable accessibilityRole="button" hitSlop={12} onPress={signOut}>
                  <Text style={{ color: colors.main, fontSize: 15, fontWeight: '600' }}>Sign out</Text>
                </Pressable>
              </View>
              <ScrollView key={tab} style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
                <Screen api={api} />
              </ScrollView>
              <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.line }}>
                {(Object.keys(TABS) as Tab[]).map((name) => (
                  <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: name === tab }} onPress={() => setTab(name)}
                    style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderTopWidth: 3, borderTopColor: name === tab ? colors.main : 'transparent' }}>
                    <Text style={{ fontSize: 15, fontWeight: name === tab ? '700' : '500', color: name === tab ? colors.main : colors.soft }}>{name}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
