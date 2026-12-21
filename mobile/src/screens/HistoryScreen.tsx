import { useState } from 'react';
import { Text, View } from 'react-native';
import { type ApiClient, messageOf } from '../api/ApiClient';
import type { Transaction, Transactions } from '../api/types';
import { useData } from '../api/useData';
import { Button, LoadState, Message, styles } from '../ui/components';
import { dateTime, money, rate } from '../ui/format';

const PAGE = 20;
const NAMES = { FUND: 'Simulated money added', BUY: 'Bought', SELL: 'Sold' };

export function HistoryScreen({ api }: { api: ApiClient }) {
  const first = useData<Transactions>(api, `/transactions?limit=${PAGE}`);
  const [older, setOlder] = useState<Transaction[]>([]);
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const items = [...(first.data?.transactions ?? []), ...older];
  const more = !finished && (first.data?.transactions.length ?? 0) === PAGE;

  async function loadMore() {
    setBusy(true);
    setError(null);
    try {
      const before = items[items.length - 1]!.accountVersion;
      const page = await api.get<Transactions>(`/transactions?limit=${PAGE}&beforeVersion=${before}`);
      setOlder([...older, ...page.transactions]);
      setFinished(page.transactions.length < PAGE);
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
    }
  }
  const refresh = () => { setOlder([]); setFinished(false); setError(null); void first.reload(); };

  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>History</Text>
      <LoadState {...first} empty={!first.data} onRetry={refresh} />
      {first.data && <Button title="Refresh" plain busy={first.loading} onPress={refresh} />}
      {first.data && items.length === 0 && <Message kind="note">No transactions yet. Add simulated money in Wallets.</Message>}
      {items.length > 0 && (
        <View style={styles.card}>
          {items.map((item, index) => (
            <View key={item.id} style={[styles.row, index > 0 && styles.divider]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{NAMES[item.type]}</Text>
                <Text style={styles.small}>
                  {dateTime(item.createdAt)}{item.appliedRate ? `, rate ${rate(item.appliedRate)}` : ''}
                </Text>
              </View>
              <Text style={styles.number}>{money(item.amount)} {item.currency}</Text>
            </View>
          ))}
        </View>
      )}
      {error && <Message kind="bad">{error}</Message>}
      {more && <Button title="Show older" plain busy={busy} onPress={loadMore} />}
    </View>
  );
}
