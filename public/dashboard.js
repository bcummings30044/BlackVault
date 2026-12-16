const get = (id) => document.getElementById(id);
const search = get("search");
const refresh = get("refresh");
const freshness = get("freshness");
let inventory;

const formatTime = (timestamp) => new Date(timestamp).toLocaleString();
const actionNames = { create: "Created", rotate: "Rotated", assign: "Assigned" };

function addCell(row, value, className) {
  const cell = row.insertCell();
  cell.textContent = value;
  if (className) cell.className = className;
}

function renderBindings() {
  const table = get("bindings");
  table.replaceChildren();
  const term = search.value.trim().toLowerCase();
  const filtered = inventory.credentials.filter(({ binding, worker, applications }) =>
    [binding, worker, ...applications].some((item) => item.toLowerCase().includes(term))
  );
  for (const item of filtered) {
    const row = table.insertRow();
    addCell(row, item.binding);
    addCell(row, item.worker);
    addCell(row, item.applications.join(", ") || "Unassigned");
    addCell(row, String(item.version));
    const verified = item.status === "Verified";
    addCell(row, verified && inventory.stale ? "Verified at last refresh" : item.status,
      verified && !inventory.stale ? "ok" : "warning");
  }
  if (!filtered.length) {
    const cell = table.insertRow().insertCell();
    cell.colSpan = 5;
    cell.textContent = "No matching credentials.";
  }
}

function render() {
  const { credentials, checkedAt, stale, activity } = inventory;
  get("credential-count").textContent = credentials.length;
  get("app-count").textContent = new Set(credentials.flatMap(({ applications }) => applications)).size;
  get("attention-count").textContent = credentials.filter(({ status }) => stale || status !== "Verified").length;
  freshness.textContent = stale
    ? "Inventory unavailable." + (checkedAt ? " Last successful refresh " + formatTime(checkedAt) + "." : "")
    : "Last refreshed " + formatTime(checkedAt) + ".";
  freshness.classList.toggle("warning", stale);
  const entries = activity.map((item) => {
    const entry = document.createElement("li");
    const assignment = item.application ? " → " + item.application : "";
    entry.textContent = actionNames[item.action] + " " + item.binding + assignment + " · " +
      item.status + " · " + formatTime(item.at) + (item.id ? " · Operation " + item.id : "");
    return entry;
  });
  if (entries.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "No changes recorded.";
    entries.push(empty);
  }
  get("activity").replaceChildren(...entries);
  renderBindings();
}

async function load(update = false) {
  refresh.disabled = true;
  try {
    const response = update
      ? await fetch("/api/refresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      : await fetch("/api/inventory");
    if (!response.ok) throw new Error("Inventory could not be loaded.");
    inventory = await response.json();
    if (inventory.adminUrl) {
      const admin = get("admin");
      admin.href = inventory.adminUrl;
      if (new URL(inventory.adminUrl).protocol === "https:") admin.firstChild.textContent = "Open administration ";
      admin.hidden = false;
    }
    render();
  } catch (error) {
    if (inventory) {
      inventory.stale = true;
      render();
    } else {
      freshness.textContent = error.message;
    }
    freshness.classList.add("warning");
  } finally {
    refresh.disabled = false;
  }
}

search.addEventListener("input", () => {
  if (inventory) renderBindings();
});
refresh.addEventListener("click", () => load(true));
await load();
