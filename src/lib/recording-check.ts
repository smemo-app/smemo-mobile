export const DEFAULT_RECORDING_CHECK_MINUTES = 15;
export const MIN_RECORDING_CHECK_MINUTES = 1;
export const MAX_RECORDING_CHECK_MINUTES = 120;
export const RECORDING_CHECK_RESPONSE_MS = 60_000;

export function validRecordingCheckMinutes(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) &&
    value >= MIN_RECORDING_CHECK_MINUTES && value <= MAX_RECORDING_CHECK_MINUTES;
}

export type RecordingCheck = { dueAt: number; stopAt: number; intervalMinutes: number };

// Use monotonic time. A late timer must not give a fresh response window.
export function beginRecordingCheck(now: number, intervalMinutes: number): RecordingCheck {
  if (!validRecordingCheckMinutes(intervalMinutes)) throw new Error('Ungültiges Aufnahme-Intervall.');
  const dueAt = now + intervalMinutes * 60_000;
  return { dueAt, stopAt: dueAt + RECORDING_CHECK_RESPONSE_MS, intervalMinutes };
}

export function recordingCheckStatus(check: RecordingCheck, now: number) {
  if (now >= check.stopAt) return { phase: 'expired' as const, seconds: 0 };
  if (now >= check.dueAt) return { phase: 'confirm' as const, seconds: Math.ceil((check.stopAt - now) / 1000) };
  return { phase: 'waiting' as const, seconds: Math.ceil((check.dueAt - now) / 1000) };
}

export function confirmRecordingCheck(check: RecordingCheck, now: number) {
  return now >= check.stopAt ? undefined : beginRecordingCheck(now, check.intervalMinutes);
}

export type OpenRecordingPause = { startedAt: number; started_at: string; audio_position_ms: number };

export function beginRecordingPause(audioPositionMs: number, now: number, wallTime: number): OpenRecordingPause {
  return { startedAt: now, started_at: new Date(wallTime).toISOString(), audio_position_ms: Math.max(0, Math.floor(audioPositionMs)) };
}

export function finishRecordingPause(pause: OpenRecordingPause, now: number) {
  const duration_ms = Math.max(0, Math.floor(now - pause.startedAt));
  return { started_at: pause.started_at, ended_at: new Date(Date.parse(pause.started_at) + duration_ms).toISOString(),
    audio_position_ms: pause.audio_position_ms, duration_ms };
}
