/**
 * TranscriptExtractor
 * Extracts transcript data from supported video platforms.
 *
 * To add a new platform:
 *  1. Add a matcher in PLATFORMS.
 *  2. Implement an async extract function that returns TranscriptResult.
 *
 * @typedef {{ timestamp: string, text: string }} TranscriptEntry
 * @typedef {{ items: TranscriptEntry[], title: string, source: string, extractedAt: string }} TranscriptResult
 */
const TranscriptExtractor = (() => {
  // ─── Constants ────────────────────────────────────────────────────────────

  const TIMESTAMP_RE = /^\d{1,2}:\d{2}(:\d{2})?$/;
  const SCROLL_STEP_PX = 300;
  const SCROLL_DELAY_MS = 200;
  const MAX_SCROLL_ITERS = 300;

  // ─── Utilities ────────────────────────────────────────────────────────────

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function secondsToTimestamp(totalSeconds) {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = Math.floor(totalSeconds % 60);
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
  }

  function timestampToSeconds(ts) {
    return ts
      .split(':')
      .reverse()
      .map(Number)
      .reduce((acc, v, i) => acc + v * Math.pow(60, i), 0);
  }

  function sortByTimestamp(items) {
    return [...items].sort(
      (a, b) => timestampToSeconds(a.timestamp) - timestampToSeconds(b.timestamp)
    );
  }

  function buildResult(items) {
    return {
      items: sortByTimestamp(items),
      source: window.location.href,
      title: document.title.replace(/\s*[-–|].*$/, '').trim() || 'video',
      extractedAt: new Date().toISOString(),
    };
  }

  // ─── Strategy 1: HTML5 Video TextTrack API ────────────────────────────────
  // Most reliable when the video element exposes caption cues directly.

  async function extractFromVideoTracks() {
    const videos = [...document.querySelectorAll('video')];

    for (const video of videos) {
      const tracks = [...video.textTracks].filter((t) =>
        ['captions', 'subtitles', 'metadata'].includes(t.kind)
      );

      for (const track of tracks) {
        const prevMode = track.mode;
        track.mode = 'hidden';
        await sleep(500);

        if (track.cues && track.cues.length > 0) {
          const items = [...track.cues].map((cue) => ({
            timestamp: secondsToTimestamp(cue.startTime),
            text: cue.text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
          }));

          track.mode = prevMode;
          if (items.length > 0) return items;
        }

        track.mode = prevMode;
      }
    }

    return null;
  }

  // ─── Strategy 2: DOM Pattern Extraction ───────────────────────────────────
  // Fallback: walks the transcript panel DOM looking for timestamp-text pairs.
  // Supports virtual scrolling by iterating until the list bottom is stable.

  function findTranscriptPanel() {
    // Try aria-label first (most stable attribute)
    const byAria = [...document.querySelectorAll('[aria-label]')].find((el) => {
      const label = el.getAttribute('aria-label').toLowerCase();
      return label.includes('transcript') || label.includes('transcripci');
    });
    if (byAria) return byAria;

    // Fallback: find by visible heading text
    for (const el of document.querySelectorAll('*')) {
      if (el.childElementCount > 2) continue;
      const text = el.textContent.trim().toLowerCase();
      if (text !== 'transcripción' && text !== 'transcript') continue;

      let parent = el.parentElement;
      for (let i = 0; i < 10; i++) {
        if (!parent) break;
        if (parent.scrollHeight > 200) return parent;
        parent = parent.parentElement;
      }
    }

    return null;
  }

  function findScrollable(panel) {
    const byRole =
      panel.querySelector('[role="list"]') || panel.querySelector('[role="feed"]');
    if (byRole) return byRole;

    const scrollables = [...panel.querySelectorAll('*')].filter(
      (el) => el.scrollHeight > el.clientHeight + 50
    );
    return scrollables[0] || panel;
  }

  function findItemContainer(el, timestamp) {
    let current = el;
    for (let depth = 0; depth < 7; depth++) {
      current = current?.parentElement;
      if (!current) return null;
      const extra = current.textContent.replace(timestamp, '').trim();
      if (extra.length > 5) return current;
    }
    return null;
  }

  function parseVisibleItems(root) {
    const found = new Map();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;

    while ((node = walker.nextNode())) {
      const text = node.textContent.trim();
      if (!TIMESTAMP_RE.test(text) || found.has(text)) continue;

      const container = findItemContainer(node.parentElement, text);
      if (!container) continue;

      const content = container.textContent
        .replace(text, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (content.length > 0) found.set(text, content);
    }

    return [...found.entries()].map(([timestamp, text]) => ({ timestamp, text }));
  }

  async function scrollAndCollect(panel, scrollable) {
    const collected = new Map();
    scrollable.scrollTop = 0;
    await sleep(400);

    let stableCount = 0;

    for (let i = 0; i < MAX_SCROLL_ITERS; i++) {
      let added = 0;

      for (const { timestamp, text } of parseVisibleItems(panel)) {
        if (!collected.has(timestamp)) {
          collected.set(timestamp, text);
          added++;
        }
      }

      const atBottom =
        scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 10;

      if (atBottom) {
        if (added === 0) stableCount++;
        if (stableCount >= 2) break;
      } else {
        stableCount = 0;
      }

      scrollable.scrollTop += SCROLL_STEP_PX;
      await sleep(SCROLL_DELAY_MS);
    }

    return [...collected.entries()].map(([timestamp, text]) => ({ timestamp, text }));
  }

  async function extractFromDOM() {
    const panel = findTranscriptPanel();
    if (!panel) return null;

    const scrollable = findScrollable(panel);
    return scrollAndCollect(panel, scrollable);
  }

  // ─── Platform Registry ────────────────────────────────────────────────────

  const PLATFORMS = [
    {
      name: 'Google Drive',
      matches: (url) => url.includes('drive.google.com'),
      extract: async () => {
        const fromTracks = await extractFromVideoTracks();
        if (fromTracks?.length > 0) return fromTracks;

        const fromDOM = await extractFromDOM();
        if (fromDOM?.length > 0) return fromDOM;

        throw new Error(
          'No se encontró transcripción. Verifica que el video tenga subtítulos ' +
          'y que el panel de transcripción esté abierto.'
        );
      },
    },
    // Add more platforms here following the same shape:
    // { name, matches(url), extract() → TranscriptEntry[] }
  ];

  // ─── Public API ───────────────────────────────────────────────────────────

  async function extract() {
    const url = window.location.href;
    const platform = PLATFORMS.find((p) => p.matches(url));

    if (!platform) {
      throw new Error('Plataforma no soportada.');
    }

    const items = await platform.extract();
    return buildResult(items);
  }

  return { extract };
})();
