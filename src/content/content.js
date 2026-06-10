/**
 * Content script injected into supported video pages.
 * Listens for extraction requests from the popup via a long-lived port,
 * forwarding progress updates during scroll-based extraction.
 */
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'extract') return;

  let disconnected = false;
  port.onDisconnect.addListener(() => { disconnected = true; });

  port.onMessage.addListener(async ({ action }) => {
    if (action !== 'extract') return;

    try {
      const data = await TranscriptExtractor.extract((count) => {
        if (!disconnected) port.postMessage({ type: 'progress', count });
      });
      if (!disconnected) port.postMessage({ type: 'done', data });
    } catch (error) {
      if (!disconnected) port.postMessage({ type: 'error', message: error.message });
    }
  });
});
