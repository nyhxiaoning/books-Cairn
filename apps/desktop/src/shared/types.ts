import type { ImportedBook } from '@cairn/core/types';

export type ImportedBookInstall =
  | { readonly status: 'imported'; readonly book: ImportedBook }
  | { readonly status: 'already_exists'; readonly book: ImportedBook };

/** Parse-only summary shown before the reader confirms a local import. */
export interface BookPreview {
  readonly id: string;
  readonly importToken: string;
  readonly title: string;
  readonly author?: string;
  readonly chapterCount: number;
}

export type { ImportedBook };
