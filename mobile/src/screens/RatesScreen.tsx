import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { ApiClient } from '../api/ApiClient';
import type { Rate, RateHistory, Rates } from '../api/types';
import { useData } from '../api/useData';
import { Button, Choice, LoadState, Message, styles } from '../ui/components';
import { dateTime, day, daysBefore, rate } from '../ui/format';

export function RatesScreen({ api }: { api: ApiClient }) {
  const rates = useData<Rates>(api, '/rates');
  const [chosen, setChosen] = useState<Rate | null>(null);
  if (chosen && rates.data) {
    return <PastRates api={api} currency={chosen} lastDate={rates.data.effectiveDate} onBack={() => setChosen(null)} />;
  }
  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>Exchange rates</Text>
      <LoadState {...rates} empty={!rates.data} onRetry={rates.reload} />
      {rates.data && (
        <>
          <Text style={styles.subtitle}>
            NBP table {rates.data.tableNo}, {day(rates.data.effectiveDate)}. Last checked {dateTime(rates.data.checkedAt)}.
          </Text>
          <Button title="Refresh" plain busy={rates.loading} onPress={rates.reload} />
          {!rates.data.tradable && <Message kind="note">These rates are old: NBP has not answered for more than 24 hours.</Message>}
          <View style={styles.card}>
            <TableHead first="1 unit" />
            {rates.data.rates.map((item) => (
              <Pressable key={item.code} accessibilityRole="button" accessibilityLabel={`${item.name}, past rates`}
                onPress={() => setChosen(item)} style={({ pressed }) => [styles.row, styles.divider, pressed && styles.dim]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>{item.code}</Text>
                  <Text style={styles.small}>{item.name}</Text>
                </View>
                <Text style={[styles.number, { width: 84 }]}>{rate(item.ask)}</Text>
                <Text style={[styles.number, { width: 84 }]}>{rate(item.bid)}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.small}>Prices in PLN. Choose a currency to see its past rates.</Text>
        </>
      )}
    </View>
  );
}

function PastRates(props: { api: ApiClient; currency: Rate; lastDate: string; onBack: () => void }) {
  const [days, setDays] = useState(30);
  const from = daysBefore(props.lastDate, days - 1);
  const history = useData<RateHistory>(props.api, `/rates/${props.currency.code}/history?from=${from}&to=${props.lastDate}`);
  return (
    <View style={styles.page}>
      <Button title="Back to all rates" plain onPress={props.onBack} />
      <Text accessibilityRole="header" style={styles.title}>{props.currency.name} ({props.currency.code})</Text>
      <Choice value={days} onChange={setDays}
        options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 93, label: '93 days' }]} />
      <Text style={styles.subtitle}>{day(from)} to {day(props.lastDate)}</Text>
      <LoadState {...history} empty={!history.data} onRetry={history.reload} />
      {history.data?.rates.length === 0 && <Message kind="note">NBP published no rates in this period.</Message>}
      {!!history.data?.rates.length && (
        <View style={styles.card}>
          <TableHead first="Date" />
          {[...history.data.rates].reverse().map((item) => (
            <View key={item.effectiveDate} style={[styles.row, styles.divider]}>
              <Text style={[styles.strong, { flex: 1 }]}>{day(item.effectiveDate)}</Text>
              <Text style={[styles.number, { width: 84 }]}>{rate(item.ask)}</Text>
              <Text style={[styles.number, { width: 84 }]}>{rate(item.bid)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const TableHead = ({ first }: { first: string }) => (
  <View style={styles.row}>
    <Text style={[styles.small, { flex: 1 }]}>{first}</Text>
    <Text style={[styles.small, { width: 84, textAlign: 'right' }]}>You buy at</Text>
    <Text style={[styles.small, { width: 84, textAlign: 'right' }]}>You sell at</Text>
  </View>
);
