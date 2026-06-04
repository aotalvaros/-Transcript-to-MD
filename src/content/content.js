/**
 * Content script injected into supported video pages.
 * Listens for extraction requests from the popup and delegates to TranscriptExtractor.
 * Returns true to keep the message channel open for the async response.
 */
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action !== 'extract') return false;

  TranscriptExtractor.extract()
    .then((data) => sendResponse({ success: true, data }))
    .catch((error) => sendResponse({ success: false, error: error.message }));

  return true;
});
