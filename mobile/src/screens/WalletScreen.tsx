import { useState } from 'react';
import { Text, View } from 'react-native';
import type { ApiClient } from '../api/ApiClient';
import type { Wallets } from '../api/types';
import { useData } from '../api/useData';
import { Button, LoadState, styles } from '../ui/components';
import { dateTime, money } from '../ui/format';
import { ChangeScreen } from './ChangeScreen';

export function WalletScreen({ api }: { api: ApiClient }) {
  const wallets = useData<Wallets>(api, '/wallets');
  const [adding, setAdding] = useState(false);
  if (adding) return <ChangeScreen api={api} onBack={() => { setAdding(false); void wallets.reload(); }} />;
  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>Wallets</Text>
      <LoadState {...wallets} empty={!wallets.data} onRetry={wallets.reload} />
      {wallets.data && (
        <>
          <Text style={styles.subtitle}>Simulated money. Updated {dateTime(wallets.data.asOf)}.</Text>
          <View style={styles.card}>
            {wallets.data.wallets.map((wallet, index) => (
              <View key={wallet.currency} style={[styles.row, index > 0 && styles.divider]}>
                <Text style={styles.strong}>{wallet.currency}</Text>
                <Text style={[styles.number, { fontSize: 20 }]}>{money(wallet.balance)}</Text>
              </View>
            ))}
          </View>
          <Button title="Add simulated money" onPress={() => setAdding(true)} />
          <Button title="Refresh" plain busy={wallets.loading} onPress={wallets.reload} />
        </>
      )}
    </View>
  );
}
