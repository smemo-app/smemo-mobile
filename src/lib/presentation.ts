import type { Language } from './i18n';

export function locale(language: Language): string {
  return language === 'en' ? 'en-GB' : 'de-CH';
}

export function shortDate(value: string, language: Language = 'de') {
  return new Date(value).toLocaleDateString(locale(language), { day: 'numeric', month: 'short' });
}
export function durationLabel(ms: number, language: Language = 'de') {
  const unit = language === 'en' ? { seconds: ' s', minutes: ' min' } : { seconds: ' Sek.', minutes: ' Min.' };
  return ms < 60_000 ? Math.max(0, Math.round(ms / 1000)) + unit.seconds : Math.ceil(ms / 60_000) + unit.minutes;
}
export function searchable(value: string) {
  return value.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('de').trim();
}
