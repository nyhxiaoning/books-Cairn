import { describe, expect, test } from 'bun:test';
import type { NodeDeck } from '@cairn/core/types';
import type { CatalogStore } from '@cairn/core/store/catalog-disk';
import type { Library } from '@cairn/core/store/library-disk';
import type { Weread } from '../../src/main/weread/service';
import type { UniverseService } from '../../src/main/universe/service';
import { createHandlers } from '../../src/main/rpc';

function handlersFor(updateStationScript: (bookId: string, nodeId: string, script: string) => Promise<NodeDeck>) {
  return createHandlers({
    books: { updateStationScript } as never,
    weread: {} as Weread,
    catalog: { read: async () => ({ version: 1, records: {} }) } as CatalogStore,
    universe: {
      get: async () => undefined, build: async () => { throw new Error('no'); },
      patch: async () => undefined, relink: async () => undefined,
    } as UniverseService,
    exporter: {} as never,
    providerFor: async () => ({}) as never,
    library: {} as Pick<Library, 'list' | 'loadNotes' | 'patchEntry' | 'loadPath' | 'rewritePath'>,
    devBuild: false, menu: () => undefined,
    emit: { progress: () => undefined, companion: () => undefined },
  });
}

describe('updateStationScript handler', () => {
  test('passes the selected station and script to the book builder', async () => {
    let received: readonly string[] = [];
    const deck: NodeDeck = {
      nodeId: 'n0', slides: [], narration: [{ text: 'Updated.', startMs: 0, endMs: 1_000 }],
      audioPath: 'audio/n0.mp3', durationMs: 1_000,
    };
    const handlers = handlersFor(async (...args) => {
      received = args;
      return deck;
    });

    expect(await handlers.updateStationScript({
      bookId: 'thinking', nodeId: 'n0', script: 'Updated.',
    })).toEqual(deck);
    expect(received).toEqual(['thinking', 'n0', 'Updated.']);
  });

  test('rejects an unsafe book id before calling the builder', async () => {
    let called = false;
    const handlers = handlersFor(async () => {
      called = true;
      throw new Error('must not run');
    });

    await expect(handlers.updateStationScript({
      bookId: '../outside', nodeId: 'n0', script: 'Updated.',
    })).rejects.toThrow();
    expect(called).toBe(false);
  });
});
