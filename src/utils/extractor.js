/**
 * TranscriptExtractor
 * Extracts transcript data from supported video platforms.
 *
 * Detection uses three cascading strategies:
 *  1. aria-label matching (most stable)
 *  2. Visible heading text matching
 *  3. Timestamp density scan (most resilient to DOM changes)
 *
 * To add a new platform:
 *  1. Add a matcher in PLATFORMS.
 *  2. Implement an async extract() that returns TranscriptEntry[].
 *
 * @typedef {{ timestamp: string, text: string }} TranscriptEntry
 * @typedef {{ items: TranscriptEntry[], title: string, source: string, extractedAt: string }} TranscriptResult
 */
const TranscriptExtractor = (() => {
  // ─── Constants ────────────────────────────────────────────────────────────

  const TIMESTAMP_RE = /^\d{1,2}:\d{2}(:\d{2})?$/;
  const TIMESTAMP_LOOSE_RE = /\b\d{1,2}:\d{2}(:\d{2})?\b/g;
  const SCROLL_STEP_PX = 250;
  const SCROLL_DELAY_MS = 180;
  const MAX_SCROLL_ITERS = 400;

  // ─── Utilities ────────────────────────────────────────────────────────────

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function normalizeText(raw) {
    return raw
      .replace(/[ ​  　]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isVisible(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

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

  function buildResult(items, title) {
    return {
      items: sortByTimestamp(items),
      source: globalThis.location.href,
      title: title || 'video',
      extractedAt: new Date().toISOString(),
    };
  }

  // ─── Strategy 1: HTML5 Video TextTrack API ────────────────────────────────

  async function extractFromVideoTracks() {
    const videos = [...document.querySelectorAll('video')];

    for (const video of videos) {
      const tracks = [...video.textTracks].filter((t) =>
        ['captions', 'subtitles', 'metadata'].includes(t.kind)
      );

      for (const track of tracks) {
        const prevMode = track.mode;
        track.mode = 'hidden';
        await sleep(600);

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

  // ─── Strategy 2: DOM Extraction ───────────────────────────────────────────

  // 2a. Find panel via aria-label
  function findByAriaLabel() {
    return [...document.querySelectorAll('[aria-label]')].find((el) =>
      /transcript/i.test(el.getAttribute('aria-label'))
    ) ?? null;
  }

  // 2b. Find panel by locating a visible "Transcripción" heading and walking up.
  // Real headings (h1-h4) are tried first so structural labels win over generic
  // span/div text that may resolve to the wrong container in document order.
  const HEADING_TARGETS = new Set(['transcripción', 'transcript']);
  const HEADING_SELECTOR_GROUPS = ['h1,h2,h3,h4', 'span,div,p,label'];

  function walkUpToPanel(el) {
    let parent = el.parentElement;
    for (let i = 0; i < 15; i++) {
      if (!parent) return null;
      const r = parent.getBoundingClientRect();
      if (r.height > 150 && r.width > 80) return parent;
      parent = parent.parentElement;
    }
    return null;
  }

  function findByHeadingText() {
    for (const selector of HEADING_SELECTOR_GROUPS) {
      for (const el of document.querySelectorAll(selector)) {
        if (!isVisible(el)) continue;

        const text = normalizeText(el.textContent).toLowerCase();
        if (!HEADING_TARGETS.has(text)) continue;
        if (text.length > 30) continue; // Not a heading-sized element

        const panel = walkUpToPanel(el);
        if (panel) return panel;
      }
    }

    return null;
  }

  // 2c. Find panel by timestamp density — most resilient, no DOM knowledge needed
  function findByTimestampDensity() {
    let best = null;
    let bestCount = 0;

    const candidates = document.querySelectorAll('div, section, aside, nav');

    for (const el of candidates) {
      if (!isVisible(el)) continue;

      const rect = el.getBoundingClientRect();
      // Skip full-width containers (page wrappers, body)
      if (rect.width > window.innerWidth * 0.75) continue;
      if (rect.height < 150) continue;

      const count = (el.textContent.match(TIMESTAMP_LOOSE_RE) ?? []).length;

      // Prefer smaller containers with high density (avoid giant wrappers)
      const density = count / rect.height;
      if (count > bestCount || (count === bestCount && density > (bestCount / (best?.getBoundingClientRect().height ?? 1)))) {
        bestCount = count;
        best = el;
      }
    }

    return bestCount >= 2 ? best : null;
  }

  function hasTimestamps(el) {
    return (el.textContent.match(TIMESTAMP_LOOSE_RE) ?? []).length >= 2;
  }

  function findTranscriptPanel() {
    const byStructure = findByAriaLabel() ?? findByHeadingText();
    if (byStructure) return byStructure;

    const byDensity = findByTimestampDensity();
    if (byDensity && hasTimestamps(byDensity)) return byDensity;

    return null;
  }

  function collectScrollables(node, results) {
    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (isVisible(node) && node.scrollHeight > node.clientHeight + 40) results.push(node);
      if (node.shadowRoot) collectScrollables(node.shadowRoot, results);
    }
    for (const child of node.childNodes) collectScrollables(child, results);
  }

  function findScrollable(root) {
    const roleSelectors = ['[role="list"]', '[role="feed"]', '[role="log"]'];
    for (const selector of roleSelectors) {
      const el = root.querySelector(selector);
      if (el && isVisible(el)) return el;
    }

    const scrollables = [];
    collectScrollables(root, scrollables);
    scrollables.sort((a, b) => a.scrollHeight - b.scrollHeight);
    return scrollables[0] ?? root;
  }

  // ─── Item Parsing ─────────────────────────────────────────────────────────

  // Interactive controls and decorative nodes whose text must never leak into
  // the transcript (e.g. Drive's per-segment "Copiar enlace…" hover button).
  const INTERACTIVE_SELECTOR = 'button, [role="button"], a, svg, [aria-hidden="true"]';

  function matchTimestamp(rawText) {
    const text = normalizeText(rawText);
    return TIMESTAMP_RE.test(text) ? text : null;
  }

  // textContent with interactive controls and decorative nodes removed.
  function visibleText(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll(INTERACTIVE_SELECTOR).forEach((node) => node.remove());
    return normalizeText(clone.textContent);
  }

  function findItemContainer(el, timestamp) {
    let current = el;
    for (let depth = 0; depth < 8; depth++) {
      current = current?.parentElement;
      if (!current) return null;
      const extra = visibleText(current).replace(timestamp, '').trim();
      if (extra.length > 3) return current;
    }
    return null;
  }

  function collectTextNodes(node, results) {
    if (node.nodeType === Node.TEXT_NODE) {
      results.push(node);
    } else if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
      if (node.shadowRoot) collectTextNodes(node.shadowRoot, results);
      for (const child of node.childNodes) collectTextNodes(child, results);
    }
  }

  function parseVisibleItems(root) {
    const found = new Map();
    const textNodes = [];
    collectTextNodes(root, textNodes);

    for (const node of textNodes) {
      const timestamp = matchTimestamp(node.textContent);
      if (!timestamp || found.has(timestamp)) continue;

      const container = findItemContainer(node.parentElement, timestamp);
      if (!container) continue;

      const content = visibleText(container).replace(timestamp, '').trim();
      if (content.length > 0) found.set(timestamp, content);
    }

    return [...found.entries()].map(([timestamp, text]) => ({ timestamp, text }));
  }

  // ─── Scroll & Collect ─────────────────────────────────────────────────────

  function isAtBottom(scrollable) {
    return scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 10;
  }

  function collectVisibleInto(root, collected) {
    let added = 0;
    for (const { timestamp, text } of parseVisibleItems(root)) {
      if (!collected.has(timestamp)) {
        collected.set(timestamp, text);
        added++;
      }
    }
    return added;
  }

  async function scrollAndCollect(root, scrollable, onProgress) {
    const collected = new Map();
    scrollable.scrollTop = 0;
    await sleep(400);

    let stableCount = 0;

    for (let i = 0; i < MAX_SCROLL_ITERS; i++) {
      const added = collectVisibleInto(root, collected);
      if (added > 0) onProgress?.(collected.size);

      if (isAtBottom(scrollable)) {
        if (added === 0) stableCount++;
        if (stableCount >= 2) break;
      } else {
        stableCount = 0;
      }

      scrollable.scrollTop += SCROLL_STEP_PX;
      scrollable.dispatchEvent(new Event('scroll', { bubbles: true }));
      await sleep(SCROLL_DELAY_MS);
    }

    return [...collected.entries()].map(([timestamp, text]) => ({ timestamp, text }));
  }

  async function extractFromDOM(onProgress) {
    const panel = findTranscriptPanel();

    if (!panel) {
      throw new Error(
        'No se encontró el panel de transcripción. ' +
        'Asegúrate de que el panel esté abierto y visible.'
      );
    }

    const scrollable = findScrollable(panel);
    const items = await scrollAndCollect(panel, scrollable, onProgress);

    if (items.length === 0) {
      throw new Error(
        'El panel fue encontrado pero no contiene entradas visibles. ' +
        'Intenta hacer scroll en el panel antes de extraer.'
      );
    }

    return items;
  }

  // ─── YouTube Extraction ───────────────────────────────────────────────────

  async function extractFromYouTube() {
    const container = document.querySelector('#segments-container');

    if (!container) {
      throw new Error(
        'No se encontró la transcripción de YouTube. ' +
        'Abre el panel "Transcripción" desde el menú "···" del video.'
      );
    }

    let currentChapter = null;
    const items = [];

    for (const child of container.children) {
      if (child.tagName === 'YTD-TRANSCRIPT-SECTION-HEADER-RENDERER') {
        currentChapter = child.querySelector('#header')?.getAttribute('aria-label')?.trim() ?? null;
      } else if (child.tagName === 'YTD-TRANSCRIPT-SEGMENT-RENDERER') {
        const timestampEl = child.querySelector('.segment-timestamp');
        const textEl      = child.querySelector('.segment-text');
        if (!timestampEl || !textEl) continue;

        const timestamp = normalizeText(timestampEl.textContent);
        const text      = normalizeText(textEl.textContent);
        if (!timestamp || !text) continue;

        const item = { timestamp, text };
        if (currentChapter) item.chapter = currentChapter;
        items.push(item);
      }
    }

    if (items.length === 0) {
      throw new Error(
        'El panel de transcripción está vacío. ' +
        'Espera a que cargue e intenta de nuevo.'
      );
    }

    return items;
  }

  // ─── SharePoint Extraction ────────────────────────────────────────────────

  async function extractFromSharePoint(onProgress) {
    const panel = document.getElementById('OneTranscript');

    if (!panel) {
      throw new Error(
        'No se encontró el panel de transcripción. ' +
        'Abre la transcripción desde el reproductor de SharePoint.'
      );
    }

    const scrollable = findScrollable(panel);
    const collected = new Map();
    scrollable.scrollTop = 0;
    await sleep(500);

    let stableCount = 0;

    for (let i = 0; i < MAX_SCROLL_ITERS; i++) {
      let added = 0;

      for (const tsSpan of panel.querySelectorAll('span[id^="Header-timestamp-"]')) {
        const id = tsSpan.id.slice('Header-timestamp-'.length);
        if (collected.has(id)) continue;

        const textEl = panel.querySelector(`#sub-entry-${id}`);
        if (!textEl) continue;

        const timestamp = normalizeText(tsSpan.textContent);
        const text = normalizeText(textEl.textContent);
        if (timestamp && text) {
          collected.set(id, { timestamp, text });
          added++;
        }
      }

      if (added > 0) onProgress?.(collected.size);

      if (isAtBottom(scrollable)) {
        if (added === 0) stableCount++;
        if (stableCount >= 2) break;
      } else {
        stableCount = 0;
      }

      scrollable.scrollTop += SCROLL_STEP_PX;
      scrollable.dispatchEvent(new Event('scroll', { bubbles: true }));
      await sleep(SCROLL_DELAY_MS);
    }

    if (collected.size === 0) {
      throw new Error(
        'El panel de transcripción está vacío o no cargó. ' +
        'Espera a que cargue e intenta de nuevo.'
      );
    }

    return [...collected.entries()]
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([, item]) => item);
  }

  // ─── Platform Registry ────────────────────────────────────────────────────

  const PLATFORMS = [
    {
      name: 'Google Drive',
      matches: (url) => url.includes('drive.google.com'),
      getTitle: () => document.title.replace(/\s*-\s*Google Drive\s*$/i, '').trim(),
      extract: async (onProgress) => {
        const fromTracks = await extractFromVideoTracks();
        if (fromTracks?.length > 0) return fromTracks;
        return extractFromDOM(onProgress);
      },
    },
    {
      name: 'YouTube',
      matches: (url) => url.includes('youtube.com/watch'),
      getTitle: () =>
        document.querySelector('ytd-watch-metadata h1')?.textContent?.trim()
        || document.title.replace(/\s*-\s*YouTube\s*$/i, '').replace(/^\(\d+\)\s*/, '').trim(),
      extract: extractFromYouTube,
    },
    {
      name: 'SharePoint',
      matches: (url) => url.includes('sharepoint.com'),
      getTitle: () => {
        const id = new URLSearchParams(globalThis.location.search).get('id') || '';
        const filename = decodeURIComponent(id).split('/').pop().replace(/\.[^.]+$/, '');
        return filename || document.title.replace(/\s*[-–]\s*(SharePoint|Microsoft Stream)\s*$/i, '').trim();
      },
      extract: extractFromSharePoint,
    },
  ];

  // ─── Public API ───────────────────────────────────────────────────────────

  async function extract(onProgress) {
    const platform = PLATFORMS.find((p) => p.matches(globalThis.location.href));

    if (!platform) {
      throw new Error('Plataforma no soportada.');
    }

    const items = await platform.extract(onProgress);
    return buildResult(items, platform.getTitle?.() || 'video');
  }

  return { extract };
})();
