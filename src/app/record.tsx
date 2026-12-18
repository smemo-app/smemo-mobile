import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, AppState, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { router, usePreventRemove } from 'expo-router';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import { File, FileMode, Paths } from 'expo-file-system';
import { Host, Picker } from '@expo/ui';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';
import { Button, ErrorNotice, Input, Loading, Screen } from '@/components/ui';
import { DraftPlayer } from '@/components/draft-player';
import { Icon } from '@/components/icon';
import { useApi, useConnection } from '@/lib/connection';
import { errorMessage, timestamp, type AudioFile, type RecordingPause } from '@/lib/types';
import { uploadPercent } from '@/lib/upload-progress';
import { useRecordingCheck } from '@/lib/recording-check-preferences';
import { beginRecordingCheck, recordingCheckStatus, confirmRecordingCheck, beginRecordingPause,
  finishRecordingPause, type RecordingCheck, type OpenRecordingPause } from '@/lib/recording-check';
import { motion, radius, size, space, type, usePalette } from '@/theme';

type Draft = AudioFile & { title: string; language: string; speakers?: number; speakersLocked?: boolean; durationMs?: number; recordingPauses?: RecordingPause[] };
type NativeFinish = { url: string | null; hasError: boolean; error: string | null };
// UploadStart accepts 0 (automatic) through 20.
const speakerCounts = Array.from({ length: 21 }, (_, count) => count);
const languages = [{ value: '', label: 'Automatisch erkennen' }, { value: 'de', label: 'Deutsch' }, { value: 'gsw', label: 'Schweizerdeutsch' }, { value: 'en', label: 'Englisch' }];
const draftFile = () => new File(Paths.document, 'smemo-draft.json');
const uploadStateFile = () => new File(Paths.document, 'smemo-upload.json');
async function matchingUpload(draft: Draft, size: number) {
  const file = uploadStateFile();
  if (!file.exists) return;
  try {
    const saved = JSON.parse(await file.text()) as { upload_id: string; filename: string; size: number; uri?: string; speakers?: number };
    if (saved.upload_id && saved.filename === draft.name && Number(saved.size) === size && (!saved.uri || saved.uri === draft.uri)) {
      // Older clients always sent zero and omitted it from the resume file.
      return { id: saved.upload_id, speakers: saved.speakers ?? 0 };
    }
  } catch { /* A corrupt resume file cannot be reused. */ }
}
function saveDraft(value: Draft) {
  const file = draftFile();
  const pending = new File(Paths.document, 'smemo-draft.pending.json');
  if (pending.exists) pending.delete();
  pending.create(); pending.writeSync(JSON.stringify(value));
  pending.moveSync(file, { overwrite: true });
}
const emptyLevels = () => Array.from({ length: 32 }, () => 0);

