import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportFileName, audioPlan } from '@cairn/core/export/audio-plan';
import { audioFile, isBookId } from '@cairn/core/store/library';
import type { Library } from '@cairn/core/store/library-disk';

export class ExportError extends Error {
  constructor(readonly code: 'no_audio' | 'book_not_listed' | 'export_failed' | 'ffmpeg_missing') {
    super(code);
    this.name = 'ExportError';
  }
}

export interface ExportResult {
  readonly path: string;
  readonly missing: readonly string[];
}

export interface ExportService {
  exportAudio(bookId: string): Promise<ExportResult>;
  writeExport(bookId: string, fileName: string, contents: string): Promise<{ readonly path: string }>;
}

const FFMPEG_FALLBACK = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';

/**
 * A GUI-launched .app inherits the system PATH (/usr/bin:/bin:/usr/sbin:/sbin),
 * which never includes Homebrew, so a bare "ffmpeg" fails there even though it
 * works from the terminal. Probe the common install locations before giving up.
 */
const FFMPEG_CANDIDATES = process.platform === 'darwin'
  ? ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', FFMPEG_FALLBACK]
  : [FFMPEG_FALLBACK];

const errorCode = (cause: unknown): string | undefined =>
  typeof cause === 'object' && cause !== null && 'code' in cause && typeof cause.code === 'string'
    ? cause.code
    : undefined;

const resolveFfmpeg = async (override?: string): Promise<string> => {
  if (override) return override;
  for (const candidate of FFMPEG_CANDIDATES) {
    if (candidate === FFMPEG_FALLBACK) return candidate;
    if (await Bun.file(candidate).exists()) return candidate;
  }
  return FFMPEG_FALLBACK;
};

export function createExportService(deps: {
  readonly library: Pick<Library, 'root' | 'loadPath' | 'readDeckIndex'>;
  readonly dataDir: string;
  /** Injected for tests; production probes Homebrew locations then PATH. */
  readonly ffmpegPath?: string;
  readonly now?: () => string;
}): ExportService {
  const exportsDir = (bookId: string): string => join(deps.dataDir, 'exports', bookId);
  const today = deps.now ?? (() => new Date().toISOString().slice(0, 10));

  const deckReady = async (bookId: string): Promise<Set<string>> => {
    const index = await deps.library.readDeckIndex(bookId);
    return new Set(index?.ready ?? []);
  };

  return {
    async exportAudio(bookId: string): Promise<ExportResult> {
      if (!isBookId(bookId)) throw new ExportError('book_not_listed');
      const path = await deps.library.loadPath(bookId);
      const installed = await deckReady(bookId);
      const installedAudio = new Set<string>();
      for (const node of path.nodes) {
        if (!installed.has(node.id)) continue;
        try {
          if ((await stat(join(deps.library.root, audioFile(bookId, node.id)))).isFile()) {
            installedAudio.add(node.id);
          }
        } catch (cause) {
          if (errorCode(cause) !== 'ENOENT') throw cause;
        }
      }
      const plan = audioPlan(path, installedAudio, deps.library.root);
      if (plan.order.length === 0) throw new ExportError('no_audio');

      const ffmpeg = await resolveFfmpeg(deps.ffmpegPath);
      const outDir = exportsDir(bookId);
      await mkdir(outDir, { recursive: true });
      const outPath = join(outDir, exportFileName(path.title, today(), 'mp3'));

      // The concat list lives briefly in the book's own cache area, then goes.
      const tempDir = await mkdtemp(join(tmpdir(), 'cairn-concat-'));
      const listPath = join(tempDir, 'list.txt');
      try {
        await writeFile(listPath, plan.listText);
        let proc: ReturnType<typeof Bun.spawn>;
        try {
          proc = Bun.spawn([ffmpeg, '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outPath], {
            stdout: 'ignore', stderr: 'ignore',
          });
        } catch (cause) {
          throw new ExportError(errorCode(cause) === 'ENOENT' ? 'ffmpeg_missing' : 'export_failed');
        }
        const exit = await proc.exited;
        if (exit !== 0) throw new ExportError('export_failed');
      } catch (cause) {
        if (cause instanceof ExportError) throw cause;
        throw new ExportError('export_failed');
      } finally {
        await rm(tempDir, { recursive: true, force: true });
      }
      return { path: outPath, missing: plan.missing };
    },

    async writeExport(bookId, fileName, contents) {
      if (!isBookId(bookId)) throw new ExportError('book_not_listed');
      const outDir = exportsDir(bookId);
      await mkdir(outDir, { recursive: true });
      const outPath = join(outDir, fileName);
      await writeFile(outPath, contents);
      return { path: outPath };
    },
  };
}
