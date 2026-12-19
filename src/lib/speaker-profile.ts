import type { SpeakerCluster } from './types';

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
