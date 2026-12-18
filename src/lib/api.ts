import type {
  AudioFile,
  Chat,
  ChatAttachment,
  ChatDetail,
  ChatMessage,
  ChatModels,
  ChatSkill,
  Connection,
  Prompt,
  Session,
  SessionDetail,
} from './types';

export function normalizeUrl(input: string) {
  const value = input.trim().replace(/\/+$/, '');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Bitte eine vollständige Server-Adresse eingeben.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Die Adresse muss mit http:// oder https:// beginnen und darf keinen Pfad enthalten.');
  }
  return url.origin;
}

export function createApi(connection: Connection) {
  async function request<T>(path: string, init: RequestInit = {}, timeout = 20_000): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const headers = new Headers(init.headers);
      if (connection.token) headers.set('X-API-Token', connection.token);
      const response = await fetch(`${connection.url}/api${path}`, {
        ...init, headers, signal: controller.signal,
      }).catch(error => {
        // Expo's native fetch can reject with Error (not just TypeError).
        // Translate transport errors here, before handling HTTP/API errors.
        if (controller.signal.aborted) throw error;
        throw new Error('Server nicht erreichbar. Adresse und Netzwerkverbindung prüfen.');
      });
      if (!response.ok) {
        if (response.status === 401) throw new Error('Der API-Token ist ungültig. Bitte die Verbindung prüfen.');
        const payload = await response.json().catch(() => ({}));
        throw new Error(typeof payload.detail === 'string' ? payload.detail : `Serverfehler (${response.status}).`);
      }
      if (response.status === 204) return undefined as T;
      return await response.json() as T;
    } catch (error) {
      if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        throw new Error('Der Server antwortet nicht rechtzeitig. Bitte die Verbindung prüfen.');
      }
      if (error instanceof TypeError) {
        throw new Error('Server nicht erreichbar. Adresse und Netzwerkverbindung prüfen.');
      }
      throw error;
    } finally { clearTimeout(timer); }
  }

  return {
    // Test a protected endpoint: /health alone cannot validate the token.
    verify: () => request<{ sessions: Session[] }>('/sessions'),
    sessions: () => request<{ sessions: Session[] }>('/sessions'),
    detail: (id: string) => request<SessionDetail>(`/sessions/${encodeURIComponent(id)}`),
    prompts: () => request<{ prompts: Prompt[] }>('/prompts'),
    analyze: (id: string, templateKey: string) => request(`/sessions/${encodeURIComponent(id)}/analyses`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_key: templateKey }),
    }),
    reprocess: (id: string) => request(`/sessions/${encodeURIComponent(id)}/reprocess`, { method: 'POST' }),
    upload: async (file: AudioFile, title: string, language: string) => {
      const { File } = await import('expo-file-system');
      const form = new FormData();
      // Expo 58's fetch expects a Blob-compatible File, not the legacy RN URI descriptor.
      form.append('file', new File(file.uri), file.name);
      form.append('title', title.trim());
      form.append('language', language);
      form.append('speakers', '0');
      return request<SessionDetail>('/sessions', { method: 'POST', body: form }, 180_000);
    },

    // --- Chat -------------------------------------------------------------
    chatModels: () => request<ChatModels>('/chat/models'),
    chatSkills: () => request<{ skills: ChatSkill[] }>('/chat/skills'),
    chats: () => request<{ chats: Chat[] }>('/chats'),
    createChat: (payload: { title?: string; provider?: string; model?: string; skills?: string[] }) =>
      request<{ chat: Chat }>('/chats', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }),
    chat: (id: string) => request<ChatDetail>(`/chats/${encodeURIComponent(id)}`),
    updateChat: (id: string, payload: { title?: string; provider?: string; model?: string; skills?: string[] }) =>
      request<{ chat: Chat }>(`/chats/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }),
    deleteChat: (id: string) => request(`/chats/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    sendChatMessage: (id: string, payload: { content: string; provider?: string; model?: string; attachments?: string[] }) =>
      request<{ chat: Chat; user_message: ChatMessage; assistant_message: ChatMessage }>(
        `/chats/${encodeURIComponent(id)}/messages`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
        180_000,
      ),
    uploadChatAttachment: async (id: string, file: AudioFile) => {
      const { File } = await import('expo-file-system');
      const form = new FormData();
      form.append('file', new File(file.uri), file.name);
      return request<{ attachment: ChatAttachment }>(
        `/chats/${encodeURIComponent(id)}/attachments`, { method: 'POST', body: form }, 120_000,
      );
    },
  };
}
