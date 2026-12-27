import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bookFile, isBookId } from '@cairn/core/store/library';
import type { ChatMessage, ChatSession, Citation, EvidenceRecord } from '@cairn/core/companion/types';

interface ChatArchive {
  readonly version: 1;
  readonly sessions: readonly unknown[];
}

export class SessionError extends Error {
  constructor(readonly code: 'invalid_book_id' | 'corrupt_archive') {
    super(code);
    this.name = 'SessionError';
  }
}

const chatPath = (root: string, bookId: string): string => join(root, bookFile(bookId, 'chat.json'));
function legacySession(value: unknown): ChatSession | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const candidate = value as Record<string, unknown>;
  if (!Array.isArray(candidate.messages) || !Array.isArray(candidate.evidence)) return undefined;
  const evidence: EvidenceRecord[] = candidate.evidence.flatMap((item): EvidenceRecord[] => {
    if (typeof item !== 'object' || item === null) return [];
    const record = item as Record<string, unknown>;
    if (typeof record.resultId !== 'string' || !Array.isArray(record.refs)) return [];
    const refs = record.refs.flatMap((ref) => {
      if (typeof ref !== 'object' || ref === null) return [];
      const row = ref as Record<string, unknown>;
      return Number.isSafeInteger(row.chapter) && typeof row.title === 'string'
        ? [{ chapter: row.chapter as number, title: row.title }] : [];
    });
    return record.source === 'book' && refs.length > 0 ? [{ resultId: record.resultId, source: 'book', refs }] : [];
  });
  const messages: ChatMessage[] = candidate.messages.flatMap((item): ChatMessage[] => {
    if (typeof item !== 'object' || item === null) return [];
    const row = item as Record<string, unknown>;
    if (typeof row.id !== 'string' || typeof row.text !== 'string' || typeof row.at !== 'string') return [];
    if (row.role === 'user') return [{ id: row.id, role: 'user', text: row.text, at: row.at,
      ...(typeof row.selection === 'string' ? { selection: row.selection } : {}) }];
    if (row.role !== 'assistant') return [];
    const citations: Citation[] = Array.isArray(row.citations) ? row.citations.flatMap((item) => {
      if (typeof item !== 'object' || item === null) return [];
      const citation = item as Record<string, unknown>;
      const ref = citation.ref as Record<string, unknown> | undefined;
      const span = citation.span;
      if (citation.source !== 'book' || typeof citation.resultId !== 'string' || !Array.isArray(span)
        || !Number.isInteger(span[0]) || !Number.isInteger(span[1]) || !ref
        || !Number.isSafeInteger(ref.chapter) || typeof ref.title !== 'string') return [];
      return [{ span: [span[0] as number, span[1] as number], source: 'book', resultId: citation.resultId,
        ref: { chapter: ref.chapter as number, title: ref.title } }];
    }) : [];
    return [{ id: row.id, role: 'assistant', text: row.text, at: row.at, citations }];
  });
  return { messages, evidence };
}

async function readArchive(root: string, bookId: string): Promise<ChatArchive> {
  let raw: string;
  try {
    raw = await readFile(chatPath(root, bookId), 'utf8');
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return { version: 1, sessions: [] };
    throw cause;
  }
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new SessionError('corrupt_archive'); }
  if (typeof value !== 'object' || value === null) throw new SessionError('corrupt_archive');
  const archive = value as Partial<ChatArchive>;
  if (archive.version !== 1 || !Array.isArray(archive.sessions)) throw new SessionError('corrupt_archive');
  return { version: 1, sessions: archive.sessions };
}

function merged(archive: ChatArchive): ChatSession {
  const sessions = archive.sessions.map(legacySession).filter((item): item is ChatSession => item !== undefined);
  const messages = sessions.flatMap((session) => session.messages).sort((a, b) => a.at.localeCompare(b.at));
  const evidence = new Map(sessions.flatMap((session) => session.evidence).map((item) => [item.resultId, item]));
  return { messages, evidence: [...evidence.values()] };
}

/** The legacy path argument is accepted for old RPC callers but never selects a session. */
export async function loadSession(root: string, bookId: string, _legacyPathGeneratedAt?: string): Promise<ChatSession> {
  if (!isBookId(bookId)) throw new SessionError('invalid_book_id');
  return merged(await readArchive(root, bookId));
}

/** The legacy path field is ignored; the archive now holds one conversation per book. */
export async function saveSession(root: string, bookId: string, session: ChatSession): Promise<void> {
  if (!isBookId(bookId)) throw new SessionError('invalid_book_id');
  await readArchive(root, bookId);
  const target = chatPath(root, bookId);
  const pending = `${target}.${randomUUID()}.tmp`;
  const { pathGeneratedAt: _legacyPathGeneratedAt, ...bookSession } = session;
  await writeFile(pending, JSON.stringify({ version: 1, sessions: [bookSession] }));
  await rename(pending, target);
}
