import { useState } from 'react';
import { Text, View } from 'react-native';
import { PATHS } from '../core/DataRepository';
import type { Wallets } from '../core/types';
import { Age, Button, LoadState, styles } from '../ui/components';
import { money } from '../ui/format';
import { useSnapshot } from '../ui/hooks';
import { ChangeScreen } from './ChangeScreen';

export function WalletScreen() {
  const [adding, setAdding] = useState(false);
  const { snapshot, loading, error, reload } = useSnapshot<Wallets>(PATHS.wallets);
  if (adding) return <ChangeScreen currency={null} onBack={() => setAdding(false)} />;
  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>Wallets</Text>
      {snapshot && <Age snapshot={snapshot} />}
      <LoadState error={error} loading={loading} snapshot={snapshot} />
      {snapshot && (
        <View style={styles.card}>
          {snapshot.data.wallets.map((wallet, index) => (
            <View key={wallet.currency} style={[styles.row, index > 0 && styles.divider]}>
              <Text style={styles.strong}>{wallet.currency}</Text>
              <Text style={[styles.number, { fontSize: 20 }]}>{money(wallet.balance)}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={styles.small}>All money here is simulated. To buy or sell, choose a currency in Rates.</Text>
      <Button title="Add simulated money" onPress={() => setAdding(true)} />
      <Button title="Refresh" plain busy={loading} onPress={reload} />
    </View>
  );
}
