import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_RECORDING_CHECK_MINUTES, validRecordingCheckMinutes } from '@/lib/recording-check';
import * as SecureStore from 'expo-secure-store';

const key = 'smemo.recording-check.v1';

export function parseIntervalMinutes(value: string) {
  if (!/^\d{1,3}$/.test(value)) return undefined;
  const minutes = Number(value);
  return validRecordingCheckMinutes(minutes) ? minutes : undefined;
}

type Preferences = {
  ready: boolean;
  intervalMinutes: number;
  stored: boolean;
  readError: boolean;
  retry: () => void;
  saving: boolean;
  setIntervalMinutes: (value: number) => Promise<void>;
};

const RecordingCheckContext = createContext<Preferences | null>(null);

export function RecordingCheckProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [intervalMinutes, setMinutes] = useState(DEFAULT_RECORDING_CHECK_MINUTES);
  const [stored, setStored] = useState(false);
  const [readError, setReadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const value = process.env.EXPO_OS === 'web' ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
        if (!active) return;
        const minutes = value === null ? DEFAULT_RECORDING_CHECK_MINUTES : parseIntervalMinutes(value);
        if (minutes === undefined) throw new Error('Ungültiges Intervall.');
        setMinutes(minutes);
        setStored(value !== null);
        setReadError(false);
      } catch {
        // Keep the check active with the default even when storage is unavailable.
        if (active) setReadError(true);
      } finally {
        if (active) setReady(true);
      }
    }
    void load();
    return () => { active = false; };
  }, [attempt]);

  function retry() {
    if (!ready || writing.current) return;
    setReady(false);
    setAttempt(value => value + 1);
  }

  async function setIntervalMinutes(value: number) {
    if (!ready || writing.current || !validRecordingCheckMinutes(value)) {
      throw new Error('Das Intervall kann nicht gespeichert werden.');
    }
    writing.current = true;
    setSaving(true);
    try {
      if (process.env.EXPO_OS === 'web') localStorage.setItem(key, String(value));
      else await SecureStore.setItemAsync(key, String(value));
      setMinutes(value);
      setStored(true);
      setReadError(false);
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  return <RecordingCheckContext.Provider value={{ ready, intervalMinutes, stored, readError, retry, saving, setIntervalMinutes }}>
    {children}
  </RecordingCheckContext.Provider>;
}

export function useRecordingCheck() {
  const value = useContext(RecordingCheckContext);
  if (!value) throw new Error('RecordingCheckProvider fehlt.');
  return value;
}
