import { useState } from 'react';
import { Text, View } from 'react-native';
import { messageOf } from '../core/ApiClient';
import { Button, Field, Message, styles } from '../ui/components';
import { useCore, useObservable } from '../ui/hooks';

export function AuthScreen() {
  const core = useCore();
  const notice = useObservable(core.notice);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      if (creating) await core.register(email.trim(), password, name.trim());
      else await core.login(email.trim(), password);
    } catch (problem) {
      setError(messageOf(problem));
      setBusy(false);
    }
  }

  return (
    <View style={[styles.page, { paddingTop: 48 }]}>
      <Text accessibilityRole="header" style={styles.title}>KantorMobile</Text>
      <Text style={styles.subtitle}>Practise currency exchange with simulated money and official NBP rates.</Text>
      {notice && <Message kind="note">{notice}</Message>}
      <View style={[styles.card, styles.padded]}>
        {creating && <Field label="Name" value={name} onChangeText={setName} autoComplete="name" maxLength={80} />}
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email"
          autoCorrect={false} inputMode="email" maxLength={254} />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none"
          autoComplete={creating ? 'new-password' : 'current-password'} maxLength={128} onSubmitEditing={submit}
          placeholder={creating ? 'At least 10 characters' : undefined} />
        {error && <Message kind="bad">{error}</Message>}
        <Button title={creating ? 'Create account' : 'Sign in'} busy={busy} onPress={submit} />
      </View>
      <Button plain title={creating ? 'I already have an account' : 'Create a new account'}
        onPress={() => { setCreating(!creating); setError(null); }} />
    </View>
  );
}
