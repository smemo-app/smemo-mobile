import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, AppState, Modal, PermissionsAndroid, Pressable, ScrollView, Text, View } from 'react-native';
import { router, usePreventRemove } from 'expo-router';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import { File, FileMode, Paths } from 'expo-file-system';
import { Host, Picker } from '@expo/ui';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';
import { Button, ErrorNotice, Input, Loading, Screen } from '@/components/ui';
import { DraftPlayer } from '@/components/draft-player';
import { LanguageField } from '@/components/language-field';
import { Icon } from '@/components/icon';
import { useApi, useConnection } from '@/lib/connection';
import { useSettings } from '@/lib/settings';
import { errorMessage, timestamp, type AudioFile, type LanguageMode, type RecordingPause } from '@/lib/types';
import { uploadPercent } from '@/lib/upload-progress';
import { useRecordingCheck } from '@/lib/recording-check-preferences';
import { beginRecordingCheck, recordingCheckStatus, confirmRecordingCheck, beginRecordingPause,
  finishRecordingPause, type RecordingCheck, type OpenRecordingPause } from '@/lib/recording-check';
import { motion, radius, size, space, type, usePalette } from '@/theme';

type Draft = AudioFile & { title: string; language: string; languageMode?: LanguageMode; speakers?: number; speakersLocked?: boolean; durationMs?: number; recordingPauses?: RecordingPause[] };
type NativeFinish = { url: string | null; hasError: boolean; error: string | null };
// UploadStart accepts 0 (automatic) through 20.
const speakerCounts = Array.from({ length: 21 }, (_, count) => count);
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
  const { t } = useSettings();
  const checkPreferences = useRecordingCheck();
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('single');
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
  const metadata = useRef({ title, language, languageMode, durationMs: 0 });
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
    if (status.hasError) setError(status.error || t('record.errInterrupted'));
    if (status.isFinished) {
      if (stopCompletion.current) { stopCompletion.current(status); return; }
      if (!sessionActive.current) return;
      sessionActive.current = false; check.current = null;
      setCapturing(false); setPaused(false); setCountdown(null);
      finalizePause();
      if (status.url && !status.hasError) {
        try { preserve(status.url); } catch (e) { setError(errorMessage(e)); }
      } else setError(status.error || t('record.errSystemEnded'));
      void setAudioModeAsync({ allowsRecording: false }).catch(e => setError(previous => previous || errorMessage(e)));
    }
  });
  const state = useAudioRecorderState(recorder, 150);
  useEffect(() => { metadata.current = { title, language, languageMode, durationMs: state.durationMillis }; }, [title, language, languageMode, state.durationMillis]);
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
      Alert.alert(t('record.uploadRunningTitle'), t('record.uploadRunningMessage'));
      return;
    }
    Alert.alert(t('record.recordingRunningTitle'), t('record.recordingRunningMessage'));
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
            setDraft(saved); setTitle(saved.title || ''); setLanguage(saved.language || ''); setLanguageMode(saved.languageMode === 'multi' ? 'multi' : 'single');
            setPauses(saved.recordingPauses || []); setDraftSaved(true);
          }
        }
      } catch { if (active) setError(t('record.draftLoadFailed')); }
      finally { if (active) setDraftReady(true); }
    })();
    return () => { active = false; };
  }, [t]);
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
  function updateLanguage(nextLanguage: string, nextMode: LanguageMode) {
    setLanguage(nextLanguage); setLanguageMode(nextMode);
    metadata.current.language = nextLanguage; metadata.current.languageMode = nextMode;
    if (draft) {
      const next = { ...draft, title, language: nextLanguage, languageMode: nextMode }; setDraft(next);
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
        timeout = setTimeout(() => resolve({ url: null, hasError: true, error: t('record.errNoCompletion') }), 5000);
      })]);
      sessionActive.current = false; setCapturing(false); setPaused(false);
      finalizePause();
      if (result.hasError || !result.url) throw new Error(result.error || t('record.errNoFile'));
      preserve(result.url);
      if (reason === 'check') setNotice(t('record.autoStopped'));
      if (process.env.EXPO_OS === 'ios') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      if (recorder.getStatus().canRecord && (recorder.isRecording || openPause.current)) check.current = previousCheck;
      else { sessionActive.current = false; setCapturing(false); setPaused(false); }
      setError(t('record.checkFailed', { message: errorMessage(e) }));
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
  }, [recorder, preserve, finalizePause, t]);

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
      AccessibilityInfo.announceForAccessibility(t('record.checkAnnounce', { count: countdown }));
    }
  }, [countdown, t]);

  function confirmPresence() {
    if (operating.current || !check.current) return;
    const next = confirmRecordingCheck(check.current, performance.now());
    if (!next) { void stop('check'); return; }
    check.current = next; setCountdown(null);
  }

  function pauseRecording() {
    if (operating.current || !sessionActive.current || openPause.current) return;
    if (check.current && recordingCheckStatus(check.current, performance.now()).phase === 'expired') { void stop('check'); return; }
    if (completedPauses.current.length >= 1000) { setError(t('record.logFull')); return; }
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
      if (!permission.granted) throw new Error(t('record.needMic'));
      // Ab Android 13 erscheint die Aufnahme-Benachrichtigung nur im
      // Benachrichtigungsbereich, wenn diese Berechtigung erteilt ist. Ohne sie
      // läuft die Aufnahme trotzdem weiter (Benachrichtigung nur im Task-Manager).
      if (process.env.EXPO_OS === 'android') {
        try { await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS); }
        catch { /* Die Benachrichtigung ist optional; die Aufnahme läuft weiter. */ }
      }
      // allowsBackgroundRecording hält die Aufnahme am Laufen, wenn die App in
      // den Hintergrund wandert. Auf Android zeigt der Foreground-Service dabei
      // eine dauerhafte Benachrichtigung, die sich nicht wegwischen lässt.
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, allowsBackgroundRecording: true });
      await recorder.prepareToRecordAsync();
      if (AppState.currentState !== 'active') throw new Error(t('record.needForeground'));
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
      if (!size) throw new Error(t('record.errEmptyFile'));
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
        const created = await api.uploadStart({ filename: draft.name, size, title: title.trim(), language, language_mode: languageMode, speakers, recording_pauses: draft.recordingPauses || [] });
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
          if (!bytes.length) throw new Error(t('record.errReadFile'));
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
      const next: Draft = { uri: destination.uri, name: file.name, mimeType: file.mimeType || 'application/octet-stream', size: file.size, title, language, languageMode, recordingPauses: [] };
      saveDraft(next); setDraft(next);
      setDraftSaved(true); setPauses([]); setNotice('');
    } catch (e) { setError(errorMessage(e)); }
    finally { operating.current = false; setBusy(false); }
  }
  function discard() {
    Alert.alert(t('record.discardTitle'), t('record.discardMessage'), [
      { text: t('record.discardKeep'), style: 'cancel' },
      { text: t('record.discardConfirm'), style: 'destructive', onPress: () => {
        try {
          if (draft && new File(draft.uri).exists) new File(draft.uri).delete();
          if (draftFile().exists) draftFile().delete();
          try { if (uploadStateFile().exists) uploadStateFile().delete(); } catch { /* Draft is already discarded. */ }
          setDraft(null); setLevels(emptyLevels()); setError(''); setNotice(''); setPauses([]);
        } catch (e) { setError(errorMessage(e)); }
      } },
    ]);
  }
  if (process.env.EXPO_OS === 'web') return <Screen><Text style={[type.title, { color: c.text }]}>{t('record.webOnlyTitle')}</Text><Text style={[type.body, { color: c.muted }]}>{t('record.webOnlyBody')}</Text></Screen>;
  const checkFrequency = checkPreferences.intervalMinutes === 1 ? t('record.checkEvery') : t('record.checkEveryN', { count: checkPreferences.intervalMinutes });
  return <><Screen accessibilityElementsHidden={countdown !== null} importantForAccessibility={countdown !== null ? 'no-hide-descendants' : 'auto'}>
    {!draftReady ? <Loading label={t('record.preparing')} /> : draft ? <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}><Icon name={draftSaved ? 'check' : 'alert'} color={draftSaved ? c.success : c.danger} /><Text style={[type.subhead, { color: draftSaved ? c.success : c.danger, flex: 1 }]}>{draftSaved ? t('record.draftSaved') : t('record.draftUnsaved')}</Text></View>
      <DraftPlayer uri={draft.uri} onError={e => setError(errorMessage(e))} />
      <Text numberOfLines={2} style={[type.caption, { color: c.muted }]}>{draft.name}</Text>
    </View> : <View style={{ paddingHorizontal: space.md, paddingVertical: space.lg, alignItems: 'center', backgroundColor: c.hero, borderRadius: radius.hero, borderCurve: 'continuous', gap: space.sm }}>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <View style={{ width: space.xs, height: space.xs, borderRadius: radius.pill, backgroundColor: capturing && !paused ? c.heroAccent : c.heroMuted }} />
        <Text testID="record-state" style={[type.subhead, { color: c.onHero, textAlign: 'center', flexShrink: 1 }]}>{paused ? t('record.paused') : capturing ? t('record.running') : t('record.ready')}</Text>
      </View>
      <Text accessibilityLabel={t('record.durationLabel', { time: timestamp(state.durationMillis) })} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.4}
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
      <Pressable testID="record-toggle" accessibilityRole="button" accessibilityLabel={capturing ? t('record.stopLabel') : t('record.startLabel')}
        accessibilityState={{ disabled: busy || !checkPreferences.ready, busy }} disabled={busy || !checkPreferences.ready} onPress={capturing ? () => { void stop(); } : start}
        style={{ alignItems: 'center', gap: space.xs, maxWidth: '100%' }}>
        {({ pressed }) => <>
          <Animated.View style={{ width: size.record, height: size.record, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center',
            backgroundColor: c.heroAccent, opacity: busy || !checkPreferences.ready ? 0.5 : pressed ? 0.8 : 1,
            transform: [{ scale: pressed && !reduced ? 0.97 : 1 }], transitionProperty: ['opacity', 'transform'], transitionDuration: reduced ? 0 : motion.press, transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) }}>
            <Icon name={capturing ? 'stop' : 'mic'} size={size.largeIcon} color={c.hero} />
          </Animated.View>
          <Text style={[type.headline, { color: c.onHero, textAlign: 'center' }]}>{capturing ? t('record.stopAndSave') : t('record.start')}</Text>
        </>}
      </Pressable>
      {capturing && <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }}
        testID={paused ? 'record-resume' : 'record-pause'} disabled={busy} onPress={paused ? resumeRecording : pauseRecording}
        style={({ pressed }) => ({ minHeight: size.touch, alignSelf: 'stretch', borderRadius: radius.lg, borderWidth: 1, borderColor: c.heroMuted,
          padding: space.xs, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, opacity: busy ? 0.5 : pressed ? 0.7 : 1 })}>
        <Icon name={paused ? 'play' : 'pause'} color={c.onHero} />
        <Text style={[type.headline, { color: c.onHero, flexShrink: 1, textAlign: 'center' }]}>{paused ? t('record.resume') : t('record.pause')}</Text>
      </Pressable>}
      {paused && <Text testID="record-pause-duration" style={[type.subhead, { color: c.heroMuted, textAlign: 'center', fontVariant: ['tabular-nums'] }]}>{t('record.pauseLive', { time: timestamp(pauseAge) })}</Text>}
    </View>}
    {!draft && !capturing && <Button title={t('record.importAudio')} icon="upload" variant="secondary" disabled={busy || !draftReady} onPress={pickAudio} testID="import-audio" />}
    {!!notice && <Text accessibilityLiveRegion="polite" testID="record-notice" style={[type.subhead, { color: c.text }]}>{notice}</Text>}
    <ErrorNotice message={error} onRetry={draft && !draftSaved ? () => {
      try { saveDraft(draft); setDraftSaved(true); setError(''); } catch (e) { setError(errorMessage(e)); }
    } : undefined} />
    {!draft && <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.xs }}><Icon name="info" size={size.smallIcon} color={c.muted} /><Text style={[type.caption, { color: c.muted, flex: 1 }]}>{!capturing && t('record.beforeInfo')}{t('record.leaveStops')}</Text></View>
      <Text style={[type.subhead, { color: c.muted }]}>{paused ? t('record.checkPaused') : t('record.checkActive', { frequency: checkFrequency })}</Text>
      {checkPreferences.readError && <ErrorNotice message={t('record.intervalLoadFailed', { count: checkPreferences.intervalMinutes })} />}
    </View>}
    {(draft?.recordingPauses?.length || pauses.length) > 0 && <View style={{ gap: space.xs }}>
      <Text style={[type.headline, { color: c.text }]}>{t('record.pauseLogTitle', { count: (draft?.recordingPauses || pauses).length })}</Text>
      {(draft?.recordingPauses || pauses).map((entry, index) => <Text key={index} style={[type.caption, { color: c.muted }]}>
        {t('record.pauseLine', { index: index + 1, position: timestamp(entry.audio_position_ms), duration: timestamp(entry.duration_ms), start: new Date(entry.started_at).toLocaleTimeString('de-CH'), end: new Date(entry.ended_at).toLocaleTimeString('de-CH') })}
      </Text>)}
    </View>}
    {!capturing && <View style={{ gap: space.lg }}>
      <Input label={t('record.titleLabel')} value={title} onChangeText={updateTitle} placeholder={t('record.titlePlaceholder')} maxLength={200} editable={!busy && !capturing} testID="record-title" />
      <LanguageField label={t('record.language')} language={language} languageMode={languageMode} onChange={updateLanguage}
        enabled={!busy && !capturing} accessibilityLabel={t('record.languageLabel')} testID="record-language" />
      {draft && <View style={{ gap: space.xxs }}>
        <Text style={[type.subhead, { color: c.muted }]}>{t('record.speakers')}</Text>
        <Host matchContents seedColor={c.accent}>
          <Picker selectedValue={draft.speakers ?? 0} onValueChange={updateSpeakers} enabled={!busy && !draft.speakersLocked}
            accessibilityLabel={t('record.speakersLabel')} testID="record-speakers">
            {speakerCounts.map(count => <Picker.Item key={count} value={count} label={count ? String(count) : t('record.auto')} />)}
          </Picker>
        </Host>
      </View>}
    </View>}
    {draft && <>
      {!configured && <Button title={t('record.connectServer')} icon="server" onPress={() => router.push('/settings/server')} />}
      <View style={{ gap: space.xs }}>
        <Button title={upload === null ? t('record.upload') : upload === 'preparing' ? t('record.uploadPreparing') : upload === 100 ? t('record.uploadFinishing') : t('record.uploadProgress', { percent: upload })}
          icon="upload" busy={busy} disabled={!configured} onPress={uploadRecording} testID="upload-recording" />
        {typeof upload === 'number' && <View accessible accessibilityRole="progressbar" accessibilityLabel={t('record.uploadLabel')} accessibilityValue={{ min: 0, max: 100, now: upload }}
          testID="upload-progress" style={{ height: space.xs, borderRadius: radius.pill, backgroundColor: c.inset, overflow: 'hidden' }}>
          <Animated.View style={{ width: `${upload}%`, height: '100%', backgroundColor: c.accent, borderRadius: radius.pill,
            transitionProperty: 'width', transitionDuration: reduced ? 0 : motion.feedback }} />
        </View>}
      </View>
      <Text style={[type.caption, { color: c.muted }]}>{t('record.uploadHint')}</Text>
      <Button title={t('record.discard')} variant="ghost" icon="trash" disabled={busy} onPress={discard} testID="discard-recording" />
    </>}
  </Screen>
    <Modal visible={countdown !== null && capturing} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => {}}
      onShow={() => { if (checkHeading.current) AccessibilityInfo.sendAccessibilityEvent(checkHeading.current, 'focus'); }}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.lg, backgroundColor: '#00000088' }}>
        <ScrollView accessibilityViewIsModal style={{ maxWidth: 440, width: '100%', flexGrow: 0, borderRadius: radius.xl, backgroundColor: c.surface }} contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <Text ref={checkHeading} accessible accessibilityRole="header" accessibilityLabel={t('record.checkHeadingLabel')} style={[type.title, { color: c.text }]}>{t('record.checkTitle')}</Text>
          <Text style={[type.body, { color: c.text }]}>{t('record.checkBody')}</Text>
          <Text testID="record-check-countdown" style={[type.heading, { color: c.accent }]}>{countdown ? t('record.checkCountdown', { count: countdown }) : t('record.checkEnding')}</Text>
          <Button title={t('record.continue')} icon="check" testID="record-check-confirm" disabled={busy || countdown === 0} onPress={confirmPresence} />
          <Button title={t('record.endRecording')} icon="stop" variant="secondary" testID="record-check-stop" busy={busy} onPress={() => { void stop(); }} />
        </ScrollView>
      </View>
    </Modal>
  </>;
}
