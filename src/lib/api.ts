import type {
  AudioFile,
  Chat,
  ChatAttachment,
  ChatDetail,
  ChatMessage,
  ChatModels,
  ChatSkill,
  ChatStreamEvent,
  Connection,
  DevicePoll,
  DeviceStart,
  Folder,
  LanguageMode,
  LlmProviders,
  LoginCredentials,
  Prompt,
  RagSource,
  RecordingPause,
  Session,
  SessionDetail,
  SpeakerVariant,
  Tag,
  VoiceProfile,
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

export function upgradeServerUrl(input: string, preferred: string) {
  const current = normalizeUrl(input);
  try {
    const previous = new URL(current);
    const next = new URL(normalizeUrl(preferred));
    // Replace the former WLAN test bridge only for the same configured server.
    if (previous.protocol === 'http:' && previous.port === '8082' &&
        next.protocol === 'https:' && previous.hostname === next.hostname) return next.origin;
  } catch { /* No valid preferred endpoint: preserve the saved server. */ }
  return current;
}

// Read only account fields, including when migrating an older SecureStore entry.
export function restoreConnection(stored: string, preferred: string): Connection {
  const data = JSON.parse(stored);
  const url = upgradeServerUrl(data.url, preferred);
  const username = typeof data.username === 'string' ? data.username.trim() : '';
  const result: Connection = username ? { url, username } : { url };
  if (username && url === normalizeUrl(data.url) && typeof data.sessionToken === 'string' && data.sessionToken) {
    result.sessionToken = data.sessionToken;
    if (typeof data.csrfToken === 'string') result.csrfToken = data.csrfToken;
  }
  return result;
}

export async function verifyAccount(current: Connection, address: string, credentials: LoginCredentials): Promise<Connection> {
  const url = normalizeUrl(address);
  const username = credentials.username.trim();
  if (!username) throw new Error('Bitte gib deinen Benutzernamen ein.');
  const totp = credentials.totp?.trim() || undefined;
  let next: Connection;
  if (credentials.password) {
    next = await createApi({ url }).login({ username, password: credentials.password, totp });
  } else {
    if (totp || !current.sessionToken || url !== current.url || username !== current.username) {
      throw new Error('Bitte gib dein Passwort ein.');
    }
    next = { url, username, sessionToken: current.sessionToken, csrfToken: current.csrfToken };
  }
  await createApi(next).verify();
  return next;
}

function checkAccess(status: number, login = false) {
  if (status === 401 && !login) throw new Error('Anmeldung erforderlich oder abgelaufen. Melde dich unter „Einstellungen“ erneut an.');
  if (status === 429) throw new Error('Zu viele Anfragen. Bitte warte einen Moment und versuche es erneut.');
}

// Diese Endpunkte liefern die Anmeldung selbst aus – sie tragen keine Sitzung.
function publicAuthPath(path: string) {
  return path.startsWith('/auth/login') ||
    path.startsWith('/auth/device/start') ||
    path.startsWith('/auth/device/token');
}

// Ein Transportfehler kann ein echtes Netzwerkproblem sein – oder ein nicht
// akzeptiertes TLS-Zertifikat. Android (OkHttp) und iOS (Foundation) liefern
// dafür unterschiedliche Texte; nur in diesem Fall wird die Meldung präzisiert.
const certificateError = /certpath|trust anchor|certificate|sslhandshake|sslpeer|hostname .* not (?:verified|matched)|nsurlerrordomain code=-120|not trusted|server certificate/i;

function transportMessage(error: unknown) {
  const text = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();
  if (certificateError.test(text)) {
    return 'Das TLS-Zertifikat des Servers wird nicht akzeptiert. Die Smemo-CA muss auf diesem Gerät als CA-Zertifikat installiert sein, und die Server-Adresse (Name/IP inkl. Port) muss genau zum Zertifikat passen.';
  }
  return 'Server nicht erreichbar. Adresse und Netzwerkverbindung prüfen.';
}

export function createApi(connection: Connection) {
  function authHeaders(input?: HeadersInit) {
    const headers = new Headers(input);
    if (connection.sessionToken) headers.set('Authorization', `Bearer ${connection.sessionToken}`);
    if (connection.csrfToken) headers.set('X-CSRF-Token', connection.csrfToken);
    return headers;
  }

  async function request<T>(path: string, init: RequestInit = {}, timeout = 20_000, inspect?: (response: Response) => void): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const headers = publicAuthPath(path) ? new Headers(init.headers) : authHeaders(init.headers);
      const response = await fetch(`${connection.url}/api${path}`, {
        ...init, headers, credentials: 'omit', redirect: 'error', signal: controller.signal,
      }).catch(error => {
        // Expo's native fetch can reject with Error (not just TypeError).
        // Translate transport errors here, before handling HTTP/API errors.
        if (controller.signal.aborted) throw error;
        throw new Error(transportMessage(error));
      });
      if (!response.ok) {
        if ([502, 503, 504].includes(response.status) ||
            (response.status === 404 && !response.headers.get('Content-Type')?.includes('application/json'))) {
          throw new Error('Der Server ist vorübergehend nicht verfügbar. Bitte erneut versuchen.');
        }
        checkAccess(response.status, publicAuthPath(path));
        const payload = await response.json().catch(() => ({}));
        throw new Error(typeof payload.detail === 'string' ? payload.detail : `Serverfehler (${response.status}).`);
      }
      inspect?.(response);
      if (response.status === 204) return undefined as T;
      return await response.json() as T;
    } catch (error) {
      if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        throw new Error('Der Server antwortet nicht rechtzeitig. Bitte die Verbindung prüfen.');
      }
      if (error instanceof TypeError) {
        throw new Error(transportMessage(error));
      }
      throw error;
    } finally { clearTimeout(timer); }
  }

  return {
    login: async (credentials: LoginCredentials): Promise<Connection> => {
      let sessionToken = '';
      const result = await request<{ csrf_token?: string; next?: string }>('/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      }, 20_000, response => {
        const cookies = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie') || ''];
        for (const cookie of cookies) {
          const match = cookie.match(/(?:^|,\s*)smemo_sid=([^;,\s]+)/);
          if (match) sessionToken = match[1];
        }
      });
      if (!sessionToken) {
        // Passwort korrekt, aber das Konto verlangt einen Hardware-Schlüssel
        // (WebAuthn) – die native App kann den nur über TOTP umgehen.
        if (result?.next === 'webauthn') {
          throw new Error(
            'Dieses Konto verlangt einen Hardware-Schlüssel (WebAuthn). ' +
            'Melde dich in der Web-App mit Passkey an – oder nutze, falls aktiv, den 2FA-Code.',
          );
        }
        throw new Error('Der Server hat keine nutzbare Anmeldesitzung geliefert.');
      }
      return { url: connection.url, username: credentials.username.trim(), sessionToken, csrfToken: result.csrf_token || '' };
    },
    logout: () => request('/auth/logout', { method: 'POST' }),
    // A public health check cannot verify an account session.
    verify: () => request<{ sessions: Session[] }>('/sessions'),
    // --- Geräte-Anmeldung (RFC 8628) --------------------------------------
    // Passwortlos: Die App zeigt einen Code, der Browser bestätigt ihn nach
    // der Passkey-/Passwort-Anmeldung; devicePoll liefert danach die Sitzung.
    deviceStart: (clientName: string) => request<DeviceStart>('/auth/device/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: clientName }),
    }),
    devicePoll: (deviceCode: string) => request<DevicePoll>('/auth/device/token', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device_code: deviceCode }),
    }),
    sessions: (params?: { tag?: string; favorite?: boolean; folder?: string }) => {
      const query = new URLSearchParams();
      if (params?.tag) query.set('tag', params.tag);
      if (params?.favorite) query.set('favorite', '1');
      if (params?.folder) query.set('folder', params.folder);
      const suffix = query.toString() ? '?' + query.toString() : '';
      return request<{ sessions: Session[] }>('/sessions' + suffix);
    },
    // --- Ordner -----------------------------------------------------------
    folders: () => request<{ folders: Folder[] }>('/folders'),
    createFolder: (payload: { name: string; parent_id?: string | null }) =>
      request<{ folder: Folder }>('/folders', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, name: payload.name.trim() }),
      }),
    updateFolder: (id: string, payload: { name?: string; move?: boolean; parent_id?: string | null }) =>
      request<{ folder: Folder }>(`/folders/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }),
    deleteFolder: (id: string) => request(`/folders/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    moveSessions: (ids: string[], folderId: string | null) =>
      request<{ moved: number; folder_id: string | null }>('/sessions/move', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids, folder_id: folderId }),
      }),
    tags: () => request<{ tags: Tag[] }>('/tags'),
    setSessionTags: (id: string, tags: { label: string }[]) =>
      request<{ tags: Tag[] }>(`/sessions/${encodeURIComponent(id)}/tags`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tags: tags.map(({ label }) => ({ label })) }),
      }),
    setChatTags: (id: string, tags: { label: string }[]) =>
      request<{ tags: Tag[] }>(`/chats/${encodeURIComponent(id)}/tags`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tags: tags.map(({ label }) => ({ label })) }),
      }),
    updateSession: (id: string, payload: { favorite?: boolean; title?: string }) =>
      request<SessionDetail>(`/sessions/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }),
    detail: (id: string) => request<SessionDetail>(`/sessions/${encodeURIComponent(id)}`),
    // Nur die angezeigte Variante umschalten (400, solange nicht berechnet).
    setActiveVariant: (id: string, variant: SpeakerVariant) =>
      request<SessionDetail>(`/sessions/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active_variant: variant }),
      }),
    // Auth-Header für die native Audiowiedergabe (expo-audio lädt die Datei selbst).
    audioSource: (id: string, track?: string) => {
      const headers: Record<string, string> = {};
      if (connection.sessionToken) headers.Authorization = `Bearer ${connection.sessionToken}`;
      if (connection.csrfToken) headers['X-CSRF-Token'] = connection.csrfToken;
      const suffix = track ? `?track=${encodeURIComponent(track)}` : '';
      return { uri: `${connection.url}/api/sessions/${encodeURIComponent(id)}/audio${suffix}`, headers };
    },
    profiles: () => request<{ profiles: VoiceProfile[] }>('/profiles'),
    updateSpeaker: (id: string, clusterId: string, payload: { label: string; role?: string; profile_id?: string | null; remember?: boolean }) =>
      request<SessionDetail>(`/sessions/${encodeURIComponent(id)}/speakers/${encodeURIComponent(clusterId)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, remember: payload.remember === true && !payload.profile_id }),
      }),
    // Zwei erkannte Sprecher zu einer Person zusammenführen (gleiche Stimme).
    mergeSpeakers: (id: string, payload: { source_cluster_id: string; target_cluster_id: string }) =>
      request<SessionDetail>(`/sessions/${encodeURIComponent(id)}/speakers/merge`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }),
    prompts: () => request<{ prompts: Prompt[] }>('/prompts'),
    // LLM-Provider und installierte Modelle für die Auswahl bei Auswertungen.
    analysisProviders: () => request<LlmProviders>('/llm/providers'),
    analyze: (id: string, templateKey: string, options: { provider?: string; model?: string; language?: string } = {}) => request(`/sessions/${encodeURIComponent(id)}/analyses`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template_key: templateKey,
        ...(options.provider ? { provider: options.provider } : {}),
        ...(options.model ? { model: options.model } : {}),
        ...(options.language ? { language: options.language } : {}),
      }),
    }),
    cancelAnalysis: (id: string) => request(`/analyses/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
    deleteAnalysis: (id: string) => request(`/analyses/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    reprocess: (id: string, payload: { speakers?: number; language?: string; language_mode?: LanguageMode } = {}) =>
      request<SessionDetail>(`/sessions/${encodeURIComponent(id)}/reprocess`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }),
    // Sprecher neu berechnen – ohne STT. word_alignment erzwingt einmalig die wort-genaue Variante.
    rediarize: (id: string, payload: { speakers?: number; word_alignment?: boolean } = {}) =>
      request<SessionDetail>(`/sessions/${encodeURIComponent(id)}/rediarize`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }),
    upload: async (file: AudioFile, title: string, language: string, languageMode: LanguageMode = 'single') => {
      const { File } = await import('expo-file-system');
      const form = new FormData();
      // Expo 58's fetch expects a Blob-compatible File, not the legacy RN URI descriptor.
      form.append('file', new File(file.uri), file.name);
      form.append('title', title.trim());
      form.append('language', language);
      form.append('language_mode', languageMode);
      form.append('speakers', '0');
      return request<SessionDetail>('/sessions', { method: 'POST', body: form }, 180_000);
    },

    // --- Chat -------------------------------------------------------------
    chatModels: () => request<ChatModels>('/chat/models'),
    chatSkills: () => request<{ skills: ChatSkill[] }>('/chat/skills'),
    chats: () => request<{ chats: Chat[] }>('/chats'),
    createChat: (payload: { title?: string; provider?: string; model?: string; skills?: string[]; context_session_ids?: string[] }) =>
      request<{ chat: Chat }>('/chats', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }),
    chat: (id: string) => request<ChatDetail>(`/chats/${encodeURIComponent(id)}`),
    updateChat: (id: string, payload: { title?: string; provider?: string; model?: string; skills?: string[]; context_session_ids?: string[]; favorite?: boolean }) =>
      request<{ chat: Chat }>(`/chats/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }),
    deleteChat: (id: string) => request(`/chats/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    ragSources: () => request<{ retrieval: boolean; mode: string; sources: RagSource[] }>('/rag/sources'),
    uploadStart: (meta: { filename: string; size: number; title?: string; language?: string; language_mode?: LanguageMode; speakers?: number; auto_analyze?: boolean; recording_pauses?: RecordingPause[] }) =>
      request<{ upload_id: string; session_id: string }>('/uploads', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(meta),
      }),
    uploadStatus: (id: string) =>
      request<{ upload_id: string; received: number; size: number; status: string }>(`/uploads/${encodeURIComponent(id)}`),
    uploadChunk: async (id: string, offset: number, bytes: Uint8Array) => {
      const { fetch: expoFetch } = await import('expo/fetch');
      const headers = authHeaders({ 'Content-Type': 'application/octet-stream' });
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const response = await expoFetch(
        `${connection.url}/api/uploads/${encodeURIComponent(id)}/chunk?offset=${offset}`,
        { method: 'PUT', headers, body: buffer, credentials: 'omit', redirect: 'error' },
      );
      if (!response.ok) {
        checkAccess(response.status);
        const data = await response.json().catch(() => ({}));
        throw new Error(typeof data.detail === 'string' ? data.detail : `Serverfehler (${response.status}).`);
      }
      return await response.json() as { received: number };
    },
    uploadFinish: (id: string) =>
      request<SessionDetail>(`/uploads/${encodeURIComponent(id)}/finish`, { method: 'POST' }),
    sendChatMessage: (id: string, payload: { content: string; provider?: string; model?: string; attachments?: string[] }) =>
      request<{ chat: Chat; user_message: ChatMessage; assistant_message: ChatMessage }>(
        `/chats/${encodeURIComponent(id)}/messages`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
        180_000,
      ),
    // Streaming über Server-Sent-Events: ruft onEvent für jedes Ereignis auf.
    // expo/fetch understands streaming response bodies on native.
    streamChatMessage: async (
      id: string,
      payload: { content: string; provider?: string; model?: string; attachments?: string[] },
      onEvent: (event: ChatStreamEvent) => void,
    ) => {
      const { fetch: expoFetch } = await import('expo/fetch');
      const headers = authHeaders({ 'Content-Type': 'application/json' });
      const response = await expoFetch(
        `${connection.url}/api/chats/${encodeURIComponent(id)}/messages/stream`,
        { method: 'POST', headers, body: JSON.stringify(payload), credentials: 'omit', redirect: 'error' },
      );
      if (!response.ok || !response.body) {
        checkAccess(response.status);
        const data = await response.json().catch(() => ({}));
        throw new Error(typeof data.detail === 'string' ? data.detail : `Serverfehler (${response.status}).`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const step = await reader.read();
        if (step.done) break;
        buffer += decoder.decode(step.value, { stream: true });
        let boundary: number;
        while ((boundary = buffer.indexOf('\n\n')) !== -1) {
          const chunk = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const line = chunk.split('\n').find(item => item.startsWith('data: '));
          if (!line) continue;
          try { onEvent(JSON.parse(line.slice(6)) as ChatStreamEvent); } catch { /* unvollständiges Event */ }
        }
      }
    },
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
