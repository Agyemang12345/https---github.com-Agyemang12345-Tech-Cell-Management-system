const modal = document.querySelector("#jobModal");
const form = document.querySelector("#jobForm");
const equipmentModal = document.querySelector("#equipmentModal");
const equipmentForm = document.querySelector("#equipmentForm");
const jobList = document.querySelector("#jobList");
const stats = document.querySelector("#stats");
const search = document.querySelector("#search");
const statusFilter = document.querySelector("#statusFilter");
const jobCardNumber = document.querySelector("#jobCardNumber");
const openModalButton = document.querySelector("#openModal");
const pageTitle = document.querySelector(".topbar h1");

const seedJobs = [
  { id: "JC-2026-001", complainant: "Cpl. Mensah", serviceNumber: "A/1234", equipmentType: "Desktop Computer", equipment: "Dell OptiPlex 7020", serialNumber: "DL-88291", complaint: "Computer does not start", status: "In Progress", received: "26 Nov 2026" },
  { id: "JC-2026-002", complainant: "Sgt. Owusu", serviceNumber: "A/1180", equipmentType: "Printer", equipment: "HP LaserJet P1102", serialNumber: "VNC-4402", complaint: "Paper jam and faded print", status: "Open", received: "26 Nov 2026" },
  { id: "JC-2026-003", complainant: "WOI. Addo", serviceNumber: "A/1072", equipmentType: "Laptop Computer", equipment: "Lenovo ThinkPad T480", serialNumber: "PF-77X1", complaint: "Battery drains quickly", status: "Completed", received: "25 Nov 2026" }
];

const seedEquipment = [
  { id: "EQ-001", assetTag: "TC-001", type: "Desktop Computer", name: "Dell OptiPlex 7020", serialNumber: "DL-88291", location: "Operations Office", condition: "Needs Repair" },
  { id: "EQ-002", assetTag: "TC-002", type: "Printer", name: "HP LaserJet P1102", serialNumber: "VNC-4402", location: "Administration", condition: "Fair" },
  { id: "EQ-003", assetTag: "TC-003", type: "Laptop Computer", name: "Lenovo ThinkPad T480", serialNumber: "PF-77X1", location: "Signalling Section", condition: "Good" }
];

let jobs = JSON.parse(localStorage.getItem("technicalCellJobs")) || seedJobs;
let equipment = JSON.parse(localStorage.getItem("technicalCellEquipment")) || seedEquipment;
let currentView = "jobs";

function save() {
  localStorage.setItem("technicalCellJobs", JSON.stringify(jobs));
  localStorage.setItem("technicalCellEquipment", JSON.stringify(equipment));
}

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
    const matchesText = [job.id, job.complainant, job.equipment, job.equipmentType, job.complaint, job.serialNumber]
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
      <div><div class="job-id">${escapeHtml(job.id)}</div><small>${escapeHtml(job.equipmentType)}</small></div>
      <div><strong>${escapeHtml(job.equipment)}</strong><br><small>${escapeHtml(job.serialNumber || "No serial number")}</small></div>
      <div>${escapeHtml(job.complainant)}<br><small>${escapeHtml(job.serviceNumber || "No service number")}</small></div>
      <div>${escapeHtml(job.received)}</div>
      <select class="status ${statusClass(job.status)}" data-id="${escapeHtml(job.id)}" aria-label="Status for ${escapeHtml(job.id)}">
        ${["Open", "In Progress", "Completed", "Collected"].map(status =>
          `<option${status === job.status ? " selected" : ""}>${status}</option>`
        ).join("")}
      </select>
    </div>
  `).join("");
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
      <div><span class="pill ${statusClass(job.status)}">${escapeHtml(job.status)}</span></div>
    </div>
  `).join("");
}

function render() {
  if (currentView === "equipment") renderEquipment();
  else if (currentView === "records") renderRecords();
  else renderJobs();
}

function setView(view) {
  currentView = view;
  search.value = "";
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
  } else {
    pageTitle.textContent = "Job Cards";
    openModalButton.textContent = "+ New Job Card";
    search.placeholder = "Search job card, equipment or complainant";
    statusFilter.innerHTML = '<option value="">All statuses</option><option>Open</option><option>In Progress</option><option>Completed</option><option>Collected</option>';
  }
  render();
}

function exportRecords() {
  const columns = ["Job Card", "Complainant", "Service Number", "Equipment Type", "Equipment", "Serial Number", "Complaint", "Status", "Received"];
  const rows = jobs.map(job => [job.id, job.complainant, job.serviceNumber, job.equipmentType, job.equipment, job.serialNumber, job.complaint, job.status, job.received]);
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

openModalButton.addEventListener("click", () => {
  if (currentView === "equipment") equipmentModal.showModal();
  else if (currentView === "records") exportRecords();
  else {
    jobCardNumber.value = getNextJobCardNumber();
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

form.addEventListener("submit", event => {
  event.preventDefault();
  const data = new FormData(form);
  const now = new Date();
  jobs.unshift({
    id: getNextJobCardNumber(),
    complainant: data.get("complainant"),
    serviceNumber: data.get("serviceNumber"),
    equipmentType: data.get("equipmentType"),
    equipment: data.get("equipment"),
    serialNumber: data.get("serialNumber"),
    complaint: data.get("complaint"),
    status: data.get("status"),
    received: now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
  });
  save();
  form.reset();
  modal.close();
  render();
});

equipmentForm.addEventListener("submit", event => {
  event.preventDefault();
  const data = new FormData(equipmentForm);
  const nextNumber = equipment.length + 1;
  equipment.unshift({
    id: `EQ-${String(nextNumber).padStart(3, "0")}`,
    assetTag: data.get("assetTag"),
    type: data.get("type"),
    name: data.get("name"),
    serialNumber: data.get("serialNumber"),
    location: data.get("location"),
    condition: data.get("condition")
  });
  save();
  equipmentForm.reset();
  equipmentModal.close();
  render();
});

jobList.addEventListener("change", event => {
  if (!event.target.matches("select.status")) return;
  const job = jobs.find(item => item.id === event.target.dataset.id);
  if (!job) return;
  job.status = event.target.value;
  save();
  render();
});

render();
