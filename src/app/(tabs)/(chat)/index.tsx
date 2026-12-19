import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { Button, Chip, FavoriteButton, contentStyle, EmptyState, ErrorNotice, IconButton, Loading } from '@/components/ui';
import { LibrarySearch } from '@/components/library-search';
import { useApi, useConnection } from '@/lib/connection';
import { searchable } from '@/lib/presentation';
import { useSettings } from '@/lib/settings';
import { errorMessage, type Chat } from '@/lib/types';
import { availableTags, clearFilters, hasFilters, matchesMetadata } from '@/lib/list-filters';
import { size, space, type, usePalette } from '@/theme';

export default function ChatListScreen() {
  const c = usePalette();
  const api = useApi();
  const { t } = useSettings();
  const { configured } = useConnection();
  const previousApi = useRef(api);
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [filters, setFilters] = useState(clearFilters);
  const { query, favorites, tag } = filters;
  const filtered = hasFilters(filters);
  const tags = useMemo(() => availableTags(chats || []), [chats]);
  const reset = () => setFilters(clearFilters);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!configured) { setChats(null); setError(''); return; }
    if (previousApi.current !== api) { setEditing(false); setChats(null); setFilters(clearFilters); previousApi.current = api; }
    async function load() {
      try {
        const data = await api.chats();
        if (!active) return;
        setChats(data.chats); if (!data.chats.length) setEditing(false); setError('');
      } catch (e) { if (active) setError(errorMessage(e)); }
      finally { if (active) setRefreshing(false); }
    }
    void load();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, configured, refresh]));

  const visible = useMemo(() => {
    const needle = searchable(filters.query);
    return (chats || []).filter(item => matchesMetadata(item, filters) &&
      (!needle || searchable([item.title, item.preview, ...(item.tags || []).map(t => t.label)].join(' ')).includes(needle)));
  }, [chats, filters]);
  const noun = chats?.length === 1 ? t('chatList.nounOne') : t('chatList.nounMany');
  const countLabel = chats && (filtered
    ? t('chatList.countFiltered', { visible: visible.length, total: chats.length, noun })
    : t('chatList.countAll', { total: chats.length, noun }));

  async function toggleFavorite(chat: Chat) {
    try {
      await api.updateChat(chat.id, { favorite: !chat.favorite });
      setChats(list => (list || []).map(item => item.id === chat.id ? { ...item, favorite: !chat.favorite } : item));
    } catch (e) { setError(errorMessage(e)); }
  }

  async function createChat() {
    if (creating) return;
    setCreating(true);
    try {
      const data = await api.createChat({});
      setChats(previous => (previous ? [data.chat, ...previous] : [data.chat]));
      router.push({ pathname: '/chat/[id]', params: { id: data.chat.id } });
    } catch (e) { setError(errorMessage(e)); }
    finally { setCreating(false); }
  }

  function confirmDelete(chat: Chat) {
    Alert.alert(t('chatList.confirmDeleteTitle'), t('chatList.confirmDelete', { title: chat.title || t('chatList.untitled') }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => { void removeChat(chat.id); } },
    ]);
  }

  async function removeChat(id: string) {
    try { await api.deleteChat(id); setRefresh(n => n + 1); }
    catch (e) { setError(errorMessage(e)); }
  }

  return <>
    <Stack.Screen options={{ headerRight: () => <IconButton label={t('chatList.new')} icon="plus" onPress={() => { void createChat(); }} disabled={!configured || creating} testID="chat-new" /> }} />
    <FlatList style={{ flex: 1, backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      data={visible} keyExtractor={item => item.id} testID="chat-list" contentContainerStyle={[contentStyle, { gap: 0, paddingTop: space.xs, paddingBottom: space.xxl }]}
      refreshControl={<RefreshControl refreshing={refreshing && configured} onRefresh={() => { setRefreshing(true); setRefresh(n => n + 1); }} tintColor={c.accent} colors={[c.accent]} />}
      ListHeaderComponent={<View style={{ gap: space.xs, paddingBottom: space.xs }}>
        <ErrorNotice message={error} onRetry={() => setRefresh(n => n + 1)} />
        {configured && <>
          <LibrarySearch value={query} onChangeText={query => setFilters({ ...filters, query })}
            label={t('chatList.searchLabel')} placeholder={t('chatList.searchPlaceholder')} searchID="chat-search" favoritesID="chat-fav-only"
            favorites={favorites} onToggleFavorites={() => setFilters({ ...filters, favorites: !favorites })} />
          {!!tags.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.xs }}>
            {tags.map(item => <Chip key={item.id} label={item.label} selected={tag === item.id}
              testID={'chat-tag-filter-' + item.id} onPress={() => setFilters({ ...filters, tag: tag === item.id ? '' : item.id })} />)}
          </ScrollView>}
          {chats && <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.xs }}>
            <Text style={[type.caption, { color: c.muted }]}>{countLabel}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              {filtered && <IconButton icon="close" label={t('home.clearFilters')} testID="chat-reset" onPress={reset} />}
              {!!visible.length && <Pressable testID="chat-edit" accessibilityRole="button" accessibilityState={{ expanded: editing }}
                onPress={() => setEditing(!editing)} style={({ pressed }) => ({ minHeight: size.touch, justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}>
                <Text style={[type.caption, { color: c.accent, fontWeight: '600' }]}>{editing ? t('common.done') : t('chatList.edit')}</Text>
              </Pressable>}
            </View>
          </View>}
        </>}
      </View>}
      ListEmptyComponent={!configured ? <EmptyState title={t('chatList.emptyTitle')} message={t('chatList.emptyMessage')} icon="server" />
        : chats === null ? (error ? undefined : <Loading label={t('common.loading')} />)
        : filtered ? <EmptyState title={t('chatList.noMatchTitle')} message={t('chatList.noMatchMessage')} icon="search">
            <Button testID="chat-empty-reset" title={t('chatList.showAll')} variant="ghost" onPress={reset} />
          </EmptyState>
        : <EmptyState title={t('chatList.noneTitle')} message={t('chatList.noneMessage')} icon="chat">
            <Button title={t('chatList.new')} icon="plus" busy={creating} onPress={createChat} testID="chat-empty-new" />
          </EmptyState>}
      renderItem={({ item }) => <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.5, borderColor: c.line }}>
        <Pressable onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })} onLongPress={() => confirmDelete(item)}
          accessibilityRole="button" accessibilityLabel={item.title || t('chatList.untitled')} testID={'chat-' + item.id}
          style={({ pressed }) => ({ flex: 1, paddingVertical: space.sm, gap: space.xxs, backgroundColor: pressed ? c.inset : 'transparent' })}>
          <Text numberOfLines={2} style={[type.headline, { color: c.text }]}>{item.title || t('chatList.untitled')}</Text>
          <Text numberOfLines={1} style={[type.subhead, { color: c.muted }]}>{item.preview || t('chatList.noMessage')}</Text>
          {!!item.tags?.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xxs }}>
            {item.tags.map(tag => <Chip key={tag.id} label={tag.label} />)}
          </View>}
        </Pressable>
        <FavoriteButton favorite={!!item.favorite} label={t('search.favorites') + ' · ' + (item.title || t('chatList.untitled'))} testID={'chat-fav-' + item.id} onPress={() => { void toggleFavorite(item); }} />
        {editing && <IconButton label={t('common.delete') + ' · ' + (item.title || t('chatList.untitled'))} icon="trash" onPress={() => confirmDelete(item)} testID={'chat-delete-' + item.id} />}
      </View>} />
  </>;
}
