/** A book, parsed and priced before a single model call, so the budget choice is informed. */
import { basename } from 'node:path';
import { detectFormat, parseBook } from '@cairn/core/parse';
import { parseNotes } from '@cairn/core/parse/notes';
import { ParseError, type ParsedBook } from '@cairn/core/types';
import { bookSlug } from '@cairn/core/store/library';
import { CairnError } from '@cairn/core/errors';

/** Parse a supported ebook or a selection of Markdown notes for import. */
export async function readBook(filePaths: readonly string[], signal?: AbortSignal): Promise<ParsedBook> {
  if (signal?.aborted) throw new CairnError('cancelled');
  const formats = filePaths.map((p) => detectFormat(basename(p)));
  if (formats.length === 0) throw new ParseError('没有选择文件', 'no_content');
  if (formats.length > 1 && formats.some((f) => f !== 'markdown')) {
    throw new ParseError('多选时只能选 Markdown 笔记', 'mixed_selection');
  }

  const read = (p: string): Promise<Uint8Array> => Bun.file(p).arrayBuffer().then((b) => new Uint8Array(b));
  if (formats[0] === 'markdown') {
    const book = parseNotes(await Promise.all(filePaths.map(async (path) => ({ path, bytes: await read(path) }))));
    if (signal?.aborted) throw new CairnError('cancelled');
    return book;
  }
  const [only] = filePaths;
  if (only === undefined) throw new ParseError('没有选择文件', 'no_content');
  const book = parseBook(await read(only), basename(only));
  if (signal?.aborted) throw new CairnError('cancelled');
  return book;
}

/** What a book's id is derived from. Sorted so note selection order does not change it. */
export function sourceOf(filePaths: readonly string[]): string {
  return [...filePaths].sort().join('\n');
}

export const bookIdFor = (book: ParsedBook, sourcePath: string): string =>
  bookSlug(book.title, (value) => Bun.hash(value).toString(16), sourcePath);
