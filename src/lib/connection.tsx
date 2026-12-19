import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createApi, restoreConnection, verifyAccount } from './api';
import type { Connection, LoginCredentials } from './types';

const storageKey = 'smemo.connection.v1';
const initial: Connection = {
  url: process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://127.0.0.1:8080'),
};

async function persist(connection: Connection) {
  if (Platform.OS !== 'web') {
    await SecureStore.setItemAsync(storageKey, JSON.stringify(connection), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  }
}

type Context = {
  connection: Connection;
  ready: boolean;
  configured: boolean;
  save: (address: string, credentials: LoginCredentials) => Promise<void>;
  adopt: (next: Connection) => Promise<void>;
  disconnect: () => Promise<void>;
};
const ConnectionContext = createContext<Context | null>(null);

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState(initial);
  const [ready, setReady] = useState(false);
  const configured = !!connection.sessionToken;
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const stored = Platform.OS === 'web' ? null : await SecureStore.getItemAsync(storageKey);
        if (stored && mounted) {
          const restored = restoreConnection(stored, initial.url);
          setConnection(restored);
          if (JSON.stringify(restored) !== stored) await persist(restored);
        }
      } catch { /* A missing or invalid credential requires reconnecting. */ }
      finally { if (mounted) setReady(true); }
    })();
    return () => { mounted = false; };
  }, []);

  async function save(address: string, credentials: LoginCredentials) {
    const next = await verifyAccount(connection, address, credentials);
    await persist(next);
    setConnection(next);
  }
  // Übernimmt eine bereits geprüfte Sitzung (z. B. aus der Geräte-Anmeldung).
  async function adopt(next: Connection) {
    await persist(next);
    setConnection(next);
  }
  async function disconnect() {
    if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(storageKey);
    setConnection(initial);
    if (configured) void createApi(connection).logout().catch(() => { /* Allow offline sign-out. */ });
  }
  return <ConnectionContext.Provider value={{ connection, ready, configured, save, adopt, disconnect }}>{children}</ConnectionContext.Provider>;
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
