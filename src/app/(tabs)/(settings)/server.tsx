import { useState } from 'react';
import { Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Button, ErrorNotice, Input, Screen } from '@/components/ui';
import { DeviceLogin } from '@/components/device-login';
import { SmemoLogo } from '@/components/smemo-logo';
import { Icon } from '@/components/icon';
import { useConnection } from '@/lib/connection';
import { useSettings } from '@/lib/settings';
import { errorMessage } from '@/lib/types';
import { radius, space, type, usePalette } from '@/theme';

export default function ServerScreen() {
  const c = usePalette();
  const { t } = useSettings();
  const { connection, save, disconnect, configured } = useConnection();
  const [url, setUrl] = useState(connection.url);
  const [username, setUsername] = useState(connection.username || '');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState('');
  const changed = url.trim().replace(/\/+$/, '') !== connection.url || username.trim() !== (connection.username || '') || !!password || !!totp;
  const saved = configured && !changed;
  // Beim Anmelden über eine lokale Smemo-CA muss die CA auf dem Gerät
  // installiert sein. iOS vertraut ihr danach automatisch, Android erst mit
  // der in der App mitgelieferten Netzwerksicherheitskonfiguration.
  const caHint = process.env.EXPO_OS === 'ios' ? t('server.caIos') : process.env.EXPO_OS === 'android' ? t('server.caAndroid') : '';
  async function connect() {
    if (busy) return;
    setBusy(true); setError(''); setVerified(false);
    try {
      await save(url, { username, password, totp });
      setPassword(''); setTotp(''); setVerified(true);
      if (process.env.EXPO_OS === 'ios') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  return <Screen contentContainerStyle={{ gap: space.md, paddingTop: space.xs }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', padding: space.sm, gap: space.sm,
      backgroundColor: saved ? c.successTint : c.tint, borderRadius: radius.lg, borderCurve: 'continuous' }}>
      <SmemoLogo variant="login" />
      <View style={{ flex: 1, gap: space.xxs }}>
        <Text accessibilityRole="header" style={[type.heading, { color: c.text }]}>
          {saved ? verified ? t('server.connected') : t('server.account') : t('server.signIn')}
        </Text>
        <Text style={[type.subhead, { color: c.muted }]}>
          {saved ? verified ? t('server.connectedHint') : t('server.sessionSaved') : t('server.useAccount')}
        </Text>
      </View>
    </View>
    <View style={{ gap: space.sm }}>
      <Input label={t('server.address')} value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder={t('server.addressPlaceholder')} editable={!busy} testID="server-url" />
      {!!caHint && url.trim().toLowerCase().startsWith('https://') && <Text style={[type.caption, { color: c.muted }]}>{caHint}</Text>}
      <Input label={t('server.username')} value={username} onChangeText={setUsername} autoComplete="username" autoCapitalize="none" autoCorrect={false} placeholder={t('server.usernamePlaceholder')} editable={!busy} testID="server-username" />
      <Input label={t('server.password')} value={password} onChangeText={setPassword} autoComplete="current-password" secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder={saved ? t('server.passwordSavedPlaceholder') : t('server.passwordPlaceholder')} editable={!busy} testID="server-password" />
      <Input label={t('server.totp')} value={totp} onChangeText={setTotp} autoComplete="one-time-code" maxLength={6} keyboardType="number-pad" autoCorrect={false} editable={!busy} testID="server-totp" />
      <Text style={[type.caption, { color: c.muted }]}>{t('server.passkeyNote')}</Text>
    </View>
    <ErrorNotice message={error} />
    <Button title={saved ? t('server.checkConnection') : t('server.signInButton')} icon="server" onPress={connect} busy={busy} testID="connect-server" />
    {verified && !changed && <Button title={t('server.toConversations')} icon="arrow" variant="secondary" onPress={() => router.navigate('/(tabs)/(home)')} />}
    <DeviceLogin url={url} onConnected={next => {
      setUrl(next.url); setUsername(next.username || ''); setPassword(''); setTotp(''); setVerified(true); setError('');
    }} />
    <View style={{ flexDirection: 'row', gap: space.sm, paddingTop: space.xs }}><Icon name="shield" color={c.muted} /><Text style={[type.subhead, { color: c.muted, flex: 1 }]}>{t('server.sessionNote')}</Text></View>
    {configured && <Button title={t('server.signOut')} variant="ghost" disabled={busy} onPress={async () => {
      try { await disconnect(); setUrl(connection.url); setUsername(''); setPassword(''); setTotp(''); setVerified(false); setError(''); }
      catch (e) { setError(errorMessage(e)); }
    }} />}
  </Screen>;
}
