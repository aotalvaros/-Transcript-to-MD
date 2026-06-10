const DeepLTranslator = (() => {
  const ENDPOINT    = 'https://api-free.deepl.com/v2/translate';
  const BATCH_SIZE  = 50;
  const BATCH_DELAY = 200;

  async function translateBatch(texts, apiKey) {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Authorization': `DeepL-Auth-Key ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: texts, target_lang: 'ES' }),
    });

    if (!response.ok) {
      if (response.status === 403) throw new Error('API key incorrecta. Verifica tu clave en Configuración.');
      if (response.status === 456) throw new Error('Crédito DeepL agotado. Actualiza al plan Growth en deepl.com.');
      if (response.status === 429) throw new Error('Demasiadas solicitudes. Espera unos segundos e intenta de nuevo.');
      throw new Error(`Error DeepL (${response.status}). Intenta de nuevo.`);
    }

    const { translations } = await response.json();
    return translations.map((t) => t.text);
  }

  async function translateItems(items, apiKey, onProgress) {
    const results = [];

    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      const batch      = items.slice(i, i + BATCH_SIZE);
      const translated = await translateBatch(batch.map((item) => item.text), apiKey);

      for (let j = 0; j < batch.length; j++) {
        results.push({ ...batch[j], text: translated[j] });
      }

      onProgress?.(Math.min(i + BATCH_SIZE, items.length), items.length);

      if (i + BATCH_SIZE < items.length) {
        await new Promise((r) => setTimeout(r, BATCH_DELAY));
      }
    }

    return results;
  }

  return { translateItems };
})();
