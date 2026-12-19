import type { LanguageMode } from './types';

// Fest wählbare Sprachen (Backend-Codes) plus die beiden automatischen Modi.
// Ein einzelner Picker kann keine Gruppen darstellen, deshalb kodiert der
// Picker-Wert die Wahl eindeutig:
//   ''  → Automatisch erkennen, einsprachig (Rückwärtskompatibilität)
//   '__auto_multi__' → Automatisch erkennen, mehrsprachig
//   <code> → feste Sprache
export const languageCodes = ['de', 'gsw', 'en', 'fr', 'it', 'es', 'pt', 'nl', 'pl', 'tr', 'ru', 'uk', 'zh', 'ja', 'ar'] as const;
export type LanguageCode = (typeof languageCodes)[number];

export const AUTO_MULTI = '__auto_multi__';

// i18n-Schlüssel der Sprachbezeichnungen (Anzeige im Picker).
export const languageLabelKeys: Record<LanguageCode, string> = {
  de: 'record.langDe', gsw: 'record.langGsw', en: 'record.langEn', fr: 'record.langFr', it: 'record.langIt',
  es: 'record.langEs', pt: 'record.langPt', nl: 'record.langNl', pl: 'record.langPl', tr: 'record.langTr',
  ru: 'record.langRu', uk: 'record.langUk', zh: 'record.langZh', ja: 'record.langJa', ar: 'record.langAr',
};

// Flaggen für den kleinen Sprach-Chip je Transkript-Zeile (Mehrsprach-Modus).
export const languageFlags: Record<LanguageCode, string> = {
  de: '🇩🇪', gsw: '🇨🇭', en: '🇬🇧', fr: '🇫🇷', it: '🇮🇹', es: '🇪🇸', pt: '🇵🇹', nl: '🇳🇱', pl: '🇵🇱',
  tr: '🇹🇷', ru: '🇷🇺', uk: '🇺🇦', zh: '🇨🇳', ja: '🇯🇵', ar: '🇸🇦',
};

export function isLanguageCode(value: string | null | undefined): value is LanguageCode {
  return !!value && (languageCodes as readonly string[]).includes(value);
}

export function languageFlag(value: string | null | undefined): string | undefined {
  return isLanguageCode(value) ? languageFlags[value] : undefined;
}

// Sprache + Modus in einen Picker-Wert übersetzen.
export function pickerValue(language: string, mode: LanguageMode): string {
  if (mode === 'multi') return AUTO_MULTI;
  return isLanguageCode(language) ? language : '';
}

// Picker-Wert zurück in Sprache + Modus übersetzen.
export function parsePickerValue(value: string): { language: string; languageMode: LanguageMode } {
  if (value === AUTO_MULTI) return { language: '', languageMode: 'multi' };
  return { language: isLanguageCode(value) ? value : '', languageMode: 'single' };
}
