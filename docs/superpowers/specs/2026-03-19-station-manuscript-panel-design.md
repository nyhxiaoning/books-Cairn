# Station Manuscript Panel Design

## Goal

Let a reader view, copy, and edit the narration script for the selected station. Saving an edit persists the revised script and regenerates only that station's MP3 with the configured Edge TTS narrator.

## Scope

The manuscript is the selected station's `NodeDeck.narration`, not the original book chapter text. It is available only when that station has a generated deck. Editing does not alter source chapters, station ordering, or generated slide content, and does not invoke an LLM.

The existing companion remains available. The right pane gains `Ask` and `Manuscript` tabs; Ask remains the initial tab. The manuscript tab shows the complete narration in an editor with Copy, Edit, Save, and Cancel actions. Copy places the full script on the clipboard. Save is explicit and reports progress and errors in the reader's interface language.

## Editing and synthesis flow

The editor is initialized from the selected deck's narration cues, joined as readable text. On save, the main process validates the book and station, converts the edited text back into sentence-level narration, and asks the configured narrator to synthesize only that station. Existing slide positions are mapped to the revised sentence sequence by relative order so edits that add or remove sentences do not leave slide anchors outside the script.

Synthesis writes to a temporary output first. The revised deck and MP3 become the station's installed versions only after synthesis succeeds. A synthesis failure leaves the previously saved script and audio intact and is shown explicitly; it must not appear as a successful save. No chapter text is fetched or sent during this operation.

## Unsaved edits

If the reader selects another station while the editor is dirty, block the selection change and offer three actions: save and switch, discard changes and switch, or continue editing. Save-and-switch waits for successful synthesis before changing stations. If synthesis fails, keep the current station selected with the edit intact.

## Boundaries and integration

- The selected station and its `NodeDeck` come from the existing reader state and bundle.
- The UI requests a station-scoped save through the typed desktop RPC; the main process uses the existing builder/narrator composition rather than creating a second TTS path.
- Persist revised narration and timing with the existing deck storage conventions; keep the book's audio path relative to its book directory.
- Add English and Chinese copy in the existing message dictionaries.
- Do not change cache-key derivation, budget arithmetic, design tokens, or the source book.

## Acceptance criteria

1. Selecting a ready station and opening Manuscript shows all narration text for that station; pending stations do not offer editing.
2. Copy copies the complete visible script.
3. Editing and saving persists the revised narration and replaces only the selected station's MP3 after successful Edge TTS synthesis.
4. A synthesis failure preserves the previous installed script and MP3, keeps the editor contents, and displays an actionable error.
5. Adding or removing sentences keeps every slide anchor within the revised narration sequence.
6. Switching stations with unsaved edits presents the three agreed actions; canceling or failed synthesis leaves the selection unchanged.
7. Ask, playback, station navigation, and unrelated stations remain unchanged.

## Verification

Add focused core tests for text-to-sentence conversion, slide-anchor remapping, and failure-safe station replacement. Add UI coverage for copy, dirty-state navigation, and save status. Run the relevant tests, all four typechecks, and the desktop webview build. Verify the rendered right pane in Vite; use the real desktop shell only for any main-process/RPC behavior that cannot be established by tests.
