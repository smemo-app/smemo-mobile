import { Host, Switch } from '@expo/ui';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { rememberBlockedReason } from '@/lib/speaker-profile';
import { useApi } from '@/lib/connection';
import { useSettings } from '@/lib/settings';
import { errorMessage, timestamp, type SessionDetail, type SpeakerCluster, type VoiceProfile } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';
import { Icon } from './icon';
import { Button, Chip, ErrorNotice, IconButton, Input } from './ui';

type Draft = { id: string; name: string; profile: string | null; remember: boolean };

// Geführter Assistent „Stimmen erkennen“: geht jede erkannte Stimme (Cluster)
// einzeln durch, spielt eine Sprachprobe, erlaubt Name/Profil/Merken und führt
// gleiche Stimmen zusammen. Jede Stimme wird beim „Weiter“ gespeichert.
export function VoiceWizard({ detail, onSaved, onClose }: {
  detail: SessionDetail;
  onSaved: (detail: SessionDetail) => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const { t } = useSettings();
  const api = useApi();
  // Mehrere Zeilen pro Cluster-Schlüssel – wie in der bestehenden Sprecher-UI
  // zählt pro Person nur der erste Eintrag.
  const voices = useMemo(() => {
    const seen = new Map<string, SpeakerCluster>();
    for (const cluster of detail.clusters ?? []) {
      if (!seen.has(cluster.cluster_key)) seen.set(cluster.cluster_key, cluster);
    }
    return Array.from(seen.values());
  }, [detail.clusters]);

  const [index, setIndex] = useState(0);
  const [summary, setSummary] = useState(false);
  // Nur die aktuelle Bearbeitung; verliert beim Sprecherwechsel automatisch ihre Gültigkeit.
  const [draft, setDraft] = useState<Draft | null>(null);
  const [profiles, setProfiles] = useState<VoiceProfile[]>();
  const [profileError, setProfileError] = useState('');
  const [profilesReload, setProfilesReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Nach einem Merge kann der Index hinter das Ende rutschen – hier geklemmt.
  const step = voices.length ? Math.min(index, voices.length - 1) : 0;
  const current = voices[step];
  const editing = draft && current && draft.id === current.id ? draft : null;
  const name = editing ? editing.name : current?.label ?? '';
  const profile = editing ? editing.profile : current?.profile_id ?? null;
  const remember = editing ? editing.remember : false;

  const source = useMemo(() => api.audioSource(detail.session.id), [api, detail.session.id]);
  const player = useAudioPlayer(source, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);

  // Die längste eigene Passage dient als Sprachprobe.
  const sample = useMemo(() => {
    if (!current) return null;
    const own = detail.segments.filter(segment => segment.speaker_key === current.cluster_key);
    if (!own.length) return null;
    return own.reduce((best, segment) =>
      segment.end_ms - segment.start_ms > best.end_ms - best.start_ms ? segment : best, own[0]);
  }, [detail.segments, current]);

  const currentId = current?.id ?? '';
  // Beim Sprecherwechsel die Wiedergabe stoppen.
  useEffect(() => { player.pause(); }, [player, currentId]);

  // Sprachprobe am Segmentende automatisch beenden.
  useEffect(() => {
    if (status.playing && sample && status.currentTime >= sample.end_ms / 1000) player.pause();
  }, [player, status.playing, status.currentTime, sample]);

  useEffect(() => {
    let active = true;
    api.profiles().then(result => { if (active) setProfiles(result.profiles); })
      .catch(e => { if (active) setProfileError(errorMessage(e)); });
    return () => { active = false; };
  }, [api, profilesReload]);

  function updateDraft(patch: Partial<Omit<Draft, 'id'>>) {
    if (!current) return;
    setDraft({ id: current.id, name, profile, remember, ...patch });
  }

  const blocked = current ? rememberBlockedReason(current, name) : '';
  const shouldRemember = remember && !blocked && !profile;

  async function toggleSample() {
    if (!sample) return;
    try {
      if (status.playing) { player.pause(); return; }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      await player.seekTo(sample.start_ms / 1000);
      player.play();
    } catch (e) { setError(errorMessage(e)); }
  }

  async function saveCurrent() {
    if (!current || !name.trim()) return false;
    try {
      const updated = await api.updateSpeaker(detail.session.id, current.id, {
        label: name.trim(), remember: shouldRemember,
        ...(profile !== (current.profile_id ?? null) && { profile_id: profile }),
      });
      onSaved(updated);
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
  }

  async function next() {
    if (!current || busy) return;
    setBusy(true); setError('');
    const saved = await saveCurrent();
    setBusy(false);
    if (!saved) return;
    if (step + 1 < voices.length) setIndex(step + 1);
    else setSummary(true);
  }

  function back() { if (step > 0) setIndex(step - 1); }

  async function merge(target: SpeakerCluster) {
    if (!current || busy) return;
    setBusy(true); setError('');
    try {
      const updated = await api.mergeSpeakers(detail.session.id, {
        source_cluster_id: current.id, target_cluster_id: target.id,
      });
      const remaining = voices.filter(voice => voice.id !== current.id);
      const targetIndex = remaining.findIndex(voice => voice.id === target.id);
      onSaved(updated);
      setSummary(false);
      setIndex(targetIndex >= 0 ? targetIndex : 0);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  return <Modal visible transparent animationType="slide" onRequestClose={onClose}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={onClose}
      style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
      <Pressable onPress={() => { /* Taps im Sheet bleiben im Sheet. */ }}
        style={{ backgroundColor: c.surface, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, padding: space.lg, gap: space.md, maxHeight: '92%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Icon name="person" color={c.accent} size={size.icon} />
          <Text style={[type.heading, { color: c.text, flex: 1 }]}>{t('wizard.title')}</Text>
          <IconButton label={t('common.close')} icon="close" onPress={onClose} testID="wizard-close" />
        </View>
        {!voices.length ? <View style={{ gap: space.md }}>
          <Text style={[type.subhead, { color: c.muted }]}>{t('wizard.noSpeakers')}</Text>
          <Button title={t('common.done')} icon="check" onPress={onClose} />
        </View>
          : summary ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md }}>
            <Text style={[type.headline, { color: c.text }]}>{t('wizard.summaryTitle')}</Text>
            <Text style={[type.subhead, { color: c.muted }]}>{t('wizard.summaryHint')}</Text>
            <View style={{ gap: space.xs }}>
              {voices.map(voice => <View key={voice.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: c.inset, borderRadius: radius.md, padding: space.sm }}>
                <Icon name="person" color={c.accent} size={size.smallIcon} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.headline, { color: c.text }]}>{voice.label}</Text>
                  {!!voice.profile_id && <Text style={[type.caption, { color: c.muted }]}>{t('speakers.profileLinked')}</Text>}
                </View>
              </View>)}
            </View>
            <Button title={t('common.done')} icon="check" onPress={onClose} testID="wizard-finish" />
          </ScrollView>
            : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md }}>
              <Text accessibilityLiveRegion="polite" style={[type.caption, { color: c.accent }]}>{t('wizard.progress', { index: step + 1, total: voices.length })}</Text>
              <Text style={[type.subhead, { color: c.muted }]}>{t('wizard.intro')}</Text>
              <Text accessibilityRole="header" style={[type.title, { color: c.text }]}>{current?.label}</Text>
              {sample ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: c.inset, borderRadius: radius.lg, padding: space.sm }}>
                <IconButton label={status.playing ? t('wizard.samplePause') : t('wizard.sample')} icon={status.playing ? 'pause' : 'play'}
                  onPress={() => { void toggleSample(); }} disabled={!status.isLoaded} testID="wizard-sample" />
                <View style={{ flex: 1 }}>
                  <Text style={[type.subhead, { color: c.text }]}>{t('wizard.sample')}</Text>
                  <Text style={[type.caption, { color: c.muted }]}>{timestamp(sample.start_ms)} – {timestamp(sample.end_ms)}</Text>
                </View>
                {!status.isLoaded && <ActivityIndicator color={c.accent} />}
              </View>
                : <Text style={[type.subhead, { color: c.muted }]}>{t('wizard.sampleMissing')}</Text>}
              <Input label={t('speakers.name')} testID="wizard-name" value={name} editable={!busy} maxLength={80}
                autoCapitalize="words" autoCorrect={false} selectTextOnFocus
                onChangeText={value => updateDraft({ name: value, profile: null, remember: false })} />
              {!name.trim() && <Text style={[type.subhead, { color: c.danger }]}>{t('speakers.nameRequired')}</Text>}
              {profile && <Chip label={profile === current?.profile_id ? t('speakers.profileLinkedChip') : t('speakers.profileSelected')}
                removable accessibilityLabel={t('speakers.unlink')} disabled={busy} onPress={() => updateDraft({ profile: null })} />}
              {!profiles ? <Button title={profileError ? t('speakers.reloadProfiles') : t('speakers.loadProfiles')} variant="ghost" testID="wizard-profiles"
                busy={!profileError} disabled={busy} onPress={() => { setProfileError(''); setProfilesReload(value => value + 1); }} />
                : profiles.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                  {profiles.map(item => <Chip key={item.id} label={item.name} selected={profile === item.id} disabled={busy}
                    onPress={() => updateDraft({ profile: item.id, name: item.name, remember: false })} />)}
                </View> : <Text style={[type.subhead, { color: c.muted }]}>{t('speakers.noProfiles')}</Text>}
              {!!profileError && <ErrorNotice message={profileError} />}
              {!profile ? <View style={{ gap: space.xxs }}>
                <Host matchContents={{ vertical: true }} seedColor={c.accent}>
                  <Switch label={t('speakers.remember')} value={shouldRemember} testID="wizard-remember"
                    disabled={busy || !!blocked} onValueChange={value => updateDraft({ remember: value })} />
                </Host>
                <Text style={[type.caption, { color: c.muted }]}>{blocked ? t(blocked) : t('speakers.rememberHint')}</Text>
              </View> : <Text style={[type.caption, { color: c.muted }]}>{t('speakers.linkNote')}</Text>}
              {voices.length > 1 && <View style={{ gap: space.xs }}>
                <Text style={[type.subhead, { color: c.muted }]}>{t('wizard.mergeTitle')}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                  {voices.filter(voice => voice.id !== current?.id).map(voice =>
                    <Chip key={voice.id} label={voice.label} disabled={busy} testID={'wizard-merge-' + voice.id}
                      onPress={() => { void merge(voice); }} />)}
                </View>
                <Text style={[type.caption, { color: c.muted }]}>{t('wizard.mergeHint')}</Text>
              </View>}
              <ErrorNotice message={error} />
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                {step > 0 && <Button title={t('common.back')} variant="secondary" icon="chevron" disabled={busy} onPress={back} testID="wizard-back" />}
                <View style={{ flex: 1 }}>
                  <Button title={t('common.next')} icon="arrow" onPress={() => { void next(); }} busy={busy} disabled={!name.trim()} testID="wizard-next" />
                </View>
              </View>
            </ScrollView>}
      </Pressable>
    </Pressable>
  </Modal>;
}
