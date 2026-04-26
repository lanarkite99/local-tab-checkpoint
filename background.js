const SETTINGS_KEY = "settings";
const SNAPSHOTS_KEY = "snapshots";
const ALARM_NAME = "autosave-tabs";

const DEFAULT_SETTINGS = {
  autosaveEnabled: true,
  intervalHours: 6,
  retentionCount: 10
};

ensureDefaults()
  .then(() => refreshAutosaveAlarm())
  .catch(console.error);

chrome.runtime.onInstalled.addListener(async () => {
  await ensureDefaults();
  await refreshAutosaveAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureDefaults();
  await refreshAutosaveAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    saveSnapshot("autosave").catch(console.error);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then((response) => sendResponse(response))
    .catch((error) => {
      console.error(error);
      sendResponse({ ok: false, error: error.message || String(error) });
    });

  return true;
});

async function handleMessage(message) {
  switch (message?.type) {
    case "getState":
      return { ok: true, ...(await getState()) };
    case "saveSnapshot":
      return { ok: true, snapshot: await saveSnapshot("manual") };
    case "restoreSnapshot":
      return { ok: true, result: await restoreSnapshot(message.snapshotId) };
    case "saveSettings":
      return { ok: true, settings: await saveSettings(message.settings) };
    case "importSnapshots":
      return { ok: true, result: await importSnapshots(message.payload) };
    case "clearSnapshots":
      await chrome.storage.local.set({ [SNAPSHOTS_KEY]: [] });
      return { ok: true };
    default:
      throw new Error("Unknown message type.");
  }
}

async function ensureDefaults() {
  const { settings, snapshots } = await chrome.storage.local.get([
    SETTINGS_KEY,
    SNAPSHOTS_KEY
  ]);

  const next = {};
  if (!settings) {
    next[SETTINGS_KEY] = DEFAULT_SETTINGS;
  } else {
    next[SETTINGS_KEY] = normalizeSettings(settings);
  }

  if (!Array.isArray(snapshots)) {
    next[SNAPSHOTS_KEY] = [];
  }

  if (Object.keys(next).length > 0) {
    await chrome.storage.local.set(next);
  }
}

async function getState() {
  await ensureDefaults();
  const { settings, snapshots } = await chrome.storage.local.get([
    SETTINGS_KEY,
    SNAPSHOTS_KEY
  ]);

  return {
    settings: normalizeSettings(settings),
    snapshots: Array.isArray(snapshots) ? snapshots : []
  };
}

async function saveSettings(settings) {
  const nextSettings = normalizeSettings(settings);
  const snapshots = await getSnapshots();
  const trimmedSnapshots = trimSnapshots(snapshots, nextSettings.retentionCount);

  await chrome.storage.local.set({
    [SETTINGS_KEY]: nextSettings,
    [SNAPSHOTS_KEY]: trimmedSnapshots
  });
  await refreshAutosaveAlarm(nextSettings);

  return nextSettings;
}

async function refreshAutosaveAlarm(settings) {
  const nextSettings = settings || (await getSettings());
  await chrome.alarms.clear(ALARM_NAME);

  if (!nextSettings.autosaveEnabled) {
    return;
  }

  await chrome.alarms.create(ALARM_NAME, {
    delayInMinutes: nextSettings.intervalHours * 60,
    periodInMinutes: nextSettings.intervalHours * 60
  });
}

async function saveSnapshot(reason) {
  await ensureDefaults();

  const settings = await getSettings();
  const windows = await chrome.windows.getAll({ populate: true });
  const normalWindows = windows
    .filter((windowInfo) => windowInfo.type === "normal")
    .map((windowInfo) => normalizeWindow(windowInfo))
    .filter((windowInfo) => windowInfo.tabs.length > 0);

  const tabCount = normalWindows.reduce(
    (total, windowInfo) => total + windowInfo.tabs.length,
    0
  );

  const snapshot = {
    id: makeSnapshotId(),
    reason,
    createdAt: new Date().toISOString(),
    windowCount: normalWindows.length,
    tabCount,
    windows: normalWindows
  };

  const snapshots = await getSnapshots();
  const nextSnapshots = trimSnapshots(
    [snapshot, ...snapshots],
    settings.retentionCount
  );

  await chrome.storage.local.set({ [SNAPSHOTS_KEY]: nextSnapshots });
  return snapshot;
}

async function restoreSnapshot(snapshotId) {
  const snapshots = await getSnapshots();
  const snapshot = snapshots.find((item) => item.id === snapshotId);

  if (!snapshot) {
    throw new Error("Snapshot not found.");
  }

  let restoredTabs = 0;
  let restoredWindows = 0;
  let skippedTabs = 0;

  for (const savedWindow of snapshot.windows || []) {
    const restorableTabs = [];

    for (const [savedIndex, savedTab] of (savedWindow.tabs || []).entries()) {
      if (isRestorableUrl(savedTab.url)) {
        restorableTabs.push({ ...savedTab, savedIndex });
      } else {
        skippedTabs += 1;
      }
    }

    if (restorableTabs.length === 0) {
      continue;
    }

    const createdWindow = await chrome.windows.create({
      focused: false,
      url: restorableTabs.map((tab) => tab.url)
    });

    restoredWindows += 1;

    const createdTabs = await chrome.tabs.query({
      windowId: createdWindow.id
    });

    createdTabs.sort((a, b) => a.index - b.index);

    for (let index = 0; index < restorableTabs.length; index += 1) {
      const createdTab = createdTabs[index];
      const savedTab = restorableTabs[index];

      if (!createdTab) {
        skippedTabs += 1;
        continue;
      }

      if (savedTab.pinned) {
        await chrome.tabs.update(createdTab.id, { pinned: true });
      }
    }

    const activeTabIndex = getRestorableActiveIndex(savedWindow, restorableTabs);
    const activeTab = createdTabs[activeTabIndex] || createdTabs[0];

    if (activeTab) {
      await chrome.tabs.update(activeTab.id, { active: true });
    }

    restoredTabs += restorableTabs.length;
  }

  return {
    restoredWindows,
    restoredTabs,
    skippedTabs,
    snapshotId
  };
}

