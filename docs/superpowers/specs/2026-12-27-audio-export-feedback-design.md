# Audio Export Feedback Design

## Problem

When a reader clicks **Export audio**, the renderer waits for the main-process export RPC
without changing the UI. The result or error appears only after the request settles, so a
working export can look like an ignored click.

## Design

Keep the existing whole-book MP3 export service, ffmpeg concatenation, output location, and
error handling. Track the book id currently being exported in the renderer. As soon as export
starts, show a localized in-progress label and disable that book's audio-export actions in both
the book details panel and shelf menu. Clear the state in `finally`, including on failure.

On success, retain the existing result notice with the output path and any skipped stations.
On failure, retain the existing error notice. Do not add a synthetic percentage or change
whether partial books are exportable.

## Verification

- Add a focused UI test with a deferred export request: while pending, the user sees the
  in-progress state and cannot start a duplicate export; after settlement, the state clears.
- Keep the main-process export tests as the check that installed station audio is written as an
  MP3 and failures remain surfaced.
- Verify the rendered Cairn desktop interaction, including that the result notice appears after
  the request completes.

## Scope

This change addresses missing feedback while an export request is pending. It does not alter
ffmpeg discovery, audio selection, file naming, or output format. If the real main-process
request is later shown to hang, diagnose that separately with a captured failure or repro.
