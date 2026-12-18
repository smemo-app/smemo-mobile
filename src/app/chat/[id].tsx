import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { AnalysisContent } from '@/components/analysis-content';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { retainSources, sourceTime } from '@/lib/transcript-position';
import { Chip, FavoriteButton, EmptyState, ErrorNotice, IconButton, Loading } from '@/components/ui';
import { Icon } from '@/components/icon';
import { useApi, useConnection } from '@/lib/connection';
import { errorMessage, timestamp, type AudioFile, type Chat, type ChatAttachment, type ChatMessage, type ChatStreamEvent, type ModelInfo, type ProviderModels, type RagSource } from '@/lib/types';
import { radius, size, space, type, usePalette } from '@/theme';

type Pending = { id: string; filename: string };

export default function ChatDetailScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useApi();
  const { configured } = useConnection();
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const follow = useRef(true);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [chat, setChat] = useState<Chat | null>(null);
  const historyOwner = useRef({ api, id });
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
        const sameChat = historyOwner.current.api === api && historyOwner.current.id === id;
        historyOwner.current = { api, id };
        setMessages(previous => sameChat ? retainSources(detail.messages, previous) : detail.messages);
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

  const locked = saving || sending;

  async function updateChat(patch: { provider?: string; model?: string; skills?: string[]; context_session_ids?: string[]; favorite?: boolean }) {
    if (!chat || locked) return;
    setSaving(true);
    try {
      const data = await api.updateChat(chat.id, patch);
      setChat(data.chat);
      setError('');
    } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
  }

  async function openPicker() {
    Keyboard.dismiss();
    setSaving(true);
    try {
      const data = await api.ragSources();
      setError('');
      setRagSources(data.sources);
      setRetrieval(data.retrieval);
      setPickerOpen(true);
    } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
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

  async function saveChatTags(tags: { label: string; color: string }[], added = false) {
    if (!chat || locked) return;
    setSaving(true);
    try {
      const data = await api.setChatTags(chat.id, tags);
      if (added) setNewTag('');
      setError('');
      setChat(current => current ? { ...current, tags: data.tags } : current);
    } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
  }

  function addChatTag() {
    if (!chat) return;
    const label = newTag.trim();
    if (!label) return;
    const list = (chat.tags || []).map(t => ({ label: t.label, color: t.color }));
    if (!list.some(t => t.label.toLowerCase() === label.toLowerCase())) list.push({ label, color: '#5b9dff' });
    void saveChatTags(list, true);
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
    if (!chat || locked) return;
    const content = input.trim();
    const pendingItems = pending.slice();
    if (!content && !pendingItems.length) return;
    follow.current = true;
    setOptionsOpen(false);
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
    }
  }

  if (!configured) {
    return <View style={{ flex: 1, padding: space.xl, backgroundColor: c.bg }}><EmptyState title="Server verbinden" message="Verbinde die App mit deinem Smemo-Server." icon="server" /></View>;
  }
  if (loading) return <Loading label="Chat wird geladen …" />;

  const capabilities = selected ? selected.capabilities.map(key => capabilityLabels[key] || key).join(', ') : '';
  const contextCount = chat?.context_session_ids.length ?? 0;

  const skillCount = chat?.skills.length ?? 0;
  const sendDisabled = locked || !chat || (!input.trim() && !pending.length);
  const followLatest = () => {
    if (follow.current) listRef.current?.scrollToEnd({ animated: false });
  };

  return <>
    <Stack.Screen options={{ title: chat?.title || 'Chat' }} />
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }}
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={headerHeight}>
      {chat && <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, gap: space.xs }}>
        <Pressable accessibilityRole="button" testID="chat-options" accessibilityLabel="Chatoptionen" accessibilityState={{ expanded: optionsOpen }}
          onPress={() => { Keyboard.dismiss(); setOptionsOpen(value => !value); setPickerOpen(false); }}
          style={{ flex: 1, minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <Icon name="settings" size={size.smallIcon} color={c.accent} />
          <Text numberOfLines={1} style={[type.subhead, { color: c.text, flexShrink: 1 }]}>{chat.model || 'Chatoptionen'}</Text>
          {contextCount > 0 && <Text style={[type.caption, { color: c.accent }]}>Kontext · {contextCount}</Text>}
          {skillCount > 0 && <Text style={[type.caption, { color: c.muted }]}>Skills · {skillCount}</Text>}
          <Icon name={optionsOpen ? 'chevronUp' : 'chevronDown'} size={size.smallIcon} color={c.muted} />
        </Pressable>
        <FavoriteButton testID="chat-fav" favorite={chat.favorite} disabled={locked} onPress={() => void updateChat({ favorite: !chat.favorite })} />
      </View>}
      {optionsOpen && chat && <View style={{ maxHeight: '55%', backgroundColor: c.surface }}>
        {pickerOpen ? <>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md }}>
            <Text style={[type.headline, { flex: 1, color: c.text }]}>Kontext · {contextCount}</Text>
            <Chip label="Fertig" accessibilityLabel="Auswahl schließen" onPress={() => setPickerOpen(false)} />
          </View>
          <FlatList data={ragSources} keyExtractor={item => item.id} contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: space.sm }}
            ListHeaderComponent={!retrieval ? <Text style={[type.caption, { color: c.muted }]}>Volltext-Kontext aktiv</Text> : undefined}
            ListEmptyComponent={<Text style={[type.subhead, { color: c.muted }]}>Keine Aufnahmen verfügbar.</Text>}
            renderItem={({ item }) => {
              const active = chat.context_session_ids.includes(item.id);
              return <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} testID={'context-' + item.id}
                disabled={locked} onPress={() => toggleContextSource(item.id)}
                style={{ minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Icon name={active ? 'check' : 'plus'} size={size.smallIcon} color={active ? c.accent : c.muted} />
                <Text style={[type.subhead, { color: c.text, flex: 1 }]}>{item.title || item.id}{item.indexed ? '' : ' (nicht indexiert)'}</Text>
              </Pressable>;
            }} />
        </> : <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: space.sm, gap: space.xs }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            <Chip label="Kontext wählen" icon="wave" testID="chat-context-choose" disabled={locked} onPress={openPicker} />
            {contextCount > 0 && <Chip label="Kontext löschen" icon="close" testID="chat-context-clear" disabled={locked} onPress={clearContext} />}
          </View>
          {models.length > 0 && <>
            <Text style={[type.caption, { color: c.muted }]}>Modell{capabilities ? ' · ' + capabilities : ''}</Text>
            <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.xs }} testID="chat-model-picker">
              {models.map(model => <Chip key={model.provider + '/' + model.id} label={model.id} testID={'model-' + model.id}
                selected={model.provider === chat.provider && model.id === chat.model}
                disabled={locked || (!!pending.length && !model.capabilities.includes('vision'))}
                onPress={() => void updateChat({ provider: model.provider, model: model.id })} />)}
            </ScrollView>
          </>}
          {skills.length > 0 && <>
            <Text style={[type.caption, { color: c.muted }]}>Skills</Text>
            <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.xs }} testID="chat-skills">
              {skills.map(skill => <Chip key={skill.key} label={skill.title} selected={chat.skills.includes(skill.key)}
                disabled={locked} testID={'skill-' + skill.key} onPress={() => toggleSkill(skill.key)} />)}
            </ScrollView>
          </>}
          <Text style={[type.caption, { color: c.muted }]}>Tags</Text>
          {!!chat.tags?.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {chat.tags.map(tag => <Chip key={tag.id} label={tag.label} color={tag.color} removable disabled={locked}
              onPress={() => void saveChatTags(chat.tags.filter(t => t.id !== tag.id).map(({ label, color }) => ({ label, color })))} />)}
          </View>}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <TextInput value={newTag} onChangeText={setNewTag} editable={!locked} onSubmitEditing={addChatTag}
              placeholder="Neuer Tag" placeholderTextColor={c.muted} accessibilityLabel="Neuer Tag"
              style={[type.body, { flex: 1, color: c.text, minHeight: size.touch, paddingHorizontal: space.sm, backgroundColor: c.bg, borderRadius: radius.md }]} />
            <IconButton label="Tag hinzufügen" icon="plus" disabled={locked || !newTag.trim()} onPress={addChatTag} />
          </View>
        </ScrollView>}
      </View>}
      <ErrorNotice message={error} />
      <FlatList ref={listRef} style={{ flex: 1 }} contentContainerStyle={{ padding: space.md, gap: space.md }}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" data={messages}
        onLayout={followLatest} onContentSizeChange={followLatest}
        onScrollBeginDrag={() => { follow.current = false; }}
        onEndReached={() => { follow.current = true; }} onEndReachedThreshold={0.1}
        keyExtractor={item => item.id} testID="chat-messages"
        ListEmptyComponent={!error ? <EmptyState title="Neuer Chat" message="Schreibe eine Nachricht oder wähle in den Chatoptionen eine Aufnahme als Kontext." icon="chat" /> : undefined}
        renderItem={({ item }) => <MessageBubble message={item} />} />

      <View style={{ borderTopWidth: 0.5, borderColor: c.line, padding: space.xs, paddingBottom: Math.max(space.xs, insets.bottom), gap: space.xs, backgroundColor: c.surface }}>
        {pending.length > 0 && <ScrollView horizontal keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space.xs }}>
          {pending.map(item => <Chip key={item.id} label={item.filename} icon="paperclip" removable accessibilityLabel={'Anhang ' + item.filename + ' entfernen'}
            onPress={() => setPending(list => list.filter(entry => entry.id !== item.id))} />)}
        </ScrollView>}

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
          <View style={{ flex: 1, backgroundColor: c.bg, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line }}>
            <TextInput value={input} onFocus={() => setOptionsOpen(false)} onChangeText={setInput} multiline accessibilityLabel="Nachricht" testID="chat-input" placeholder="Nachricht schreiben …" placeholderTextColor={c.muted}
              style={[type.body, { color: c.text, maxHeight: 104, minHeight: size.touch, padding: space.sm }]} />
          </View>
          {vision && <IconButton label="Bild anhängen" icon="paperclip" onPress={() => { void pickAttachment(); }} disabled={locked} testID="chat-attach" />}
          <Pressable accessibilityRole="button" accessibilityLabel="Senden" testID="chat-send" disabled={sendDisabled} onPress={() => { void send(); }}
            style={({ pressed }) => ({ width: size.touch, height: size.touch, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accent, opacity: sendDisabled ? 0.45 : pressed ? 0.8 : 1 })}>
            <Icon name="send" color={c.onAccent} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  </>;
}

