import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, Chip, FavoriteButton, contentStyle, EmptyState, ErrorNotice, IconButton, Loading, Segmented } from '@/components/ui';
import { Icon } from '@/components/icon';
import { FolderPicker } from '@/components/folder-picker';
import { StatusBadge } from '@/components/status-badge';
import { useApi, useConnection } from '@/lib/connection';
import { activeStatuses, errorMessage, statusLabels, type Folder, type Session } from '@/lib/types';
import { durationLabel, searchable, shortDate } from '@/lib/presentation';
import { availableTags, clearFilters, hasFilters, matchesMetadata } from '@/lib/list-filters';
import { radius, size, space, type, usePalette } from '@/theme';

// undefined = alle Ordner, null = „Ohne Ordner“, string = Ordner-ID.
type FolderFilter = string | null | undefined;

export default function HomeScreen() {
  const c = usePalette();
  const api = useApi();
  const { configured } = useConnection();
  const previousApi = useRef(api);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [filters, setFilters] = useState(clearFilters);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [activeFolder, setActiveFolder] = useState<FolderFilter>(undefined);
  const [folderOpen, setFolderOpen] = useState(false);
  const { query, favorites, tag } = filters;
  const filtered = hasFilters(filters);
  const tags = useMemo(() => availableTags(sessions || []), [sessions]);
  const reset = () => { setFilters(clearFilters); setActiveFolder(undefined); };

  useFocusEffect(useCallback(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    if (!configured) { setSessions(null); setError(''); return; }
    if (previousApi.current !== api) { setSessions(null); setFilters(clearFilters); previousApi.current = api; }
    const folder = activeFolder === undefined ? undefined : activeFolder === null ? 'root' : activeFolder;
    async function load() {
      try {
        const data = await api.sessions({ folder });
        if (!active) return;
        setSessions(data.sessions); setError('');
        if (data.sessions.some(s => activeStatuses.has(s.status) || s.status === 'capturing')) timer = setTimeout(load, 4000);
      } catch (e) { if (active) setError(errorMessage(e)); }
      finally { if (active) setRefreshing(false); }
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
    // Pull-to-refresh restarts the focused request and its polling timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, configured, refresh, activeFolder]));
  const loadFolders = useCallback(async () => {
    try { const data = await api.folders(); setFolders(data.folders); }
    catch { /* Ordner sind optional. */ }
  }, [api]);
  useFocusEffect(useCallback(() => {
    if (!configured) { setFolders([]); return; }
    let active = true;
    api.folders().then(data => { if (active) setFolders(data.folders); }).catch(() => { /* optional */ });
    return () => { active = false; };
  }, [api, configured]));
  async function createFolder(name: string) { await api.createFolder({ name }); await loadFolders(); }
  async function renameFolder(id: string, name: string) { await api.updateFolder(id, { name }); await loadFolders(); }
  async function deleteFolder(id: string) {
    await api.deleteFolder(id);
    if (activeFolder === id) setActiveFolder(undefined);
    await loadFolders();
    setRefresh(n => n + 1);
  }
  const folderName = useCallback((id?: string | null) => folders.find(folder => folder.id === id)?.name, [folders]);
  const folderLabel = activeFolder === undefined ? 'Alle Ordner' : activeFolder === null ? 'Ohne Ordner' : folderName(activeFolder) || 'Ordner';
  async function toggleFavorite(session: Session) {
    try {
      await api.updateSession(session.id, { favorite: !session.favorite });
      setSessions(list => (list || []).map(item => item.id === session.id ? { ...item, favorite: !session.favorite } : item));
    } catch (e) { setError(errorMessage(e)); }
  }
  const visible = useMemo(() => {
    const needle = searchable(filters.query);
    return (sessions || []).filter(item => matchesMetadata(item, filters, activeStatuses) &&
      (!needle || searchable(item.title).includes(needle)));
  }, [sessions, filters]);
  const total = (sessions || []).reduce((sum, s) => sum + s.duration_ms, 0);
  const countLabel = sessions && (filtered
    ? visible.length + ' von ' + sessions.length + (sessions.length === 1 ? ' Gespräch' : ' Gesprächen')
    : sessions.length + (sessions.length === 1 ? ' Gespräch' : ' Gespräche') + (total ? ' · ' + durationLabel(total) : ''));

  return <>
    <FlatList style={{ flex: 1, backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    data={visible} keyExtractor={item => item.id} testID="meeting-list" contentContainerStyle={[contentStyle, { gap: 0, paddingTop: space.md, paddingBottom: space.xxl }]}
    refreshControl={<RefreshControl refreshing={refreshing && configured} onRefresh={() => { setRefreshing(true); setRefresh(n => n + 1); }} tintColor={c.accent} colors={[c.accent]} />}
    ListHeaderComponent={<View style={{ gap: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityLabel={configured ? 'Neue Aufnahme' : 'Server verbinden'} testID="new-recording" onPress={() => router.push(configured ? '/record' : '/settings')}
        style={({ pressed }) => ({ backgroundColor: c.hero, borderRadius: radius.xl, borderCurve: 'continuous', padding: space.md, gap: space.sm, flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.85 : 1 })}>
        <View style={{ flex: 1, gap: space.xxs }}><Text style={[type.heading, { color: c.onHero }]}>{configured ? 'Neue Aufnahme' : 'Server verbinden'}</Text><Text style={[type.subhead, { color: c.heroMuted }]}>{configured ? 'Audio aufnehmen oder importieren' : 'Smemo einrichten'}</Text></View>
        <View style={{ width: size.touch, height: size.touch, borderRadius: radius.pill, backgroundColor: c.heroAccent, justifyContent: 'center', alignItems: 'center' }}><Icon name={configured ? 'mic' : 'server'} size={size.largeIcon} color={c.hero} /></View>
      </Pressable>
      <ErrorNotice message={error} onRetry={() => setRefresh(n => n + 1)} />
      {configured && <>
        <View style={{ minHeight: size.button, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, backgroundColor: c.surface, borderRadius: radius.lg }}>
          <Icon name="search" color={c.muted} /><TextInput value={query} onChangeText={query => setFilters({ ...filters, query })} accessibilityLabel="Gespräche suchen" testID="meeting-search" placeholder="Gespräch suchen …" placeholderTextColor={c.muted} returnKeyType="search"
            style={[type.body, { color: c.text, flex: 1, minHeight: size.button, paddingVertical: space.sm }]} />
          {!!query && <IconButton label="Suche löschen" icon="close" onPress={() => setFilters({ ...filters, query: '' })} />}
        </View>
        <Segmented value={filters.status} onChange={status => setFilters({ ...filters, status })} testID="meeting-filter" options={[{ value: 'all', label: 'Alle' }, { value: 'ready', label: 'Fertig' }, { value: 'active', label: 'In Arbeit' }]} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.xs }}>
          <Chip label={folderLabel} icon="folder" selected={activeFolder !== undefined} testID="meeting-folder-filter"
            onPress={() => setFolderOpen(true)} />
          <Chip label="Favoriten" testID="meeting-fav-only" icon={favorites ? 'starFilled' : 'star'} selected={favorites}
            onPress={() => setFilters({ ...filters, favorites: !favorites })} />
          {tags.map(item => <Chip key={item.id} label={item.label} selected={tag === item.id}
            testID={'tag-filter-' + item.id} onPress={() => setFilters({ ...filters, tag: tag === item.id ? '' : item.id })} />)}
        </ScrollView>
        {sessions && <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.xs }}>
          <Text style={[type.caption, { color: c.muted }]}>{countLabel}</Text>
          {!filtered && !error && <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs }}>
            <View style={{ width: space.xxs, height: space.xxs, borderRadius: radius.pill, backgroundColor: c.success }} />
            <Text style={[type.caption, { color: c.muted }]}>Verbunden</Text>
          </View>}
          {filtered && visible.length > 0 && <Pressable testID="meeting-reset" accessibilityRole="button" onPress={reset}
            style={{ minHeight: size.touch, justifyContent: 'center' }}>
            <Text style={[type.subhead, { color: c.accent }]}>Filter zurücksetzen</Text>
          </Pressable>}
        </View>}
      </>}
    </View>}
    ListEmptyComponent={!configured ? <EmptyState title="Alles beginnt mit einem Gespräch." message="Aufnahmen, Transkripte und Auswertungen bleiben auf deinem eigenen Server." icon="shield" />
      : sessions === null ? (error ? undefined : <Loading label="Gespräche werden geladen …" />)
      : filtered ? <EmptyState title="Kein passendes Gespräch" message="Ändere deine Suche oder die Filter." icon="search">
          <Button testID="meeting-reset" title="Alle Gespräche anzeigen" variant="ghost" onPress={reset} />
        </EmptyState>
      : <EmptyState title="Noch keine Gespräche" message="Starte eine neue Aufnahme oder importiere eine Audiodatei." />}
    renderItem={({ item }) => <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.5, borderColor: c.line }}>
      <Pressable onPress={() => router.push({ pathname: '/session/[id]', params: { id: item.id } })}
        accessibilityRole="button" accessibilityLabel={item.title + ', ' + durationLabel(item.duration_ms) + ', ' + (statusLabels[item.status] || item.status)} testID={'meeting-' + item.id}
        style={({ pressed }) => ({ flex: 1, paddingVertical: space.md, gap: space.xxs, backgroundColor: pressed ? c.inset : 'transparent' })}>
        <Text numberOfLines={2} style={[type.headline, { color: c.text }]}>{item.title}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.xs }}>
          <Text style={[type.caption, { color: c.muted }]}>{shortDate(item.created_at)} · {durationLabel(item.duration_ms)}</Text>
          <StatusBadge status={item.status} />
        </View>
        {!!item.folder_id && !!folderName(item.folder_id) && <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs }}>
          <Icon name="folder" size={size.smallIcon} color={c.muted} /><Text style={[type.caption, { color: c.muted }]}>{folderName(item.folder_id)}</Text>
        </View>}
        {!!item.tags?.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xxs }}>
          {item.tags.map(tag => <Chip key={tag.id} label={tag.label} />)}
        </View>}
      </Pressable>
      <FavoriteButton favorite={!!item.favorite} label={'Favorit · ' + item.title} testID={'meeting-fav-' + item.id} onPress={() => { void toggleFavorite(item); }} />
    </View>} />
    <FolderPicker visible={folderOpen} folders={folders} selected={activeFolder} allowAll title="Ordner"
      onClose={() => setFolderOpen(false)} onSelect={setActiveFolder} onSelectAll={() => setActiveFolder(undefined)}
      onCreate={createFolder} onRename={renameFolder} onDelete={deleteFolder} />
  </>;
}
