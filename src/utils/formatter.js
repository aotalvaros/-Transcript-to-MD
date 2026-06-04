/**
 * TranscriptFormatter
 * Converts extracted transcript data into Markdown format.
 *
 * @typedef {{ timestamp: string, text: string }} TranscriptEntry
 * @typedef {{ items: TranscriptEntry[], title: string, source: string, extractedAt: string }} TranscriptResult
 */
const TranscriptFormatter = (() => {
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

    const body = items
      .map(({ timestamp, text }) => `**[${timestamp}]** ${text}`)
      .join('\n\n');

    return `${header}${body}\n`;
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
