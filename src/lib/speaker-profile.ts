import type { SpeakerCluster } from './types';

export function rememberBlockedReason(cluster: SpeakerCluster, name: string) {
  if (cluster.voice_sample_ms != null && cluster.voice_sample_ms < 1500) {
    return 'Die Sprachprobe ist zu kurz. Zum Merken sind mindestens 1,5 Sekunden nötig.';
  }
  if (!cluster.embedding_path?.trim()) return 'Für diese Stimme fehlen die Merkmale zum Wiedererkennen.';
  if (!name.trim() || /^(?:sprecher(?:in)?|speaker|stimme)\s*[_#-]?\s*\d+(?:\s*\(\d+\))?$/i.test(name.trim())) {
    return 'Gib zum Merken den Namen der Person ein.';
  }
  return '';
}

export function speakerFeedback(remember: boolean, selected: string | null, returned?: SpeakerCluster) {
  if (!returned) return { warning: true, text: 'Die Zuordnung konnte nicht überprüft werden.' };
  if (remember) {
    return returned.profile_id
      ? { warning: false, text: 'Stimme für künftige Gespräche gemerkt.' }
      : { warning: true, text: 'Name gespeichert. Die Stimme konnte nicht gemerkt werden.' };
  }
  if ((returned.profile_id ?? null) !== selected) {
    return { warning: true, text: 'Bitte prüfe die Profilverknüpfung. Die Änderung wurde nicht übernommen.' };
  }
  return { warning: false, text: selected ? 'Profil für dieses Gespräch verknüpft.' : 'Für dieses Gespräch gespeichert.' };
}
