const latestSummary = document.getElementById("latestSummary");
const saveNowButton = document.getElementById("saveNowButton");
const restoreLatestButton = document.getElementById("restoreLatestButton");
const settingsButton = document.getElementById("settingsButton");
const statusMessage = document.getElementById("statusMessage");
const snapshotList = document.getElementById("snapshotList");

let snapshots = [];

document.addEventListener("DOMContentLoaded", loadState);
saveNowButton.addEventListener("click", saveNow);
restoreLatestButton.addEventListener("click", () => {
  if (snapshots[0]) {
    restoreSnapshot(snapshots[0].id);
  }
});
settingsButton.addEventListener("click", () => chrome.runtime.openOptionsPage());

async function loadState() {
  setBusy(true);
  setStatus("");

  try {
    const state = await sendMessage({ type: "getState" });
    snapshots = state.snapshots || [];
    render();
  } catch (error) {
    setStatus(error.message || String(error), true);
  } finally {
    setBusy(false);
  }
}

async function saveNow() {
  setBusy(true);
  setStatus("Saving open tabs...");

  try {
    const response = await sendMessage({ type: "saveSnapshot" });
    setStatus(
      `Saved ${response.snapshot.tabCount} tabs across ${response.snapshot.windowCount} windows.`
    );
    await loadState();
  } catch (error) {
    setStatus(error.message || String(error), true);
  } finally {
    setBusy(false);
  }
}

async function restoreSnapshot(snapshotId) {
  const snapshot = snapshots.find((item) => item.id === snapshotId);

  if (!snapshot) {
    setStatus("Snapshot not found.", true);
    return;
  }

  setBusy(true);
  setStatus(`Restoring ${snapshot.tabCount} saved tabs...`);

  try {
    const response = await sendMessage({
      type: "restoreSnapshot",
      snapshotId
    });
    const result = response.result;
    const skipped = result.skippedTabs
      ? ` ${result.skippedTabs} unsupported tabs were skipped.`
      : "";

    setStatus(
      `Restored ${result.restoredTabs} tabs across ${result.restoredWindows} windows.${skipped}`
    );
  } catch (error) {
    setStatus(error.message || String(error), true);
  } finally {
    setBusy(false);
  }
}

function render() {
  const latest = snapshots[0];

  if (!latest) {
    latestSummary.textContent = "No snapshots saved yet.";
    restoreLatestButton.disabled = true;
    snapshotList.innerHTML = '<p class="empty-state">Click Save Now to create your first checkpoint.</p>';
    return;
  }

  restoreLatestButton.disabled = false;
  latestSummary.textContent = `${formatDate(latest.createdAt)} - ${latest.tabCount} tabs, ${latest.windowCount} windows`;
  snapshotList.replaceChildren(...snapshots.map(renderSnapshotItem));
}

function renderSnapshotItem(snapshot) {
  const item = document.createElement("article");
  item.className = "snapshot-item";

  const details = document.createElement("div");
  details.className = "snapshot-details";

  const title = document.createElement("h3");
  title.textContent = formatDate(snapshot.createdAt);

  const meta = document.createElement("p");
  meta.textContent = `${snapshot.tabCount} tabs - ${snapshot.windowCount} windows`;

  const reason = document.createElement("span");
  reason.className = "snapshot-reason";
  reason.textContent = snapshot.reason === "autosave" ? "Autosave" : "Manual";

  details.append(title, meta, reason);

  const button = document.createElement("button");
  button.className = "small-button";
  button.type = "button";
  button.textContent = "Restore";
  button.addEventListener("click", () => restoreSnapshot(snapshot.id));

  item.append(details, button);
  return item;
}

function setBusy(isBusy) {
  saveNowButton.disabled = isBusy;
  restoreLatestButton.disabled = isBusy || snapshots.length === 0;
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

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}
