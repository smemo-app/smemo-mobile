import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { contentStyle, EmptyState, ErrorNotice, IconButton, Loading } from '@/components/ui';
import { Icon } from '@/components/icon';
import { useApi, useConnection } from '@/lib/connection';
import { errorMessage, type Chat } from '@/lib/types';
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
  const [query, setQuery] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!configured) { setChats(null); setError(''); return; }
    if (previousApi.current !== api) { setChats(null); previousApi.current = api; }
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
    const needle = query.trim().toLowerCase();
    if (!needle) return chats || [];
    return (chats || []).filter(chat => (chat.title + ' ' + chat.preview).toLowerCase().includes(needle));
  }, [chats, query]);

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
        {configured && <View style={{ minHeight: size.button, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, backgroundColor: c.surface, borderRadius: radius.lg }}>
          <Icon name="search" color={c.muted} />
          <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Chats suchen" testID="chat-search" placeholder="Chat suchen …" placeholderTextColor={c.muted} returnKeyType="search"
            style={[type.body, { color: c.text, flex: 1, minHeight: size.button, paddingVertical: space.sm }]} />
          {!!query && <IconButton label="Suche löschen" icon="close" onPress={() => setQuery('')} />}
        </View>}
      </View>}
      ListEmptyComponent={!configured ? <EmptyState title="Server verbinden" message="Verbinde die App mit deinem Smemo-Server, um zu chatten." icon="server" />
        : chats === null ? (error ? undefined : <Loading label="Chats werden geladen …" />)
        : query ? <EmptyState title="Kein passender Chat" message="Versuche einen anderen Suchbegriff." icon="search" />
        : <EmptyState title="Noch kein Chat" message="Tippe oben auf +, um ein Gespräch mit dem Modell zu beginnen." icon="chat" />}
      renderItem={({ item }) => <Pressable onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })} onLongPress={() => confirmDelete(item)}
        accessibilityRole="button" accessibilityLabel={item.title || 'Chat'} testID={'chat-' + item.id}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: space.lg, gap: space.md, borderBottomWidth: 0.5, borderColor: c.line, backgroundColor: pressed ? c.inset : 'transparent' })}>
        <View style={{ width: size.avatar, height: size.avatar, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}><Icon name="chat" color={c.accent} /></View>
        <View style={{ flex: 1, gap: space.xs }}>
          <Text numberOfLines={1} style={[type.headline, { color: c.text }]}>{item.title || 'Neuer Chat'}</Text>
          <Text numberOfLines={1} style={[type.caption, { color: c.muted }]}>{item.preview || 'Noch keine Nachricht'}</Text>
        </View>
        <IconButton label="Chat löschen" icon="trash" onPress={() => confirmDelete(item)} testID={'chat-delete-' + item.id} />
      </Pressable>}
      ListFooterComponent={chats && chats.length > 0 ? <View style={{ paddingVertical: space.xl, gap: space.xs, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}><Icon name="shield" size={size.smallIcon} color={c.muted} /><Text style={[type.caption, { color: c.muted }]}>Chats werden verschlüsselt gespeichert.</Text></View> : undefined} />
  </>;
}
