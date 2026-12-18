import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { Button, Chip, FavoriteButton, contentStyle, EmptyState, ErrorNotice, IconButton, Loading } from '@/components/ui';
import { Icon } from '@/components/icon';
import { useApi, useConnection } from '@/lib/connection';
import { searchable } from '@/lib/presentation';
import { errorMessage, type Chat } from '@/lib/types';
import { availableTags, clearFilters, hasFilters, matchesMetadata } from '@/lib/list-filters';
import { radius, size, space, type, usePalette } from '@/theme';

export default function ChatListScreen() {
  const c = usePalette();
  const api = useApi();
  const { configured } = useConnection();
  const previousApi = useRef(api);
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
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
    if (previousApi.current !== api) { setChats(null); setFilters(clearFilters); previousApi.current = api; }
    async function load() {
      try {
        const data = await api.chats();
        if (!active) return;
        setChats(data.chats); setError('');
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
      (!needle || searchable(item.title + ' ' + item.preview).includes(needle)));
  }, [chats, filters]);
  const countLabel = chats && (filtered
    ? visible.length + ' von ' + chats.length + (chats.length === 1 ? ' Chat' : ' Chats')
    : chats.length + (chats.length === 1 ? ' Chat' : ' Chats'));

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
    Alert.alert('Chat löschen', 'Alle Nachrichten dieses Chats werden gelöscht.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: () => { void removeChat(chat.id); } },
    ]);
  }

  async function removeChat(id: string) {
    try { await api.deleteChat(id); setRefresh(n => n + 1); }
    catch (e) { setError(errorMessage(e)); }
  }

  return <>
    <Stack.Screen options={{ headerRight: () => <IconButton label="Neuer Chat" icon="plus" onPress={() => { void createChat(); }} disabled={!configured || creating} testID="chat-new" /> }} />
    <FlatList style={{ flex: 1, backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      data={visible} keyExtractor={item => item.id} testID="chat-list" contentContainerStyle={[contentStyle, { gap: 0, paddingTop: space.md, paddingBottom: space.xxl }]}
      refreshControl={<RefreshControl refreshing={refreshing && configured} onRefresh={() => { setRefreshing(true); setRefresh(n => n + 1); }} tintColor={c.accent} colors={[c.accent]} />}
      ListHeaderComponent={<View style={{ gap: space.sm }}>
        <ErrorNotice message={error} onRetry={() => setRefresh(n => n + 1)} />
        {configured && <>
          <View style={{ minHeight: size.button, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, backgroundColor: c.surface, borderRadius: radius.lg }}>
            <Icon name="search" color={c.muted} />
            <TextInput value={query} onChangeText={query => setFilters({ ...filters, query })} accessibilityLabel="Chats suchen" testID="chat-search" placeholder="Chat suchen …" placeholderTextColor={c.muted} returnKeyType="search"
              style={[type.body, { color: c.text, flex: 1, minHeight: size.button, paddingVertical: space.sm }]} />
            {!!query && <IconButton label="Suche löschen" icon="close" onPress={() => setFilters({ ...filters, query: '' })} />}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.xs }}>
            <Chip label="Favoriten" testID="chat-fav-only" icon={favorites ? 'starFilled' : 'star'} selected={favorites}
              onPress={() => setFilters({ ...filters, favorites: !favorites })} />
            {tags.map(item => <Chip key={item.id} label={item.label} color={item.color} selected={tag === item.id}
              testID={'chat-tag-filter-' + item.id} onPress={() => setFilters({ ...filters, tag: tag === item.id ? '' : item.id })} />)}
          </ScrollView>
          {chats && <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.xs }}>
            <Text style={[type.caption, { color: c.muted }]}>{countLabel}</Text>
            {filtered && visible.length > 0 && <Pressable testID="chat-reset" accessibilityRole="button" onPress={reset}
              style={{ minHeight: size.touch, justifyContent: 'center' }}>
              <Text style={[type.subhead, { color: c.accent }]}>Filter zurücksetzen</Text>
            </Pressable>}
          </View>}
        </>}
      </View>}
      ListEmptyComponent={!configured ? <EmptyState title="Server verbinden" message="Verbinde die App mit deinem Smemo-Server, um zu chatten." icon="server" />
        : chats === null ? (error ? undefined : <Loading label="Chats werden geladen …" />)
        : filtered ? <EmptyState title="Kein passender Chat" message="Ändere deine Suche oder die Filter." icon="search">
            <Button testID="chat-reset" title="Alle Chats anzeigen" variant="ghost" onPress={reset} />
          </EmptyState>
        : <EmptyState title="Noch kein Chat" message="Tippe oben auf +, um einen Chat zu starten." icon="chat" />}
      renderItem={({ item }) => <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.5, borderColor: c.line }}>
        <Pressable onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })} onLongPress={() => confirmDelete(item)}
          accessibilityRole="button" accessibilityLabel={item.title || 'Chat'} testID={'chat-' + item.id}
          style={({ pressed }) => ({ flex: 1, paddingVertical: space.md, gap: space.xxs, backgroundColor: pressed ? c.inset : 'transparent' })}>
          <Text numberOfLines={2} style={[type.headline, { color: c.text }]}>{item.title || 'Neuer Chat'}</Text>
          <Text numberOfLines={1} style={[type.subhead, { color: c.muted }]}>{item.preview || 'Noch keine Nachricht'}</Text>
          {!!item.tags?.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xxs }}>
            {item.tags.map(tag => <Chip key={tag.id} label={tag.label} color={tag.color} />)}
          </View>}
        </Pressable>
        <FavoriteButton favorite={!!item.favorite} label={'Favorit · ' + (item.title || 'Neuer Chat')} testID={'chat-fav-' + item.id} onPress={() => { void toggleFavorite(item); }} />
        <IconButton label="Chat löschen" icon="trash" onPress={() => confirmDelete(item)} testID={'chat-delete-' + item.id} />
      </View>} />
  </>;
}
