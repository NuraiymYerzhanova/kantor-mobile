import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { type ApiClient, messageOf, ServiceError } from '../api/ApiClient';
import type { Outcome } from '../api/types';
import { Button, Field, Message, styles } from '../ui/components';
import { money } from '../ui/format';

/** Turns "100", "100,5" or "100.50" into "100.50". Returns null for anything else. */
export function readAmount(text: string): string | null {
  const match = /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const amount = `${Number(match[1])}.${(match[2] ?? '').padEnd(2, '0')}`;
  return Number(amount) >= 1 && Number(amount) <= 10_000 ? amount : null;
}

type State =
  | { kind: 'editing'; problem?: string }
  | { kind: 'sending' }
  | { kind: 'unconfirmed'; reason: string }
  | { kind: 'done'; amount: string };

/** Adds simulated money. Success is shown only after the service confirms it. */
export function ChangeScreen({ api, onBack }: { api: ApiClient; onBack: () => void }) {
  const [text, setText] = useState('');
  const [state, setState] = useState<State>({ kind: 'editing' });
  // One ID for one intention. It stays the same when the request is sent again.
  const request = useRef<{ operationId: string; amount: string } | null>(null);

  async function send() {
    if (!request.current) {
      const amount = readAmount(text);
      if (!amount) {
        setState({ kind: 'editing', problem: 'Enter an amount from 1.00 to 10 000.00 PLN.' });
        return;
      }
      request.current = { operationId: randomUUID(), amount };
    }
    setState({ kind: 'sending' });
    try {
      const outcome = await api.post<Outcome>('/fundings', request.current);
      setState({ kind: 'done', amount: outcome.transaction!.amount });
    } catch (problem) {
      if (problem instanceof ServiceError && problem.status < 500) {
        request.current = null; // the service refused it, so nothing was changed
        setState({ kind: 'editing', problem: problem.message });
      } else {
        setState({ kind: 'unconfirmed', reason: messageOf(problem) });
      }
    }
  }

  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>Add simulated money</Text>
      <Text style={styles.subtitle}>This is not real money. No bank or card is used.</Text>
      {state.kind === 'done' ? (
        <>
          <Message kind="good">{`The service confirmed it: ${money(state.amount)} PLN added.`}</Message>
          <Button title="Back to wallets" onPress={onBack} />
        </>
      ) : (
        <>
          <View style={[styles.card, styles.padded]}>
            <Field label="Amount in PLN" value={text} onChangeText={setText} inputMode="decimal" placeholder="1000.00"
              editable={state.kind === 'editing'} onSubmitEditing={send} maxLength={8} />
            {state.kind === 'editing' && state.problem && <Message kind="bad">{state.problem}</Message>}
            {state.kind === 'unconfirmed' && (
              <Message kind="note">
                {`${state.reason} We do not know yet if the money was added. Check again: it will not be added twice.`}
              </Message>
            )}
            <Button busy={state.kind === 'sending'} onPress={send}
              title={state.kind === 'sending' ? 'Waiting for the service' : state.kind === 'unconfirmed' ? 'Check again' : 'Add money'} />
          </View>
          {state.kind === 'editing' && <Button title="Cancel" plain onPress={onBack} />}
        </>
      )}
    </View>
  );
}
