// The server reports cumulative bytes, including chunks from an earlier attempt.
export function uploadPercent(received: number, total: number, expected = received) {
  if (!Number.isSafeInteger(total) || total <= 0) throw new Error('Die Audiodatei ist leer oder nicht lesbar.');
  if (!Number.isSafeInteger(received) || received < 0 || received > total || received !== expected) {
    throw new Error('Der Server hat einen unerwarteten Uploadstand gemeldet. Bitte erneut versuchen.');
  }
  return Math.floor(100 * received / total);
}
