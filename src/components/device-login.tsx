import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, ErrorNotice } from './ui';
import { Icon } from './icon';
import { createApi, normalizeUrl } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { useSettings } from '@/lib/settings';
import { errorMessage, type Connection } from '@/lib/types';
import { radius, space, type, usePalette } from '@/theme';

//: Wartezeit, bevor der Browser automatisch öffnet – Nutzer sollen den Code
//: zuerst lesen/notieren können.
const OPEN_DELAY_SECONDS = 5;
const POLL_FALLBACK_SECONDS = 5;

type DeviceInfo = {
  address: string;
  deviceCode: string;
  userCode: string;
  verification: string;
  interval: number;
  expiresIn: number;
};

const codeStyle = {
  fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  textAlign: 'center',
  letterSpacing: 2,
} as const;

// Passwortlose Anmeldung über einen Geräte-Code (RFC 8628). Native Apps können
// keine Passkeys/WebAuthn nutzen: Die App zeigt einen Code, der Browser
// bestätigt ihn nach der Anmeldung, danach erhält die App die Sitzung.
export function DeviceLogin({ url, onConnected }: { url: string; onConnected?: (connection: Connection) => void }) {
  const c = usePalette();
  const { t } = useSettings();
  const { adopt } = useConnection();
  const [phase, setPhase] = useState<'idle' | 'waiting' | 'done'>('idle');
  const [info, setInfo] = useState<DeviceInfo | null>(null);
  const [remaining, setRemaining] = useState(OPEN_DELAY_SECONDS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState<Connection | null>(null);
  const opened = useRef(false);
  // Callbacks in Refs halten, damit die Abfrage-Schleife nicht bei jedem
  // Render neu startet (Context- und Parent-Funktionen haben neue Identität).
  const adoptRef = useRef(adopt);
  const onConnectedRef = useRef(onConnected);
  useEffect(() => { adoptRef.current = adopt; }, [adopt]);
  useEffect(() => { onConnectedRef.current = onConnected; }, [onConnected]);

  function reset() {
    setPhase('idle'); setInfo(null); setError(''); setRemaining(OPEN_DELAY_SECONDS); setConnected(null); opened.current = false;
  }

  async function start() {
    if (busy) return;
    setBusy(true); setError(''); setConnected(null); opened.current = false;
    try {
      const address = normalizeUrl(url);
      const result = await createApi({ url: address }).deviceStart('Smemo mobil');
      if (result.multi_user === false) { setError(t('device.errNoLogin')); return; }
      const userCode = String(result.user_code || '');
      const verification = String(result.verification_uri_complete || result.verification_uri || '');
      if (!result.device_code || !userCode || !verification) { setError(t('device.errNoCode')); return; }
      setRemaining(OPEN_DELAY_SECONDS);
      setInfo({
        address, deviceCode: String(result.device_code), userCode, verification,
        interval: Math.max(1, result.interval || POLL_FALLBACK_SECONDS),
        expiresIn: Math.max(30, result.expires_in || 600),
      });
      setPhase('waiting');
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  // Sichtbarer Countdown; erst danach öffnet der Browser automatisch.
  useEffect(() => {
    if (phase !== 'waiting') return;
    const timer = setInterval(() => setRemaining(value => (value > 0 ? value - 1 : 0)), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'waiting' || remaining > 0 || opened.current || !info) return;
    opened.current = true;
    void Linking.openURL(info.verification).catch(() => { /* Link optional; der Code bleibt sichtbar. */ });
  }, [phase, remaining, info]);

  // Statusabfrage: pollt den Geräte-Code, bis bestätigt/abgelehnt/abgelaufen.
  useEffect(() => {
    if (phase !== 'waiting' || !info) return;
    const current = info;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + current.expiresIn * 1000;
    function abort(message: string) {
      if (stopped) return;
      stopped = true;
      setError(message); setInfo(null); setPhase('idle');
    }
    async function poll() {
      if (stopped) return;
      if (Date.now() > deadline) { abort(t('device.errExpired')); return; }
      try {
        const result = await createApi({ url: current.address }).devicePoll(current.deviceCode);
        if (stopped) return;
        if (result.status === 'approved') {
          const token = String(result.token || '');
          if (!token) { abort(t('device.errNoSession')); return; }
          const next: Connection = { url: current.address, username: String(result.user?.username || ''), sessionToken: token };
          await createApi(next).verify();
          await adoptRef.current(next);
          if (stopped) return;
          setConnected(next);
          setPhase('done');
          onConnectedRef.current?.(next);
          return;
        }
        if (result.status === 'denied') { abort(t('device.errDenied')); return; }
        if (result.status === 'expired') { abort(t('device.errExpired')); return; }
        const wait = result.status === 'slow_down' ? Math.max(1, result.interval || current.interval) : current.interval;
        timer = setTimeout(poll, wait * 1000);
      } catch (e) { if (!stopped) abort(errorMessage(e)); }
    }
    timer = setTimeout(poll, current.interval * 1000);
    return () => { stopped = true; if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, info]);

  function openBrowser() {
    if (info) void Linking.openURL(info.verification).catch(() => { /* Link optional. */ });
  }

  return <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.lg, borderCurve: 'continuous',
    backgroundColor: phase === 'done' ? c.successTint : c.surface, borderWidth: 1, borderColor: c.line }}>
    <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
      <Icon name="person" color={c.accent} />
      <Text style={[type.heading, { color: c.text, flex: 1 }]}>{t('device.title')}</Text>
    </View>

    {phase === 'idle' && <>
      <Text style={[type.subhead, { color: c.muted }]}>{t('device.intro')}</Text>
      <Button title={t('device.getCode')} icon="person" onPress={start} busy={busy} testID="device-login-start" />
    </>}

    {phase === 'waiting' && info && <>
      <Text style={[type.subhead, { color: c.muted }]}>{t('device.confirmInstructions')}</Text>
      <Text selectable accessibilityLabel={t('device.codeLabel', { code: info.userCode })} style={[type.display, codeStyle, { color: c.text }]}>{info.userCode}</Text>
      <Text style={[type.caption, { color: c.muted }]}>{remaining > 0 ? t('device.browserIn', { seconds: remaining }) : t('device.browserOpening')}</Text>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button title={t('device.openBrowser')} icon="share" onPress={openBrowser} style={{ flex: 1 }} testID="device-login-open" />
        <Button title={t('common.cancel')} variant="ghost" onPress={reset} testID="device-login-cancel" />
      </View>
      <Text numberOfLines={2} style={[type.caption, { color: c.muted }]}>{info.verification}</Text>
    </>}

    {phase === 'done' && <>
      <Text style={[type.subhead, { color: c.text }]}>{t('device.signedIn', { as: connected?.username ? t('device.signedInAs', { name: connected.username }) : '' })}</Text>
      <Button title={t('server.toConversations')} icon="arrow" onPress={() => router.navigate('/(tabs)/(home)')} testID="device-login-done" />
    </>}

    <ErrorNotice message={error} />
  </View>;
}
