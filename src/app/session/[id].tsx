import { ChatTagEditor } from '@/components/chat-tag-editor';
import { type ComponentRef, useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, type ScrollView, Share, Text, TextInput, View } from 'react-native';
import { Host, Picker } from '@expo/ui';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Button, Chip, FavoriteButton, EmptyState, ErrorNotice, IconButton, Input, Loading, Screen, Segmented } from '@/components/ui';
import { LanguageField } from '@/components/language-field';
import { Icon } from '@/components/icon';
import { FolderPicker } from '@/components/folder-picker';
import { SpeakerAssignments } from '@/components/speaker-assignments';
import { VoiceWizard } from '@/components/voice-wizard';
import { StatusBadge } from '@/components/status-badge';
import { AnalysisContent } from '@/components/analysis-content';
import { useApi, useConnection } from '@/lib/connection';
import { useSettings } from '@/lib/settings';
import { activeStatuses, errorMessage, timestamp, type Analysis, type Folder, type LanguageMode, type RecordingPause, type SessionDetail, type SpeakerVariant } from '@/lib/types';
import { isLanguageCode, languageFlag, languageLabelKeys } from '@/lib/languages';
import { folderPaths } from '@/lib/folders';
import { durationLabel, searchable } from '@/lib/presentation';
import { sourceSegment, sourceTime } from '@/lib/transcript-position';
import { radius, size, space, type, usePalette } from '@/theme';

function pauseTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('de-CH', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }) : '';
}

const speakerCounts = Array.from({ length: 21 }, (_, count) => count);

function RecordingLog({ pauses }: { pauses: RecordingPause[] }) {
  const c = usePalette();
  const { t } = useSettings();
  const [expanded, setExpanded] = useState(false);
  const noun = pauses.length === 1 ? t('session.pauseNounOne') : t('session.pauseNounMany');
  const label = t('session.pauseLog', { count: pauses.length, noun });
  function duration(ms: number) {
    const minutes = Math.floor(ms / 60_000);
    const seconds = (ms % 60_000) / 1000;
    return (minutes ? t('session.minutesShort', { count: minutes }) : '') + t('session.secondsShort', { seconds: seconds.toLocaleString('de-CH') });
  }
  return <View style={{ backgroundColor: c.surface, borderRadius: radius.lg }}>
    {/* The native Collapsible has no minimum touch height for its disclosure header. */}
    <Pressable testID="recording-log" accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}
      style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.xs,
        paddingHorizontal: space.md, paddingVertical: space.sm, opacity: pressed ? 0.65 : 1 })}>
      <Icon name="pause" color={c.accent} size={size.smallIcon} />
      <Text style={[type.subhead, { color: c.text, flex: 1 }]}>{label}</Text>
      <Icon name={expanded ? 'chevronUp' : 'chevronDown'} color={c.muted} size={size.smallIcon} />
    </Pressable>
    {expanded && <View style={{ paddingHorizontal: space.md, paddingBottom: space.md, gap: space.sm }}>
      <Text style={[type.subhead, { color: c.muted }]}>{t('session.pauseExplain')}</Text>
      {pauses.map((pause, index) => <View key={pause.started_at + '-' + index}
        style={{ borderTopWidth: 0.5, borderColor: c.line, paddingTop: space.sm, gap: space.xxs }}>
        <Text accessibilityRole="header" style={[type.headline, { color: c.text }]}>{t('session.pauseIndex', { index: index + 1, duration: duration(pause.duration_ms) })}</Text>
        <Text style={[type.subhead, { color: c.text }]}>{t('session.pauseAudioPosition', { time: timestamp(pause.audio_position_ms) })}</Text>
        <Text style={[type.subhead, { color: c.muted }]}>{t('session.pauseStart', { time: pauseTime(pause.started_at) || t('session.pauseUnknown') })}</Text>
        <Text style={[type.subhead, { color: c.muted }]}>{t('session.pauseEnd', { time: pauseTime(pause.ended_at) || t('session.pauseUnknown') })}</Text>
      </View>)}
    </View>}
  </View>;
}

