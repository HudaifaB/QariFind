export const FEEDBACK_KEY = 'qarifind-match-feedback-v1';
const LIMIT = 250;

export function saveMatchFeedback(storage, match, verdict) {
  if (verdict !== 'correct' && verdict !== 'incorrect') return false;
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
