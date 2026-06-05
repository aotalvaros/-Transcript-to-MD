# Transcript to MD

Chrome Extension that extracts video transcripts from Google Drive and YouTube and exports them as Markdown files.

## Features

- One-click extraction from the active video tab
- Exports clean Markdown with timestamps
- Strips interactive controls that leak into transcript text
- Auto-detects the platform — no manual selection needed

## Supported Platforms

| Platform | Requirements |
|---|---|
| Google Drive | Open the **Transcripción** panel before extracting |
| YouTube | Open the **Transcripción** tab from the **···** menu below the video |

## Installation

1. Clone or download this repository
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable **Developer mode** (top-right toggle)
4. Click **Load unpacked** and select the repository root
5. The extension icon will appear in the toolbar

To reload after changes: click the refresh icon on the extension card, or use [Extensions Reloader](https://chrome.google.com/webstore/detail/extensions-reloader/).

## Usage

1. Open a video on Google Drive or YouTube
2. Open the transcript panel for that platform
3. Click the extension icon in the toolbar
4. Click **Extraer Transcripción**
5. Choose where to save the `.md` file

## Output Format

```markdown
# Video Title

**Fuente:** https://...
**Extraído:** 5 de junio de 2026
**Entradas:** 220

---
**[0:02]** First transcript line...

**[0:06]** Second transcript line...
```

## Architecture

```
src/
├── popup/          # Extension UI (popup.html, popup.js, popup.css)
├── content/        # Content script — message bridge between popup and page
└── utils/
    ├── extractor.js  # Platform detection + transcript extraction strategies
    └── formatter.js  # Converts extracted data to Markdown
```

`extractor.js` exposes a single `TranscriptExtractor.extract()` call. Internally it routes by URL through a `PLATFORMS` registry — each platform implements its own extraction strategy independently.

## Contributing

This project follows [Gitflow](https://nvie.com/posts/a-successful-git-branching-model/):

- `main` — production-ready
- `develop` — integration branch
- `feature/<name>` — new features, branched from `develop`
- `fix/<name>` — bug fixes, branched from `develop`

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`.
