#!/usr/bin/env bun
import { createBookBuilder } from '../packages/core/src/books/builder';
import { edgeTtsNarrator } from '../packages/core/src/runtime/edge-tts-ws';
import { isBookId } from '../packages/core/src/store/library';
import { providerFor } from '../apps/desktop/src/main/provider';
import { readSettings } from '../apps/desktop/src/main/settings';
import { library } from '../apps/desktop/src/main/store';
import { voiceFor } from '../apps/desktop/src/shared/settings';

async function main(): Promise<void> {
  const bookId = process.argv[2];
  if (!bookId || !isBookId(bookId)) {
    console.error('用法：bun run generate-audio <bookId>');
    process.exitCode = 1;
    return;
  }

  const books = createBookBuilder({
    library,
    narrator: edgeTtsNarrator(),
    providerFor,
    voiceFor: async (language) => voiceFor(await readSettings(), language).voice,
    onDeckFailed: (id, nodeId, error) => console.error(`音频生成失败 ${id}/${nodeId}`, error),
  });
  const result = await books.generateMissingAudio(bookId, (progress) => {
    process.stdout.write(
      `\r语音 ${progress.ready + progress.failed}/${progress.total} · 失败 ${progress.failed}`,
    );
  });
  process.stdout.write('\n');
  if (!result.complete) {
    console.error(`音频生成未完成：成功 ${result.generated} 站，失败 ${result.failed} 站。`);
    process.exitCode = 1;
    return;
  }
  console.log(`音频生成完成：本次生成 ${result.generated} 站。`);
}

main().catch((error: unknown) => {
  console.error(`音频生成失败：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
