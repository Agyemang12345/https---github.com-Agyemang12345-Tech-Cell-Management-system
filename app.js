const modal = document.querySelector("#jobModal");
const form = document.querySelector("#jobForm");
const equipmentModal = document.querySelector("#equipmentModal");
const equipmentForm = document.querySelector("#equipmentForm");
const signoutForm = document.querySelector("#signoutForm");
const signoutJob = document.querySelector("#signoutJob");
const assistantToggle = document.querySelector("#assistantToggle");
const assistantPanel = document.querySelector("#assistantPanel");
const assistantInput = document.querySelector("#assistantInput");
const assistantForm = document.querySelector("#assistantForm");
const assistantMessages = document.querySelector("#assistantMessages");
const jobList = document.querySelector("#jobList");
const stats = document.querySelector("#stats");
const search = document.querySelector("#search");
const statusFilter = document.querySelector("#statusFilter");
const jobCardNumber = document.querySelector("#jobCardNumber");
const openModalButton = document.querySelector("#openModal");
const pageTitle = document.querySelector(".topbar h1");
const viewFilters = document.querySelector("#viewFilters");
const viewStats = document.querySelector("#stats");
const viewTable = document.querySelector("#viewTable");
const signoutPage = document.querySelector("#signoutPage");
const dashboardPage = document.querySelector("#dashboardPage");
const appNotice = document.querySelector("#appNotice");

let jobs = [];
let equipment = [];
let currentView = "dashboard";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function statusClass(status) {
  return `status-${status.toLowerCase().replaceAll(" ", "-")}`;
}

function conditionClass(condition) {
  return `condition-${condition.toLowerCase().replaceAll(" ", "-")}`;
}

function priorityClass(priority) {
  const normalized = ["Normal", "High", "Urgent"].includes(priority) ? priority : "Normal";
  return `priority-${normalized.toLowerCase()}`;
}

async function apiRequest(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers
      }
    });
  } catch (error) {
    throw new Error(`Could not connect to the local record server: ${error.message}`);
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The local record server returned an invalid response.");
  }
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

function readLegacyArray(key) {
  const savedValue = localStorage.getItem(key);
  if (savedValue === null) return [];
  let parsed;
  try {
    parsed = JSON.parse(savedValue);
  } catch {
    throw new Error(`Saved browser data for ${key} is unreadable. It has not been removed.`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`Saved browser data for ${key} is not a record list. It has not been removed.`);
  }
  return parsed;
}

function showAppNotice(message, type = "") {
  appNotice.textContent = message;
  appNotice.className = `app-notice${type ? ` ${type}` : ""}`;
  appNotice.hidden = !message;
}

async function initializeApp() {
  try {
    let data = await apiRequest("/api/data");
    const hasLegacyData = localStorage.getItem("technicalCellJobs") !== null ||
      localStorage.getItem("technicalCellEquipment") !== null;

    if (hasLegacyData) {
      const migration = await apiRequest("/api/migrate", {
        method: "POST",
        body: JSON.stringify({
          jobs: readLegacyArray("technicalCellJobs"),
          equipment: readLegacyArray("technicalCellEquipment")
        })
      });

      const conflicted = migration.jobsConflicted + migration.equipmentConflicted;
      if (conflicted) {
        showAppNotice(
          `${conflicted} browser record(s) conflict with SQLite records. They were not overwritten, and the original browser data has been retained.`,
          "warning"
        );
      } else {
        localStorage.removeItem("technicalCellJobs");
        localStorage.removeItem("technicalCellEquipment");
        const totalImported = migration.jobsImported + migration.equipmentImported;
        const totalSkipped = migration.jobsSkipped + migration.equipmentSkipped;
        showAppNotice(totalImported
          ? `Imported ${migration.jobsImported} job card(s) and ${migration.equipmentImported} equipment record(s) into SQLite.`
          : totalSkipped
            ? "Browser records were already in SQLite; duplicate copies were not added."
            : "No browser records were found to import.");
      }
      data = await apiRequest("/api/data");
    }

    jobs = data.jobs;
    equipment = data.equipment;
    render();
  } catch (error) {
    console.error("Could not initialize the application:", error);
    showAppNotice(error.message, "error");
    dashboardPage.hidden = true;
    viewFilters.hidden = true;
    viewStats.hidden = true;
    viewTable.hidden = true;
    signoutPage.hidden = true;
    openModalButton.disabled = true;
  }
}

