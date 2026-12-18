import { type ComponentRef, useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, type ScrollView, Share, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Button, Chip, FavoriteButton, EmptyState, ErrorNotice, IconButton, Input, Loading, Screen, Segmented } from '@/components/ui';
import { Icon } from '@/components/icon';
import { FolderPicker } from '@/components/folder-picker';
import { SpeakerAssignments } from '@/components/speaker-assignments';
import { StatusBadge } from '@/components/status-badge';
import { AnalysisContent } from '@/components/analysis-content';
import { useApi, useConnection } from '@/lib/connection';
import { activeStatuses, errorMessage, timestamp, type Folder, type RecordingPause, type SessionDetail } from '@/lib/types';
import { durationLabel, searchable } from '@/lib/presentation';
import { sourceSegment, sourceTime } from '@/lib/transcript-position';
import { radius, size, space, type, usePalette } from '@/theme';

function pauseTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('de-CH', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }) : 'Unbekannt';
}

function pauseDuration(ms: number) {
  const minutes = Math.floor(ms / 60_000);
  const seconds = (ms % 60_000) / 1000;
  return (minutes ? minutes + ' Min. ' : '') + seconds.toLocaleString('de-CH') + ' Sek.';
}

function RecordingLog({ pauses }: { pauses: RecordingPause[] }) {
  const c = usePalette();
  const [expanded, setExpanded] = useState(false);
  const label = 'Aufnahmeprotokoll · ' + pauses.length + (pauses.length === 1 ? ' Pause' : ' Pausen');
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
      <Text style={[type.subhead, { color: c.muted }]}>Während der Pausen wurde kein Ton aufgenommen. In der Audiodatei folgt der nächste Abschnitt direkt, ohne eingefügte Stille.</Text>
      {pauses.map((pause, index) => <View key={pause.started_at + '-' + index}
        style={{ borderTopWidth: 0.5, borderColor: c.line, paddingTop: space.sm, gap: space.xxs }}>
        <Text accessibilityRole="header" style={[type.headline, { color: c.text }]}>Pause {index + 1} · {pauseDuration(pause.duration_ms)}</Text>
        <Text style={[type.subhead, { color: c.text }]}>Position im Audio · {timestamp(pause.audio_position_ms)}</Text>
        <Text style={[type.subhead, { color: c.muted }]}>Beginn · {pauseTime(pause.started_at)}</Text>
        <Text style={[type.subhead, { color: c.muted }]}>Ende · {pauseTime(pause.ended_at)}</Text>
      </View>)}
    </View>}
  </View>;
}

