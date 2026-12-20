import type { SessionDetail, SpeakerCluster } from './types';

// Die Rückgabetexte sind Übersetzungsschlüssel; die Oberfläche übersetzt sie.
export function rememberBlockedReason(cluster: SpeakerCluster, name: string) {
  if (cluster.voice_sample_ms != null && cluster.voice_sample_ms < 1500) {
    return 'speakers.blockedSampleShort';
  }
  if (!cluster.embedding_path?.trim()) return 'speakers.blockedNoFeatures';
  if (!name.trim() || /^(?:sprecher(?:in)?|speaker|stimme)\s*[_#-]?\s*\d+(?:\s*\(\d+\))?$/i.test(name.trim())) {
    return 'speakers.blockedName';
  }
  return '';
}

// Im Transkript lassen sich Abschnitte anderen Stimmen zuordnen. Wird eine
// erkannte Stimme dabei vollständig umgehängt, bleibt ihre Cluster-Zeile ohne
// Abschnitt zurück. Solche verwaisten Stimmen zeigen dieselbe Person erneut,
// deshalb listen „Stimmen erkennen“ und das Sprecher-Panel nur Stimmen, denen
// im aktuellen Transkript noch ein Abschnitt gehört. Der Server führt mehrere
// Cluster-Zeilen (eine je Spur) über denselben ``cluster_key``; hier zählt pro
// Person der erste Eintrag.
export function activeVoices(detail: Pick<SessionDetail, 'clusters' | 'segments'>): SpeakerCluster[] {
  const spoken = new Set(
    (detail.segments ?? []).map(segment => segment.speaker_key).filter((key): key is string => !!key),
  );
  const voices = new Map<string, SpeakerCluster>();
  for (const cluster of detail.clusters ?? []) {
    if (spoken.size && !spoken.has(cluster.cluster_key)) continue;
    if (!voices.has(cluster.cluster_key)) voices.set(cluster.cluster_key, cluster);
  }
  return Array.from(voices.values());
}

export function speakerFeedback(remember: boolean, selected: string | null, returned?: SpeakerCluster) {
  if (!returned) return { warning: true, text: 'speakers.feedbackUnverified' };
  if (remember) {
    return returned.profile_id
      ? { warning: false, text: 'speakers.feedbackRemembered' }
      : { warning: true, text: 'speakers.feedbackNotRemembered' };
  }
  if ((returned.profile_id ?? null) !== selected) {
    return { warning: true, text: 'speakers.feedbackProfileMismatch' };
  }
  return { warning: false, text: selected ? 'speakers.feedbackLinked' : 'speakers.feedbackSaved' };
}
