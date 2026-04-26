# Privacy Policy

Local Tab Checkpoint is designed to keep tab snapshots on your own device.

## Data The Extension Uses

The extension reads:

- Tab URLs
- Tab titles
- Pinned tab state
- Active tab position
- Window grouping

This data is used only to create local tab restore checkpoints.

## Data Storage

Snapshots are stored in Chrome extension local storage through `chrome.storage.local`.

The extension does not:

- Upload tab data
- Sell data
- Share data with third parties
- Use analytics
- Use advertising trackers
- Require an account

If you use the JSON export feature, Chrome downloads a JSON file to a location you choose. That exported file is controlled by you.

## Permissions

The extension requests:

- `tabs`: to read currently open tab URLs, titles, pinned state, and active tab position.
- `storage`: to save snapshots and settings locally.
- `alarms`: to run periodic local autosaves.

## Contact

Open an issue in the GitHub repository where this extension is hosted.