export default function SessionScreen() {
  const c = usePalette();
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
  const source = useMemo(() => sourceSegment(detail?.segments ?? [], ms), [detail, ms]);
  const speakers = Array.from(new Set((detail?.segments || []).map(s => s.speaker_key || s.speaker_label || 'Sprecher')));
  const processing = !!detail && activeStatuses.has(detail.session.status);
  const analyzing = !!detail?.analyses.some(a => a.status === 'running');
  async function share() {
    if (!detail) return;
    const text = tab === 'transcript' ? detail.segments.map(s => (s.speaker_label || 'Sprecher') + ' · ' + timestamp(s.start_ms) + '\n' + s.text).join('\n\n')
      : detail.analyses.filter(a => a.content).map(a => a.title + '\n\n' + a.content).join('\n\n');
    try { await Share.share({ title: detail.session.title, message: detail.session.title + '\n\n' + text }); }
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
  function addTag() {
    if (!detail) return;
    const label = newTag.trim();
    if (!label) return;
    const list = (detail.tags || []).map(t => ({ label: t.label }));
    if (!list.some(t => t.label.toLowerCase() === label.toLowerCase())) list.push({ label });
    void saveSessionTags(list, true);
  }
  function removeTag(tagId: string) {
    if (!detail) return;
    void saveSessionTags((detail.tags || []).filter(t => t.id !== tagId).map(t => ({ label: t.label })));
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
    await api.deleteFolder(folderId);
    setFolders(list => list.filter(folder => folder.id !== folderId));
    if (detail?.session.folder_id === folderId) setDetail(current => current ? { ...current, session: { ...current.session, folder_id: null } } : current);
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
  return <Screen ref={scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); setRefresh(n => n + 1); }} tintColor={c.accent} colors={[c.accent]} />}>
    <Stack.Screen options={{ headerRight: () => <IconButton label={tab === 'transcript' ? 'Transkript teilen' : 'Auswertung teilen'} icon="share" onPress={share} disabled={tab === 'transcript' ? !detail?.segments.length : !detail?.analyses.some(a => !!a.content)} /> }} />
    {!configured ? <EmptyState title="Verbinde deinen Server" message="Damit du dieses Gespräch öffnen kannst, braucht Smemo eine Verbindung zu deinem Server."><Button title="Verbindung einrichten" onPress={() => router.push('/settings')} /></EmptyState>
      : !detail && !error ? <Loading label="Gespräch wird geöffnet …" /> : null}
    <ErrorNotice message={error} onRetry={() => setRefresh(n => n + 1)} />
    {detail && <>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          <StatusBadge status={detail.session.status} />
          <Pressable testID="session-tags" accessibilityLabel="Tags bearbeiten" accessibilityRole="button" accessibilityState={{ expanded: editing }}
            onPress={() => setEditing(value => !value)}
            style={{ flex: 1, minHeight: size.touch, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.xxs }}>
            <Icon name="tag" size={size.smallIcon} color={c.accent} />
            <Text numberOfLines={1} style={[type.subhead, { flexShrink: 1, color: c.text }]}>{editing ? 'Fertig' : detail.tags?.map(tag => tag.label).join(', ') || 'Tags'}</Text>
            <Icon name={editing ? 'chevronUp' : 'chevronDown'} size={size.smallIcon} color={c.muted} />
          </Pressable>
          <FavoriteButton favorite={!!detail.session.favorite} onPress={toggleFav} testID="session-fav" />
        </View>
        {editingTitle ? <View style={{ gap: space.sm }}>
          <Input label="Titel" value={titleDraft} onChangeText={setTitleDraft} autoFocus returnKeyType="done" onSubmitEditing={() => { void saveTitle(); }} editable={!busy} testID="session-title-input" />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title="Speichern" icon="check" onPress={() => { void saveTitle(); }} disabled={busy || !titleDraft.trim()} />
            <Button title="Abbrechen" variant="ghost" onPress={() => setEditingTitle(false)} disabled={busy} />
          </View>
        </View> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text selectable style={[type.title, { color: c.text, flex: 1 }]}>{detail.session.title}</Text>
          <IconButton label="Titel umbenennen" icon="edit" testID="session-rename" onPress={() => { setTitleDraft(detail.session.title); setEditingTitle(true); }} />
        </View>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          <Text style={[type.caption, { color: c.muted }]}>{new Date(detail.session.created_at).toLocaleDateString('de-CH', { day: 'numeric', month: 'long', year: 'numeric' })}</Text>
          <Text style={[type.caption, { color: c.muted }]}>{durationLabel(detail.session.duration_ms)}</Text>
          {!!speakers.length && <Text style={[type.caption, { color: c.muted }]}>{speakers.length} {speakers.length === 1 ? 'Stimme' : 'Stimmen'}</Text>}
        </View>
        <Pressable testID="session-folder" accessibilityRole="button" accessibilityLabel="Ordner wählen" onPress={() => setFolderOpen(true)}
          style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.xxs, paddingVertical: space.xxs, paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line }}>
          <Icon name="folder" size={size.smallIcon} color={c.muted} />
          <Text style={[type.caption, { color: c.text }]}>{detail.session.folder_id ? (folders.find(folder => folder.id === detail.session.folder_id)?.name || 'Ordner') : 'Ohne Ordner'}</Text>
        </Pressable>
      </View>
      {editing && <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, padding: space.sm, gap: space.xs }}>
        {!!detail.tags?.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {detail.tags.map(tag => <Chip key={tag.id} label={tag.label} removable disabled={savingTags}
            accessibilityLabel={'Tag ' + tag.label + ' entfernen'} onPress={() => removeTag(tag.id)} />)}
        </View>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <TextInput value={newTag} editable={!savingTags} onChangeText={setNewTag} onSubmitEditing={addTag} placeholder="Neuer Tag" placeholderTextColor={c.muted} accessibilityLabel="Neuer Tag" testID="tag-input"
            style={[type.body, { color: c.text, minHeight: size.touch, paddingHorizontal: space.sm, flex: 1, backgroundColor: c.bg, borderRadius: radius.md }]} />
          <IconButton icon="plus" label="Tag hinzufügen" testID="tag-add" disabled={savingTags || !newTag.trim()} onPress={addTag} />
        </View>
      </View>}
      {processing && <View style={{ backgroundColor: c.tint, padding: space.lg, gap: space.sm, borderRadius: radius.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}><Icon name="wave" color={c.accent} /><Text style={[type.headline, { color: c.text, flex: 1 }]}>{detail.session.stage_message || 'Dein Gespräch wird verarbeitet'}</Text></View>
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: detail.session.progress }} style={{ height: space.xxs, backgroundColor: c.inset, borderRadius: radius.pill, overflow: 'hidden' }}><View style={{ width: Math.max(0, Math.min(100, detail.session.progress)) + '%' as `${number}%`, height: '100%', backgroundColor: c.accent }} /></View>
        <Text style={[type.caption, { color: c.muted }]}>Du kannst diese Ansicht verlassen. Die Verarbeitung läuft auf deinem Server weiter.</Text>
      </View>}
      <ErrorNotice message={detail.session.error || ''} />
      {detail.session.status === 'failed' && <Button title="Erneut verarbeiten" icon="retry" busy={busy} onPress={async () => {
        setBusy(true);
        try { await api.reprocess(id); setRefresh(n => n + 1); } catch (e) { setError(errorMessage(e)); }
        finally { setBusy(false); }
      }} />}
      {!!detail.clusters?.length && !processing && <SpeakerAssignments key={id} detail={detail} onSaved={updated => {
        setDetail(updated);
        setRefresh(value => value + 1);
      }} />}
      <Segmented value={tab} onChange={setTab} testID="detail-tab" options={[{ value: 'overview', label: 'Auswertungen' }, { value: 'transcript', label: 'Transkript' }]} />
      {tab === 'overview' ? <>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          <Chip label="Im Chat fragen" icon="chat" disabled={!detail.segments.length || busy} testID="chat-ask" onPress={askChat} />
          <Chip label="Neue Auswertung" icon="plus" disabled={!detail.segments.length || processing || analyzing} testID="new-analysis" onPress={() => router.push({ pathname: '/analysis/[id]', params: { id } })} />
        </View>
        {!!detail.recording_pauses?.length && <RecordingLog pauses={detail.recording_pauses} />}
        {detail.analyses.map(analysis => <View key={analysis.id} style={{ backgroundColor: c.surface, borderRadius: radius.xl, borderCurve: 'continuous', padding: space.xl, gap: space.lg }}>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}><View style={{ padding: space.xs, backgroundColor: c.violetTint, borderRadius: radius.sm }}><Icon name="sparkle" color={c.violet} size={size.smallIcon} /></View><Text style={[type.headline, { color: c.text, flex: 1 }]}>{analysis.title}</Text></View>
          {analysis.status === 'running' && <Loading label="Deine KI arbeitet auf dem Server …" />}
          {!!analysis.content && <AnalysisContent content={analysis.content} />}
          <ErrorNotice message={analysis.error} />
        </View>)}
        {!detail.analyses.length && <EmptyState title="Mach mehr aus deinem Gespräch." message={processing ? 'Sobald das Transkript fertig ist, kannst du eine Auswertung erstellen.' : 'Lass dir eine Zusammenfassung, Aufgaben oder Entscheidungen herausarbeiten.'} icon="sparkle" />}
      </> : <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.lg, backgroundColor: c.surface }}>
          <Icon name="search" color={c.muted} /><TextInput accessibilityLabel="Im Transkript suchen" testID="transcript-search" placeholder="Im Gespräch suchen …" placeholderTextColor={c.muted}
            value={query} onChangeText={setQuery} style={[type.body, { color: c.text, flex: 1, paddingVertical: space.md, minHeight: size.button }]} />
          {!!query && <IconButton label="Suche löschen" icon="close" onPress={() => setQuery('')} />}
        </View>
        {!!query && <Text style={[type.caption, { color: c.muted }]}>{segments.length} {segments.length === 1 ? 'passender Abschnitt' : 'passende Abschnitte'}</Text>}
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
          <View style={{ width: size.avatar, height: size.avatar, borderRadius: radius.pill, backgroundColor: speakers.indexOf(segment.speaker_key || segment.speaker_label || 'Sprecher') % 2 ? c.violetTint : c.tint, alignItems: 'center', justifyContent: 'center' }}><Icon name="person" color={speakers.indexOf(segment.speaker_key || segment.speaker_label || 'Sprecher') % 2 ? c.violet : c.accent} size={size.smallIcon} /></View>
          <View style={{ flex: 1, gap: space.xs }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, alignItems: 'center' }}><Text style={[type.headline, { color: c.text }]}>{segment.speaker_label || 'Sprecher'}</Text><Text style={[type.caption, { color: c.muted, fontVariant: ['tabular-nums'] }]}>{timestamp(segment.start_ms)}</Text></View><Text selectable style={[type.body, { color: c.text }]}>{segment.text}</Text></View>
        </View>;
        })}
        {!segments.length && <EmptyState title={query ? 'Nichts gefunden' : 'Das Transkript folgt.'} message={query ? 'Versuche einen anderen Begriff oder suche nach einem Sprecher.' : 'Nach der Verarbeitung erscheinen hier alle gesprochenen Abschnitte.'} icon={query ? 'search' : 'text'} />}
      </>}
    </>}
    {detail && <FolderPicker visible={folderOpen} folders={folders} selected={detail.session.folder_id ?? null} title="Gespräch verschieben"
      onClose={() => setFolderOpen(false)} onSelect={folderId => { void moveTo(folderId); }}
      onCreate={createFolder} onRename={renameFolder} onDelete={deleteFolder} />}
  </Screen>;
}
