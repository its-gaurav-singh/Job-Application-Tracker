const STORAGE_KEY = "job_applications_v1";
const VALID_STATUSES = new Set(["Applied", "Interview", "Offer", "Rejected"]);

const form = document.getElementById("application-form");
const tbody = document.getElementById("applications-body");
const emptyState = document.getElementById("empty-state");
const searchInput = document.getElementById("search-input");
const statusFilter = document.getElementById("status-filter");
const statsEl = document.getElementById("stats");
const exportBtn = document.getElementById("export-json-btn");
const importInput = document.getElementById("import-json-input");

let applications = loadApplications();

document.getElementById("applied-date").valueAsDate = new Date();

function loadApplications() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(parsed) ? parsed.map(normalizeApplication).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function saveApplications() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(applications));
}

function sanitizeLink(rawLink) {
  if (!rawLink) return "";
  try {
    const url = new URL(String(rawLink).trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function normalizeApplication(item) {
  if (!item || typeof item !== "object") return null;

  const company = String(item.company || "").trim();
  const role = String(item.role || "").trim();
  if (!company || !role) return null;

  const rawDate = String(item.date || "").trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);

  const status = VALID_STATUSES.has(item.status) ? item.status : "Applied";
  const id = typeof item.id === "string" && item.id.trim() ? item.id.trim() : crypto.randomUUID();

  return {
    id,
    company,
    role,
    date,
    status,
    link: sanitizeLink(item.link),
    notes: String(item.notes || "").trim(),
  };
}

function exportApplicationsAsJson() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    count: applications.length,
    applications,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 10);

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `job-applications-${stamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  URL.revokeObjectURL(url);
}

function extractImportedApplications(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === "object" && Array.isArray(parsed.applications)) {
    return parsed.applications;
  }
  throw new Error("Invalid JSON format: expected an applications array.");
}

async function importApplicationsFromFile(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const rawItems = extractImportedApplications(parsed);

  const normalized = rawItems.map(normalizeApplication).filter(Boolean);
  if (rawItems.length > 0 && normalized.length === 0) {
    throw new Error("No valid application records found in the file.");
  }

  // Merge by ID so re-importing updates matching records without wiping others.
  const mergedById = new Map(applications.map((app) => [app.id, app]));
  let added = 0;
  let updated = 0;

  for (const item of normalized) {
    if (mergedById.has(item.id)) {
      updated += 1;
    } else {
      added += 1;
    }
    mergedById.set(item.id, item);
  }

  applications = Array.from(mergedById.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  saveApplications();
  render();
  alert(`Imported ${normalized.length} applications (${added} new, ${updated} updated).`);
}

function renderStats() {
  const counts = { Total: applications.length, Applied: 0, Interview: 0, Offer: 0 };
  for (const app of applications) {
    if (counts[app.status] !== undefined) counts[app.status] += 1;
  }

  statsEl.innerHTML = Object.entries(counts)
    .map(([label, count]) => `<span class="stat-pill">${label}: <strong>${count}</strong></span>`)
    .join("");
}

function render() {
  const query = searchInput.value.trim().toLowerCase();
  const status = statusFilter.value;

  const filtered = applications.filter((app) => {
    const matchesStatus = status === "All" || app.status === status;
    const matchesQuery =
      !query ||
      app.company.toLowerCase().includes(query) ||
      app.role.toLowerCase().includes(query);
    return matchesStatus && matchesQuery;
  });

  renderStats();
  tbody.innerHTML = "";
  emptyState.style.display = filtered.length ? "none" : "block";

  for (const app of filtered) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${app.link ? `<a href="${escapeAttr(app.link)}" target="_blank" rel="noopener">${escapeHtml(app.company)}</a>` : escapeHtml(app.company)}</td>
      <td>${escapeHtml(app.role)}</td>
      <td>${escapeHtml(app.date)}</td>
      <td>
        <select class="status-select" data-id="${app.id}">
          ${["Applied", "Interview", "Offer", "Rejected"]
            .map((s) => `<option value="${s}" ${s === app.status ? "selected" : ""}>${s}</option>`)
            .join("")}
        </select>
      </td>
      <td>${escapeHtml(app.notes || "-")}</td>
      <td><button class="btn-delete" data-id="${app.id}">Delete</button></td>
    `;
    tbody.appendChild(tr);
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}

form.addEventListener("submit", (e) => {
  e.preventDefault();

  const newApp = normalizeApplication({
    id: crypto.randomUUID(),
    company: document.getElementById("company").value,
    role: document.getElementById("role").value,
    date: document.getElementById("applied-date").value,
    status: document.getElementById("status").value,
    link: document.getElementById("link").value,
    notes: document.getElementById("notes").value,
  });

  if (!newApp) return;

  applications.unshift(newApp);
  saveApplications();
  render();

  form.reset();
  document.getElementById("applied-date").valueAsDate = new Date();
});

tbody.addEventListener("change", (e) => {
  if (!e.target.classList.contains("status-select")) return;
  const id = e.target.dataset.id;
  const item = applications.find((app) => app.id === id);
  if (item && VALID_STATUSES.has(e.target.value)) {
    item.status = e.target.value;
    saveApplications();
    renderStats();
  }
});

tbody.addEventListener("click", (e) => {
  if (!e.target.classList.contains("btn-delete")) return;
  const id = e.target.dataset.id;
  applications = applications.filter((app) => app.id !== id);
  saveApplications();
  render();
});

exportBtn?.addEventListener("click", exportApplicationsAsJson);

importInput?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  try {
    await importApplicationsFromFile(file);
  } catch (err) {
    alert(err instanceof Error ? err.message : "Failed to import JSON file.");
  } finally {
    importInput.value = "";
  }
});

searchInput.addEventListener("input", render);
statusFilter.addEventListener("change", render);

render();
