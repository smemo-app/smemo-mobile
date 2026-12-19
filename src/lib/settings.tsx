import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Appearance, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { isLanguage, languages, translate, type Language } from './i18n';

// Darstellung: System folgt dem Gerät, sonst fest hell oder dunkel.
export type ThemeMode = 'system' | 'light' | 'dark';
export const themeModes: ThemeMode[] = ['system', 'light', 'dark'];

export function isThemeMode(value: string | null | undefined): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

const storageKey = 'smemo.settings.v1';

type Stored = { language?: unknown; theme?: unknown };

async function readStored(): Promise<Stored> {
  if (Platform.OS === 'web') {
    try { return JSON.parse(localStorage.getItem(storageKey) || '{}') as Stored; } catch { return {}; }
  }
  const value = await SecureStore.getItemAsync(storageKey);
  if (!value) return {};
  try { return JSON.parse(value) as Stored; } catch { return {}; }
}

async function writeStored(value: Stored) {
  const text = JSON.stringify(value);
  if (Platform.OS === 'web') { localStorage.setItem(storageKey, text); return; }
  await SecureStore.setItemAsync(storageKey, text);
}

type Context = {
  ready: boolean;
  language: Language;
  theme: ThemeMode;
  setLanguage: (value: Language) => Promise<void>;
  setTheme: (value: ThemeMode) => Promise<void>;
  t: (key: string, params?: Record<string, string | number>) => string;
};

const SettingsContext = createContext<Context | null>(null);

export const languageLabels = Object.fromEntries(languages.map(item => [item.value, item.label])) as Record<Language, string>;

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [language, setLanguageState] = useState<Language>('de');
  const [theme, setThemeState] = useState<ThemeMode>('system');
  const writing = useRef(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stored = await readStored();
        if (!active) return;
        const language = typeof stored.language === 'string' ? stored.language : '';
        if (isLanguage(language)) setLanguageState(language);
        const theme = typeof stored.theme === 'string' ? stored.theme : '';
        if (isThemeMode(theme)) setThemeState(theme);
      } catch { /* A missing or invalid setting keeps the defaults. */ }
      finally { if (active) setReady(true); }
    })();
    return () => { active = false; };
  }, []);

  // Die App selbst auf die gewählte Darstellung umschalten, damit Systemfarben
  // (Color.ios/android), native Controls (@expo/ui) und Dialoge mitgehen.
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return;
    Appearance.setColorScheme(theme === 'system' ? 'auto' : theme);
  }, [ready, theme]);

  async function persist(patch: Stored) {
    if (writing.current) return;
    writing.current = true;
    try { await writeStored({ language, theme, ...patch }); }
    finally { writing.current = false; }
  }

  async function setLanguage(value: Language) {
    if (!isLanguage(value) || value === language) return;
    await persist({ language: value });
    setLanguageState(value);
  }

  async function setTheme(value: ThemeMode) {
    if (!isThemeMode(value) || value === theme) return;
    await persist({ theme: value });
    setThemeState(value);
  }

  const t = useMemo(() => (key: string, params?: Record<string, string | number>) => translate(language, key, params), [language]);

  return <SettingsContext.Provider value={{ ready, language, theme, setLanguage, setTheme, t }}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('SettingsProvider fehlt.');
  return context;
}
