// ─── DOM References ──────────────────────────────────────────────────────────

const UI = {
  extractBtn: document.getElementById('extract-btn'),
  statusEl:   document.getElementById('status'),
  statusIcon: document.getElementById('status-icon'),
  statusText: document.getElementById('status-text'),
  resultEl:   document.getElementById('result'),
  resultInfo: document.getElementById('result-info'),
};

// ─── UI Helpers ───────────────────────────────────────────────────────────────

function setStatus(type, icon, text) {
  UI.statusEl.className = `status status--${type}`;
  UI.statusIcon.textContent = icon;
  UI.statusText.textContent = text;
}

function setLoading(active) {
  UI.extractBtn.disabled = active;
  UI.extractBtn.textContent = active ? 'Extrayendo...' : 'Extraer Transcripción';
}

function showResult(text) {
  UI.resultEl.classList.remove('hidden');
  UI.resultInfo.textContent = text;
}

function hideResult() {
  UI.resultEl.classList.add('hidden');
}

// ─── Download ─────────────────────────────────────────────────────────────────

function downloadMarkdown(content, filename) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  chrome.downloads.download({ url, filename, saveAs: true }, () => {
    URL.revokeObjectURL(url);
  });
}

// ─── Tab Validation ───────────────────────────────────────────────────────────

async function getCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

const SUPPORTED_ORIGINS = ['drive.google.com', 'youtube.com/watch'];

function isSupportedPage(url) {
  return url ? SUPPORTED_ORIGINS.some((origin) => url.includes(origin)) : false;
}

// ─── Extraction Flow ──────────────────────────────────────────────────────────

async function handleExtract() {
  setLoading(true);
  setStatus('loading', '⏳', 'Extrayendo transcripción...');
  hideResult();

  try {
    const tab = await getCurrentTab();

    if (!isSupportedPage(tab?.url)) {
      throw new Error('Navega a un video en Google Drive o YouTube primero.');
    }

    let response;
    try {
      response = await chrome.tabs.sendMessage(tab.id, { action: 'extract' });
    } catch {
      throw new Error('No se pudo conectar. Recarga la página e intenta de nuevo.');
    }

    if (!response?.success) {
      throw new Error(response?.error ?? 'Error desconocido al extraer.');
    }

    const { data } = response;
    const markdown = TranscriptFormatter.toMarkdown(data);
    const filename = TranscriptFormatter.getFilename(data.title, data.extractedAt);

    downloadMarkdown(markdown, filename);

    setStatus('success', '✅', `${data.items.length} entradas extraídas`);
    showResult(`Guardado: ${filename}`);

  } catch (error) {
    setStatus('error', '❌', error.message);
  } finally {
    setLoading(false);
  }
}

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  const tab = await getCurrentTab();
  if (!isSupportedPage(tab?.url)) {
    setStatus('warning', '⚠️', 'Abre un video en Google Drive o YouTube');
    UI.extractBtn.disabled = true;
  }
}

UI.extractBtn.addEventListener('click', handleExtract);
init();