export default function RecordScreen() {
  const c = usePalette();
  const reduced = useReducedMotion();
  const api = useApi();
  const { configured } = useConnection();
  const checkPreferences = useRecordingCheck();
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<number | 'preparing' | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftSaved, setDraftSaved] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [pauseAge, setPauseAge] = useState(0);
  const [pauses, setPauses] = useState<RecordingPause[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [levels, setLevels] = useState(emptyLevels);
  const sessionActive = useRef(false);
  const openPause = useRef<OpenRecordingPause | null>(null);
  const completedPauses = useRef<RecordingPause[]>([]);
  const check = useRef<RecordingCheck | null>(null);
  const checkHeading = useRef<ComponentRef<typeof Text>>(null);
  const announced = useRef(new Set<number>());
  const operating = useRef(false);
  const stopCompletion = useRef<((result: NativeFinish) => void) | null>(null);
  const metadata = useRef({ title, language, durationMs: 0 });
  const finalizePause = useCallback(() => {
    if (!openPause.current) return;
    completedPauses.current.push(finishRecordingPause(openPause.current, performance.now()));
    openPause.current = null; setPauses([...completedPauses.current]);
  }, []);
  const preserve = useCallback((uri: string) => {
    if (process.env.EXPO_OS === 'web') return;
    const recordingPauses = [...completedPauses.current];
    if (openPause.current) recordingPauses.push(finishRecordingPause(openPause.current, performance.now()));
    const next: Draft = { uri, name: 'aufnahme.m4a', mimeType: 'audio/mp4', ...metadata.current, recordingPauses };
    setDraft(next); setDraftSaved(false);
    saveDraft(next); setDraftSaved(true);
  }, []);
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, directory: 'document', isMeteringEnabled: true }, status => {
    if (status.hasError) setError(status.error || 'Die Aufnahme wurde unterbrochen.');
    if (status.isFinished) {
      if (stopCompletion.current) { stopCompletion.current(status); return; }
      if (!sessionActive.current) return;
      sessionActive.current = false; check.current = null;
      setCapturing(false); setPaused(false); setCountdown(null);
      finalizePause();
      if (status.url && !status.hasError) {
        try { preserve(status.url); } catch (e) { setError(errorMessage(e)); }
      } else setError(status.error || 'Die Aufnahme wurde vom System beendet. Eine gesicherte Audiodatei ist nicht verfügbar.');
      void setAudioModeAsync({ allowsRecording: false }).catch(e => setError(previous => previous || errorMessage(e)));
    }
  });
  const state = useAudioRecorderState(recorder, 150);
  useEffect(() => { metadata.current = { title, language, durationMs: state.durationMillis }; }, [title, language, state.durationMillis]);
  useEffect(() => {
    if (!state.isRecording) return;
    const timer = setInterval(() => {
      const value = Math.max(0, Math.min(1, ((recorder.getStatus().metering ?? -60) + 60) / 60));
      setLevels(previous => [...previous.slice(1), value]);
    }, 150);
    return () => clearInterval(timer);
  }, [recorder, state.isRecording]);
  usePreventRemove(capturing || busy, () => {
    if (upload !== null) {
      Alert.alert('Upload läuft', 'Bitte warte, bis der Upload abgeschlossen ist.');
      return;
    }
    Alert.alert('Deine Aufnahme läuft', 'Stoppe zuerst die Aufnahme oder warte, bis der laufende Vorgang abgeschlossen ist.');
  });
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (process.env.EXPO_OS !== 'web' && draftFile().exists) {
          const saved = JSON.parse(await draftFile().text()) as Draft;
          if (active && saved.uri && new File(saved.uri).exists) {
            const resume = await matchingUpload(saved, new File(saved.uri).size ?? 0);
            if (!active) return;
            if (resume) {
              saved.speakers = resume.speakers;
              saved.speakersLocked = true;
            }
            setDraft(saved); setTitle(saved.title || ''); setLanguage(saved.language || '');
            setPauses(saved.recordingPauses || []); setDraftSaved(true);
          }
        }
      } catch { if (active) setError('Der Aufnahme-Entwurf konnte nicht geladen werden.'); }
      finally { if (active) setDraftReady(true); }
    })();
    return () => { active = false; };
  }, []);
  function updateSpeakers(speakers: number) {
    if (!draft || operating.current || draft.speakersLocked || !speakerCounts.includes(speakers)) return;
    const next = { ...draft, speakers };
    setDraft(next);
    try { saveDraft(next); setDraftSaved(true); } catch (e) { setDraftSaved(false); setError(errorMessage(e)); }
  }
  function updateTitle(value: string) {
    setTitle(value); metadata.current.title = value;
    if (draft) {
      const next = { ...draft, title: value, language }; setDraft(next);
      try { saveDraft(next); setDraftSaved(true); } catch (e) { setDraftSaved(false); setError(errorMessage(e)); }
    }
  }
  function updateLanguage(value: string) {
    setLanguage(value); metadata.current.language = value;
    if (draft) {
      const next = { ...draft, title, language: value }; setDraft(next);
      try { saveDraft(next); setDraftSaved(true); } catch (e) { setDraftSaved(false); setError(errorMessage(e)); }
    }
  }

  const stop = useCallback(async (reason: 'manual' | 'check' = 'manual') => {
    if (operating.current || !sessionActive.current) return;
    operating.current = true; setBusy(true);
    const previousCheck = check.current;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const finished = new Promise<NativeFinish>(resolve => { stopCompletion.current = resolve; });
    check.current = null; setCountdown(null);
    try {
      await recorder.stop();
      // Android can resolve stop() after a native failure. Its completion event
      // is authoritative; an old recorder.uri must never count as success.
      const result = await Promise.race([finished, new Promise<NativeFinish>(resolve => {
        timeout = setTimeout(() => resolve({ url: null, hasError: true, error: 'Der Abschluss der Audiodatei wurde nicht bestätigt.' }), 5000);
      })]);
      sessionActive.current = false; setCapturing(false); setPaused(false);
      finalizePause();
      if (result.hasError || !result.url) throw new Error(result.error || 'Die Aufnahme wurde beendet, aber es ist keine Audiodatei verfügbar.');
      preserve(result.url);
      if (reason === 'check') setNotice('Aufnahme automatisch beendet. Dein Entwurf ist auf diesem Gerät gespeichert.');
      if (process.env.EXPO_OS === 'ios') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      if (recorder.getStatus().canRecord && (recorder.isRecording || openPause.current)) check.current = previousCheck;
      else { sessionActive.current = false; setCapturing(false); setPaused(false); }
      setError('Aufnahme prüfen: ' + errorMessage(e));
    }
    finally {
      if (timeout) clearTimeout(timeout);
      stopCompletion.current = null;
      if (!sessionActive.current) {
        try { await setAudioModeAsync({ allowsRecording: false }); }
        catch (e) { setError(previous => previous || errorMessage(e)); }
      }
      operating.current = false; setBusy(false);
    }
  }, [recorder, preserve, finalizePause]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next !== 'active' && sessionActive.current) void stop();
    });
    return () => subscription.remove();
  }, [recorder, stop]);

  useEffect(() => {
    if (!capturing) return;
    function tick() {
      if (openPause.current) {
        setPauseAge(Math.max(0, performance.now() - openPause.current.startedAt));
        return;
      }
      if (!check.current) return;
      const status = recordingCheckStatus(check.current, performance.now());
      setCountdown(status.phase === 'waiting' ? null : status.seconds);
      if (status.phase === 'expired') void stop('check');
    }
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [capturing, stop]);

  useEffect(() => {
    if (countdown === null) { announced.current.clear(); return; }
    if ((countdown === 30 || countdown === 10) && !announced.current.has(countdown)) {
      announced.current.add(countdown);
      AccessibilityInfo.announceForAccessibility('Ohne Bestätigung stoppt die Aufnahme in ' + countdown + ' Sekunden.');
    }
  }, [countdown]);

  function confirmPresence() {
    if (operating.current || !check.current) return;
    const next = confirmRecordingCheck(check.current, performance.now());
    if (!next) { void stop('check'); return; }
    check.current = next; setCountdown(null);
  }

  function pauseRecording() {
    if (operating.current || !sessionActive.current || openPause.current) return;
    if (check.current && recordingCheckStatus(check.current, performance.now()).phase === 'expired') { void stop('check'); return; }
    if (completedPauses.current.length >= 1000) { setError('Das Aufnahmeprotokoll ist voll. Bitte beende diese Aufnahme und starte eine neue.'); return; }
    try {
      const position = recorder.getStatus().durationMillis;
      recorder.pause();
      openPause.current = beginRecordingPause(position, performance.now(), Date.now());
      check.current = null; setCountdown(null); setPaused(true); setPauseAge(0); setLevels(emptyLevels());
    } catch (e) { setError(errorMessage(e)); }
  }

  function resumeRecording() {
    if (operating.current || !sessionActive.current || !openPause.current) return;
    try {
      recorder.record();
      const entry = finishRecordingPause(openPause.current, performance.now());
      completedPauses.current.push(entry); setPauses([...completedPauses.current]);
      openPause.current = null; setPaused(false); setPauseAge(0);
      check.current = beginRecordingCheck(performance.now(), checkPreferences.intervalMinutes);
      setError('');
    } catch (e) { setError(errorMessage(e)); }
  }

  async function start() {
    if (operating.current || !checkPreferences.ready || sessionActive.current) return;
    operating.current = true; setBusy(true); setError('');
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) throw new Error('Bitte erlaube den Mikrofonzugriff in den Geräteeinstellungen und versuche es erneut.');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (AppState.currentState !== 'active') throw new Error('Öffne Smemo im Vordergrund, um die Aufnahme zu starten.');
      setLevels(emptyLevels());
      completedPauses.current = []; openPause.current = null; setPauses([]); setNotice('');
      recorder.record();
      sessionActive.current = true; setCapturing(true); setPaused(false);
      check.current = beginRecordingCheck(performance.now(), checkPreferences.intervalMinutes);
      if (process.env.EXPO_OS === 'ios') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e) {
      if (!sessionActive.current) {
        try { if (recorder.getStatus().canRecord) await recorder.stop(); } catch { /* The native recorder releases its failed preparation. */ }
        try { await setAudioModeAsync({ allowsRecording: false }); } catch { /* Report the initiating failure. */ }
      }
      setError(errorMessage(e));
    }
    finally { operating.current = false; setBusy(false); }
  }
  async function uploadRecording() {
    if (!draft || operating.current) return;
    operating.current = true; setBusy(true); setUpload('preparing'); setError('');
    try {
      const source = new File(draft.uri);
      const size = source.size;
      if (!size) throw new Error('Die Audiodatei ist leer oder nicht lesbar.');
      const stateFile = uploadStateFile();
      let uploadId = '';
      let offset = 0;
      const speakers = draft.speakers ?? 0;
      const resume = await matchingUpload(draft, size);
      if (resume && resume.speakers === speakers) {
        try {
          const status = await api.uploadStatus(resume.id);
          if (status.status === 'open' && status.size === size) { uploadId = resume.id; offset = status.received; }
        } catch { /* neu starten */ }
      }
      if (!uploadId) {
        const created = await api.uploadStart({ filename: draft.name, size, title: title.trim(), language, speakers, recording_pauses: draft.recordingPauses || [] });
        uploadId = created.upload_id;
        try { if (stateFile.exists) stateFile.delete(); stateFile.create(); } catch { /* optional */ }
        try { await stateFile.write(JSON.stringify({ upload_id: uploadId, filename: draft.name, size, uri: draft.uri, speakers })); } catch { /* optional */ }
      }
      if (!draft.speakersLocked) {
        const started = { ...draft, speakers, speakersLocked: true };
        setDraft(started);
        try { saveDraft(started); setDraftSaved(true); } catch { setDraftSaved(false); }
      }
      setUpload(uploadPercent(offset, size));
      const CHUNK = 4 * 1024 * 1024;
      const handle = source.open(FileMode.ReadOnly);
      try {
        handle.offset = offset;
        while (offset < size) {
          const bytes = await handle.readBytes(Math.min(CHUNK, size - offset));
          if (!bytes.length) throw new Error('Die Audiodatei konnte nicht vollständig gelesen werden.');
          const { received } = await api.uploadChunk(uploadId, offset, bytes);
          setUpload(uploadPercent(received, size, offset + bytes.length));
          offset = received;
        }
      } finally { handle.close(); }
      const result = await api.uploadFinish(uploadId);
      try { if (stateFile.exists) stateFile.delete(); } catch { /* egal */ }
      try { if (draftFile().exists) draftFile().delete(); } catch { /* Server already accepted the audio. */ }
      setDraft(null); setBusy(false);
      setTimeout(() => router.replace({ pathname: '/session/[id]', params: { id: result.session.id } }), 0);
    } catch (e) { setError(errorMessage(e)); }
    finally { operating.current = false; setBusy(false); setUpload(null); }
  }
  async function pickAudio() {
    if (operating.current) return;
    operating.current = true; setBusy(true); setError('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['audio/*', 'video/mp4'], copyToCacheDirectory: true, multiple: false });
      if (picked.canceled) return;
      const file = picked.assets[0];
      const extension = file.name.split('.').pop()?.toLowerCase() || 'm4a';
      const destination = new File(Paths.document, 'smemo-import-' + Date.now() + '.' + extension.replace(/[^a-z0-9]/g, ''));
      await new File(file.uri).copy(destination);
      const next: Draft = { uri: destination.uri, name: file.name, mimeType: file.mimeType || 'application/octet-stream', size: file.size, title, language, recordingPauses: [] };
      saveDraft(next); setDraft(next);
      setDraftSaved(true); setPauses([]); setNotice('');
    } catch (e) { setError(errorMessage(e)); }
    finally { operating.current = false; setBusy(false); }
  }
  function discard() {
    Alert.alert('Aufnahme verwerfen?', 'Dieser lokale Entwurf wird gelöscht. Hochgeladene Gespräche bleiben erhalten.', [
      { text: 'Behalten', style: 'cancel' },
      { text: 'Verwerfen', style: 'destructive', onPress: () => {
        try {
          if (draft && new File(draft.uri).exists) new File(draft.uri).delete();
          if (draftFile().exists) draftFile().delete();
          try { if (uploadStateFile().exists) uploadStateFile().delete(); } catch { /* Draft is already discarded. */ }
          setDraft(null); setLevels(emptyLevels()); setError(''); setNotice(''); setPauses([]);
        } catch (e) { setError(errorMessage(e)); }
      } },
    ]);
  }
  if (process.env.EXPO_OS === 'web') return <Screen><Text style={[type.title, { color: c.text }]}>Nimm dein Smartphone zur Hand.</Text><Text style={[type.body, { color: c.muted }]}>Aufnahme und Audio-Import sind in der iOS- und Android-App verfügbar.</Text></Screen>;
  return <><Screen accessibilityElementsHidden={countdown !== null} importantForAccessibility={countdown !== null ? 'no-hide-descendants' : 'auto'}>
    {!draftReady ? <Loading label="Aufnahme wird vorbereitet …" /> : draft ? <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}><Icon name={draftSaved ? 'check' : 'alert'} color={draftSaved ? c.success : c.danger} /><Text style={[type.subhead, { color: draftSaved ? c.success : c.danger, flex: 1 }]}>{draftSaved ? 'Entwurf auf deinem Gerät gesichert' : 'Entwurf noch nicht dauerhaft gesichert'}</Text></View>
      <DraftPlayer uri={draft.uri} onError={e => setError(errorMessage(e))} />
      <Text numberOfLines={2} style={[type.caption, { color: c.muted }]}>{draft.name}</Text>
    </View> : <View style={{ paddingHorizontal: space.md, paddingVertical: space.lg, alignItems: 'center', backgroundColor: c.hero, borderRadius: radius.hero, borderCurve: 'continuous', gap: space.sm }}>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <View style={{ width: space.xs, height: space.xs, borderRadius: radius.pill, backgroundColor: capturing && !paused ? c.heroAccent : c.heroMuted }} />
        <Text testID="record-state" style={[type.subhead, { color: c.onHero, textAlign: 'center', flexShrink: 1 }]}>{paused ? 'Aufnahme pausiert' : capturing ? 'Aufnahme läuft' : 'Bereit für deine Aufnahme'}</Text>
      </View>
      <Text accessibilityLabel={'Aufnahmedauer ' + timestamp(state.durationMillis)} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.4}
        style={[type.timer, { color: c.onHero, maxWidth: '100%' }]}>{timestamp(state.durationMillis)}</Text>
      {/* Reduced motion keeps the signal visible as a fixed meter without scrolling history. */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', width: '100%', maxWidth: levels.length * space.xs,
        height: space.huge, alignItems: 'center', justifyContent: 'space-between' }}>
        {levels.map((sample, index) => {
          const active = capturing && !paused && state.isRecording;
          const level = active ? sample : 0;
          const lit = reduced ? active && index < Math.round(levels[levels.length - 1] * levels.length) : level > 0;
          return <View key={index} style={{ width: space.xxs, height: reduced ? space.xs : Math.max(space.xxs, level * space.huge),
            borderRadius: radius.pill, backgroundColor: lit ? c.heroAccent : c.heroMuted, opacity: lit ? 1 : 0.35 }} />;
        })}
      </View>
      <Pressable testID="record-toggle" accessibilityRole="button" accessibilityLabel={capturing ? 'Aufnahme stoppen und sichern' : 'Mikrofonaufnahme starten'}
        accessibilityState={{ disabled: busy || !checkPreferences.ready, busy }} disabled={busy || !checkPreferences.ready} onPress={capturing ? () => { void stop(); } : start}
        style={{ alignItems: 'center', gap: space.xs, maxWidth: '100%' }}>
        {({ pressed }) => <>
          <Animated.View style={{ width: size.record, height: size.record, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center',
            backgroundColor: c.heroAccent, opacity: busy || !checkPreferences.ready ? 0.5 : pressed ? 0.8 : 1,
            transform: [{ scale: pressed && !reduced ? 0.97 : 1 }], transitionProperty: ['opacity', 'transform'], transitionDuration: reduced ? 0 : motion.press, transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) }}>
            <Icon name={capturing ? 'stop' : 'mic'} size={size.largeIcon} color={c.hero} />
          </Animated.View>
          <Text style={[type.headline, { color: c.onHero, textAlign: 'center' }]}>{capturing ? 'Stoppen und sichern' : 'Aufnahme starten'}</Text>
        </>}
      </Pressable>
      {capturing && <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }}
        testID={paused ? 'record-resume' : 'record-pause'} disabled={busy} onPress={paused ? resumeRecording : pauseRecording}
        style={({ pressed }) => ({ minHeight: size.touch, alignSelf: 'stretch', borderRadius: radius.lg, borderWidth: 1, borderColor: c.heroMuted,
          padding: space.xs, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, opacity: busy ? 0.5 : pressed ? 0.7 : 1 })}>
        <Icon name={paused ? 'play' : 'pause'} color={c.onHero} />
        <Text style={[type.headline, { color: c.onHero, flexShrink: 1, textAlign: 'center' }]}>{paused ? 'Fortsetzen' : 'Pause'}</Text>
      </Pressable>}
      {paused && <Text testID="record-pause-duration" style={[type.subhead, { color: c.heroMuted, textAlign: 'center', fontVariant: ['tabular-nums'] }]}>Pause · {timestamp(pauseAge)} · wird protokolliert</Text>}
    </View>}
    {!draft && !capturing && <Button title="Audiodatei importieren" icon="upload" variant="secondary" disabled={busy || !draftReady} onPress={pickAudio} testID="import-audio" />}
    {!!notice && <Text accessibilityLiveRegion="polite" testID="record-notice" style={[type.subhead, { color: c.text }]}>{notice}</Text>}
    <ErrorNotice message={error} onRetry={draft && !draftSaved ? () => {
      try { saveDraft(draft); setDraftSaved(true); setError(''); } catch (e) { setError(errorMessage(e)); }
    } : undefined} />
    {!draft && <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.xs }}><Icon name="info" size={size.smallIcon} color={c.muted} /><Text style={[type.caption, { color: c.muted, flex: 1 }]}>{!capturing && 'Informiere alle Teilnehmenden vor der Aufnahme. '}Beim Verlassen der App stoppt die Aufnahme und wird als Entwurf auf deinem Gerät gesichert.</Text></View>
      <Text style={[type.subhead, { color: c.muted }]}>{paused ? 'Der Aufnahme-Check ruht. Beim Fortsetzen beginnt das Intervall neu.' : 'Aufnahme-Check: ' + (checkPreferences.intervalMinutes === 1 ? 'jede Minute' : 'alle ' + checkPreferences.intervalMinutes + ' Minuten') + '. Ohne Bestätigung stoppt die Aufnahme nach weiteren 60 Sekunden.'}</Text>
      {checkPreferences.readError && <ErrorNotice message={'Dein Intervall konnte nicht geladen werden. Für diese Aufnahme gelten ' + checkPreferences.intervalMinutes + ' Minuten.'} />}
    </View>}
    {(draft?.recordingPauses?.length || pauses.length) > 0 && <View style={{ gap: space.xs }}>
      <Text style={[type.headline, { color: c.text }]}>Aufnahmeprotokoll · {(draft?.recordingPauses || pauses).length} Pause(n)</Text>
      {(draft?.recordingPauses || pauses).map((entry, index) => <Text key={index} style={[type.caption, { color: c.muted }]}>
        Pause {index + 1} bei {timestamp(entry.audio_position_ms)} · {timestamp(entry.duration_ms)} · {new Date(entry.started_at).toLocaleTimeString('de-CH')}–{new Date(entry.ended_at).toLocaleTimeString('de-CH')}
      </Text>)}
    </View>}
    {!capturing && <View style={{ gap: space.lg }}>
      <Input label="Gesprächstitel (optional)" value={title} onChangeText={updateTitle} placeholder="Zum Beispiel: Unser nächster Schritt" maxLength={200} editable={!busy && !capturing} testID="record-title" />
      <View style={{ gap: space.xxs }}><Text style={[type.subhead, { color: c.muted }]}>Sprache</Text><Host matchContents seedColor={c.accent}><Picker selectedValue={language} onValueChange={updateLanguage} enabled={!busy && !capturing} accessibilityLabel="Sprache der Aufnahme" testID="record-language">
        {languages.map(item => <Picker.Item key={item.value} value={item.value} label={item.label} />)}
      </Picker></Host></View>
      {draft && <View style={{ gap: space.xxs }}>
        <Text style={[type.subhead, { color: c.muted }]}>Anzahl der Stimmen</Text>
        <Host matchContents seedColor={c.accent}>
          <Picker selectedValue={draft.speakers ?? 0} onValueChange={updateSpeakers} enabled={!busy && !draft.speakersLocked}
            accessibilityLabel="Anzahl der Stimmen" testID="record-speakers">
            {speakerCounts.map(count => <Picker.Item key={count} value={count} label={count ? String(count) : 'Automatisch'} />)}
          </Picker>
        </Host>
      </View>}
    </View>}
    {draft && <>
      {!configured && <Button title="Server verbinden" icon="server" onPress={() => router.push('/settings')} />}
      <View style={{ gap: space.xs }}>
        <Button title={upload === null ? 'Hochladen & transkribieren' : upload === 'preparing' ? 'Upload vorbereiten …' : upload === 100 ? 'Upload abschliessen …' : 'Hochladen · ' + upload + ' %'}
          icon="upload" busy={busy} disabled={!configured} onPress={uploadRecording} testID="upload-recording" />
        {typeof upload === 'number' && <View accessible accessibilityRole="progressbar" accessibilityLabel="Audio hochladen" accessibilityValue={{ min: 0, max: 100, now: upload }}
          testID="upload-progress" style={{ height: space.xs, borderRadius: radius.pill, backgroundColor: c.inset, overflow: 'hidden' }}>
          <Animated.View style={{ width: `${upload}%`, height: '100%', backgroundColor: c.accent, borderRadius: radius.pill,
            transitionProperty: 'width', transitionDuration: reduced ? 0 : motion.feedback }} />
        </View>}
      </View>
      <Text style={[type.caption, { color: c.muted }]}>Bei einem Verbindungsfehler bleibt dein Entwurf hier. Du kannst es jederzeit erneut versuchen.</Text>
      <Button title="Entwurf verwerfen" variant="ghost" icon="trash" disabled={busy} onPress={discard} testID="discard-recording" />
    </>}
  </Screen>
    <Modal visible={countdown !== null && capturing} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => {}}
      onShow={() => { if (checkHeading.current) AccessibilityInfo.sendAccessibilityEvent(checkHeading.current, 'focus'); }}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.lg, backgroundColor: '#00000088' }}>
        <ScrollView accessibilityViewIsModal style={{ maxWidth: 440, width: '100%', flexGrow: 0, borderRadius: radius.xl, backgroundColor: c.surface }} contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <Text ref={checkHeading} accessible accessibilityRole="header" accessibilityLabel="Noch dabei? Die Aufnahme läuft weiter. Bestätige, um weiter aufzunehmen." style={[type.title, { color: c.text }]}>Noch dabei?</Text>
          <Text style={[type.body, { color: c.text }]}>Deine Aufnahme läuft weiter. Ohne Antwort stoppt sie automatisch und wird als Entwurf auf diesem Gerät gesichert.</Text>
          <Text testID="record-check-countdown" style={[type.heading, { color: c.accent }]}>{countdown ? 'Noch ' + countdown + ' Sekunden' : 'Aufnahme wird beendet …'}</Text>
          <Button title="Weiter aufnehmen" icon="check" testID="record-check-confirm" disabled={busy || countdown === 0} onPress={confirmPresence} />
          <Button title="Aufnahme beenden" icon="stop" variant="secondary" testID="record-check-stop" busy={busy} onPress={() => { void stop(); }} />
        </ScrollView>
      </View>
    </Modal>
  </>;
}
