import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ChangeRequest } from '../core/types';
import type { Result } from '../core/OperationManager';
import { colors } from './components';
import { dateTime, money, rate } from './format';
import { useCore, useObservable } from './hooks';

const AMOUNT = (request: ChangeRequest) => `${money(request.amount)} ${request.type === 'FUND' ? 'PLN' : request.currency}`;
const VERB = { FUND: 'adding', BUY: 'buying', SELL: 'selling' };

export function resultText(result: Result): { good: boolean; text: string } {
  if (result.kind === 'REFUSED') return { good: false, text: `${result.message} Nothing was changed.` };
  if (result.kind === 'REJECTED') {
    const reasons = {
      INSUFFICIENT_FUNDS: 'Your balance is too low.',
      RATE_CHANGED: 'The rate has changed. Check the new rate and confirm again.',
      AMOUNT_TOO_SMALL: 'The amount is worth less than 0.01 PLN.',
    };
    return { good: false, text: `${reasons[result.outcome.rejectCode!]} Nothing was changed.` };
  }
  const t = result.outcome.transaction!;
  return {
    good: true,
    text: t.type === 'FUND' ? `Confirmed: ${money(t.amount)} PLN of simulated money added.`
      : `Confirmed: ${t.type === 'BUY' ? 'bought' : 'sold'} ${money(t.amount)} ${t.currency} for ${money(t.plnAmount)} PLN at ${rate(t.appliedRate!)}.`,
  };
}

/** Always visible at the top: connection, unconfirmed change, synchronisation, last result. */
export function StatusBanner() {
  const { monitor, operations, sync } = useCore();
  const status = useObservable(monitor.status);
  const pending = useObservable(operations.pending);
  const working = useObservable(operations.working);
  const syncing = useObservable(sync.state);
  const result = useObservable(operations.result);
  const shown = result && resultText(result);
  // A successful synchronisation is reported for 8 s. A failed one stays until the user acts.
  useEffect(() => {
    if (syncing !== 'DONE') return;
    const timer = setTimeout(() => sync.dismiss(), 8000);
    return () => clearTimeout(timer);
  }, [syncing, sync]);
  const syncedAt = sync.finishedAt ? dateTime(new Date(sync.finishedAt).toISOString()).split(', ')[1] : '';
  return (
    <View accessibilityLiveRegion="polite">
      {status === 'OFFLINE' && (
        <Line back="#3d4657" color="#ffffff" text="Offline. You can read saved data. Changes are blocked." action="Check now" onPress={() => void monitor.check()} />
      )}
      {pending?.state === 'UNCONFIRMED' && (
        <Line back={colors.noteSoft} color={colors.note} action={working || syncing === 'RUNNING' ? undefined : 'Check now'}
          onPress={() => void sync.syncAll()}
          text={`Unconfirmed: ${VERB[pending.request.type]} ${AMOUNT(pending.request)}. ${status === 'OFFLINE' ? 'We will check when the connection returns.' : 'Checking with the service.'}`} />
      )}
      {syncing === 'RUNNING' && status === 'ONLINE' && !pending && (
        <Line back={colors.mainSoft} color={colors.main} text="Connection is back. Synchronising: checking changes, balances, history and rates." />
      )}
      {syncing === 'DONE' && status === 'ONLINE' && !pending && (
        <Line back={colors.mainSoft} color={colors.main} text={`Synchronised at ${syncedAt}. Your data matches the service.`}
          action="Close" onPress={() => sync.dismiss()} />
      )}
      {syncing === 'FAILED' && status === 'ONLINE' && (
        <Line back={colors.badSoft} color={colors.bad} text={`Synchronisation did not finish at ${syncedAt}. Some data may be old.`}
          action="Try again" onPress={() => void sync.syncAll()} />
      )}
      {shown && (
        <Line back={shown.good ? colors.mainSoft : colors.badSoft} color={shown.good ? colors.main : colors.bad}
          text={shown.text} action="Close" onPress={() => operations.result.set(null)} />
      )}
    </View>
  );
}

function Line(props: { back: string; color: string; text: string; action?: string; onPress?: () => void }) {
  return (
    <View style={[local.line, { backgroundColor: props.back }]}>
      <Text style={{ flex: 1, color: props.color, fontSize: 14, lineHeight: 20 }}>{props.text}</Text>
      {props.action && (
        <Pressable accessibilityRole="button" hitSlop={12} onPress={props.onPress}>
          <Text style={{ color: props.color, fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' }}>{props.action}</Text>
        </Pressable>
      )}
    </View>
  );
}
const local = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
});
