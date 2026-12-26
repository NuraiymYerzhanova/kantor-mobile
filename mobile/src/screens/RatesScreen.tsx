import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PATHS } from '../core/DataRepository';
import type { Rate, RateHistory, Rates } from '../core/types';
import { Age, Button, Choice, LoadState, Message, styles } from '../ui/components';
import { dateTime, day, daysBefore, rate } from '../ui/format';
import { useSnapshot } from '../ui/hooks';
import { ChangeScreen } from './ChangeScreen';

export function RatesScreen() {
  const { snapshot, loading, error, reload } = useSnapshot<Rates>(PATHS.rates);
  const [chosen, setChosen] = useState<string | null>(null);
  const [trading, setTrading] = useState(false);
  const rates = snapshot?.data;
  const currency = rates?.rates.find((item) => item.code === chosen);
  if (currency && trading) return <ChangeScreen currency={currency.code} onBack={() => setTrading(false)} />;
  if (currency && rates) {
    return <PastRates currency={currency} lastDate={rates.effectiveDate} onBack={() => setChosen(null)} onTrade={() => setTrading(true)} />;
  }
  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>Exchange rates</Text>
      {snapshot && <Age snapshot={snapshot} />}
      <LoadState error={error} loading={loading} snapshot={snapshot} />
      <Button title="Refresh" plain busy={loading} onPress={reload} />
      {rates && (
        <>
          {!rates.tradable && <Message kind="note">Trading is stopped: the service has not reached NBP for more than 24 hours.</Message>}
          <View style={styles.card}>
            <TableHead first="1 unit" />
            {rates.rates.map((item) => (
              <Pressable key={item.code} accessibilityRole="button" accessibilityLabel={`${item.name}, buy, sell and past rates`}
                onPress={() => setChosen(item.code)} style={({ pressed }) => [styles.row, styles.divider, pressed && styles.dim]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>{item.code}</Text>
                  <Text style={styles.small}>{item.name}</Text>
                </View>
                <Text style={[styles.number, { width: 84 }]}>{rate(item.ask)}</Text>
                <Text style={[styles.number, { width: 84 }]}>{rate(item.bid)}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.small}>
            Prices in PLN. NBP table {rates.tableNo}, {day(rates.effectiveDate)}, checked {dateTime(rates.checkedAt)}. Choose a currency to buy, sell or see past rates.
          </Text>
        </>
      )}
    </View>
  );
}

function PastRates(props: { currency: Rate; lastDate: string; onBack: () => void; onTrade: () => void }) {
  const [days, setDays] = useState(30);
  const from = daysBefore(props.lastDate, days - 1);
  const { snapshot, loading, error } =
    useSnapshot<RateHistory>(`/rates/${props.currency.code}/history?from=${from}&to=${props.lastDate}`);
  const rates = snapshot?.data.rates;
  return (
    <View style={styles.page}>
      <Button title="Back to all rates" plain onPress={props.onBack} />
      <Text accessibilityRole="header" style={styles.title}>{props.currency.name} ({props.currency.code})</Text>
      <Button title={`Buy or sell ${props.currency.code}`} onPress={props.onTrade} />
      <Choice value={days} onChange={setDays}
        options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 93, label: '93 days' }]} />
      <Text style={styles.subtitle}>{day(from)} to {day(props.lastDate)}</Text>
      {snapshot && <Age snapshot={snapshot} />}
      <LoadState error={error} loading={loading} snapshot={snapshot} />
      {rates?.length === 0 && <Message kind="note">NBP published no rates in this period.</Message>}
      {!!rates?.length && (
        <View style={styles.card}>
          <TableHead first="Date" />
          {[...rates].reverse().map((item) => (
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