async function importSnapshots(payload) {
  const incoming = parseImportPayload(payload);
  const settings = await getSettings();
  const existing = await getSnapshots();
  const byId = new Map();

  for (const snapshot of [...incoming, ...existing]) {
    byId.set(snapshot.id, snapshot);
  }

  const merged = Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const snapshots = trimSnapshots(merged, settings.retentionCount);
  await chrome.storage.local.set({ [SNAPSHOTS_KEY]: snapshots });

  return {
    importedCount: incoming.length,
    storedCount: snapshots.length
  };
}

function normalizeWindow(windowInfo) {
  const tabs = Array.isArray(windowInfo.tabs) ? windowInfo.tabs : [];
  const normalizedTabs = tabs
    .filter((tab) => Boolean(tab.url))
    .sort((a, b) => a.index - b.index)
    .map((tab) => ({
      url: tab.url,
      title: tab.title || tab.url,
      pinned: Boolean(tab.pinned),
      active: Boolean(tab.active)
    }));

  const activeTabIndex = Math.max(
    0,
    normalizedTabs.findIndex((tab) => tab.active)
  );

  return {
    focused: Boolean(windowInfo.focused),
    activeTabIndex,
    tabs: normalizedTabs
  };
}

function getRestorableActiveIndex(savedWindow, restorableTabs) {
  const index = restorableTabs.findIndex(
    (tab) => tab.savedIndex === savedWindow.activeTabIndex
  );

  return index >= 0 ? index : 0;
}

function isRestorableUrl(url) {
  if (!url || typeof url !== "string") {
    return false;
  }

  const lowerUrl = url.toLowerCase();
  return ![
    "chrome://",
    "edge://",
    "about:",
    "chrome-extension://"
  ].some((prefix) => lowerUrl.startsWith(prefix));
}

async function getSettings() {
  await ensureDefaults();
  const { settings } = await chrome.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(settings);
}

async function getSnapshots() {
  const { snapshots } = await chrome.storage.local.get(SNAPSHOTS_KEY);
  return Array.isArray(snapshots) ? snapshots : [];
}

function normalizeSettings(settings) {
  const candidate = settings && typeof settings === "object" ? settings : {};
  const intervalHours = Number(candidate.intervalHours);
  const retentionCount = Number(candidate.retentionCount);

  return {
    autosaveEnabled:
      typeof candidate.autosaveEnabled === "boolean"
        ? candidate.autosaveEnabled
        : DEFAULT_SETTINGS.autosaveEnabled,
    intervalHours:
      Number.isFinite(intervalHours) && intervalHours > 0
        ? intervalHours
        : DEFAULT_SETTINGS.intervalHours,
    retentionCount:
      Number.isInteger(retentionCount) && retentionCount > 0
        ? Math.min(retentionCount, 100)
        : DEFAULT_SETTINGS.retentionCount
  };
}

function trimSnapshots(snapshots, retentionCount) {
  return snapshots.slice(0, Math.max(1, retentionCount));
}

function makeSnapshotId() {
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${Date.now()}-${randomPart}`;
}

function parseImportPayload(payload) {
  const parsed = typeof payload === "string" ? JSON.parse(payload) : payload;
  const snapshots = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.snapshots)
      ? parsed.snapshots
      : null;

  if (!snapshots) {
    throw new Error("Import file must contain a snapshots array.");
  }

  return snapshots.map(validateSnapshot);
}

function validateSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object") {
    throw new Error("Invalid snapshot entry.");
  }

  const windows = Array.isArray(snapshot.windows) ? snapshot.windows : [];
  const normalizedWindows = windows.map((windowInfo) => {
    const tabs = Array.isArray(windowInfo.tabs) ? windowInfo.tabs : [];
    const normalizedTabs = tabs
      .filter((tab) => typeof tab?.url === "string" && tab.url.length > 0)
      .map((tab) => ({
        url: tab.url,
        title: typeof tab.title === "string" ? tab.title : tab.url,
        pinned: Boolean(tab.pinned),
        active: Boolean(tab.active)
      }));

    return {
      focused: Boolean(windowInfo.focused),
      activeTabIndex: Math.max(0, Number(windowInfo.activeTabIndex) || 0),
      tabs: normalizedTabs
    };
  });

  const tabCount = normalizedWindows.reduce(
    (total, windowInfo) => total + windowInfo.tabs.length,
    0
  );

  return {
    id:
      typeof snapshot.id === "string" && snapshot.id
        ? snapshot.id
        : makeSnapshotId(),
    reason: typeof snapshot.reason === "string" ? snapshot.reason : "import",
    createdAt: Number.isNaN(new Date(snapshot.createdAt).getTime())
      ? new Date().toISOString()
      : snapshot.createdAt,
    windowCount: normalizedWindows.length,
    tabCount,
    windows: normalizedWindows
  };
}
