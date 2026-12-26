import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { isStale } from '../core/DataRepository';
import type { Snapshot } from '../core/types';
import { dateTime } from './format';
import { useNow } from './hooks';

export const colors = {
  ink: '#14213d', soft: '#5b6780', line: '#d9dfe8', page: '#f4f6f9', card: '#ffffff',
  main: '#14532d', mainSoft: '#e3efe7', bad: '#a4262c', badSoft: '#fbeaea', note: '#7a5200', noteSoft: '#fff4d6',
};

export function Button(props: { title: string; onPress: () => void; busy?: boolean; disabled?: boolean; plain?: boolean }) {
  const off = !!props.busy || !!props.disabled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: !!props.busy }}
      disabled={off}
      onPress={props.onPress}
      style={({ pressed }) => [styles.button, props.plain && styles.plain, (pressed || off) && styles.dim]}
    >
      {props.busy && <ActivityIndicator color={props.plain ? colors.main : '#fff'} />}
      <Text style={[styles.buttonText, props.plain && { color: colors.main }]}>{props.title}</Text>
    </Pressable>
  );
}

export function Field({ label, ...input }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.soft} style={styles.input} {...input} />
    </View>
  );
}

export function Message({ kind, children }: { kind: 'bad' | 'good' | 'note'; children: ReactNode }) {
  const [text, back] = { bad: [colors.bad, colors.badSoft], good: [colors.main, colors.mainSoft], note: [colors.note, colors.noteSoft] }[kind]!;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.message, { backgroundColor: back }]}>
      <Text style={{ color: text, fontSize: 15, lineHeight: 21 }}>{children}</Text>
    </View>
  );
}

/** When the data was read from the service, and whether it may be too old to rely on. */
export function Age({ snapshot }: { snapshot: Snapshot }) {
  const old = isStale(snapshot, useNow());
  return (
    <Text style={[styles.subtitle, old && { color: colors.note, fontWeight: '600' }]}>
      {old ? 'Old data, updated ' : 'Updated '}{dateTime(new Date(snapshot.fetchedAt).toISOString())}
    </Text>
  );
}

/** The state of a read. A failed read never removes the saved copy from the screen. */
export function LoadState(props: { error: string | null; loading: boolean; snapshot: Snapshot | null }) {
  if (props.error) {
    return (
      <Message kind="bad">
        {props.error}{props.snapshot ? ' You are looking at the saved copy.' : ' There is no saved copy yet.'}
      </Message>
    );
  }
  return props.loading && !props.snapshot
    ? <ActivityIndicator accessibilityLabel="Loading" color={colors.main} style={{ marginTop: 24 }} /> : null;
}

export function Choice<T extends string | number>(props: {
  options: { value: T; label: string }[]; value: T; onChange: (value: T) => void;
}) {
  return (
    <View style={styles.choices}>
      {props.options.map((option) => {
        const chosen = option.value === props.value;
        return (
          <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: chosen }}
            onPress={() => props.onChange(option.value)} style={[styles.choice, chosen && styles.chosen]}>
            <Text style={{ color: chosen ? '#fff' : colors.ink, fontSize: 15, fontWeight: '600' }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { fontSize: 24, fontWeight: '700', color: colors.ink },
  subtitle: { fontSize: 14, color: colors.soft, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  padded: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  strong: { fontSize: 16, fontWeight: '600', color: colors.ink },
  number: { fontSize: 16, fontWeight: '600', color: colors.ink, fontVariant: ['tabular-nums'], textAlign: 'right' },
  small: { fontSize: 13, color: colors.soft },
  label: { fontSize: 14, fontWeight: '600', color: colors.ink },
  input: { borderWidth: 1, borderColor: '#8a96a8', borderRadius: 8, paddingHorizontal: 12, minHeight: 48, fontSize: 16, color: colors.ink, backgroundColor: '#fff' },
  button: { minHeight: 48, borderRadius: 8, backgroundColor: colors.main, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, paddingHorizontal: 18 },
  plain: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.main },
  dim: { opacity: 0.65 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  message: { borderRadius: 8, padding: 12 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff' },
  chosen: { backgroundColor: colors.main, borderColor: colors.main },
});
