# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Working Rules

These rules are mandatory in every interaction with this codebase:

1. **Never modify code without explicit approval.** Before touching any file, explain what you plan to change and why, then wait for a "yes" or equivalent confirmation. No exceptions.
2. **Clean code and good practices.** Functions do one thing. Names are self-documenting. No dead code. No commented-out blocks. No magic numbers without named constants.
3. **Scalability first.** Design for extension, not just the current need. Abstractions must hold when new platforms or features are added.
4. **Gitflow branching model:**
   - `main` — production-ready only
   - `develop` — integration branch
   - `feature/<name>` — new features, branched from `develop`
   - `fix/<name>` — bug fixes, branched from `develop`
   - `release/<version>` — release prep, branched from `develop`, merged to both `main` and `develop`
   - Commit messages follow Conventional Commits: `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`

## Project Overview

A Chrome Extension (Manifest V3) that extracts transcripts from Google Drive videos and exports them as Markdown files. No build process — pure vanilla JavaScript loaded directly by Chrome.

## Loading the Extension

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode" (top right toggle)
3. Click "Load unpacked" and select this repository root
4. The extension icon will appear in the toolbar

To reload after changes: click the refresh icon on the extension card in `chrome://extensions/`, or use [Extensions Reloader](https://chrome.google.com/webstore/detail/extensions-reloader/).

## Architecture

Three-layer design with no dependencies between popup and content script except Chrome message passing:

### Popup (`src/popup/`)
Entry point triggered when user clicks the extension icon. `popup.js` validates the active tab is on `drive.google.com`, sends a `EXTRACT_TRANSCRIPT` message to the content script via `chrome.tabs.sendMessage`, receives the structured result, calls `TranscriptFormatter` to convert to Markdown, and triggers a browser download.

### Content Script (`src/content/content.js`)
Injected into Drive pages. Thin bridge — listens for the extraction message, instantiates `TranscriptExtractor`, calls `extract()`, and returns the result back to the popup.

Both `src/utils/extractor.js` and `src/content/content.js` are declared as content scripts in `manifest.json`, so `TranscriptExtractor` is available globally in the content script context.

### Extraction Engine (`src/utils/extractor.js`)
`TranscriptExtractor` tries three strategies in cascade order:
1. **HTML5 TextTrack API** — reads cues from `<video>` element's text tracks
2. **Aria-label DOM scan** — finds transcript panel by accessibility attributes
3. **Timestamp density scan** — identifies the panel by counting timestamp-shaped text nodes per element (most resilient to DOM changes)

After finding the panel, it scrolls through it collecting `{timestamp, text}` entries and returns `{title, entries[], sourceUrl, extractedAt}`.

### Formatter (`src/utils/formatter.js`)
`TranscriptFormatter.format(data)` converts extraction output to a Markdown string. `generateFilename(title)` produces `transcript_{slug}_{date}.md`.

## Key Constraints

- **Host permissions** are limited to `https://drive.google.com/*` — extraction only works on Drive pages.
- **No storage permission** — nothing is persisted between sessions.
- The content script context shares globals between `extractor.js` and `content.js` because both are listed in `manifest.json`'s `content_scripts.js` array in order.