function getNextJobCardNumber() {
  const year = new Date().getFullYear();
  const prefix = `JC-${year}-`;
  const latestNumber = jobs.reduce((latest, job) => {
    if (!job.id.startsWith(prefix)) return latest;
    const number = Number(job.id.slice(prefix.length));
    return Number.isInteger(number) ? Math.max(latest, number) : latest;
  }, 0);
  return `${prefix}${String(latestNumber + 1).padStart(3, "0")}`;
}

function renderJobStats() {
  stats.innerHTML = [
    ["Open", jobs.filter(job => job.status === "Open").length],
    ["In Progress", jobs.filter(job => job.status === "In Progress").length],
    ["Completed", jobs.filter(job => job.status === "Completed").length],
    ["Collected", jobs.filter(job => job.status === "Collected").length]
  ].map(([label, count]) => `<div class="stat"><strong>${count}</strong><span>${label}</span></div>`).join("");
}

function renderJobs() {
  const query = search.value.trim().toLowerCase();
  const filter = statusFilter.value;
  const visible = jobs.filter(job => {
    const matchesText = [job.id, job.complainant, job.equipment, job.equipmentType, job.complaint, job.serialNumber, job.priority]
      .join(" ").toLowerCase().includes(query);
    return matchesText && (!filter || job.status === filter);
  });

  renderJobStats();
  document.querySelector(".table-heading").innerHTML =
    "<span>Job Card</span><span>Equipment</span><span>Complainant</span><span>Received</span><span>Status</span>";
  document.querySelector(".table-heading").style.gridTemplateColumns = "1.1fr 1.5fr 1.1fr .9fr .8fr";

  if (!visible.length) {
    jobList.innerHTML = '<div class="empty">No job cards match your search.</div>';
    return;
  }

  jobList.innerHTML = visible.map(job => `
    <div class="job-row">
      <div><div class="job-id">${escapeHtml(job.id)}</div><small>${escapeHtml(job.equipmentType)}</small><br><span class="priority-badge ${priorityClass(job.priority)}">${escapeHtml(job.priority || "Normal")} priority</span></div>
      <div><strong>${escapeHtml(job.equipment)}</strong><br><small>${escapeHtml(job.serialNumber || "No serial number")}</small></div>
      <div>${escapeHtml(job.complainant)}<br><small>${escapeHtml(job.serviceNumber || "No service number")}</small></div>
      <div>${escapeHtml(job.received)}</div>
      <select class="status ${statusClass(job.status)}" data-id="${escapeHtml(job.id)}" aria-label="Status for ${escapeHtml(job.id)}">
        ${["Open", "In Progress", "Completed", ...(job.status === "Collected" ? ["Collected"] : [])].map(status =>
          `<option${status === job.status ? " selected" : ""}>${status}</option>`
        ).join("")}
      </select>
    </div>
  `).join("");
}

