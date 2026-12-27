import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CompactionState } from '@cairn/core/companion/compact';
import { bookFile, isBookId } from '@cairn/core/store/library';

const file = (root: string, bookId: string): string => join(root, bookFile(bookId, 'working.json'));
const empty = (): CompactionState => ({ summary: '', retainedFrom: 0 });

function valid(value: unknown): value is CompactionState {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<CompactionState>;
  return typeof record.summary === 'string' && Number.isSafeInteger(record.retainedFrom)
    && (record.retainedFrom ?? -1) >= 0;
}

async function stored(root: string, bookId: string): Promise<CompactionState> {
  let raw: string;
  try { raw = await readFile(file(root, bookId), 'utf8'); }
  catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return empty();
    throw cause;
  }
  const value: unknown = JSON.parse(raw);
  if (valid(value)) return value;
  if (Array.isArray(value)) return empty();
  throw new Error('corrupt_working_context');
}

/** Legacy path identity is accepted for RPC compatibility but no longer selects state. */
export async function loadWorking(root: string, bookId: string, _legacyPathGeneratedAt?: string): Promise<CompactionState> {
  if (!isBookId(bookId)) throw new Error('invalid_book_id');
  return stored(root, bookId);
}

/** Supports both the new three-argument call and the legacy four-argument RPC call. */
export async function saveWorking(
  root: string, bookId: string, stateOrLegacyPath: CompactionState | string, legacyState?: CompactionState,
): Promise<void> {
  const state = typeof stateOrLegacyPath === 'string' ? legacyState : stateOrLegacyPath;
  if (!isBookId(bookId) || !state || !Number.isSafeInteger(state.retainedFrom) || state.retainedFrom < 0) {
    throw new Error('invalid_working_context');
  }
  await stored(root, bookId);
  const target = file(root, bookId);
  const pending = `${target}.${randomUUID()}.tmp`;
  await writeFile(pending, JSON.stringify(state));
  await rename(pending, target);
}