export default function SessionScreen() {
  const c = usePalette();
  const { t, language } = useSettings();
  const { id, start_ms } = useLocalSearchParams<{ id: string; start_ms?: string }>();
  const ms = sourceTime(start_ms);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const jumped = useRef(false);
  const [editing, setEditing] = useState(false);
  const [savingTags, setSavingTags] = useState(false);
  const api = useApi();
  const { configured } = useConnection();
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [folders, setFolders] = useState<Folder[]>([]);
  const [folderOpen, setFolderOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'overview' | 'transcript'>(ms === undefined ? 'overview' : 'transcript');
  const [query, setQuery] = useState('');
  const [wizardOpen, setWizardOpen] = useState(false);
  // Verarbeitungs-Vorgaben; null bedeutet „noch nicht geändert“.
  const [languageDraft, setLanguageDraft] = useState<string | null>(null);
  const [languageModeDraft, setLanguageModeDraft] = useState<LanguageMode | null>(null);
  const [speakerDraft, setSpeakerDraft] = useState<number | null>(null);
  const [pending, setPending] = useState<'' | 'reprocess' | 'rediarize' | 'variant'>('');
  useFocusEffect(useCallback(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    if (!configured || !id) return;
    async function load() {
      try {
        const data = await api.detail(id);
        if (!active) return;
        setDetail(data); setError('');
        if (activeStatuses.has(data.session.status) || data.analyses.some(a => a.status === 'running')) timer = setTimeout(load, 2500);
      } catch (e) { if (active) setError(errorMessage(e)); }
      finally { if (active) setRefreshing(false); }
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
    // Returning from the native template sheet or refreshing restarts polling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, id, configured, refresh]));
  useFocusEffect(useCallback(() => {
    if (!configured) { setFolders([]); return; }
    let active = true;
    api.folders().then(data => { if (active) setFolders(data.folders); }).catch(() => { /* optional */ });
    return () => { active = false; };
  }, [api, configured]));
  const segments = useMemo(() => (detail?.segments || []).filter(segment => searchable(segment.text + ' ' + segment.speaker_label).includes(searchable(query))), [detail, query]);
  const paths = useMemo(() => folderPaths(folders), [folders]);
  const folderPath = detail?.session.folder_id ? paths.get(detail.session.folder_id) ?? '' : '';
  const source = useMemo(() => sourceSegment(detail?.segments ?? [], ms), [detail, ms]);
  const speakers = Array.from(new Set((detail?.segments || []).map(s => s.speaker_key || s.speaker_label || '')));
  const processing = !!detail && activeStatuses.has(detail.session.status);
  const analyzing = !!detail?.analyses.some(a => a.status === 'running');
  const variants = detail?.variants ?? [];
  const hasFast = variants.includes('fast');
  const hasWord = variants.includes('word');
  const activeVariant: SpeakerVariant = detail?.session.active_variant ?? 'fast';
  const sessionLanguage = detail?.session.language ?? detail?.session.processed_language ?? '';
  const sessionMode: LanguageMode = detail?.session.language_mode === 'multi' ? 'multi' : 'single';
  const languageValue = languageDraft ?? sessionLanguage;
  const languageModeValue = languageModeDraft ?? sessionMode;
  const processedMode: LanguageMode = detail?.session.processed_language_mode === 'multi' ? 'multi' : 'single';
  const speakerValue = speakerDraft ?? detail?.session.processed_speaker_count ?? 0;
  const reprocessChanged = !!detail && (languageValue !== (detail.session.processed_language ?? '') ||
    languageModeValue !== processedMode ||
    speakerValue !== (detail.session.processed_speaker_count ?? 0));
  // Wort-genau wird nur vorgeschlagen, wenn bisher schnell gerechnet wurde.
  const wordSuggested = detail?.session.speaker_mode === 'fast' && !hasWord;
  // Jede fertige Auswertung lässt sich direkt an ihrer Karte teilen. Der Knopf
  // in der Kopfzeile teilt dagegen alles auf einmal und ist nur sinnvoll, wenn
  // es genau einen Eintrag gibt – oder beim Transkript als Ganzes.
  const shareableAnalyses = detail?.analyses.filter(a => !!a.content).length ?? 0;
  const showHeaderShare = tab === 'transcript' ? !!detail?.segments.length : shareableAnalyses === 1;
  async function share() {
    if (!detail) return;
    const text = tab === 'transcript' ? detail.segments.map(s => (s.speaker_label || t('session.speaker')) + ' · ' + timestamp(s.start_ms) + '\n' + s.text).join('\n\n')
      : detail.analyses.filter(a => a.content).map(a => a.title + '\n\n' + a.content).join('\n\n');
    try { await Share.share({ title: detail.session.title, message: detail.session.title + '\n\n' + text }); }
    catch (e) { setError(errorMessage(e)); }
  }
  // Einzelne Auswertung teilen: Das System-Sheet bietet E-Mail, WhatsApp & Co.
  async function shareAnalysis(analysis: Analysis) {
    if (!detail || !analysis.content) return;
    const title = [detail.session.title, analysis.title].filter(Boolean).join(' – ');
    try { await Share.share({ title, message: title + '\n\n' + analysis.content }); }
    catch (e) { setError(errorMessage(e)); }
  }
  async function askChat() {
    try {
      setBusy(true);
      const data = await api.createChat({ context_session_ids: [String(id)], title: detail?.session.title || '' });
      router.push({ pathname: '/chat/[id]', params: { id: data.chat.id } });
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  async function saveSessionTags(tags: { label: string }[], added = false) {
    if (!detail || savingTags) return;
    setSavingTags(true);
    try {
      const data = await api.setSessionTags(detail.session.id, tags);
      if (added) setNewTag('');
      setError('');
      setDetail(current => current ? { ...current, tags: data.tags } : current);
    } catch (e) { setError(errorMessage(e)); }
    finally { setSavingTags(false); }
  }
  async function moveTo(folderId: string | null) {
    if (!detail) return;
    try {
      await api.moveSessions([detail.session.id], folderId);
      setDetail(current => current ? { ...current, session: { ...current.session, folder_id: folderId } } : current);
    } catch (e) { setError(errorMessage(e)); }
  }
  async function createFolder(name: string) {
    const data = await api.createFolder({ name });
    setFolders(list => [...list, data.folder].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase(), 'de')));
  }
  async function renameFolder(folderId: string, name: string) {
    const data = await api.updateFolder(folderId, { name });
    setFolders(list => list.map(folder => folder.id === data.folder.id ? data.folder : folder));
  }
  async function deleteFolder(folderId: string) {
    const parent = folders.find(folder => folder.id === folderId)?.parent_id ?? null;
    await api.deleteFolder(folderId);
    setFolders(list => list.filter(folder => folder.id !== folderId).map(folder =>
      folder.parent_id === folderId ? { ...folder, parent_id: parent } : folder));
    if (detail?.session.folder_id === folderId) setDetail(current => current ? { ...current, session: { ...current.session, folder_id: parent } } : current);
  }
  async function saveTitle() {
    if (!detail) return;
    const title = titleDraft.trim();
    if (!title || title === detail.session.title) { setEditingTitle(false); return; }
    try {
      const data = await api.updateSession(detail.session.id, { title });
      setDetail(current => current ? { ...current, session: data.session } : current);
      setEditingTitle(false);
    } catch (e) { setError(errorMessage(e)); }
  }
  async function toggleFav() {
    if (!detail) return;
    try {
      const data = await api.updateSession(detail.session.id, { favorite: !detail.session.favorite });
      setDetail(current => current ? { ...current, session: data.session } : current);
    } catch (e) { setError(errorMessage(e)); }
  }
  async function switchVariant(variant: SpeakerVariant) {
    if (!detail || detail.session.active_variant === variant) return;
    setPending('variant');
    try {
      const updated = await api.setActiveVariant(detail.session.id, variant);
      setDetail(updated);
      setError('');
    } catch (e) { setError(errorMessage(e)); }
    finally { setPending(''); }
  }
  async function runReprocess() {
    if (!detail) return;
    setPending('reprocess');
    try {
      const updated = await api.reprocess(detail.session.id, { language: languageValue, speakers: speakerValue, language_mode: languageModeValue });
      setDetail(updated);
      setRefresh(n => n + 1);
    } catch (e) { setError(errorMessage(e)); }
    finally { setPending(''); }
  }
  async function runRediarize(wordAlignment: boolean) {
    if (!detail) return;
    setPending('rediarize');
    try {
      const updated = await api.rediarize(detail.session.id, { speakers: speakerValue, word_alignment: wordAlignment });
      setDetail(updated);
      setRefresh(n => n + 1);
    } catch (e) { setError(errorMessage(e)); }
    finally { setPending(''); }
  }
  function confirmDeleteAnalysis(analysis: Analysis) {
    const title = analysis.title || t('session.tabAnalyses');
    const running = analysis.status === 'running';
    Alert.alert(
      running ? t('session.analysisCancelTitle') : t('session.analysisDeleteTitle'),
      t(running ? 'session.analysisCancel' : 'session.analysisDelete', { title }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.delete'), style: 'destructive', onPress: () => { void removeAnalysis(analysis.id); } },
      ],
    );
  }
  async function removeAnalysis(analysisId: string) {
    try { await api.deleteAnalysis(analysisId); setRefresh(n => n + 1); }
    catch (e) { setError(errorMessage(e)); }
  }
  return <Screen ref={scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); setRefresh(n => n + 1); }} tintColor={c.accent} colors={[c.accent]} />}>
    <Stack.Screen options={{ headerRight: () => showHeaderShare ? <IconButton label={tab === 'transcript' ? t('session.shareTranscript') : t('session.shareAnalysis')} icon="share" onPress={share} /> : null }} />
    {!configured ? <EmptyState title={t('session.connectTitle')} message={t('session.connectMessage')}><Button title={t('session.connectButton')} onPress={() => router.push('/settings/server')} /></EmptyState>
      : !detail && !error ? <Loading label={t('session.loading')} /> : null}
    <ErrorNotice message={error} onRetry={() => setRefresh(n => n + 1)} />
    {detail && <>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          <StatusBadge status={detail.session.status} />
          <Pressable testID="session-tags" accessibilityLabel={t('session.tagsEdit')} accessibilityRole="button" accessibilityState={{ expanded: editing }}
            onPress={() => setEditing(value => !value)}
            style={{ flex: 1, minHeight: size.touch, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.xxs }}>
            <Icon name="tag" size={size.smallIcon} color={c.accent} />
            <Text numberOfLines={1} style={[type.subhead, { flexShrink: 1, color: c.text }]}>{editing ? t('common.done') : detail.tags?.map(tag => tag.label).join(', ') || t('chat.tags')}</Text>
            <Icon name={editing ? 'chevronUp' : 'chevronDown'} size={size.smallIcon} color={c.muted} />
          </Pressable>
          <FavoriteButton favorite={!!detail.session.favorite} onPress={toggleFav} testID="session-fav" />
        </View>
        {editingTitle ? <View style={{ gap: space.sm }}>
          <Input label={t('session.titleLabel')} maxLength={200} value={titleDraft} onChangeText={setTitleDraft} autoFocus returnKeyType="done" onSubmitEditing={() => { void saveTitle(); }} editable={!busy} testID="session-title-input" />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title={t('common.save')} icon="check" onPress={() => { void saveTitle(); }} disabled={busy || !titleDraft.trim()} />
            <Button title={t('common.cancel')} variant="ghost" onPress={() => setEditingTitle(false)} disabled={busy} />
          </View>
        </View> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text selectable style={[type.title, { color: c.text, flex: 1 }]}>{detail.session.title}</Text>
          <IconButton label={t('session.rename')} icon="edit" testID="session-rename" onPress={() => { setTitleDraft(detail.session.title); setEditingTitle(true); }} />
        </View>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          <Text style={[type.caption, { color: c.muted }]}>{new Date(detail.session.created_at).toLocaleDateString('de-CH', { day: 'numeric', month: 'long', year: 'numeric' })}</Text>
          <Text style={[type.caption, { color: c.muted }]}>{durationLabel(detail.session.duration_ms, language)}</Text>
          {!!speakers.length && <Text style={[type.caption, { color: c.muted }]}>{speakers.length} {speakers.length === 1 ? t('session.voiceOne') : t('session.voiceMany')}</Text>}
        </View>
        <Pressable testID="session-folder" accessibilityRole="button" accessibilityLabel={t('session.folderChoose')} onPress={() => setFolderOpen(true)}
          style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.xxs, minHeight: size.touch, paddingVertical: space.xxs, paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line }}>
          <Icon name="folder" size={size.smallIcon} color={c.muted} />
          <Text style={[type.caption, { color: c.text }]}>{folderPath || (detail.session.folder_id ? t('home.folders') : t('session.noFolder'))}</Text>
        </Pressable>
      </View>
      {editing && <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: space.sm, gap: space.xs }}>
        <ChatTagEditor tags={detail.tags || []} value={newTag} onChangeText={setNewTag} disabled={savingTags} onSave={saveSessionTags} />
      </View>}
      {processing && <View style={{ backgroundColor: c.tint, padding: space.lg, gap: space.sm, borderRadius: radius.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="wave" color={c.accent} /><Text style={[type.headline, { color: c.text, flex: 1 }]}>{detail.session.stage_message || t('session.processing')}</Text></View>
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: detail.session.progress }} style={{ height: space.xxs, backgroundColor: c.inset, borderRadius: radius.pill, overflow: 'hidden' }}><View style={{ width: Math.max(0, Math.min(100, detail.session.progress)) + '%' as `${number}%`, height: '100%', backgroundColor: c.accent }} /></View>
        <Text style={[type.caption, { color: c.muted }]}>{t('session.processingNote')}</Text>
      </View>}
      <ErrorNotice message={detail.session.error || ''} />
      {detail.session.status === 'failed' && <Button title={t('session.reprocess')} icon="retry" busy={busy} onPress={async () => {
        setBusy(true);
        try { await api.reprocess(id); setRefresh(n => n + 1); } catch (e) { setError(errorMessage(e)); }
        finally { setBusy(false); }
      }} />}
      {!processing && variants.length > 0 && <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: space.md, gap: space.md }}>
        <Text style={[type.headline, { color: c.text }]}>{t('session.processingSection')}</Text>
        {hasFast && hasWord && <View style={{ gap: space.xs }}>
          <Text style={[type.subhead, { color: c.muted }]}>{t('session.variantTitle')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            <Chip label={t('session.variantFast')} selected={activeVariant === 'fast'} disabled={pending !== ''} testID="variant-fast" onPress={() => { void switchVariant('fast'); }} />
            <Chip label={t('session.variantWord')} selected={activeVariant === 'word'} disabled={pending !== ''} testID="variant-word" onPress={() => { void switchVariant('word'); }} />
          </View>
          <Text style={[type.caption, { color: c.muted }]}>{t('session.variantActive', { variant: activeVariant === 'word' ? t('session.variantWord') : t('session.variantFast') })}</Text>
          <Text style={[type.caption, { color: c.muted }]}>{t('session.variantHint')}</Text>
        </View>}
        <View style={{ gap: space.xs }}>
          <LanguageField label={t('session.language')} language={languageValue} languageMode={languageModeValue}
            onChange={(nextLanguage, nextMode) => { setLanguageDraft(nextLanguage); setLanguageModeDraft(nextMode); }}
            enabled={pending === ''} accessibilityLabel={t('session.language')} testID="session-language" />
          <Text style={[type.caption, { color: c.muted }]}>
            {isLanguageCode(languageValue) ? t(languageLabelKeys[languageValue])
              : languageModeValue === 'multi' ? t('session.langAutoMulti') : t('session.langAutoSingle')}
          </Text>
        </View>
        <View style={{ gap: space.xs }}>
          <Text style={[type.subhead, { color: c.muted }]}>{t('session.speakers')}</Text>
          <Host matchContents seedColor={c.accent}>
            <Picker selectedValue={speakerValue} onValueChange={value => setSpeakerDraft(Number(value))} enabled={pending === ''}
              accessibilityLabel={t('session.speakers')} testID="session-speakers">
              {speakerCounts.map(count => <Picker.Item key={count} value={count} label={count ? String(count) : t('record.auto')} />)}
            </Picker>
          </Host>
        </View>
        <View style={{ gap: space.xs }}>
          <Button title={t('session.reprocessNow')} icon="retry" busy={pending === 'reprocess'} disabled={pending !== '' || !reprocessChanged}
            onPress={() => { void runReprocess(); }} testID="session-reprocess" />
          <Text style={[type.caption, { color: c.muted }]}>{reprocessChanged ? t('session.reprocessReady') : t('session.reprocessHint')}</Text>
        </View>
        <View style={{ gap: space.xs }}>
          <Button title={wordSuggested ? t('session.rediarizeWord') : t('session.rediarize')} variant="secondary" icon="wave"
            busy={pending === 'rediarize'} disabled={pending !== ''} onPress={() => { void runRediarize(wordSuggested); }} testID="session-rediarize" />
          <Text style={[type.caption, { color: c.muted }]}>{wordSuggested ? t('session.rediarizeWordHint') : t('session.rediarizeHint')}</Text>
        </View>
        <Button title={t('wizard.title')} icon="person" variant="secondary" disabled={!detail.clusters?.length || pending !== ''}
          onPress={() => setWizardOpen(true)} testID="session-voice-wizard" />
      </View>}
      {!!detail.clusters?.length && !processing && <SpeakerAssignments key={id} detail={detail} onSaved={updated => {
        setDetail(updated);
        setRefresh(value => value + 1);
      }} />}
      <Segmented value={tab} onChange={setTab} testID="detail-tab" options={[{ value: 'overview', label: t('session.tabAnalyses') }, { value: 'transcript', label: t('session.tabTranscript') }]} />
      {tab === 'overview' ? <>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          <Chip label={t('session.askChat')} icon="chat" disabled={!detail.segments.length || busy} testID="chat-ask" onPress={askChat} />
          <Chip label={t('session.newAnalysis')} icon="plus" disabled={!detail.segments.length || processing || analyzing} testID="new-analysis" onPress={() => router.push({ pathname: '/analysis/[id]', params: { id } })} />
        </View>
        {!!detail.recording_pauses?.length && <RecordingLog pauses={detail.recording_pauses} />}
        {detail.analyses.map(analysis => <View key={analysis.id} style={{ backgroundColor: c.surface, borderRadius: radius.xl, borderCurve: 'continuous', padding: space.xl, gap: space.lg }}>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}><View style={{ padding: space.xs, backgroundColor: c.violetTint, borderRadius: radius.sm }}><Icon name="sparkle" color={c.violet} size={size.smallIcon} /></View><Text style={[type.headline, { color: c.text, flex: 1 }]}>{analysis.title}</Text>
            {!!analysis.content && <IconButton label={t('session.shareAnalysisLabel', { title: analysis.title })} icon="share" testID={'analysis-share-' + analysis.id} onPress={() => { void shareAnalysis(analysis); }} />}
            <IconButton label={t('session.analysisDeleteLabel', { title: analysis.title })} icon="trash" testID={'analysis-delete-' + analysis.id} onPress={() => confirmDeleteAnalysis(analysis)} /></View>
          {analysis.status === 'running' && <Loading label={t('session.analysisRunning')} />}
          {!!analysis.content && <AnalysisContent content={analysis.content} />}
          <ErrorNotice message={analysis.error} />
        </View>)}
        {!detail.analyses.length && <EmptyState title={t('session.noAnalysisTitle')} message={processing ? t('session.noAnalysisProcessing') : t('session.noAnalysisHint')} icon="sparkle" />}
      </> : <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.lg, backgroundColor: c.surface }}>
          <Icon name="search" color={c.muted} /><TextInput accessibilityLabel={t('session.searchLabel')} testID="transcript-search" placeholder={t('session.searchPlaceholder')} placeholderTextColor={c.muted}
            value={query} onChangeText={setQuery} style={[type.body, { color: c.text, flex: 1, paddingVertical: space.md, minHeight: size.button }]} />
          {!!query && <IconButton label={t('search.clear')} icon="close" onPress={() => setQuery('')} />}
        </View>
        {!!query && <Text style={[type.caption, { color: c.muted }]}>{segments.length === 1 ? t('session.matchOne', { count: segments.length }) : t('session.matchMany', { count: segments.length })}</Text>}
        {detail.session.language_mode === 'multi' && <Text style={[type.caption, { color: c.muted }]}>{t('session.multiHint')}</Text>}
        {segments.map(segment => {
          const highlighted = segment === source;
          return <View key={segment.id} testID={highlighted ? 'transcript-source' : undefined}
            onLayout={highlighted ? event => {
              if (jumped.current || query) return;
              jumped.current = true;
              const y = Math.max(0, event.nativeEvent.layout.y - space.lg);
              requestAnimationFrame(() => scroll.current?.scrollTo({ y, animated: false }));
            } : undefined}
            style={{ ...(highlighted && { backgroundColor: c.tint, padding: space.sm, borderRadius: radius.md }), flexDirection: 'row', gap: space.md, paddingBottom: space.lg, borderBottomWidth: 0.5, borderColor: c.line }}>
          <View style={{ width: size.avatar, height: size.avatar, borderRadius: radius.pill, backgroundColor: speakers.indexOf(segment.speaker_key || segment.speaker_label || '') % 2 ? c.violetTint : c.tint, alignItems: 'center', justifyContent: 'center' }}><Icon name="person" color={speakers.indexOf(segment.speaker_key || segment.speaker_label || '') % 2 ? c.violet : c.accent} size={size.smallIcon} /></View>
          <View style={{ flex: 1, gap: space.xs }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, alignItems: 'center' }}><Text style={[type.headline, { color: c.text }]}>{segment.speaker_label || t('session.speaker')}</Text><Text style={[type.caption, { color: c.muted, fontVariant: ['tabular-nums'] }]}>{timestamp(segment.start_ms)}</Text>{detail.session.language_mode === 'multi' && segment.language ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs, paddingHorizontal: space.xs, borderRadius: radius.pill, backgroundColor: c.inset }}>{!!languageFlag(segment.language) && <Text style={[type.caption, { color: c.muted }]}>{languageFlag(segment.language)}</Text>}<Text style={[type.caption, { color: c.muted }]}>{segment.language}</Text></View> : null}</View><Text selectable style={[type.body, { color: c.text }]}>{segment.text}</Text></View>
        </View>;
        })}
        {!segments.length && <EmptyState title={query ? t('session.notFoundTitle') : t('session.transcriptComingTitle')} message={query ? t('session.notFoundMessage') : t('session.transcriptComingMessage')} icon={query ? 'search' : 'text'} />}
      </>}
    </>}
    {detail && <FolderPicker visible={folderOpen} folders={folders} selected={detail.session.folder_id ?? null} title={t('session.moveTitle')}
      onClose={() => setFolderOpen(false)} onSelect={folderId => { void moveTo(folderId); }}
      onCreate={createFolder} onRename={renameFolder} onDelete={deleteFolder} />}
    {detail && wizardOpen && <VoiceWizard detail={detail} onSaved={updated => {
      setDetail(updated);
      setRefresh(value => value + 1);
    }} onClose={() => setWizardOpen(false)} />}
  </Screen>;
}