function renderDashboard() {
  const openCount = jobs.filter(job => job.status === "Open").length;
  const repairCount = jobs.filter(job => job.status === "In Progress").length;
  const collectionCount = jobs.filter(job => job.status === "Completed").length;
  const needsAttention = equipment.filter(item => ["Fair", "Needs Repair", "Not Operational"].includes(item.condition));

  document.querySelector("#dashboardDate").textContent = new Date().toLocaleDateString(undefined, {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
  document.querySelector("#dashboardStats").innerHTML = [
    { label: "Open requests", value: openCount, note: "Waiting to be assigned", tint: "#fff2d9" },
    { label: "In repair", value: repairCount, note: "Currently being worked on", tint: "#dceef8" },
    { label: "Ready for collection", value: collectionCount, note: "Repair completed", tint: "#dcefe3" },
    { label: "Assets needing attention", value: needsAttention.length, note: "Fair or needs repair", tint: "#f8dddd" }
  ].map(item => `
    <article class="dashboard-stat" style="--stat-tint:${item.tint}">
      <span>${item.label}</span><strong>${item.value}</strong><small>${item.note}</small>
    </article>
  `).join("");

  const recentJobs = jobs.slice(0, 5);
  document.querySelector("#recentJobs").innerHTML = recentJobs.length
    ? recentJobs.map(job => `
      <div class="dashboard-row">
        <div class="dashboard-row-main">
          <strong>${escapeHtml(job.id)} · ${escapeHtml(job.equipment)}</strong>
          <small>${escapeHtml(job.complainant)} · ${escapeHtml(job.received)}</small>
        </div>
        <div class="dashboard-row-meta">
          <span class="priority-badge ${priorityClass(job.priority)}">${escapeHtml(job.priority || "Normal")}</span>
          <span class="pill ${statusClass(job.status)}">${escapeHtml(job.status)}</span>
        </div>
      </div>
    `).join("")
    : '<div class="dashboard-empty">No job cards have been created yet.</div>';

  document.querySelector("#attentionEquipment").innerHTML = needsAttention.length
    ? needsAttention.slice(0, 5).map(item => `
      <div class="dashboard-row">
        <div class="dashboard-row-main">
          <strong>${escapeHtml(item.name)}</strong>
          <small>${escapeHtml(item.assetTag)} · ${escapeHtml(item.location)}</small>
        </div>
        <span class="pill ${conditionClass(item.condition)}">${escapeHtml(item.condition)}</span>
      </div>
    `).join("")
    : '<div class="dashboard-empty">All recorded equipment is in good condition.</div>';
}

function renderEquipment() {
  const query = search.value.trim().toLowerCase();
  const condition = statusFilter.value;
  const visible = equipment.filter(item => {
    const matchesText = [item.assetTag, item.type, item.name, item.serialNumber, item.location]
      .join(" ").toLowerCase().includes(query);
    return matchesText && (!condition || item.condition === condition);
  });

  stats.innerHTML = [
    ["Total Assets", equipment.length],
    ["Good", equipment.filter(item => item.condition === "Good").length],
    ["Needs Attention", equipment.filter(item => ["Fair", "Needs Repair", "Not Operational"].includes(item.condition)).length],
    ["Locations", new Set(equipment.map(item => item.location)).size]
  ].map(([label, count]) => `<div class="stat"><strong>${count}</strong><span>${label}</span></div>`).join("");

  document.querySelector(".table-heading").innerHTML =
    "<span>Asset Tag</span><span>Type</span><span>Equipment</span><span>Serial Number</span><span>Location</span><span>Condition</span>";
  document.querySelector(".table-heading").style.gridTemplateColumns = ".8fr 1fr 1.3fr 1fr 1fr .9fr";

  if (!visible.length) {
    jobList.innerHTML = '<div class="empty">No equipment matches your search.</div>';
    return;
  }

  jobList.innerHTML = visible.map(item => `
    <div class="equipment-row">
      <div><strong class="job-id">${escapeHtml(item.assetTag)}</strong></div>
      <div>${escapeHtml(item.type)}</div>
      <div><strong>${escapeHtml(item.name)}</strong></div>
      <div>${escapeHtml(item.serialNumber || "No serial number")}</div>
      <div>${escapeHtml(item.location)}</div>
      <div><span class="pill ${conditionClass(item.condition)}">${escapeHtml(item.condition)}</span></div>
    </div>
  `).join("");
}

function renderRecords() {
  const query = search.value.trim().toLowerCase();
  const filter = statusFilter.value;
  const visible = jobs.filter(job =>
    [job.id, job.complainant, job.serviceNumber, job.equipment, job.serialNumber, job.complaint]
      .join(" ").toLowerCase().includes(query) &&
    (!filter || job.status === filter)
  );

  renderJobStats();
  document.querySelector(".table-heading").innerHTML =
    "<span>Job Card</span><span>Complainant</span><span>Complaint</span><span>Received</span><span>Status</span>";
  document.querySelector(".table-heading").style.gridTemplateColumns = "1fr 1fr 1.4fr 1fr 1fr";

  if (!visible.length) {
    jobList.innerHTML = '<div class="empty">No maintenance records found.</div>';
    return;
  }

  jobList.innerHTML = visible.map(job => `
    <div class="record-row">
      <div><strong class="job-id">${escapeHtml(job.id)}</strong><br><small>${escapeHtml(job.equipment)}</small></div>
      <div>${escapeHtml(job.complainant)}<br><small>${escapeHtml(job.serviceNumber || "")}</small></div>
      <div>${escapeHtml(job.complaint)}</div>
      <div>${escapeHtml(job.received)}</div>
      <div><span class="pill ${statusClass(job.status)}">${escapeHtml(job.status)}</span><br><button type="button" class="record-print" data-print="${escapeHtml(job.id)}">Print card</button></div>
    </div>
  `).join("");
}

function renderSignOut() {
  const selectedId = signoutJob.value;
  const availableJobs = jobs.filter(job => !job.signOutDateTime && job.status !== "Collected");
  signoutJob.innerHTML = '<option value="">Select a job card</option>' + availableJobs.map(job =>
    `<option value="${escapeHtml(job.id)}">${escapeHtml(job.id)} - ${escapeHtml(job.equipment)}</option>`
  ).join("");
  if (availableJobs.some(job => job.id === selectedId)) signoutJob.value = selectedId;
  document.querySelector("#signOutDateTime").value = getLocalDateTime();
  updateSignOutSummary();
}

function updateSignOutSummary() {
  const job = jobs.find(item => item.id === signoutJob.value);
  const summary = document.querySelector("#signoutJobSummary");
  if (!job) {
    summary.textContent = jobs.some(item => !item.signOutDateTime && item.status !== "Collected")
      ? "Choose a job card to view its equipment and complaint."
      : "There are no job cards waiting to be signed out.";
    return;
  }
  summary.textContent = `${job.equipmentType} - ${job.equipment} | Serial: ${job.serialNumber || "Not recorded"} | Complaint: ${job.complaint}`;
}

function getLocalDateTime() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function render() {
  const isSignOut = currentView === "signout";
  const isDashboard = currentView === "dashboard";
  viewFilters.hidden = isSignOut || isDashboard;
  viewStats.hidden = isSignOut || isDashboard;
  viewTable.hidden = isSignOut || isDashboard;
  signoutPage.hidden = !isSignOut;
  dashboardPage.hidden = !isDashboard;

  if (isDashboard) renderDashboard();
  else if (currentView === "equipment") renderEquipment();
  else if (currentView === "records") renderRecords();
  else if (isSignOut) renderSignOut();
  else renderJobs();
}

function setView(view) {
  currentView = view;
  search.value = "";
  openModalButton.hidden = view === "signout";
  document.querySelector("#signoutMessage").textContent = "";
  statusFilter.innerHTML = '<option value="">All statuses</option>';
  document.querySelectorAll("nav a").forEach(link =>
    link.classList.toggle("active", link.dataset.view === view)
  );

  if (view === "equipment") {
    pageTitle.textContent = "Equipment";
    openModalButton.textContent = "+ Add Equipment";
    search.placeholder = "Search asset, equipment or location";
    statusFilter.innerHTML = '<option value="">All conditions</option><option>Good</option><option>Fair</option><option>Needs Repair</option><option>Not Operational</option>';
  } else if (view === "records") {
    pageTitle.textContent = "Maintenance Records";
    openModalButton.textContent = "Export Records";
    search.placeholder = "Search complainant, equipment or record";
    statusFilter.innerHTML = '<option value="">All statuses</option><option>Open</option><option>In Progress</option><option>Completed</option><option>Collected</option>';
  } else if (view === "signout") {
    pageTitle.textContent = "Equipment Sign Out";
    openModalButton.hidden = true;
    search.placeholder = "Search job cards";
  } else if (view === "dashboard") {
    pageTitle.textContent = "Dashboard";
    openModalButton.textContent = "+ New Job Card";
    search.placeholder = "Search job card, equipment or complainant";
  } else {
    pageTitle.textContent = "Job Cards";
    openModalButton.textContent = "+ New Job Card";
    openModalButton.hidden = false;
    search.placeholder = "Search job card, equipment or complainant";
    statusFilter.innerHTML = '<option value="">All statuses</option><option>Open</option><option>In Progress</option><option>Completed</option><option>Collected</option>';
  }
  render();
}

function addAssistantMessage(message, sender) {
  const bubble = document.createElement("div");
  bubble.className = `assistant-message ${sender === "user" ? "assistant-user" : "assistant-reply"}`;
  bubble.textContent = message;
  assistantMessages.appendChild(bubble);
  assistantMessages.scrollTop = assistantMessages.scrollHeight;
}

function answerAssistantQuestion(question) {
  const text = question.toLowerCase();
  const wantsNewItem = /\b(new|create|add|register)\b/.test(text);

  if (/\b(status|update|change|track)\b/.test(text) && /\b(job|repair|card)\b/.test(text)) {
    setView("jobs");
    addAssistantMessage("Job Cards shows each repair's status. Use the status menu on a job card to update it. To complete the customer handover, use Sign Out.", "assistant");
    return;
  }

  if (/\b(job card|job cards|repair request)\b/.test(text)) {
    setView("jobs");
    if (wantsNewItem) {
      openModalButton.click();
      addAssistantMessage("I opened a new job card. Complete the complainant and equipment details, choose a priority, then create the card.", "assistant");
    } else {
      addAssistantMessage("Job Cards lists repair requests. Use the search and status filter there, or choose New Job Card to record a request.", "assistant");
    }
    return;
  }

  if (/\b(equipment|asset|inventory)\b/.test(text)) {
    setView("equipment");
    if (wantsNewItem) {
      openModalButton.click();
      addAssistantMessage("I opened the equipment form. Enter the asset tag, equipment details, location, and condition.", "assistant");
    } else {
      addAssistantMessage("Equipment opens the asset inventory. Search by asset tag, model, serial number, or location; use Add Equipment to register an asset.", "assistant");
    }
    return;
  }

  if (/\b(sign.?out|handover|hand.?over|collect|collection)\b/.test(text)) {
    setView("signout");
    addAssistantMessage("Sign Out is where a technician records the repair, signs the job card, and records who received the equipment.", "assistant");
    return;
  }

  if (/\b(record|records|report|export|csv)\b/.test(text)) {
    setView("records");
    addAssistantMessage("Maintenance Records lists repair history. Use Export Records in the top-right to download a CSV.", "assistant");
    return;
  }

  if (/\b(dashboard|home|overview)\b/.test(text)) {
    setView("dashboard");
    addAssistantMessage("The Dashboard gives you a summary of open repairs, work in progress, jobs ready for collection, and equipment needing attention.", "assistant");
    return;
  }

  addAssistantMessage("I can help you get around the app. Ask about Job Cards, Equipment, Records, Sign Out, or the Dashboard. You can also say “create a job card” or “add equipment.”", "assistant");
}

function exportRecords() {
  const columns = ["Job Card", "Received", "Complainant", "Rank", "Service Number", "Unit", "Contact Phone", "Equipment Type", "Equipment", "Serial Number", "Priority", "DVD/CD-ROM", "Memory Type", "Memory Size", "HDD Type", "HDD Size", "Cartridge Present", "Cartridge Type", "Complaint", "Diagnosis", "Action Taken", "Assigned Technicians", "Signed Out By", "Sign Out Date/Time", "Receiver Name", "Receiver Rank", "Receiver Service Number", "Receiver Unit", "Receiver Contact Phone", "Collection Remarks", "Status"];
  const rows = jobs.map(job => [job.id, job.received, job.complainant, job.rank, job.serviceNumber, job.unit, job.contactPhone, job.equipmentType, job.equipment, job.serialNumber, job.priority || "Normal", job.dvdCdRom, job.memoryType, job.memorySize, job.hddType, job.hddSize, job.cartridgePresent, job.cartridgeType, job.complaint, job.diagnosis, job.actionTaken, job.assignedTechnicians, job.signedOutBy, job.signOutDateTime, job.receiverName, job.receiverRank, job.receiverServiceNumber, job.receiverUnit, job.receiverContactPhone, job.collectionRemarks, job.status]);
  const csv = [columns, ...rows].map(row =>
    row.map(value => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")
  ).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "maintenance-records.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function printJobCard(job) {
  const printWindow = window.open("", "_blank", "width=900,height=700");
  if (!printWindow) return;
  const sections = [
    ["Job card number", job.id],
    ["Date", job.received],
    ["Complainant", job.complainant],
    ["Service number", job.serviceNumber],
    ["Rank", job.rank],
    ["Unit", job.unit],
    ["Contact phone", job.contactPhone],
    ["Equipment type", job.equipmentType],
    ["Brand / Model", job.equipment],
    ["Serial number", job.serialNumber],
    ["Priority", job.priority || "Normal"],
    ["DVD / CD-ROM", job.dvdCdRom],
    ["Memory type", job.memoryType],
    ["Memory size", job.memorySize],
    ["HDD type", job.hddType],
    ["HDD size", job.hddSize],
    ["Cartridge present", job.cartridgePresent],
    ["Cartridge type", job.cartridgeType],
    ["Assigned technicians", job.assignedTechnicians]
  ];
  const rows = sections.map(([label, value]) =>
    `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value || "-")}</td></tr>`
  ).join("");

  printWindow.document.write(`<!doctype html><html><head><title>${escapeHtml(job.id)}</title>
    <style>body{font-family:Arial,sans-serif;color:#111;padding:24px}h1{font-size:20px;text-align:center;text-transform:uppercase}table{width:100%;border-collapse:collapse;margin-bottom:16px}th,td{border:1px solid #777;padding:7px;text-align:left}th{width:28%;background:#eee}.section{border:1px solid #777;padding:10px;margin:12px 0}.section h2{font-size:14px;margin:0 0 8px;text-transform:uppercase}@media print{button{display:none}}</style>
    </head><body><h1>GHQ DIT Technical Department - Computer Maintenance / Repair Form</h1><table>${rows}</table>
    <div class="section"><h2>Complaint</h2>${escapeHtml(job.complaint || "-")}</div>
    <div class="section"><h2>Diagnosis</h2>${escapeHtml(job.diagnosis || "-")}</div>
    <div class="section"><h2>Action taken</h2>${escapeHtml(job.actionTaken || "-")}</div>
    <table><tr><th>Assigned technicians</th><td>${escapeHtml(job.assignedTechnicians || "-")}</td></tr><tr><th>Signed out by</th><td>${escapeHtml(job.signedOutBy || "-")}</td></tr><tr><th>Date and time</th><td>${escapeHtml(job.signOutDateTime || "-")}</td></tr><tr><th>Receiver</th><td>${escapeHtml([job.receiverRank, job.receiverName, job.receiverServiceNumber, job.receiverUnit].filter(Boolean).join(" / ") || "-")}</td></tr><tr><th>Receiver phone</th><td>${escapeHtml(job.receiverContactPhone || "-")}</td></tr><tr><th>Collection remarks</th><td>${escapeHtml(job.collectionRemarks || "-")}</td></tr></table>
    <button onclick="window.print()">Print Job Card</button></body></html>`);
  printWindow.document.close();
}

openModalButton.addEventListener("click", () => {
  if (currentView === "equipment") equipmentModal.showModal();
  else if (currentView === "records") exportRecords();
  else {
    jobCardNumber.value = getNextJobCardNumber();
    const receivedDate = document.querySelector('[name="receivedDate"]');
    receivedDate.value = new Date().toISOString().slice(0, 10);
    modal.showModal();
  }
});

document.querySelector("#closeModal").addEventListener("click", () => modal.close());
document.querySelector("#cancelModal").addEventListener("click", () => modal.close());
document.querySelector("#closeEquipmentModal").addEventListener("click", () => equipmentModal.close());
document.querySelector("#cancelEquipmentModal").addEventListener("click", () => equipmentModal.close());
search.addEventListener("input", render);
statusFilter.addEventListener("change", render);

document.querySelectorAll("nav a").forEach(link =>
  link.addEventListener("click", event => {
    event.preventDefault();
    setView(link.dataset.view);
  })
);

assistantToggle.addEventListener("click", () => {
  const isOpening = assistantPanel.hidden;
  assistantPanel.hidden = !isOpening;
  assistantToggle.setAttribute("aria-expanded", String(isOpening));
  if (isOpening) assistantInput.focus();
});

document.querySelector("#assistantClose").addEventListener("click", () => {
  assistantPanel.hidden = true;
  assistantToggle.setAttribute("aria-expanded", "false");
  assistantToggle.focus();
});

assistantForm.addEventListener("submit", event => {
  event.preventDefault();
  const question = assistantInput.value.trim();
  if (!question) return;
  addAssistantMessage(question, "user");
  assistantInput.value = "";
  answerAssistantQuestion(question);
  assistantInput.focus();
});

assistantMessages.addEventListener("click", event => {
  const prompt = event.target.closest("[data-assistant-prompt]");
  if (!prompt) return;
  assistantInput.value = prompt.dataset.assistantPrompt;
  assistantForm.requestSubmit();
});

document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || assistantPanel.hidden || modal.open || equipmentModal.open) return;
  assistantPanel.hidden = true;
  assistantToggle.setAttribute("aria-expanded", "false");
  assistantToggle.focus();
});

