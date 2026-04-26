const autosaveEnabled = document.getElementById("autosaveEnabled");
const intervalPreset = document.getElementById("intervalPreset");
const customIntervalField = document.getElementById("customIntervalField");
const customInterval = document.getElementById("customInterval");
const retentionCount = document.getElementById("retentionCount");
const saveSettingsButton = document.getElementById("saveSettingsButton");
const exportButton = document.getElementById("exportButton");
const importButton = document.getElementById("importButton");
const clearButton = document.getElementById("clearButton");
const importFile = document.getElementById("importFile");
const statusMessage = document.getElementById("statusMessage");

let currentSnapshots = [];

document.addEventListener("DOMContentLoaded", loadState);
intervalPreset.addEventListener("change", updateCustomIntervalVisibility);
saveSettingsButton.addEventListener("click", saveSettings);
exportButton.addEventListener("click", exportSnapshots);
importButton.addEventListener("click", () => importFile.click());
importFile.addEventListener("change", importSnapshots);
clearButton.addEventListener("click", clearSnapshots);

async function loadState() {
  try {
    const state = await sendMessage({ type: "getState" });
    currentSnapshots = state.snapshots || [];
    applySettings(state.settings);
    setStatus(`Stored snapshots: ${currentSnapshots.length}`);
  } catch (error) {
    setStatus(error.message || String(error), true);
  }
}

function applySettings(settings) {
  autosaveEnabled.checked = settings.autosaveEnabled;
  retentionCount.value = settings.retentionCount;

  const intervalValue = String(settings.intervalHours);
  const presetValues = Array.from(intervalPreset.options).map((option) => option.value);

  if (presetValues.includes(intervalValue)) {
    intervalPreset.value = intervalValue;
    customInterval.value = settings.intervalHours;
  } else {
    intervalPreset.value = "custom";
    customInterval.value = settings.intervalHours;
  }

  updateCustomIntervalVisibility();
}

async function saveSettings() {
  const intervalHours =
    intervalPreset.value === "custom"
      ? Number(customInterval.value)
      : Number(intervalPreset.value);
  const nextRetentionCount = Number(retentionCount.value);

  if (!Number.isFinite(intervalHours) || intervalHours <= 0) {
    setStatus("Interval must be greater than 0 hours.", true);
    return;
  }

  if (!Number.isInteger(nextRetentionCount) || nextRetentionCount < 1) {
    setStatus("Snapshots to keep must be at least 1.", true);
    return;
  }

  try {
    const response = await sendMessage({
      type: "saveSettings",
      settings: {
        autosaveEnabled: autosaveEnabled.checked,
        intervalHours,
        retentionCount: nextRetentionCount
      }
    });

    applySettings(response.settings);
    await loadState();
    setStatus("Settings saved.");
  } catch (error) {
    setStatus(error.message || String(error), true);
  }
}

function exportSnapshots() {
  const payload = {
    exportedAt: new Date().toISOString(),
    snapshots: currentSnapshots
  };
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `tab-checkpoints-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  setStatus(`Exported ${currentSnapshots.length} snapshots.`);
}

async function importSnapshots() {
  const file = importFile.files[0];

  if (!file) {
    return;
  }

  try {
    const payload = await file.text();
    const response = await sendMessage({
      type: "importSnapshots",
      payload
    });
    await loadState();
    setStatus(
      `Imported ${response.result.importedCount} snapshots. ${response.result.storedCount} are stored.`
    );
  } catch (error) {
    setStatus(error.message || String(error), true);
  } finally {
    importFile.value = "";
  }
}

async function clearSnapshots() {
  const confirmed = confirm("Clear all saved tab snapshots?");

  if (!confirmed) {
    return;
  }

  try {
    await sendMessage({ type: "clearSnapshots" });
    await loadState();
    setStatus("All snapshots cleared.");
  } catch (error) {
    setStatus(error.message || String(error), true);
  }
}

function updateCustomIntervalVisibility() {
  customIntervalField.classList.toggle("hidden", intervalPreset.value !== "custom");
}

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("error", isError);
}

function sendMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      if (!response?.ok) {
        reject(new Error(response?.error || "Request failed."));
        return;
      }

      resolve(response);
    });
  });
}