function MessageBubble({ message }: { message: ChatMessage }) {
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
    {message.attachments.map(attachment => <AttachmentView key={attachment.id} attachment={attachment} />)}
    {!isUser && message.sources && message.sources.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
      {message.sources.map((source, index) => {
        const ms = sourceTime(source.start_ms);
        const params = { id: source.session_id, ...(ms === undefined ? {} : { start_ms: String(ms) }) };
        const time = ms === undefined ? '' : timestamp(ms);
        const title = source.title || 'Aufnahme';
        return <Pressable key={source.session_id + '-' + ms + '-' + index} accessibilityRole="link" accessibilityLabel={('Quelle ' + title + ' ' + time).trim()}
          onPress={() => router.push({ pathname: '/session/[id]', params })}
          style={{ minHeight: size.touch, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, borderRadius: radius.lg, backgroundColor: c.inset }}>
          <Icon name="wave" size={size.smallIcon} color={c.accent} />
          <Text numberOfLines={1} style={[type.caption, { color: c.text, flexShrink: 1 }]}>{title}</Text>
          {!!time && <Text style={[type.caption, { color: c.accent, fontVariant: ['tabular-nums'] }]}>{time}</Text>}
        </Pressable>;
      })}
    </View>}
    {!isUser && !!message.model && <Text style={[type.caption, { color: c.muted }]}>{message.model}</Text>}
  </View>;
}

function AttachmentView({ attachment }: { attachment: ChatAttachment }) {
  const c = usePalette();
  const { connection: { url, token, sessionToken } } = useConnection();
  const uri = url.replace(/\/+$/, '') + attachment.url;
  if (attachment.kind === 'image') {
    const headers: Record<string, string> = {};
    if (token) headers['X-API-Token'] = token;
    if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
    return <Image source={{ uri, headers }} accessibilityLabel={attachment.filename}
      style={{ width: 200, height: 200, borderRadius: radius.md, backgroundColor: c.inset }} resizeMode="cover" />;
  }
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingVertical: space.xxs, paddingHorizontal: space.sm, borderRadius: radius.md, backgroundColor: c.inset }}>
    <Icon name="upload" size={size.smallIcon} color={c.muted} />
    <Text numberOfLines={1} style={[type.caption, { color: c.text }]}>{attachment.filename}</Text>
  </View>;
}
