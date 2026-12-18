import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { AnalysisContent } from '@/components/analysis-content';
import { EmptyState, ErrorNotice, IconButton, Loading } from '@/components/ui';
import { Icon } from '@/components/icon';
import { useApi, useConnection } from '@/lib/connection';
import { errorMessage, timestamp, type AudioFile, type Chat, type ChatAttachment, type ChatMessage, type ChatStreamEvent, type ModelInfo, type ProviderModels, type RagSource } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';

type Pending = { id: string; filename: string };

export default function ChatDetailScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useApi();
  const { configured, connection } = useConnection();
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const [chat, setChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [capabilityLabels, setCapabilityLabels] = useState<Record<string, string>>({});
  const [skills, setSkills] = useState<{ key: string; title: string; description: string }[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [ragSources, setRagSources] = useState<RagSource[]>([]);
  const [retrieval, setRetrieval] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newTag, setNewTag] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!configured) { setLoading(false); return; }
    async function load() {
      try {
        const [detail, catalog, skillData] = await Promise.all([api.chat(String(id)), api.chatModels(), api.chatSkills()]);
        if (!active) return;
        setChat(detail.chat);
        setMessages(detail.messages);
        setModels(catalog.providers.flatMap((provider: ProviderModels) => provider.models));
        setCapabilityLabels(catalog.capability_labels || {});
        setSkills(skillData.skills);
        setError('');
      } catch (e) { if (active) setError(errorMessage(e)); }
      finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [api, configured, id]));

  const selected = useMemo(() => models.find(model => model.provider === chat?.provider && model.id === chat?.model) || null, [models, chat]);
  const vision = !!selected && selected.capabilities.includes('vision');

  async function updateChat(patch: { provider?: string; model?: string; skills?: string[]; context_session_ids?: string[]; favorite?: boolean }) {
    if (!chat) return;
    try {
      const data = await api.updateChat(chat.id, patch);
      setChat(data.chat);
      setError('');
    } catch (e) { setError(errorMessage(e)); }
  }

  async function openPicker() {
    try {
      const data = await api.ragSources();
      setRagSources(data.sources);
      setRetrieval(data.retrieval);
      setPickerOpen(true);
    } catch (e) { setError(errorMessage(e)); }
  }

  function toggleContextSource(sessionId: string) {
    if (!chat) return;
    const active = chat.context_session_ids.includes(sessionId);
    const next = active
      ? chat.context_session_ids.filter(item => item !== sessionId)
      : [...chat.context_session_ids, sessionId];
    void updateChat({ context_session_ids: next });
  }

  function clearContext() {
    if (!chat || !chat.context_session_ids.length) return;
    void updateChat({ context_session_ids: [] });
    setPickerOpen(false);
  }

  async function saveChatTags(tags: { label: string; color: string }[]) {
    if (!chat) return;
    try {
      const data = await api.setChatTags(chat.id, tags);
      setChat(current => current ? { ...current, tags: data.tags } : current);
    } catch (e) { setError(errorMessage(e)); }
  }

  function addChatTag() {
    if (!chat) return;
    const label = newTag.trim();
    if (!label) return;
    const list = (chat.tags || []).map(t => ({ label: t.label, color: t.color }));
    if (!list.some(t => t.label.toLowerCase() === label.toLowerCase())) list.push({ label, color: '#5b9dff' });
    setNewTag('');
    void saveChatTags(list);
  }

  function toggleSkill(key: string) {
    if (!chat) return;
    const active = chat.skills.includes(key) ? chat.skills.filter(item => item !== key) : [...chat.skills, key];
    void updateChat({ skills: active });
  }

  async function pickAttachment() {
    if (!chat || !vision) return;
    const picked = await DocumentPicker.getDocumentAsync({ type: ['image/*'], copyToCacheDirectory: true, multiple: false });
    if (picked.canceled) return;
    const asset = picked.assets[0];
    const file: AudioFile = { uri: asset.uri, name: asset.name, mimeType: asset.mimeType || 'image/png', size: asset.size };
    try {
      setError('');
      const data = await api.uploadChatAttachment(chat.id, file);
      setPending(list => [...list, { id: data.attachment.id, filename: data.attachment.filename }]);
    } catch (e) { setError(errorMessage(e)); }
  }

  async function send() {
    if (!chat || sending) return;
    const content = input.trim();
    const pendingItems = pending.slice();
    if (!content && !pendingItems.length) return;
    setSending(true);
    setError('');

    // Optimistisch: eigene Nachricht sofort, Antwort als „denkt nach …“.
    const stamp = Date.now();
    const optimistic: ChatMessage = {
      id: `pending-user-${stamp}`, role: 'user', content, reasoning: '', provider: chat.provider,
      model: chat.model, status: 'complete', error: '', created_at: '',
      attachments: pendingItems.map(item => ({ id: item.id, kind: 'image', mime_type: '', filename: item.filename, size_bytes: 0, url: '' })),
    };
    const placeholder: ChatMessage = {
      id: `pending-assistant-${stamp}`, role: 'assistant', content: '', reasoning: '',
      provider: chat.provider, model: chat.model, status: 'streaming', error: '', created_at: '', attachments: [],
    };
    setMessages(list => [...list, optimistic, placeholder]);
    setInput('');
    setPending([]);
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));

    let queued = false;
    const flush = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        setMessages(list => list.map(entry => entry.id === optimistic.id ? { ...optimistic } : entry.id === placeholder.id ? { ...placeholder } : entry));
      });
    };

    try {
      await api.streamChatMessage(
        chat.id,
        { content, provider: chat.provider, model: chat.model, attachments: pendingItems.map(item => item.id) },
        (event: ChatStreamEvent) => {
          if (event.type === 'user') {
            optimistic.id = event.message.id;
            optimistic.attachments = event.message.attachments;
          } else if (event.type === 'content') {
            placeholder.content += event.delta;
          } else if (event.type === 'done') {
            if (event.sources) event.message.sources = event.sources;
            setChat(event.chat);
            setMessages(list => list.map(entry => entry.id === placeholder.id ? event.message : entry));
            return;
          } else if (event.type === 'error') {
            placeholder.status = 'failed';
            placeholder.error = event.error;
            if (event.message) {
              setMessages(list => list.map(entry => entry.id === placeholder.id ? event.message! : entry));
              return;
            }
          }
          flush();
        },
      );
    } catch (e) {
      placeholder.status = 'failed';
      placeholder.error = errorMessage(e);
      setError(errorMessage(e));
      flush();
    } finally {
      setSending(false);
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    }
  }

  if (!configured) {
    return <View style={{ flex: 1, padding: space.xl, backgroundColor: c.bg }}><EmptyState title="Server verbinden" message="Verbinde die App mit deinem Smemo-Server." icon="server" /></View>;
  }
  if (loading) return <Loading label="Chat wird geladen …" />;

  const capabilities = selected ? selected.capabilities.map(key => capabilityLabels[key] || key).join(', ') : '';
  const contextCount = chat?.context_session_ids.length ?? 0;

  return <>
    <Stack.Screen options={{ title: chat?.title || 'Chat' }} />
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0}>
      <FlatList ref={listRef} style={{ flex: 1 }} contentContainerStyle={{ padding: space.lg, gap: space.md }} keyboardShouldPersistTaps="handled" data={messages}
        keyExtractor={item => item.id} testID="chat-messages"
        ListHeaderComponent={<ErrorNotice message={error} />}
        ListEmptyComponent={!error ? <EmptyState title="Neuer Chat" message="Schreibe die erste Nachricht – das Modell antwortet verschlüsselt gespeichert." icon="chat" /> : undefined}
        renderItem={({ item }) => <MessageBubble message={item} baseUrl={connection.url} token={connection.token} />} />

      <View style={{ borderTopWidth: 0.5, borderColor: c.line, padding: space.md, gap: space.sm, backgroundColor: c.surface }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm }}>
          <Text style={[type.caption, { color: c.muted }]}>Kontext: {contextCount > 0 ? contextCount + ' Aufnahme(n)' : 'keine'}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Kontext wählen" testID="chat-context-choose" onPress={() => { void openPicker(); }}
            style={{ paddingVertical: space.xxs, paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line }}>
            <Text style={[type.caption, { color: c.text }]}>Kontext wählen</Text>
          </Pressable>
          {contextCount > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Kontext löschen" testID="chat-context-clear" onPress={clearContext}
            style={{ paddingVertical: space.xxs, paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: c.danger }}>
            <Text style={[type.caption, { color: c.danger }]}>Kontext löschen</Text>
          </Pressable>}
        </View>
        {pickerOpen && <View style={{ maxHeight: 220, borderWidth: 1, borderColor: c.line, borderRadius: radius.md, padding: space.sm, backgroundColor: c.bg }}>
          {!retrieval && <Text style={[type.caption, { color: c.muted }]}>Volltext-Kontext aktiv (kein Embedding-Modell nötig).</Text>}
          <ScrollView>
            {ragSources.map(source => {
              const active = !!chat && chat.context_session_ids.includes(source.id);
              return <Pressable key={source.id} accessibilityRole="button" accessibilityState={{ selected: active }} testID={'context-' + source.id}
                onPress={() => toggleContextSource(source.id)}
                style={{ paddingVertical: space.xs, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Icon name={active ? 'check' : 'plus'} size={size.smallIcon} color={active ? c.accent : c.muted} />
                <Text numberOfLines={1} style={[type.caption, { color: c.text, flex: 1 }]}>{source.title || source.id}{source.indexed ? '' : ' (nicht indexiert)'}</Text>
              </Pressable>;
            })}
            {!ragSources.length && <Text style={[type.caption, { color: c.muted }]}>Keine Aufnahmen verfügbar.</Text>}
          </ScrollView>
          <Pressable accessibilityRole="button" accessibilityLabel="Auswahl schließen" onPress={() => setPickerOpen(false)} style={{ paddingVertical: space.xs }}>
            <Text style={[type.caption, { color: c.accent }]}>Fertig</Text>
          </Pressable>
        </View>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Favorit" testID="chat-fav" hitSlop={8}
            onPress={() => { if (chat) void updateChat({ favorite: !chat.favorite }); }}>
            <Text style={{ fontSize: 18, color: chat?.favorite ? c.accent : c.muted }}>{chat?.favorite ? '★' : '☆'}</Text>
          </Pressable>
          {(chat?.tags || []).map(tag => (
            <Pressable key={tag.id} accessibilityRole="button" accessibilityLabel={'Tag ' + tag.label + ' entfernen'}
              onPress={() => { if (chat) void saveChatTags((chat.tags || []).filter(t => t.id !== tag.id).map(t => ({ label: t.label, color: t.color }))); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: tag.color }}>
              <Text style={[type.caption, { color: '#0b1220', fontWeight: '700' }]}>{tag.label}</Text>
              <Text style={{ color: '#0b1220', fontWeight: '700' }}>×</Text>
            </Pressable>
          ))}
          <TextInput value={newTag} onChangeText={setNewTag} placeholder="Tag …" placeholderTextColor={c.muted} accessibilityLabel="Neuer Tag"
            style={[type.caption, { color: c.text, minHeight: 32, paddingHorizontal: space.sm, backgroundColor: c.bg, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line, minWidth: 90 }]} />
          <Pressable accessibilityRole="button" accessibilityLabel="Tag hinzufügen" onPress={addChatTag}
            style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accent }}>
            <Text style={{ color: c.onAccent, fontWeight: '700' }}>+</Text>
          </Pressable>
        </View>
        {models.length > 0 && <View style={{ gap: space.xxs }}>
          <Text style={[type.caption, { color: c.muted }]}>Modell{capabilities ? ' · kann ' + capabilities : ''}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }} testID="chat-model-picker">
            {models.map(model => {
              const isActive = model.provider === chat?.provider && model.id === chat?.model;
              return <Pressable key={model.provider + '/' + model.id} accessibilityRole="button" accessibilityState={{ selected: isActive }} testID={'model-' + model.id}
                onPress={() => { void updateChat({ provider: model.provider, model: model.id }); }}
                style={{ paddingVertical: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: isActive ? c.accent : c.line, backgroundColor: isActive ? c.tint : 'transparent' }}>
                <Text style={[type.caption, { color: isActive ? c.text : c.muted, fontWeight: isActive ? '700' : '500' }]}>{model.id}</Text>
              </Pressable>;
            })}
          </ScrollView>
        </View>}

        {skills.length > 0 && <View style={{ gap: space.xxs }}>
          <Text style={[type.caption, { color: c.muted }]}>Skills</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }} testID="chat-skills">
            {skills.map(skill => {
              const isActive = !!chat && chat.skills.includes(skill.key);
              return <Pressable key={skill.key} accessibilityRole="button" accessibilityState={{ selected: isActive }} accessibilityLabel={skill.title} testID={'skill-' + skill.key}
                onPress={() => toggleSkill(skill.key)}
                style={{ paddingVertical: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: isActive ? c.accent : c.line, backgroundColor: isActive ? c.tint : 'transparent' }}>
                <Text style={[type.caption, { color: isActive ? c.text : c.muted }]}>{skill.title}</Text>
              </Pressable>;
            })}
          </ScrollView>
        </View>}

        {pending.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {pending.map(item => <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs, paddingVertical: space.xxs, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: c.inset }}>
            <Icon name="paperclip" size={size.smallIcon} color={c.muted} />
            <Text numberOfLines={1} style={[type.caption, { color: c.text, maxWidth: 160 }]}>{item.filename}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Anhang entfernen" onPress={() => setPending(list => list.filter(entry => entry.id !== item.id))}>
              <Icon name="close" size={size.smallIcon} color={c.muted} />
            </Pressable>
          </View>)}
        </View>}

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
          <View style={{ flex: 1, backgroundColor: c.bg, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line }}>
            <TextInput value={input} onChangeText={setInput} multiline accessibilityLabel="Nachricht" testID="chat-input" placeholder="Nachricht schreiben …" placeholderTextColor={c.muted}
              style={[type.body, { color: c.text, maxHeight: 140, minHeight: size.button, padding: space.md }]} />
          </View>
          <IconButton label="Bild anhängen" icon="paperclip" onPress={() => { void pickAttachment(); }} disabled={!vision} testID="chat-attach" />
          <Pressable accessibilityRole="button" accessibilityLabel="Senden" testID="chat-send" disabled={sending} onPress={() => { void send(); }}
            style={({ pressed }) => ({ width: size.button, height: size.button, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accent, opacity: sending ? 0.45 : pressed ? 0.8 : 1 })}>
            <Icon name="send" color={c.onAccent} />
          </Pressable>
        </View>
        {!vision && selected && <Text style={[type.caption, { color: c.muted }]}>Dieses Modell kann nur Text verarbeiten.</Text>}
      </View>
    </KeyboardAvoidingView>
  </>;
}

