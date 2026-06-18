// ─── DOM References ──────────────────────────────────────────────────────────

const UI = {
  extractBtn:    document.getElementById('extract-btn'),
  translateBtn:  document.getElementById('translate-btn'),
  statusEl:      document.getElementById('status'),
  statusIcon:    document.getElementById('status-icon'),
  statusText:    document.getElementById('status-text'),
  resultEl:      document.getElementById('result'),
  resultInfo:    document.getElementById('result-info'),
  platformBadge: document.getElementById('platform-badge'),
  copyBtn:       document.getElementById('copy-btn'),
  apiKeyInput:   document.getElementById('api-key-input'),
  saveKeyBtn:    document.getElementById('save-key-btn'),
  keyStatusEl:   document.getElementById('key-status'),
  settingsEl:    document.getElementById('settings'),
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

const SUPPORTED_ORIGINS = ['drive.google.com', 'youtube.com/watch', 'sharepoint.com'];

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

let lastData     = null;
let lastMarkdown = null;

async function handleExtract() {
  setLoading(true);
  setStatus('loading', '⏳', 'Extrayendo transcripción...');
  hideResult();
  lastData = null;
  lastMarkdown = null;
  UI.translateBtn.classList.add('hidden');

  try {
    const tab = await getCurrentTab();

    if (!isSupportedPage(tab?.url)) {
      throw new Error('Navega a un video en Google Drive o YouTube primero.');
    }

    const data = await extractViaPort(tab.id);
    lastData = data;

    lastMarkdown = TranscriptFormatter.toMarkdown(data);
    const filename = TranscriptFormatter.getFilename(data.title, data.extractedAt);

    downloadMarkdown(lastMarkdown, filename);

    setStatus('success', '✅', `${data.items.length} entradas extraídas`);
    showResult(`Guardado: ${filename}`);

    if (LanguageDetector.detectLanguage(data.items) === 'en') {
      UI.translateBtn.classList.remove('hidden');
    }

  } catch (error) {
    setStatus('error', '❌', error.message);
  } finally {
    setLoading(false);
  }
}

// ─── Translation Flow ─────────────────────────────────────────────────────────

async function handleTranslate() {
  const apiKey = UI.apiKeyInput.value.trim();

  if (!apiKey) {
    UI.settingsEl.open = true;
    UI.apiKeyInput.focus();
    setStatus('warning', '⚠️', 'Ingresa tu API key de DeepL en Configuración.');
    return;
  }

  UI.translateBtn.disabled = true;
  UI.extractBtn.disabled = true;
  setStatus('loading', '⏳', 'Traduciendo...');

  try {
    const translatedItems = await DeepLTranslator.translateItems(
      lastData.items,
      apiKey,
      (done, total) => setStatus('loading', '⏳', `Traduciendo... ${done} / ${total}`)
    );

    const translatedData = { ...lastData, items: translatedItems };
    lastMarkdown = TranscriptFormatter.toMarkdown(translatedData);
    const filename = TranscriptFormatter.getFilename(translatedData.title, translatedData.extractedAt);

    downloadMarkdown(lastMarkdown, filename);

    setStatus('success', '✅', `Traducción completada — ${translatedItems.length} entradas`);
    showResult(`Guardado: ${filename}`);
    UI.translateBtn.classList.add('hidden');

  } catch (error) {
    setStatus('error', '❌', error.message);
  } finally {
    UI.translateBtn.disabled = false;
    UI.extractBtn.disabled = false;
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

// ─── API Key Persistence ──────────────────────────────────────────────────────

function setKeyStatus(state) {
  if (state === 'saved') {
    UI.keyStatusEl.textContent = '✓ Key guardada';
    UI.keyStatusEl.className = 'key-status key-status--saved';
  } else {
    UI.keyStatusEl.textContent = '● Sin guardar';
    UI.keyStatusEl.className = 'key-status key-status--unsaved';
  }
  UI.keyStatusEl.classList.remove('hidden');
}

async function handleSaveKey() {
  const key = UI.apiKeyInput.value.trim();
  if (!key) return;

  await chrome.storage.local.set({ deeplApiKey: key });
  setKeyStatus('saved');
}

function handleKeyInput() {
  if (UI.apiKeyInput.value.trim()) {
    setKeyStatus('unsaved');
  } else {
    UI.keyStatusEl.classList.add('hidden');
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

  const { deeplApiKey } = await chrome.storage.local.get('deeplApiKey');
  if (deeplApiKey) {
    UI.apiKeyInput.value = deeplApiKey;
    setKeyStatus('saved');
  }
}

UI.extractBtn.addEventListener('click', handleExtract);
UI.translateBtn.addEventListener('click', handleTranslate);
UI.copyBtn.addEventListener('click', handleCopy);
UI.saveKeyBtn.addEventListener('click', handleSaveKey);
UI.apiKeyInput.addEventListener('input', handleKeyInput);
init();
