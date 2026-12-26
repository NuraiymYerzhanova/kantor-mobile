import NetInfo from '@react-native-community/netinfo';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createCore } from './src/createCore';
import { AuthScreen } from './src/screens/AuthScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { RatesScreen } from './src/screens/RatesScreen';
import { WalletScreen } from './src/screens/WalletScreen';
import { colors, styles } from './src/ui/components';
import { CoreContext, useObservable } from './src/ui/hooks';
import { StatusBanner } from './src/ui/StatusBanner';

const TABS = { Rates: RatesScreen, Wallets: WalletScreen, History: HistoryScreen };
type Tab = keyof typeof TABS;

export default function App() {
  const core = useMemo(createCore, []);
  const user = useObservable(core.user);
  const [starting, setStarting] = useState(true);
  const [tab, setTab] = useState<Tab>('Rates');

  useEffect(() => {
    void core.open().finally(() => setStarting(false));
    const network = NetInfo.addEventListener((state) => core.monitor.phoneNetworkChanged(state.isConnected !== false));
    // Coming back to the app is a good moment to look again.
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') void core.monitor.check();
    });
    return () => { network(); foreground.remove(); };
  }, [core]);
  useEffect(() => { if (!user) setTab('Rates'); }, [user]);

  const Screen = TABS[tab];
  return (
    <CoreContext.Provider value={core}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.page }}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            {starting ? <ActivityIndicator color={colors.main} style={{ flex: 1 }} /> : !user ? (
              <ScrollView keyboardShouldPersistTaps="handled"><AuthScreen /></ScrollView>
            ) : (
              <>
                <View style={[styles.row, { backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.line }]}>
                  <Text numberOfLines={1} style={[styles.strong, { flex: 1 }]}>{user.displayName}</Text>
                  <Pressable accessibilityRole="button" hitSlop={12} onPress={() => void core.logout()}>
                    <Text style={{ color: colors.main, fontSize: 15, fontWeight: '600' }}>Sign out</Text>
                  </Pressable>
                </View>
                <StatusBanner />
                <ScrollView key={tab} style={{ flex: 1 }} keyboardShouldPersistTaps="handled"><Screen /></ScrollView>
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
    </CoreContext.Provider>
  );
}
