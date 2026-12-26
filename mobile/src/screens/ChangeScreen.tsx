import { useState } from 'react';
import { Text, View } from 'react-native';
import { PATHS } from '../core/DataRepository';
import { plnValue, readAmount } from '../core/money';
import type { ChangeRequest, ChangeType, Rates, Wallets } from '../core/types';
import { Button, Choice, Field, Message, styles } from '../ui/components';
import { money, rate } from '../ui/format';
import { useCore, useObservable, useSnapshot } from '../ui/hooks';

/** Adds simulated money, or buys and sells one currency. Success appears only after the service confirms it. */
export function ChangeScreen({ currency, onBack }: { currency: string | null; onBack: () => void }) {
  const { operations, monitor } = useCore();
  const [type, setType] = useState<ChangeType>(currency ? 'BUY' : 'FUND');
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const rates = useSnapshot<Rates>(PATHS.rates);
  const wallets = useSnapshot<Wallets>(PATHS.wallets);
  const working = useObservable(operations.working);
  useObservable(monitor.status); // redraw when the connection or the pending change is different
  useObservable(operations.pending);
  const blocked = operations.blocked();
  const stopped = type !== 'FUND' && rates.snapshot?.data.tradable === false;

  const chosen = rates.snapshot?.data.rates.find((item) => item.code === currency);
  const price = chosen && (type === 'BUY' ? chosen.ask : chosen.bid);
  const amount = readAmount(text);
  const balance = (code: string) => wallets.snapshot?.data.wallets.find((w) => w.currency === code)?.balance ?? '0.00';

  async function send() {
    setProblem(null);
    let request: ChangeRequest;
    if (type === 'FUND') {
      if (!amount || Number(amount) < 1 || Number(amount) > 10_000) return setProblem('Enter an amount from 1.00 to 10 000.00 PLN.');
      request = { type, amount };
    } else {
      if (!amount) return setProblem('Enter an amount above zero, for example 100.00.');
      if (!chosen) return setProblem('The rate is not loaded yet.');
      request = { type, currency: chosen.code, amount, rateId: chosen.rateId };
    }
    await operations.submit(request);
    const final = operations.result.get();
    if (final?.kind === 'COMPLETED') setText('');
    if (final?.kind === 'REJECTED' && final.outcome.rejectCode === 'RATE_CHANGED') void rates.reload();
  }

  const label = { FUND: 'Add money', BUY: 'Buy', SELL: 'Sell' }[type];
  return (
    <View style={styles.page}>
      <Button title="Back" plain onPress={onBack} />
      <Text accessibilityRole="header" style={styles.title}>
        {type === 'FUND' ? 'Add simulated money' : `${chosen?.name ?? currency} (${currency})`}
      </Text>
      <Text style={styles.subtitle}>
        {type === 'FUND' ? 'This is not real money. No bank or card is used.'
          : `Simulated money. You have ${money(balance('PLN'))} PLN and ${money(balance(currency!))} ${currency}.`}
      </Text>
      {type !== 'FUND' && (
        <Choice value={type} onChange={(next) => { setType(next); setProblem(null); }}
          options={[{ value: 'BUY' as ChangeType, label: 'Buy' }, { value: 'SELL' as ChangeType, label: 'Sell' }]} />
      )}
      <View style={[styles.card, styles.padded]}>
        <Field label={`Amount in ${currency ?? 'PLN'}`} value={text} onChangeText={(next) => { setText(next); setProblem(null); }}
          inputMode="decimal" placeholder="100.00" editable={!working} onSubmitEditing={send} maxLength={12} />
        {price && (
          <Text style={styles.strong}>
            {amount ? `${type === 'BUY' ? 'You pay' : 'You receive'} ${money(plnValue(amount, price))} PLN at ${rate(price)}` : `Rate: ${rate(price)} PLN`}
          </Text>
        )}
        {problem && <Message kind="bad">{problem}</Message>}
        {blocked === 'OFFLINE' && <Message kind="note">You are offline. The rate and your balance may have changed, so this needs a connection.</Message>}
        {stopped && blocked === null && <Message kind="note">Trading is stopped: the rates have not been checked with NBP for 24 hours.</Message>}
        {blocked === 'UNCONFIRMED' && !working && <Message kind="note">Wait until the earlier change is confirmed.</Message>}
        <Button title={working ? 'Waiting for the service' : label} busy={working} disabled={blocked !== null || stopped} onPress={send} />
      </View>
    </View>
  );
}