dashboardPage.addEventListener("click", event => {
  const button = event.target.closest("[data-dashboard-view]");
  if (button) setView(button.dataset.dashboardView);
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  const data = new FormData(form);
  const now = new Date();
  const receivedDate = data.get("receivedDate");
  let received = now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  if (receivedDate) {
    const parts = receivedDate.split("-").map(Number);
    received = new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  }
  const job = {
    complainant: data.get("complainant"),
    serviceNumber: data.get("serviceNumber"),
    rank: data.get("rank"),
    unit: data.get("unit"),
    contactPhone: data.get("contactPhone"),
    equipmentType: data.get("equipmentType"),
    equipment: data.get("equipment"),
    serialNumber: data.get("serialNumber"),
    priority: data.get("priority"),
    dvdCdRom: data.get("dvdCdRom"),
    memoryType: data.get("memoryType"),
    memorySize: data.get("memorySize"),
    hddType: data.get("hddType"),
    hddSize: data.get("hddSize"),
    cartridgePresent: data.get("cartridgePresent"),
    cartridgeType: data.get("cartridgeType"),
    complaint: data.get("complaint"),
    status: data.get("status"),
    received
  };
  try {
    const savedJob = await apiRequest("/api/jobs", {
      method: "POST",
      body: JSON.stringify(job)
    });
    jobs.unshift(savedJob);
    showAppNotice("");
    form.reset();
    modal.close();
    render();
  } catch (error) {
    showAppNotice(error.message, "error");
  }
});

