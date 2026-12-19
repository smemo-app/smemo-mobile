export type Connection = { url: string; username?: string; sessionToken?: string; csrfToken?: string };
export type LoginCredentials = { username: string; password: string; totp?: string };

// Geräte-Anmeldung (RFC 8628): passwortlos über einen kurzen Code anmelden.
export type DeviceStart = {
  ok?: boolean;
  multi_user?: boolean;
  device_code?: string;
  user_code?: string;
  verification_uri?: string;
  verification_uri_complete?: string;
  expires_in?: number;
  interval?: number;
};
export type DevicePoll = {
  status: string;
  token?: string;
  user?: { username?: string } | null;
  interval?: number;
  multi_user?: boolean;
};

export type Folder = { id: string; name: string; parent_id?: string | null };

// Sprecher-Varianten: schnell (segmentgenau) oder wort-genau.
export type SpeakerVariant = 'fast' | 'word';

// Spracherkennung: einsprachig (fest oder automatisch) oder mehrsprachig
// (Sprache je Transkript-Zeile).
export type LanguageMode = 'single' | 'multi';

export type Session = {
  folder_id?: string | null;
  id: string;
  title: string;
  status: string;
  created_at: string;
  duration_ms: number;
  progress: number;
  stage_message: string;
  error: string;
  favorite?: boolean;
  tags?: Tag[];
  // Gewünschte Sprache (Code oder "" für automatisch) und Erkennungsmodus.
  language?: string;
  language_mode?: LanguageMode;
  // Verarbeitungs-Status (nach dem Transkript gefüllt): welche Variante gerade
  // angezeigt wird und mit welchen Vorgaben zuletzt verarbeitet wurde.
  speaker_mode?: string;
  active_variant?: SpeakerVariant;
  processed_language?: string;
  processed_language_mode?: LanguageMode | '';
  processed_speaker_count?: number;
};

export type Segment = {
  id: number;
  start_ms: number;
  end_ms: number;
  text: string;
  speaker_label: string;
  speaker_key?: string;
  // In mehrsprachigen Sessions: erkannter Sprachcode dieser Zeile.
  language?: string;
};

export type Analysis = {
  id: string;
  title: string;
  status: string;
  content: string;
  error: string;
};

export type RecordingPause = {
  started_at: string;
  ended_at: string;
  audio_position_ms: number;
  duration_ms: number;
};

export type SpeakerCluster = {
  id: string;
  cluster_key: string;
  label: string;
  role?: string | null;
  profile_id?: string | null;
  suggested_profile_id?: string | null;
  voice_sample_ms?: number | null;
  embedding_path?: string | null;
};

export type VoiceProfile = { id: string; name: string };

export type SessionDetail = {
  clusters?: SpeakerCluster[];
  recording_pauses?: RecordingPause[];
  session: Session;
  segments: Segment[];
  analyses: Analysis[];
  tags?: Tag[];
  // Berechnete Sprecher-Varianten dieser Session (z. B. ["fast", "word"]).
  variants?: SpeakerVariant[];
};

export type Prompt = { key: string; title: string; description: string; source?: string; provider?: string; model?: string; categories?: string[] };
export type AudioFile = { uri: string; name: string; mimeType: string; size?: number };

export type LlmModel = { id: string; strength: string; note: string; installed: boolean; capabilities: string[] };
export type LlmProvider = {
  name: string;
  type: string;
  url?: string;
  default_model: string;
  available: boolean;
  detail: string;
  models: LlmModel[];
};
export type LlmProviders = { default_provider: string; providers: LlmProvider[] };

export type Chat = {
  id: string;
  title: string;
  provider: string;
  model: string;
  skills: string[];
  context_session_ids: string[];
  favorite: boolean;
  tags: Tag[];
  message_count: number;
  preview: string;
  created_at: string;
  updated_at: string;
};
export type ChatAttachment = {
  id: string;
  kind: string;
  mime_type: string;
  filename: string;
  size_bytes: number;
  url: string;
};
export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  reasoning: string;
  provider: string;
  model: string;
  status: string;
  error: string;
  attachments: ChatAttachment[];
  sources?: ChatSource[];
  created_at: string;
};
export type ChatDetail = { chat: Chat; messages: ChatMessage[] };
export type ModelInfo = {
  id: string;
  strength: string;
  note: string;
  capabilities: string[];
  installed: boolean;
  provider: string;
};
export type ProviderModels = {
  name: string;
  type: string;
  url: string;
  default_model: string;
  available: boolean;
  detail: string;
  models: ModelInfo[];
};
export type ChatModels = {
  default_provider: string;
  providers: ProviderModels[];
  capability_labels: Record<string, string>;
};
export type ChatSkill = { key: string; title: string; description: string; source: string };
export type Tag = { id: string; label: string };
export type ChatSource = {
  citation?: number;
  cited?: boolean;
  kind?: 'retrieval' | 'full';
  truncated?: boolean;
  session_id: string;
  title: string;
  start_ms: number | null;
  speaker: string;
  text: string;
};
export type RagSource = { id: string; title: string; created_at: string; indexed: boolean; folder_id?: string | null };
export type ChatStreamEvent =
  | { type: 'user'; message: ChatMessage }
  | { type: 'thinking'; delta: string }
  | { type: 'content'; delta: string }
  | { type: 'done'; chat: Chat; message: ChatMessage; sources?: ChatSource[] }
  | { type: 'error'; error: string; message: ChatMessage | null };


export const activeStatuses = new Set(['queued', 'preparing', 'transcribing', 'diarizing', 'analyzing']);

export function timestamp(ms = 0) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Ein unbekannter Fehler ist aufgetreten.';
}
