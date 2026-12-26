export const FEEDBACK_KEY = 'qarifind-match-feedback-v1';
const LIMIT = 250;

export function saveMatchFeedback(storage, match, verdict, actualReciterName = '') {
  if (!['correct', 'incorrect', 'no-match'].includes(verdict)) return false;
  const name = actualReciterName.trim();
  if (name.length > 120 || (verdict === 'no-match' && !name)) return false;
  try {
    let previous;
    try { previous = JSON.parse(storage.getItem(FEEDBACK_KEY)); }
    catch { previous = []; }
    const entries = Array.isArray(previous) ? previous : [];
    const entry = {
      matchId: match.matchId,
      reciterId: match.reciterId,
      reciterName: match.reciterName,
      verdict,
      ...(name && verdict !== 'correct' ? {actualReciterName: name} : {}),
      ratedAt: new Date().toISOString()
    };
    storage.setItem(FEEDBACK_KEY, JSON.stringify([
      ...entries.filter(item => item?.matchId !== match.matchId).slice(1 - LIMIT),
      entry
    ]));
    return true;
  } catch {
    return false;
  }
}
