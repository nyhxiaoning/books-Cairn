# Audio Export Feedback Design

## Problem

When a reader clicks **Export audio** in book details, the renderer waits for the main-process
export RPC without changing the UI. If the RPC rejects, that entry point does not catch the
rejection, so the existing error notice is never shown. The shelf-menu entry point does catch
errors, leaving the two entry points inconsistent.

## Design

Keep the existing whole-book MP3 export service, ffmpeg concatenation, and output location.
Route both audio-export entry points through one renderer handler that owns pending, success,
and failure state. Track the book id currently being exported. As soon as export starts, show
a localized in-progress label and disable that book's audio-export actions in both the book
details panel and shelf menu. Keep the shelf menu open while its audio export is pending so the
menu item itself remains visible; close it when the export settles. Catch and log rejection once,
surface its localized error through the existing notice, and clear the pending state in
`finally`.

On success, retain the existing result notice with the output path and any skipped stations.
On failure, show a localized failure title and the existing localized error text rather than
the success title. Do not add a synthetic percentage or change whether partial books are
exportable.

## Verification

- Add focused UI tests for a deferred export request and a rejected request from book details:
  while pending, the user sees the in-progress state and cannot start a duplicate export; after
  either success or failure, the state clears and the appropriate success or failure notice is
  visible.
- Keep the main-process export tests as the check that installed station audio is written as an
  MP3 and failures remain surfaced.
- Verify the rendered Cairn desktop interaction, including that the result notice appears after
  the request completes.

## Scope

This change addresses missing feedback while an export request is pending. It does not alter
ffmpeg discovery, audio selection, file naming, or output format. If the real main-process
request is later shown to hang, diagnose that separately with a captured failure or repro.
