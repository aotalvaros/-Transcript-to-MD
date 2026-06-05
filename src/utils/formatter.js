/**
 * TranscriptFormatter
 * Converts extracted transcript data into Markdown format.
 *
 * @typedef {{ timestamp: string, text: string, chapter?: string }} TranscriptEntry
 * @typedef {{ items: TranscriptEntry[], title: string, source: string, extractedAt: string }} TranscriptResult
 */
const TranscriptFormatter = (() => {
  function renderEntry({ timestamp, text }) {
    return `**[${timestamp}]** ${text}`;
  }

  function renderSection(chapter, entries) {
    const heading = chapter ? `## ${chapter}\n\n` : '';
    return `${heading}${entries.map(renderEntry).join('\n\n')}`;
  }

  function renderBody(items) {
    if (!items.some((item) => item.chapter)) {
      return items.map(renderEntry).join('\n\n');
    }

    const sections = [];
    let currentChapter = null;
    let currentEntries = [];

    for (const item of items) {
      if (item.chapter !== currentChapter) {
        if (currentEntries.length > 0) sections.push(renderSection(currentChapter, currentEntries));
        currentChapter = item.chapter;
        currentEntries = [];
      }
      currentEntries.push(item);
    }
    if (currentEntries.length > 0) sections.push(renderSection(currentChapter, currentEntries));

    return sections.join('\n\n');
  }

  function toMarkdown({ items, title, source, extractedAt }) {
    const date = new Date(extractedAt).toLocaleDateString('es-ES', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const header = [
      `# ${title}`,
      '',
      `**Fuente:** ${source}`,
      `**Extraído:** ${date}`,
      `**Entradas:** ${items.length}`,
      '',
      '---',
      '',
    ].join('\n');

    return `${header}${renderBody(items)}\n`;
  }

  function getFilename(title, extractedAt) {
    const date = new Date(extractedAt).toISOString().split('T')[0];

    const slug = title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9\s]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .substring(0, 40);

    return `transcript_${slug}_${date}.md`;
  }

  return { toMarkdown, getFilename };
})();