equipmentForm.addEventListener("submit", async event => {
  event.preventDefault();
  const data = new FormData(equipmentForm);
  const item = {
    assetTag: data.get("assetTag"),
    type: data.get("type"),
    name: data.get("name"),
    serialNumber: data.get("serialNumber"),
    location: data.get("location"),
    condition: data.get("condition")
  };
  try {
    const savedItem = await apiRequest("/api/equipment", {
      method: "POST",
      body: JSON.stringify(item)
    });
    equipment.unshift(savedItem);
    showAppNotice("");
    equipmentForm.reset();
    equipmentModal.close();
    render();
  } catch (error) {
    showAppNotice(error.message, "error");
  }
});

signoutJob.addEventListener("change", updateSignOutSummary);

signoutForm.addEventListener("submit", async event => {
  event.preventDefault();
  const data = new FormData(signoutForm);
  const jobId = data.get("jobId");
  const job = jobs.find(item => item.id === jobId);
  if (!job || job.signOutDateTime || job.status === "Collected") {
    document.querySelector("#signoutMessage").textContent = "This job card is no longer available for sign out.";
    renderSignOut();
    return;
  }

  const details = Object.fromEntries(data.entries());
  delete details.jobId;
  try {
    const updatedJob = await apiRequest(`/api/jobs/${encodeURIComponent(jobId)}/signout`, {
      method: "POST",
      body: JSON.stringify(details)
    });
    const jobIndex = jobs.findIndex(item => item.id === jobId);
    jobs[jobIndex] = updatedJob;
    showAppNotice("");
    signoutForm.reset();
    document.querySelector("#signoutMessage").textContent = `Job card ${updatedJob.id} has been signed out and recorded.`;
    render();
  } catch (error) {
    showAppNotice(error.message, "error");
  }
});

jobList.addEventListener("change", async event => {
  if (!event.target.matches("select.status")) return;
  const job = jobs.find(item => item.id === event.target.dataset.id);
  if (!job) return;
  try {
    const updatedJob = await apiRequest(`/api/jobs/${encodeURIComponent(job.id)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: event.target.value })
    });
    Object.assign(job, updatedJob);
    showAppNotice("");
    render();
  } catch (error) {
    showAppNotice(error.message, "error");
    render();
  }
});

jobList.addEventListener("click", event => {
  const button = event.target.closest("[data-print]");
  if (!button) return;
  const job = jobs.find(item => item.id === button.dataset.print);
  if (job) printJobCard(job);
});

initializeApp();
