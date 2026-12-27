import { randomUUID } from 'node:crypto';
import type { Chapter, ImportedBook } from '@cairn/core/types';
import type { EvidenceRecord } from '@cairn/core/companion/types';
import { escapeXml } from '@cairn/core/companion/xml';
import { library } from '../store';

const MAX_LIST_LIMIT = 100;
const MAX_READ_CHAPTERS = 2;
const CHAPTER_CHARS = 12_000;

export class BookToolError extends Error {
  constructor(readonly code: 'invalid_indices' | 'chapter_missing' | 'book_missing' | 'invalid_pagination') {
    super(code);
    this.name = 'BookToolError';
  }
}

export interface BookReadResult {
  readonly resultId: string;
  readonly text: string;
  readonly evidence: EvidenceRecord;
}

export interface ChapterListResult {
  readonly resultId: string;
  readonly text: string;
}

interface BookToolDeps {
  readonly readBook: (bookId: string) => Promise<ImportedBook | undefined>;
  readonly loadChapters: (bookId: string) => Promise<readonly Chapter[]>;
}

const live: BookToolDeps = {
  readBook: (bookId) => library.readImported(bookId),
  loadChapters: (bookId) => library.loadImportedChapters(bookId),
};

function boundedXml(value: string, maxChars: number): { text: string; truncated: boolean } {
  let text = '';
  let consumed = 0;
  for (const character of value) {
    const escaped = escapeXml(character);
    if (text.length + escaped.length > maxChars) break;
    text += escaped;
    consumed += character.length;
  }
  return { text, truncated: consumed < value.length };
}

export async function listChapters(
  bookId: string, offset: number, limit: number, deps: BookToolDeps = live,
): Promise<ChapterListResult> {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
    throw new BookToolError('invalid_pagination');
  }
  const [book, chapters] = await Promise.all([deps.readBook(bookId), deps.loadChapters(bookId)]);
  if (!book) throw new BookToolError('book_missing');
  const rows = chapters.slice(offset, offset + limit)
    .map((chapter) => `<chapter idx="${chapter.idx}" title="${boundedXml(chapter.title, 200).text}"/>`).join('');
  const resultId = randomUUID();
  return { resultId, text: `<tool_result id="${resultId}" source="book" offset="${offset}" total="${chapters.length}">${rows}</tool_result>` };
}

export async function readChapters(
  bookId: string, indices: readonly number[], deps: BookToolDeps = live,
): Promise<BookReadResult> {
  if (indices.length === 0 || indices.length > MAX_READ_CHAPTERS || indices.some((idx) => !Number.isSafeInteger(idx) || idx < 0)) {
    throw new BookToolError('invalid_indices');
  }
  const [book, chapters] = await Promise.all([deps.readBook(bookId), deps.loadChapters(bookId)]);
  if (!book) throw new BookToolError('book_missing');
  const byIndex = new Map(chapters.map((chapter) => [chapter.idx, chapter]));
  const selected = indices.map((idx) => byIndex.get(idx));
  if (selected.some((chapter) => chapter === undefined)) throw new BookToolError('chapter_missing');
  const present = selected.filter((chapter): chapter is Chapter => chapter !== undefined);
  const resultId = randomUUID();
  const body = present.map((chapter) => {
    const content = boundedXml(chapter.text, CHAPTER_CHARS);
    return `<chapter idx="${chapter.idx}" title="${boundedXml(chapter.title, 200).text}" truncated="${content.truncated}">${content.text}</chapter>`;
  }).join('');
  return {
    resultId,
    text: `<tool_result id="${resultId}" source="book">${body}</tool_result>`,
    evidence: { resultId, source: 'book', refs: present.map((chapter) => ({ chapter: chapter.idx, title: chapter.title })) },
  };
}
