import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, FlatList, Keyboard, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, { Easing, FadeIn, useReducedMotion } from 'react-native-reanimated';
import { Button, Chip, FavoriteButton, contentStyle, EmptyState, ErrorNotice, IconButton, Loading, Segmented } from '@/components/ui';
import { Icon } from '@/components/icon';
import { LibrarySearch } from '@/components/library-search';
import { RecordingAction } from '@/components/recording-action';
import { StatusBadge } from '@/components/status-badge';
import { useApi, useConnection } from '@/lib/connection';
import { statusLabel } from '@/lib/i18n';
import { useSettings } from '@/lib/settings';
import { activeStatuses, errorMessage, type Folder, type Session } from '@/lib/types';
import { durationLabel, shortDate } from '@/lib/presentation';
import { availableTags, clearFilters, hasFilters, matchesMetadata } from '@/lib/list-filters';
import { descendantIds, folderPaths, folderRows, matchesPeriod, matchesSessionSearch, type FolderListRow } from '@/lib/folders';
import { allSessions, periodLabel, useLibrary } from '@/lib/library';
import { motion, radius, size, space, type, usePalette } from '@/theme';

type LibraryRow = { kind: 'all' } | FolderListRow<Session>;

export default function HomeScreen() {
  const c = usePalette();
  const api = useApi();
  const reduced = useReducedMotion();
  const { t, language } = useSettings();
  const { configured } = useConnection();
  const { scope, setScope, selection, setSelection, notice, setNotice } = useLibrary();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [filters, setFilters] = useState(clearFilters);
  const [pending, setPending] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const { query, favorites, tag } = filters;
  const filtered = hasFilters(filters) || !!scope.folder || scope.period !== 'all';
  const tags = useMemo(() => availableTags(sessions || []), [sessions]);
  const paths = useMemo(() => folderPaths(folders), [folders]);
  const knownFolders = useMemo(() => new Set(folders.map(folder => folder.id)), [folders]);
  // Ein ausgewählter Ordner schließt seine Unterordner mit ein.
  const folderScope = useMemo(() => scope.folder && scope.folder !== 'root'
    ? descendantIds(folders, scope.folder) : null, [folders, scope.folder]);
  const reset = () => { Keyboard.dismiss(); setFilters(clearFilters); setScope(allSessions); };
  const selecting = selection !== null;

  useFocusEffect(useCallback(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    if (!configured) return;
    // Older servers can still list recordings when they don't provide folders.
    api.folders().then(data => {
      if (!active) return;
      setFolders(data.folders);
      setScope(current => current.folder && current.folder !== 'root' && !data.folders.some(f => f.id === current.folder)
        ? { ...current, folder: '' } : current);
    }).catch(() => { /* Folder errors and retry are available in the folder picker. */ });
    async function load() {
      try {
        const data = await api.sessions();
        if (!active) return;
        setSessions(data.sessions); setError('');
        setSelection(ids => ids?.filter(id => data.sessions.some(s => s.id === id)) ?? null);
        if (data.sessions.some(s => activeStatuses.has(s.status) || s.status === 'capturing')) timer = setTimeout(load, 4000);
      } catch (e) { if (active) setError(errorMessage(e)); }
      finally { if (active) setRefreshing(false); }
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
    // Pull-to-refresh restarts the focused request and its polling timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, configured, refresh, setScope, setSelection]));

  useFocusEffect(useCallback(() => {
    if (!selecting) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setSelection(null); return true; });
    return () => back.remove();
  }, [selecting, setSelection]));

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);

  async function toggleFavorite(session: Session) {
    if (pending.includes(session.id)) return;
    setPending(current => [...current, session.id]);
    try {
      await api.updateSession(session.id, { favorite: !session.favorite });
      setSessions(list => (list || []).map(item => item.id === session.id ? { ...item, favorite: !session.favorite } : item));
      setError('');
    } catch (e) { setError(errorMessage(e)); }
    finally { setPending(current => current.filter(id => id !== session.id)); }
  }

  function toggleSelection(id: string) {
    setSelection(ids => {
      if (!ids) return [id];
      if (ids.includes(id)) return ids.filter(value => value !== id);
      return ids.length < 500 ? [...ids, id] : ids;
    });
  }

  const visible = useMemo(() => {
    const now = new Date();
    return (sessions || []).filter(item => {
      const folderId = item.folder_id && knownFolders.has(item.folder_id) ? item.folder_id : 'root';
      const inScope = !scope.folder
        || (scope.folder === 'root' ? folderId === 'root' : !!folderScope?.has(folderId));
      return inScope
        && matchesMetadata(item, filters, activeStatuses)
        && matchesPeriod(item.created_at, scope.period, now)
        && matchesSessionSearch(item, filters.query, paths);
    });
  }, [sessions, filters, paths, scope, knownFolders, folderScope]);
  // Schnellzugriff: die 3 neuesten Gespräche – unabhängig von Ordner und
  // Zeitraum, damit ein Gespräch auch beim Stöbern in einem Ordner sofort
  // zu finden ist. Suche/Tag/Favoriten wirken wie auf der Web-Übersicht.
  const recent = useMemo(() => (sessions || [])
    .filter(item => matchesMetadata(item, filters, activeStatuses)
      && matchesSessionSearch(item, filters.query, paths))
    .slice()
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 3), [sessions, filters, paths]);
  // Die Liste selbst zeigt die Ordnerstruktur: Ordner als Überschriften,
  // Gespräche eingerückt darunter. Beim Suchen sind alle Zweige offen.
  const rows = useMemo<LibraryRow[]>(() => {
    if (!visible.length) return [];
    const grouped = folderRows(visible, folders, {
      collapsed: selecting || filtered ? new Set<string>() : collapsed,
      showEmpty: !filtered,
    });
    // „Alle Gespräche“ nur beim Stöbern oder als Weg zurück aus einem Ordner.
    return selecting || (filtered && !scope.folder) ? grouped : [{ kind: 'all' }, ...grouped];
  }, [visible, folders, collapsed, filtered, selecting, scope.folder]);

  function toggleCollapsed(id: string) {
    setCollapsed(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  const total = (sessions || []).reduce((sum, s) => sum + s.duration_ms, 0);
  const noun = sessions?.length === 1 ? t('home.nounOne') : t('home.nounMany');
  const countLabel = sessions && (filtered
    ? t('home.countFiltered', { visible: visible.length, total: sessions.length, noun })
    : t('home.countAll', { total: sessions.length, noun }) + (total ? t('home.duration', { duration: durationLabel(total, language) }) : ''));
  const folderName = scope.folder === 'root' ? t('home.folderUnfiled') : paths.get(scope.folder);
  const periodName = periodLabel(t, scope.period);
  const filterChip = !!scope.folder || scope.period !== 'all' || !!tags.length;

  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <FlatList style={{ flex: 1 }} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      data={rows} testID="meeting-list" contentContainerStyle={[contentStyle, { gap: 0, paddingTop: space.xs, paddingBottom: space.xxl }]}
      keyExtractor={item => item.kind === 'all' ? 'row-all' : item.kind === 'folder' ? 'row-folder-' + item.folder.id
        : item.kind === 'unfiled' ? 'row-unfiled' : 'row-session-' + item.item.id}
      refreshControl={<RefreshControl refreshing={refreshing && configured} onRefresh={() => { setRefreshing(true); setRefresh(n => n + 1); }} tintColor={c.accent} colors={[c.accent]} />}
      ListHeaderComponent={<View style={{ gap: space.xs }}>
        {!selecting && <RecordingAction connected={configured} onPress={() => router.push(configured ? '/record' : '/settings/server')} />}
        <ErrorNotice message={error} onRetry={() => setRefresh(n => n + 1)} />
        {!!notice && <Animated.View entering={reduced ? undefined : FadeIn.duration(motion.feedback).easing(Easing.bezier(0.23, 1, 0.32, 1))}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingStart: space.sm, gap: space.xs, backgroundColor: c.successTint, borderRadius: radius.lg }}>
            <Icon name="check" color={c.success} />
            <Text accessibilityLiveRegion="polite" style={[type.subhead, { color: c.success, flex: 1 }]}>{notice}</Text>
            <IconButton label={t('home.closeNotice')} icon="close" onPress={() => setNotice('')} />
          </View>
        </Animated.View>}
        {configured && !selecting && <>
          <LibrarySearch value={query} onChangeText={query => setFilters({ ...filters, query })} label={t('home.searchLabel')}
            searchID="meeting-search" favoritesID="meeting-fav-only" placeholder={t('home.searchPlaceholder')} favorites={favorites}
            onToggleFavorites={() => setFilters({ ...filters, favorites: !favorites })} />
          <Segmented value={filters.status} onChange={status => setFilters({ ...filters, status })} testID="meeting-filter" options={[{ value: 'all', label: t('home.filterAll') }, { value: 'ready', label: t('home.filterReady') }, { value: 'active', label: t('home.filterActive') }]} />
          {filterChip && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.xs }}>
            {!!scope.folder && <Chip label={folderName ?? t('home.folders')} icon="folder" selected removable accessibilityLabel={t('home.removeFolder')}
              onPress={() => setScope({ ...scope, folder: '' })} />}
            {scope.period !== 'all' && <Chip label={periodName ?? ''} icon="clock" selected removable accessibilityLabel={t('home.removePeriod')}
              onPress={() => setScope({ ...scope, period: 'all' })} />}
            {tags.map(item => <Chip key={item.id} label={item.label} selected={tag === item.id}
              testID={'tag-filter-' + item.id} onPress={() => setFilters({ ...filters, tag: tag === item.id ? '' : item.id })} />)}
          </ScrollView>}
        </>}
        {sessions && <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.xs }}>
          <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'center' }}>
            {!error && <View accessibilityLabel={t('home.connected')} accessible style={{ width: space.xs, height: space.xs, borderRadius: radius.pill, backgroundColor: c.success }} />}
            <Text style={[type.caption, { color: c.muted }]}>{countLabel}</Text>
          </View>
          {!selecting && filtered && !visible.length && <Pressable testID="meeting-reset" accessibilityRole="button" onPress={reset}
            style={({ pressed }) => ({ minHeight: size.touch, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Text style={[type.caption, { color: c.accent, fontWeight: '600' }]}>{t('home.clearFilters')}</Text>
          </Pressable>}
          {!selecting && !!visible.length && <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            {filtered && <IconButton testID="meeting-reset" label={t('home.resetFilters')} icon="close" onPress={reset} />}
            <Pressable accessibilityRole="button" testID="meeting-select" onPress={() => { Keyboard.dismiss(); setSelection([]); }}
              style={({ pressed }) => ({ minHeight: size.touch, justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}>
              <Text style={[type.caption, { color: c.accent, fontWeight: '600' }]}>{t('home.select')}</Text>
            </Pressable>
          </View>}
        </View>}
        {configured && !selecting && !!recent.length && <View style={{ gap: space.xs }}>
          <Text accessibilityRole="header" style={[type.subhead, { color: c.muted }]}>{t('home.recent')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: space.xs, paddingEnd: space.xs }}>
            {recent.map(item => <Pressable key={item.id} testID={'latest-' + item.id} accessibilityRole="button"
              accessibilityLabel={[item.title, shortDate(item.created_at, language), durationLabel(item.duration_ms, language)].filter(Boolean).join(', ')}
              onPress={() => { Keyboard.dismiss(); router.push({ pathname: '/session/[id]', params: { id: item.id } }); }}
              style={({ pressed }) => ({ width: 200, gap: space.xxs, padding: space.sm, borderRadius: radius.lg, borderCurve: 'continuous',
                backgroundColor: pressed ? c.inset : c.tint })}>
              <Text numberOfLines={2} style={[type.subhead, { color: c.text, minHeight: 36 }]}>{item.title}</Text>
              <Text style={[type.caption, { color: c.muted }]}>{shortDate(item.created_at, language)} · {durationLabel(item.duration_ms, language)}</Text>
              {item.status !== 'done' && item.status !== 'completed' && <StatusBadge status={item.status} />}
            </Pressable>)}
          </ScrollView>
        </View>}
      </View>}
      ListEmptyComponent={!configured ? <EmptyState title={t('home.emptyTitle')} message={t('home.emptyMessage')} icon="shield" />
        : sessions === null ? (error ? undefined : <Loading label={t('common.loading')} />)
        : filtered ? <EmptyState title={t('home.noMatchTitle')} message={t('home.noMatchMessage')} icon="search">
            {!!scope.folder && <Button title={t('home.searchAllFolders')} variant="secondary" onPress={() => setScope({ ...scope, folder: '' })} />}
          </EmptyState>
        : <EmptyState title={t('home.noneTitle')} message={t('home.noneMessage')} />}
      renderItem={({ item }) => {
        if (item.kind === 'all') {
          const active = !scope.folder;
          return <Pressable testID="tree-all" accessibilityRole="button" accessibilityState={{ selected: active }}
            onPress={() => setScope({ ...scope, folder: '' })}
            style={({ pressed }) => ({ minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.xs,
              borderRadius: radius.md, backgroundColor: active ? c.tint : pressed ? c.inset : 'transparent' })}>
            <View style={{ width: size.smallIcon + space.xs }} />
            <Icon name="wave" size={size.smallIcon} color={active ? c.accent : c.muted} />
            <Text style={[type.body, { color: c.text, flex: 1, fontWeight: active ? '700' : '400' }]}>{t('home.folderAll')}</Text>
            {active && <Icon name="check" size={size.smallIcon} color={c.accent} />}
          </Pressable>;
        }

        if (item.kind === 'folder' || item.kind === 'unfiled') {
          const id = item.kind === 'folder' ? item.folder.id : 'root';
          const name = item.kind === 'folder' ? item.folder.name : t('home.folderUnfiled');
          const active = scope.folder === id;
          const closed = !selecting && !filtered && collapsed.has(id);
          const expandable = item.kind === 'folder' ? item.expandable : item.count > 0;
          return <View style={{ paddingStart: item.depth * space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, backgroundColor: active ? c.tint : 'transparent' }}>
              {expandable && !selecting
                ? <Pressable accessibilityRole="button" testID={'tree-toggle-' + id}
                  accessibilityLabel={closed ? t('folders.expand', { name }) : t('folders.collapse', { name })}
                  onPress={() => toggleCollapsed(id)}
                  style={{ width: size.smallIcon + space.xs, minHeight: size.touch, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={closed ? 'chevron' : 'chevronDown'} size={size.smallIcon} color={c.muted} />
                </Pressable>
                : <View style={{ width: size.smallIcon + space.xs }} />}
              <Pressable disabled={selecting} testID={'tree-' + id} accessibilityRole="button" accessibilityState={{ selected: active }}
                accessibilityLabel={[item.kind === 'folder' ? (paths.get(id) || name) : name,
                  item.count ? t('folders.recordings', { count: item.count }) : ''].filter(Boolean).join(', ')}
                onPress={() => setScope({ ...scope, folder: active ? '' : id })}
                style={({ pressed }) => ({ flex: 1, minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingEnd: space.xs,
                  opacity: selecting ? 1 : pressed ? 0.6 : 1 })}>
                <Icon name={item.kind === 'folder' ? 'folder' : 'library'} size={size.smallIcon} color={active ? c.accent : c.muted} />
                <Text numberOfLines={1} style={[type.body, { color: c.text, flex: 1, fontWeight: active ? '700' : '400' }]}>{name}</Text>
                {item.count > 0 && <Text style={[type.caption, { color: c.muted }]}>{t('folders.recordings', { count: item.count })}</Text>}
                {active && <Icon name="check" size={size.smallIcon} color={c.accent} />}
              </Pressable>
            </View>
          </View>;
        }

        const session = item.item;
        const selected = !!selection?.includes(session.id);
        const disabled = selection?.length === 500 && !selected;
        const path = session.folder_id && paths.get(session.folder_id);
        const ready = session.status === 'done' || session.status === 'completed';
        return <View style={{ paddingStart: item.depth * space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.5, borderColor: c.line }}>
            <Pressable onPress={() => selecting ? toggleSelection(session.id) : router.push({ pathname: '/session/[id]', params: { id: session.id } })}
              disabled={disabled} onLongPress={selecting ? undefined : () => { Keyboard.dismiss(); toggleSelection(session.id); }}
              accessibilityRole={selecting ? 'checkbox' : 'button'} accessibilityState={selecting ? { checked: selected, disabled } : undefined}
              accessibilityLabel={[session.title, shortDate(session.created_at, language), durationLabel(session.duration_ms, language), statusLabel(language, session.status), path].filter(Boolean).join(', ')}
              testID={'meeting-' + session.id}
              style={({ pressed }) => ({ flex: 1, paddingVertical: space.sm, minHeight: space.section, flexDirection: 'row', alignItems: 'center', gap: space.sm, opacity: disabled ? 0.45 : 1, backgroundColor: pressed ? c.inset : 'transparent' })}>
              {selecting ? <Icon name={selected ? 'select' : 'circle'} color={selected ? c.accent : c.muted} size={size.largeIcon} />
                : <View style={{ width: space.huge, height: space.huge, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: ready ? c.audioTint : c.tint, justifyContent: 'center', alignItems: 'center' }}>
                  <Icon name={ready ? 'wave' : session.status === 'failed' ? 'alert' : 'clock'} color={ready ? c.audio : c.accent} />
                </View>}
              <View style={{ flex: 1, gap: space.xxs }}>
                <Text numberOfLines={2} style={[type.headline, { color: c.text }]}>{session.title}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.xs }}>
                  <Text style={[type.caption, { color: c.muted }]}>{shortDate(session.created_at, language)} · {durationLabel(session.duration_ms, language)}</Text>
                  {!ready && <StatusBadge status={session.status} />}
                </View>
                {!!session.tags?.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xxs }}>
                  {session.tags.map(tag => <Chip key={tag.id} label={tag.label} />)}
                </View>}
              </View>
            </Pressable>
            {!selecting && <FavoriteButton disabled={pending.includes(session.id)} favorite={!!session.favorite} label={t('search.favorites') + ' · ' + session.title} testID={'meeting-fav-' + session.id} onPress={() => { void toggleFavorite(session); }} />}
          </View>
        </View>;
      }}
      ListFooterComponent={configured && !selecting && !!visible.length
        ? <View style={{ paddingTop: space.md }}><Button title={t('folders.manage')} icon="folder" variant="ghost" onPress={() => router.push('/folders')} /></View>
        : undefined} />
    {selection && <View style={[contentStyle, { gap: space.xs, paddingVertical: space.xs }]}>
      {selection.length === 500 && <Text style={[type.caption, { color: c.muted }]}>{t('home.selectionLimit')}</Text>}
      <Button title={selection.length ? t('home.moveButton', { count: selection.length }) : t('home.selectConversations')} icon="folder" disabled={!selection.length}
        testID="move-selected" onPress={() => router.push('/folders')} />
    </View>}
  </View>;
}
