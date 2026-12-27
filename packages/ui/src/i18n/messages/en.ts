/**
 * English copy, and the shape every other locale must match.
 *
 * `Messages` is derived from this object, so a key added here fails the
 * typecheck of every translation until it is filled in — which is the only
 * mechanism that keeps two dictionaries from drifting apart.
 *
 * Entries that take a value are functions rather than templates with
 * placeholders: word order differs between languages, and a function lets each
 * locale put the number where its own grammar wants it.
 */
export const en = {
  /**
   * Failures, by the code the thrower used. Keyed exactly on `ErrorCode` so a
   * new code cannot be added without a sentence for it in both languages.
   */
  errors: {
    unsupported_format: (p: { ext?: string; accepted?: string }) =>
      `.${p.ext || '?'} files are not supported. Try ${p.accepted ?? 'EPUB, PDF, MOBI, AZW3 or TXT'}.`,
    empty_file: 'That file is empty.',
    corrupt_archive: 'That file is damaged, or is not the format its name says.',
    no_content: 'No readable text was found in that file.',
    decode_failed: 'That file’s text encoding could not be read.',
    scanned_pdf: 'That PDF is a scan with no text layer. Run it through OCR first, then add it.',
    unreadable_pdf: 'That PDF could not be opened: it is damaged or password-protected.',
    mixed_selection: 'Several files at once must all be Markdown notes. Add books one at a time.',
    drm_protected: 'That Kindle book is DRM-protected, so its text cannot be read. Only DRM-free MOBI and AZW3 files work.',

    llm_timeout: 'The model took too long to answer.',
    llm_aborted: 'That call was cancelled.',
    llm_bad_output: 'The model returned something this app could not read.',
    llm_failed: 'The model call failed.',
    no_model: 'No model is set up. Add an API key in Settings, or sign in to Codex with `codex login`.',

    tts_missing: 'The narration service could not be reached, so nothing can be narrated. Check the network and try again.',
    tts_failed: 'Narration failed while synthesising.',
    tts_no_cues: 'The narration service returned no subtitle timings.',
    tts_unaligned: 'Without subtitle timings the narration cannot be aligned.',

    map_empty: 'Reading the chapters produced nothing.',
    reduce_empty: 'No usable chapters could be laid out for this book.',
    no_narration: (p: { label?: string }) => `${p.label ?? 'A chapter'} produced no narration script.`,
    missing_source_chapter: (p: { n?: number; title?: string }) =>
      `Chapter ${p.n ?? '?'} (${p.title ?? ''}) points at source chapters that do not exist.`,
    node_failed: 'That chapter could not be built.',
    generation_stopped: 'Building was stopped.',
    unknown_node: 'That chapter is not part of this path.',
    cancelled: 'Cancelled.',

    book_not_listed: 'That book is not on the shelf.',
    delete_failed: 'The book could not be deleted.',
    main_silent: 'The main process did not answer. Restart the app and try again.',
    bundle_failed: (p: { path?: string; status?: number }) =>
      `${p.path ?? 'A file'} could not be loaded (${p.status ?? '?'}).`,
    export_failed: 'The export could not be written.',
    ffmpeg_missing: 'Merging audio needs ffmpeg — install it with brew install ffmpeg, then try again.',
    no_audio: 'No finished audio to export yet — let a station finish first.',
    weread_failed: (p: { status?: number }) => `WeChat Reading answered with ${p.status ?? '?'}.`,

    offline_pick: 'Choosing a file needs the desktop app — run `bun run start`.',
    offline_generate: 'Building a path needs the desktop app — run `bun run start`.',
    offline_delete: 'Deleting a book needs the desktop app — run `bun run start`.',
    offline_chat: 'Asking about the book needs the desktop app — run `bun run start`.',
    offline_settings: 'Changing this setting needs the desktop app — run `bun run start`.',

    unknown: 'Something went wrong.',
  },

  unit: {
    /** A station, in the words the reader uses for it. */
    node: 'chapter',
    nth: (n: number) => `Chapter ${n}`,
    minutes: (n: number) => `${n} min`,
    count: (n: number) => `${n} ${n === 1 ? 'chapter' : 'chapters'}`,
    approx: 'about ',
    duration: (minutes: number) => (minutes < 60
      ? `${minutes} min`
      : `${Number.isInteger(minutes / 60) ? minutes / 60 : (minutes / 60).toFixed(1)} hr`),
    words: (n: number) => `${n.toLocaleString('en-US')} words`,
  },

  stage: {
    building: (n: number) => ` · ${n} still building`,
    notReady: 'queued',
    failed: 'failed',
    asked: (n: number) => `Asked about this chapter ${n} times`,
  },

  deck: {
    play: 'Play',
    pause: 'Pause',
    stageHint: 'Click the slide to pause or resume',
    pending: 'This chapter is still being built — one moment',
    failed: 'This chapter could not be built',
    retry: 'Try again',
    localReading: 'Reading aloud locally',
    visualOnly: 'Visual playback only',
    mute: 'Mute',
    unmute: 'Unmute',
    volume: 'Volume',
    progress: 'Progress',
    rate: 'Playback speed · hold → temporary boost',
    fullscreen: 'Full screen',
    exitFullscreen: 'Leave full screen',
  },

  ask: {
    placeholder: 'Ask something…',
    send: 'Send',
    thinking: 'Thinking…',
    fromBook: 'From the book',
    chapter: (n: number) => `Chapter ${n}`,
    notInBook: 'The book does not cover this. Search the web for it?',
    outsideTag: 'Outside the book · from the web',
    dropQuote: 'Drop this quote',
  },

  companion: {
    placeholder: 'Ask about this book…',
    model: 'Model',
    send: 'Send',
    thinking: 'Thinking…',
    stop: 'Stop',
    clear: 'Clear conversation',
    webSource: 'Web source',
    readingSource: 'Earlier reading',
    expertSource: 'Related book',
    chapter: (n: number) => `Ch. ${n}`,
    busy: 'Another answer is still running.',
    error: (code: string) => ({
      no_credential: 'Set up a model in Settings to use the companion.',
      model_unavailable: 'The selected chat model is unavailable.',
      bad_citation_marker: 'The answer contained a citation format the companion could not read. Please try again.',
      bad_citation_reference: 'The answer pointed to a source that was not returned for this question. Please try again.',
      bad_citation_quote: 'A quoted passage could not be matched to the text returned for this question. Please try again.',
      aborted: 'Answer stopped.',
      tool_limit: 'The answer needed too many tool calls. Try a narrower question.',
      busy: 'Another answer is still running.',
    } as Record<string, string>)[code] ?? 'The companion could not finish that answer.',
  },

  menu: {
    addBook: 'Add a book',
    bookDetails: 'Book details',
    bookUniverse: 'Book universe',
    backToShelf: 'Back to the shelf',
    settings: 'Settings…',
  },

  panel: {
    expand: (what: string) => `Show ${what}`,
    collapse: (what: string) => `Hide ${what}`,
    stagePane: 'the chapter list',
    askPane: 'the question pane',
    splitterDrag: (collapsed: boolean) =>
      `Drag to resize, double-click to ${collapsed ? 'show' : 'hide'}`,
  },

    home: {
    tagline: 'Import a book and explore it with a source grounded Pi-agent.',
    dropTitle: 'Drop an ebook in',
    dropSub: (formats: string) => formats,
    dropCta: 'Choose a file…',
    devCta: 'File picking needs the desktop shell — run `bun run start`',
    shelf: 'Shelf',
    emptyLibrary: 'Your imported books will appear here.',
    chapters: 'Chapters',
    rename: 'Rename',
    save: 'Save',
    searchBooks: 'Search books',
    all: 'All',
    uncategorized: 'Uncategorized',
    bookDetails: 'Book details',
    buildUniverse: 'Build book universe',
    editCatalog: 'Edit category and tags',
    moreAria: (title: string) => `More actions for ${title}`,
    built: (done: number, total: number) => ` · ${done}/${total} built`,
    deleteAsk: 'Remove this imported book from your library?',
    deleteFailed: 'The book could not be deleted. If its analysis is still running, stop it and try again.',
    deleting: 'Deleting…',
    delete: 'Delete',
    cancel: 'Cancel',
    deleteAria: (title: string) => `Delete ${title}`,
    /** WeChat Reading's recommendation score, as it words it. */
    rating: (score: number) => `${Math.round(score)}% recommend`,
    deleteTitle: 'Delete this book',
    settings: 'Settings',
    exportAudio: 'Export audio',
    exportSlides: 'Export slides',
    exportDone: 'Export complete',
    exportWhere: 'Saved to this folder on your Mac — the file is already open in Finder:',
    exportPartial: (n: number) => `${n} station${n === 1 ? '' : 's'} without audio were skipped and are not in this file.`,
    syncBook: 'Sync this book',
    syncing: 'Syncing…',
    neverSynced: 'Not synced yet',
    rename: 'Rename',
    renameAria: (title: string) => `Rename ${title}`,
    renaming: 'Renaming…',
  },

  details: {
    title: 'Book details',
    close: 'Close',
    category: 'Category',
    tags: 'Tags',
    tagsHint: 'Separate tags with commas.',
    none: 'None',
    editCatalog: 'Edit category and tags',
    exportAudio: 'Export audio',
    exportSlides: 'Export slides',
    suggest: 'Suggest category and tags',
    suggesting: 'Suggesting…',
    save: 'Save',
    saving: 'Saving…',
    sections: {
      overview: 'Overview',
      universe: 'Book universe',
      experts: 'Expert discussion',
      evidence: 'Evidence and status',
    },
    empty: {
      universe: 'The book universe will appear here once it is built.',
      experts: 'Expert discussion will appear here once this book has related mapped books.',
      evidence: 'Evidence and status will appear here once a book universe is available.',
    },
    universe: {
      loading: 'Loading this book universe…',
      privacyTitle: 'Build this book universe',
      privacy: 'Cairn sends the title, author, and short topic phrases to the selected search provider — never chapters, full text, or private notes.',
      build: 'Build',
      building: 'Building the book universe…',
      refresh: 'Refresh',
      retry: 'Retry',
      fewer: 'Fewer reliable matches found. Cairn shows the smaller result rather than inventing books.',
      groupedBooks: 'Books grouped by relationship',
      roles: {
        foundation: 'Foundation',
        support: 'Supports',
        oppose: 'Challenges',
        verify: 'Verifies',
        apply: 'Applies',
        extend: 'Extends',
      },
      evidence: {
        candidate: 'Candidate',
        sourced: 'Public sources',
        imported: 'Imported',
        preparing: 'Preparing',
        mapped: 'Ready as expert',
        finished: 'Finished',
      },
      lastVerified: (date: string) => `Last verified ${date}`,
      noExperts: 'No books are ready as experts yet.',
      relationship: 'Relationship',
      relationshipFor: (title: string) => `Relationship for ${title}`,
      dismissBook: (title: string) => `Dismiss ${title}`,
      addManual: 'Add a book manually',
      suggesting: 'Finding related books…',
      bookTitle: 'Book title',
      authors: 'Authors',
      addCandidate: 'Add candidate',
    },
  },

  add: {
    title: 'Add a book',
    parsing: 'Reading this book…',
    supported: 'EPUB, PDF, MOBI, AZW3 or TXT.',
    pick: 'Choose a file…',
    import: 'Import book',
    alreadyExists: 'This book is already in your library. The existing copy will open; the newly selected file was not imported.',
    picking: 'Reading…',
    howLong: 'How long do you want to spend?',
    narratedIn: (language: string, voice: string) => `Narrated in ${language} · ${voice}`,
    languageName: { en: 'English', zh: 'Chinese' },
    budgetLabel: (duration: string, rung: string) => `${duration} · ${rung}`,
    budgetWarning: (wordsPerNode: number) =>
      `At this length each chapter would have to carry about ${wordsPerNode.toLocaleString('en-US')} words, which flattens it.`,
    recommended: 'suggested',
    another: 'Pick another',
    generating: 'Building',
    note: 'The Cairn is going up stone by stone, feel free to step away.',
    cancelUpload: 'Cancel import',
    cancelling: 'Cancelling…',
    stages: {
      map: 'Compressing each chapter',
      classify: 'Working out the kind of book',
      reduce: 'Designing the path',
      decks: 'Writing slides and narration',
      done: 'Done',
    },
  },

  app: {
    loading: 'Loading…',
    backToShelf: 'Back to the shelf',
  },

  quote: {
    source: (n: number) => `Chapter ${n} of the book`,
    noSource: 'No source found in the text',
  },

  settings: {
    title: 'Settings',
    close: 'Close settings',
    groups: {
      app: 'App',
      agent: 'Pi-agent',
    },
    pages: {
      general: 'General',
      appearance: 'Appearance',
      models: 'Pi-agent model',
    },
    general: {
      language: 'Interface language',
      languageHint: 'The native menu bar follows this too.',
      theme: 'Theme',
      themeLight: 'Light',
      themeDark: 'Dark',
      themeSystem: 'System',
    },
    appearance: {
      slideText: 'Interface text size',
      slideTextHint: 'Sidebars and captions.',
      sizeS: 'S',
      sizeM: 'M',
      sizeL: 'L',
      sizeXL: 'XL',
      sample: 'Finishing a book is far harder than buying it.',
      sampleCue: 'The sentence being read is lit like this',
    },
    models: {
      showKey: 'Show key',
      hideKey: 'Hide key',
      providers: 'Providers',
      active: 'Active Pi-agent route',
      getKey: 'Get a key',
      apiKey: 'API key',
      baseUrl: 'Endpoint',
      baseUrlRequired: 'Required — a custom endpoint has none of its own.',
      baseUrlPlaceholder: 'https://…/v1',
      modelName: 'Model',
      modelDefault: 'Provider default',
      modelHint: 'Recommended models are listed first.',
      modelCustom: 'The model id this endpoint expects.',
      status: 'In force',
      statusReady: (provider: string, detail: string) => `${provider} · ${detail}`,
      statusNoKey: 'No credentials for this provider yet.',
      signedInAccount: 'OpenAI Codex uses your signed-in account. No API key is required.',
      recheck: 'Check again',
    },
    sync: {
      title: 'Cloud sync',
      hint: 'Configure Cloudflare here, then sync books individually from each shelf book’s menu. Chapter text and audio stay local.',
      workerUrl: 'Worker URL',
      workerUrlPlaceholder: 'https://your-worker.example.workers.dev',
      configure: 'Configure',
      username: 'Username',
      password: 'Password',
      login: 'Log in',
      logout: 'Log out',
      syncNow: 'Sync now',
      syncing: 'Syncing…',
      configured: 'Worker configured.',
      loggedIn: 'Signed in to cloud sync.',
      loggedOut: 'Signed out. Local books remain available.',
      status: 'Status',
      statusDisabled: 'Not configured',
      statusIdle: 'Ready to sync',
      statusSyncing: 'Syncing…',
      statusSuccess: 'Synced',
      statusError: 'Sync failed',
      statusConflict: 'Cloud version differs',
      closeStatus: 'Close sync status',
      overwriteConfirm: (title: string) => `Cloud resources for “${title}” already exist and differ. Overwrite them with the local version?`,
      progressPhase: {
        manifest: 'Reading the cloud manifest',
        uploading: 'Uploading resources',
        downloading: 'Downloading resources',
        installing: 'Installing book',
        complete: 'Book complete',
      },
      booksProgress: (completed: number, total: number) => `Books: ${completed}/${total}`,
      currentBook: (title: string) => `Current book: ${title}`,
      resourcesProgress: (completed: number, total: number) => `Resources: ${completed}/${total}`,
      currentResource: (path: string) => `Current resource: ${path}`,
      lastSuccess: (date: string) => `Last successful sync: ${date}`,
      failedBooks: (count: number) => `${count} book${count === 1 ? '' : 's'} need attention.`,
      retry: 'Retry',
      notConfigured: 'Configure a Worker URL first.',
    },
    offline: 'Needs the desktop shell — run `bun run start`.',
  },
};

/**
 * Deliberately not `as const`: a literal type per string would make every
 * Chinese entry a type error against its English original, which is the exact
 * opposite of what this type is for. Widening to `string` still keeps the shape
 * — a missing or misspelled key fails, a different sentence does not.
 */
export type Messages = typeof en;
