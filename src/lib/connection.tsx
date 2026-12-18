import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createApi, normalizeUrl, upgradeServerUrl } from './api';
import type { Connection, LoginCredentials } from './types';

const storageKey = 'smemo.connection.v1';
const initial: Connection = {
  url: process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://127.0.0.1:8080'),
  token: '',
};

type Context = {
  connection: Connection;
  ready: boolean;
  configured: boolean;
  save: (value: Connection, credentials?: LoginCredentials) => Promise<void>;
  disconnect: () => Promise<void>;
};
const ConnectionContext = createContext<Context | null>(null);

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState(initial);
  const [ready, setReady] = useState(false);
  const [configured, setConfigured] = useState(false);
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const stored = Platform.OS === 'web' ? null : await SecureStore.getItemAsync(storageKey);
        if (stored && mounted) {
          const parsed = JSON.parse(stored);
          if (typeof parsed.token === 'string') {
            setConnection({ url: upgradeServerUrl(parsed.url, initial.url), token: parsed.token,
              username: typeof parsed.username === 'string' ? parsed.username : undefined,
              sessionToken: typeof parsed.sessionToken === 'string' ? parsed.sessionToken : undefined,
              csrfToken: typeof parsed.csrfToken === 'string' ? parsed.csrfToken : undefined });
            setConfigured(true);
          }
        }
      } catch { /* A missing or invalid credential requires reconnecting. */ }
      finally { if (mounted) setReady(true); }
    })();
    return () => { mounted = false; };
  }, []);

  async function save(value: Connection, credentials?: LoginCredentials) {
    let next: Connection = { url: normalizeUrl(value.url), token: value.token.trim(), username: value.username?.trim() };
    if (credentials) next = await createApi(next).login(credentials);
    else if (next.url === connection.url && next.token === connection.token && next.username === connection.username) {
      next = { ...next, sessionToken: connection.sessionToken, csrfToken: connection.csrfToken };
    }
    await createApi(next).verify();
    if (Platform.OS !== 'web') {
      await SecureStore.setItemAsync(storageKey, JSON.stringify(next), {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    }
    setConnection(next);
    setConfigured(true);
  }
  async function disconnect() {
    if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(storageKey);
    setConnection(initial);
    setConfigured(false);
  }
  return <ConnectionContext.Provider value={{ connection, ready, configured, save, disconnect }}>{children}</ConnectionContext.Provider>;
}

export function useConnection() {
  const context = useContext(ConnectionContext);
  if (!context) throw new Error('ConnectionProvider fehlt.');
  return context;
}
export function useApi() {
  const { connection } = useConnection();
  return useMemo(() => createApi(connection), [connection]);
}
