# Local Tab Checkpoint

A lightweight Manifest V3 Chrome extension that saves local tab checkpoints and restores them later.

## Features

- Autosaves all tabs from normal Chrome windows every 6 hours by default.
- Keeps the latest 10 full-session snapshots by default.
- Restores any saved snapshot into new windows without closing current tabs.
- Preserves tab order, pinned tabs, and the active tab per window.
- Stores data locally in `chrome.storage.local`.
- Exports and imports snapshots as JSON files.

## Load In Chrome

### From This Folder

1. Open `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select this folder.

### From A GitHub Release

1. Download the latest release ZIP.
2. Unzip the file.
3. Open `chrome://extensions`.
4. Enable `Developer mode`.
5. Click `Load unpacked`.
6. Select the unzipped folder containing `manifest.json`.

## Test

1. Open several tabs across one or more windows.
2. Click the extension icon.
3. Click `Save Now`.
4. Click `Restore Latest`.
5. Open the extension options page to change autosave interval, retention count, or export/import JSON.

## Notes

Chrome extensions cannot silently write arbitrary files to disk. This extension stores snapshots in local extension storage and provides manual JSON export/import for file backups.

## Privacy

This extension reads tab URLs and titles only to save local restore checkpoints. It does not send tab data to a server, does not use analytics, and does not sync data through a third-party service.

See `PRIVACY.md` for details.
