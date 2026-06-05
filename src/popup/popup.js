// ─── DOM References ──────────────────────────────────────────────────────────

const UI = {
  extractBtn:    document.getElementById('extract-btn'),
  statusEl:      document.getElementById('status'),
  statusIcon:    document.getElementById('status-icon'),
  statusText:    document.getElementById('status-text'),
  resultEl:      document.getElementById('result'),
  resultInfo:    document.getElementById('result-info'),
  platformBadge: document.getElementById('platform-badge'),
  copyBtn:       document.getElementById('copy-btn'),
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

function detectPlatformName(url) {
  if (!url) return null;
  if (url.includes('drive.google.com')) return 'Google Drive';
  if (url.includes('youtube.com/watch')) return 'YouTube';
  return null;
}

// ─── Port-based Extraction ────────────────────────────────────────────────────

function extractViaPort(tabId) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let port;

    try {
      port = chrome.tabs.connect(tabId, { name: 'extract' });
    } catch {
      reject(new Error('No se pudo conectar. Recarga la página e intenta de nuevo.'));
      return;
    }

    port.onDisconnect.addListener(() => {
      if (!settled) {
        settled = true;
        reject(new Error('No se pudo conectar. Recarga la página e intenta de nuevo.'));
      }
    });

    port.onMessage.addListener(({ type, count, data, message }) => {
      if (type === 'progress') {
        setStatus('loading', '⏳', `Extrayendo... ${count} entradas`);
      } else if (type === 'done' && !settled) {
        settled = true;
        resolve(data);
      } else if (type === 'error' && !settled) {
        settled = true;
        reject(new Error(message));
      }
    });

    port.postMessage({ action: 'extract' });
  });
}

// ─── Extraction Flow ──────────────────────────────────────────────────────────

let lastMarkdown = null;

async function handleExtract() {
  setLoading(true);
  setStatus('loading', '⏳', 'Extrayendo transcripción...');
  hideResult();
  lastMarkdown = null;

  try {
    const tab = await getCurrentTab();

    if (!isSupportedPage(tab?.url)) {
      throw new Error('Navega a un video en Google Drive o YouTube primero.');
    }

    const data = await extractViaPort(tab.id);

    lastMarkdown = TranscriptFormatter.toMarkdown(data);
    const filename = TranscriptFormatter.getFilename(data.title, data.extractedAt);

    downloadMarkdown(lastMarkdown, filename);

    setStatus('success', '✅', `${data.items.length} entradas extraídas`);
    showResult(`Guardado: ${filename}`);

  } catch (error) {
    setStatus('error', '❌', error.message);
  } finally {
    setLoading(false);
  }
}

// ─── Copy to Clipboard ────────────────────────────────────────────────────────

async function handleCopy() {
  if (!lastMarkdown) return;

  try {
    await navigator.clipboard.writeText(lastMarkdown);
    const original = UI.copyBtn.textContent;
    UI.copyBtn.textContent = '¡Copiado!';
    setTimeout(() => { UI.copyBtn.textContent = original; }, 1500);
  } catch {
    setStatus('error', '❌', 'No se pudo copiar al portapapeles.');
  }
}

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  const tab = await getCurrentTab();
  UI.platformBadge.textContent = detectPlatformName(tab?.url) ?? '';

  if (!isSupportedPage(tab?.url)) {
    setStatus('warning', '⚠️', 'Abre un video en Google Drive o YouTube');
    UI.extractBtn.disabled = true;
  }
}

UI.extractBtn.addEventListener('click', handleExtract);
UI.copyBtn.addEventListener('click', handleCopy);
init();
