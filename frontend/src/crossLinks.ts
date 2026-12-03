export interface ReaderLocation {
  bookId: string;
  paraIndex: number;
  highlightId?: string;
}

export interface BioEntryLocation {
  entryId: string;
}

export interface ReflectionEntryLocation { entryId: string }
export interface HouseholdNoteLocation { noteId: string }
export interface HouseholdChoreLocation { choreId: string }
export interface LearningEntryLocation { topicId: string; entryId: string }
export interface WorkActionLocation { actionId: string }

export function makeReaderRef(bookId: string, paraIndex: number, highlightId?: string | number): string {
  const base = `lifeos://reader/${encodeURIComponent(bookId)}/${Math.max(0, paraIndex)}`;
  return highlightId ? `${base}?highlight=${encodeURIComponent(String(highlightId))}` : base;
}

export function parseReaderRef(value?: string | null): ReaderLocation | null {
  if (!value) return null;
  const match = value.match(/^lifeos:\/\/reader\/([^/]+)\/(\d+)(?:[/?#].*)?$/i);
  if (!match) return null;
  try {
    const query = value.split('?')[1] || '';
    const highlightId = new URLSearchParams(query).get('highlight') || undefined;
    return { bookId: decodeURIComponent(match[1]), paraIndex: Number(match[2]), highlightId };
  } catch {
    return null;
  }
}

export function makeBioEntryRef(entryId: string): string {
  return `lifeos://bio/entry/${encodeURIComponent(entryId)}`;
}

export function parseBioEntryRef(value?: string | null): BioEntryLocation | null {
  if (!value) return null;
  const match = value.match(/^lifeos:\/\/bio\/entry\/([^/?#]+)(?:[/?#].*)?$/i);
  if (!match) return null;
  try { return { entryId: decodeURIComponent(match[1]) }; } catch { return null; }
}

export function makeReflectionRef(entryId: string): string {
  return `lifeos://reflection/entry/${encodeURIComponent(entryId)}`;
}
export function parseReflectionRef(value?: string | null): ReflectionEntryLocation | null {
  if (!value) return null;
  const match = value.match(/^lifeos:\/\/reflection\/entry\/([^/?#]+)(?:[/?#].*)?$/i);
  if (!match) return null;
  try { return { entryId: decodeURIComponent(match[1]) }; } catch { return null; }
}

export function makeHouseholdNoteRef(noteId: string): string {
  return `lifeos://household/note/${encodeURIComponent(noteId)}`;
}
export function parseHouseholdNoteRef(value?: string | null): HouseholdNoteLocation | null {
  if (!value) return null;
  const match = value.match(/^lifeos:\/\/household\/note\/([^/?#]+)(?:[/?#].*)?$/i);
  if (!match) return null;
  try { return { noteId: decodeURIComponent(match[1]) }; } catch { return null; }
}

export function makeHouseholdChoreRef(choreId: string): string {
  return `lifeos://household/chore/${encodeURIComponent(choreId)}`;
}
export function parseHouseholdChoreRef(value?: string | null): HouseholdChoreLocation | null {
  if (!value) return null;
  const match = value.match(/^lifeos:\/\/household\/chore\/([^/?#]+)(?:[/?#].*)?$/i);
  if (!match) return null;
  try { return { choreId: decodeURIComponent(match[1]) }; } catch { return null; }
}

export function makeLearningEntryRef(topicId: string, entryId: string): string {
  return `lifeos://learning/${encodeURIComponent(topicId)}/entry/${encodeURIComponent(entryId)}`;
}
export function parseLearningEntryRef(value?: string | null): LearningEntryLocation | null {
  if (!value) return null;
  const match = value.match(/^lifeos:\/\/learning\/([^/]+)\/entry\/([^/?#]+)(?:[/?#].*)?$/i);
  if (!match) return null;
  try { return { topicId: decodeURIComponent(match[1]), entryId: decodeURIComponent(match[2]) }; } catch { return null; }
}

export function makeWorkActionRef(actionId: string): string {
  return `lifeos://work/action/${encodeURIComponent(actionId)}`;
}

export function parseWorkActionRef(value?: string | null): WorkActionLocation | null {
  if (!value) return null;
  const match = value.match(/^lifeos:\/\/work\/action\/([^/?#]+)(?:[/?#].*)?$/i);
  if (!match) return null;
  try { return { actionId: decodeURIComponent(match[1]) }; } catch { return null; }
}

export function getLinkedWorkActionId(value?: { workActionId?: string; sourceRef?: string } | null): string | null {
  if (!value) return null;
  return value.workActionId || parseWorkActionRef(value.sourceRef)?.actionId || null;
}