function MessageBubble({ message, baseUrl, token }: { message: ChatMessage; baseUrl: string; token: string }) {
  const c = usePalette();
  const isUser = message.role === 'user';
  const failed = message.status === 'failed';
  const streaming = message.status === 'streaming';
  return <View style={{ alignSelf: isUser ? 'flex-end' : 'flex-start', maxWidth: '86%', gap: space.xs }}>
    <View style={{ padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: isUser ? c.accent : c.line, backgroundColor: isUser ? c.tint : c.surface }}>
      {isUser
        ? <Text selectable style={[type.body, { color: c.text }]}>{message.content}</Text>
        : failed
          ? <Text style={[type.body, { color: c.danger }]}>⚠️ {message.error || 'Antwort fehlgeschlagen.'}</Text>
          : streaming
            ? (message.content
              ? <Text selectable style={[type.body, { color: c.text }]}>{message.content}</Text>
              : <Text style={[type.body, { color: c.muted, fontStyle: 'italic' }]}>denkt nach …</Text>)
            : <AnalysisContent content={message.content} />}
    </View>
    {message.attachments.map(attachment => <AttachmentView key={attachment.id} attachment={attachment} baseUrl={baseUrl} token={token} />)}
    {!isUser && message.sources && message.sources.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
      {message.sources.map(source => (
        <Pressable key={source.session_id + '-' + source.start_ms} accessibilityRole="button" accessibilityLabel={'Quelle ' + (source.title || '')}
          onPress={() => router.push({ pathname: '/session/[id]', params: { id: source.session_id } })}
          style={{ paddingVertical: space.xxs, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: c.inset }}>
          <Text numberOfLines={1} style={[type.caption, { color: c.text }]}>{(source.title || 'Aufnahme') + ' · ' + timestamp(source.start_ms)}</Text>
        </Pressable>
      ))}
    </View>}
    {!isUser && !!message.model && <Text style={[type.caption, { color: c.muted }]}>{message.model}</Text>}
  </View>;
}

function AttachmentView({ attachment, baseUrl, token }: { attachment: ChatAttachment; baseUrl: string; token: string }) {
  const c = usePalette();
  const uri = baseUrl.replace(/\/+$/, '') + attachment.url;
  if (attachment.kind === 'image') {
    return <Image source={{ uri, headers: token ? { 'X-API-Token': token } : undefined }} accessibilityLabel={attachment.filename}
      style={{ width: 200, height: 200, borderRadius: radius.md, backgroundColor: c.inset }} resizeMode="cover" />;
  }
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingVertical: space.xxs, paddingHorizontal: space.sm, borderRadius: radius.md, backgroundColor: c.inset }}>
    <Icon name="upload" size={size.smallIcon} color={c.muted} />
    <Text numberOfLines={1} style={[type.caption, { color: c.text }]}>{attachment.filename}</Text>
  </View>;
}
