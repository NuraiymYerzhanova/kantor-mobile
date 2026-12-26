import { useState } from 'react';
import { Text, View } from 'react-native';
import { messageOf } from '../core/ApiClient';
import { PATHS } from '../core/DataRepository';
import type { Transaction, Transactions } from '../core/types';
import { Age, Button, LoadState, Message, styles } from '../ui/components';
import { dateTime, money, rate } from '../ui/format';
import { useCore, useSnapshot } from '../ui/hooks';

const PAGE = 50;
const NAMES = { FUND: 'Simulated money added', BUY: 'Bought', SELL: 'Sold' };

/** The latest 50 transactions are saved on the phone. Older ones are read when the user asks. */
export function HistoryScreen() {
  const { api } = useCore();
  const { snapshot, loading, error, reload } = useSnapshot<Transactions>(PATHS.transactions);
  const [older, setOlder] = useState<Transaction[]>([]);
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const latest = snapshot?.data.transactions ?? [];
  const known = new Set(latest.map((item) => item.id));
  const items = [...latest, ...older.filter((item) => !known.has(item.id))];

  async function loadMore() {
    setBusy(true);
    setProblem(null);
    try {
      const before = items[items.length - 1]!.accountVersion;
      const page = await api.get<Transactions>(`/transactions?limit=${PAGE}&beforeVersion=${before}`);
      setOlder([...older, ...page.transactions]);
      setFinished(page.transactions.length < PAGE);
    } catch (reason) {
      setProblem(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>History</Text>
      {snapshot && <Age snapshot={snapshot} />}
      <LoadState error={error} loading={loading} snapshot={snapshot} />
      <Button title="Refresh" plain busy={loading} onPress={reload} />
      {snapshot && items.length === 0 && <Message kind="note">No transactions yet. Add simulated money in Wallets.</Message>}
      {items.length > 0 && (
        <View style={styles.card}>
          {items.map((item, index) => (
            <View key={item.id} style={[styles.row, index > 0 && styles.divider]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{NAMES[item.type]}</Text>
                <Text style={styles.small}>{dateTime(item.createdAt)}</Text>
              </View>
              <View>
                <Text style={styles.number}>{money(item.amount)} {item.currency}</Text>
                {item.appliedRate && (
                  <Text style={[styles.small, { textAlign: 'right' }]}>{money(item.plnAmount)} PLN at {rate(item.appliedRate)}</Text>
                )}
              </View>
            </View>
          ))}
        </View>
      )}
      {problem && <Message kind="bad">{problem}</Message>}
      {!finished && latest.length === PAGE && <Button title="Show older" plain busy={busy} onPress={loadMore} />}
    </View>
  );
}
