const http = require("http");
const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const root = __dirname;
const dataDirectory = path.join(root, "data");
const databasePath = path.join(dataDirectory, "technical-cell.sqlite");
const maxRequestSize = 10 * 1024 * 1024;
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".ico": "image/x-icon"
};
const statuses = ["Open", "In Progress", "Completed", "Collected"];
const priorities = ["Normal", "High", "Urgent"];
const conditions = ["Good", "Fair", "Needs Repair", "Not Operational"];

fs.mkdirSync(dataDirectory, { recursive: true });

const database = new DatabaseSync(databasePath);
database.exec(`
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    received TEXT NOT NULL,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS equipment (
    id TEXT PRIMARY KEY,
    asset_tag TEXT NOT NULL UNIQUE,
    condition TEXT NOT NULL,
    data_json TEXT NOT NULL
  );
`);

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > maxRequestSize) {
      throw new HttpError(413, "Request body is too large.");
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
}

function requireObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "Request body must be a JSON object.");
  }
  return value;
}

function text(value, field, { required = false, maxLength = 500 } = {}) {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string" && typeof value !== "number") {
    throw new HttpError(400, `${field} must be text.`);
  }
  const result = String(value).trim();
  if (required && !result) throw new HttpError(400, `${field} is required.`);
  if (result.length > maxLength) throw new HttpError(400, `${field} is too long.`);
  return result;
}

function choice(value, field, allowed, fallback) {
  const result = text(value, field, { maxLength: 40 }) || fallback;
  if (!allowed.includes(result)) {
    throw new HttpError(400, `${field} is not a supported value.`);
  }
  return result;
}

function normalizeJob(value, { requireId = false } = {}) {
  const input = requireObject(value);
  const job = {
    id: requireId ? text(input.id, "Job card number", { required: true, maxLength: 80 }) : "",
    complainant: text(input.complainant, "Complainant", { required: true, maxLength: 150 }),
    serviceNumber: text(input.serviceNumber, "Service number", { maxLength: 80 }),
    rank: text(input.rank, "Rank", { maxLength: 80 }),
    unit: text(input.unit, "Unit", { maxLength: 150 }),
    contactPhone: text(input.contactPhone, "Contact phone", { maxLength: 80 }),
    equipmentType: text(input.equipmentType, "Equipment type", { required: true, maxLength: 100 }),
    equipment: text(input.equipment, "Equipment", { required: true, maxLength: 200 }),
    serialNumber: text(input.serialNumber, "Serial number", { maxLength: 120 }),
    priority: choice(input.priority, "Priority", priorities, "Normal"),
    dvdCdRom: text(input.dvdCdRom, "DVD/CD-ROM", { maxLength: 20 }),
    memoryType: text(input.memoryType, "Memory type", { maxLength: 40 }),
    memorySize: text(input.memorySize, "Memory size", { maxLength: 80 }),
    hddType: text(input.hddType, "HDD type", { maxLength: 40 }),
    hddSize: text(input.hddSize, "HDD size", { maxLength: 80 }),
    cartridgePresent: text(input.cartridgePresent, "Cartridge present", { maxLength: 20 }),
    cartridgeType: text(input.cartridgeType, "Cartridge type", { maxLength: 100 }),
    complaint: text(input.complaint, "Complaint", { required: true, maxLength: 5000 }),
    diagnosis: text(input.diagnosis, "Diagnosis", { maxLength: 5000 }),
    actionTaken: text(input.actionTaken, "Action taken", { maxLength: 5000 }),
    assignedTechnicians: text(input.assignedTechnicians, "Assigned technicians", { maxLength: 300 }),
    signedOutBy: text(input.signedOutBy, "Signed out by", { maxLength: 150 }),
    signOutDateTime: text(input.signOutDateTime, "Sign-out date and time", { maxLength: 80 }),
    receiverServiceNumber: text(input.receiverServiceNumber, "Receiver service number", { maxLength: 80 }),
    receiverRank: text(input.receiverRank, "Receiver rank", { maxLength: 80 }),
    receiverName: text(input.receiverName, "Receiver name", { maxLength: 150 }),
    receiverUnit: text(input.receiverUnit, "Receiver unit", { maxLength: 150 }),
    receiverContactPhone: text(input.receiverContactPhone, "Receiver contact phone", { maxLength: 80 }),
    collectionRemarks: text(input.collectionRemarks, "Collection remarks", { maxLength: 2000 }),
    status: choice(input.status, "Status", statuses, "Open"),
    received: text(input.received, "Received date", { maxLength: 80 }) ||
      new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
  };
  return job;
}

function normalizeEquipment(value, { requireId = false } = {}) {
  const input = requireObject(value);
  return {
    id: requireId ? text(input.id, "Equipment ID", { required: true, maxLength: 80 }) : "",
    assetTag: text(input.assetTag, "Asset tag", { required: true, maxLength: 100 }),
    type: text(input.type, "Equipment type", { required: true, maxLength: 100 }),
    name: text(input.name, "Equipment name", { required: true, maxLength: 200 }),
    serialNumber: text(input.serialNumber, "Serial number", { maxLength: 120 }),
    location: text(input.location, "Location", { required: true, maxLength: 200 }),
    condition: choice(input.condition, "Condition", conditions, "Good")
  };
}

function inTransaction(operation) {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

function insertJob(job) {
  return database.prepare(
    "INSERT INTO jobs (id, status, received, data_json) VALUES (?, ?, ?, ?)"
  ).run(job.id, job.status, job.received, JSON.stringify(job));
}

function insertEquipment(item) {
  return database.prepare(
    "INSERT INTO equipment (id, asset_tag, condition, data_json) VALUES (?, ?, ?, ?)"
  ).run(item.id, item.assetTag, item.condition, JSON.stringify(item));
}

function importJob(job) {
  const existing = database.prepare("SELECT data_json FROM jobs WHERE id = ?").get(job.id);
  if (existing) {
    return existing.data_json === JSON.stringify(job) ? "duplicate" : "conflict";
  }
  insertJob(job);
  return "imported";
}

function importEquipment(item) {
  const existing = database.prepare(
    "SELECT data_json FROM equipment WHERE id = ? OR asset_tag = ?"
  ).get(item.id, item.assetTag);
  if (existing) {
    return existing.data_json === JSON.stringify(item) ? "duplicate" : "conflict";
  }
  insertEquipment(item);
  return "imported";
}

function nextJobCardId() {
  const year = new Date().getFullYear();
  const prefix = `JC-${year}-`;
  const ids = database.prepare("SELECT id FROM jobs").all();
  const latest = ids.reduce((highest, row) => {
    if (!row.id.startsWith(prefix)) return highest;
    const value = Number(row.id.slice(prefix.length));
    return Number.isInteger(value) ? Math.max(highest, value) : highest;
  }, 0);
  return `${prefix}${String(latest + 1).padStart(3, "0")}`;
}

function nextEquipmentId() {
  const ids = database.prepare("SELECT id FROM equipment").all();
  const latest = ids.reduce((highest, row) => {
    const match = /^EQ-(\d+)$/.exec(row.id);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `EQ-${String(latest + 1).padStart(3, "0")}`;
}

function listData() {
  const jobs = database.prepare("SELECT data_json FROM jobs ORDER BY rowid DESC").all()
    .map(row => JSON.parse(row.data_json));
  const equipment = database.prepare("SELECT data_json FROM equipment ORDER BY rowid DESC").all()
    .map(row => JSON.parse(row.data_json));
  return { jobs, equipment };
}

async function handleApi(request, response, pathname) {
  if (pathname === "/api/data" && request.method === "GET") {
    sendJson(response, 200, listData());
    return;
  }

  if (pathname === "/api/migrate" && request.method === "POST") {
    const body = requireObject(await readJson(request));
    if (!Array.isArray(body.jobs) || !Array.isArray(body.equipment) ||
        body.jobs.length > 10000 || body.equipment.length > 10000) {
      throw new HttpError(400, "Migration requires valid jobs and equipment lists.");
    }

    const counts = inTransaction(() => {
      const result = {
        jobsImported: 0,
        equipmentImported: 0,
        jobsSkipped: 0,
        equipmentSkipped: 0,
        jobsConflicted: 0,
        equipmentConflicted: 0
      };
      for (const rawJob of [...body.jobs].reverse()) {
        const job = normalizeJob(rawJob, { requireId: true });
        const outcome = importJob(job);
        if (outcome === "imported") result.jobsImported += 1;
        if (outcome === "duplicate") result.jobsSkipped += 1;
        if (outcome === "conflict") result.jobsConflicted += 1;
      }
      for (const rawItem of [...body.equipment].reverse()) {
        const item = normalizeEquipment(rawItem, { requireId: true });
        const outcome = importEquipment(item);
        if (outcome === "imported") result.equipmentImported += 1;
        if (outcome === "duplicate") result.equipmentSkipped += 1;
        if (outcome === "conflict") result.equipmentConflicted += 1;
      }
      return result;
    });

    sendJson(response, 200, { migrated: true, ...counts });
    return;
  }

  if (pathname === "/api/jobs" && request.method === "POST") {
    const job = normalizeJob(await readJson(request));
    job.id = nextJobCardId();
    insertJob(job);
    sendJson(response, 201, job);
    return;
  }

  if (pathname === "/api/equipment" && request.method === "POST") {
    const item = normalizeEquipment(await readJson(request));
    const duplicate = database.prepare(
      "SELECT 1 FROM equipment WHERE asset_tag = ?"
    ).get(item.assetTag);
    if (duplicate) throw new HttpError(409, "That asset tag is already in use.");
    item.id = nextEquipmentId();
    insertEquipment(item);
    sendJson(response, 201, item);
    return;
  }

  const statusMatch = /^\/api\/jobs\/([^/]+)\/status$/.exec(pathname);
  if (statusMatch && request.method === "PATCH") {
    const id = decodeURIComponent(statusMatch[1]);
    const body = requireObject(await readJson(request));
    const status = choice(body.status, "Status", ["Open", "In Progress", "Completed"], "");
    const row = database.prepare("SELECT data_json FROM jobs WHERE id = ?").get(id);
    if (!row) throw new HttpError(404, "Job card not found.");
    const job = { ...JSON.parse(row.data_json), status };
    database.prepare("UPDATE jobs SET status = ?, data_json = ? WHERE id = ?")
      .run(status, JSON.stringify(job), id);
    sendJson(response, 200, job);
    return;
  }

  const signOutMatch = /^\/api\/jobs\/([^/]+)\/signout$/.exec(pathname);
  if (signOutMatch && request.method === "POST") {
    const id = decodeURIComponent(signOutMatch[1]);
    const body = requireObject(await readJson(request));
    const row = database.prepare("SELECT data_json FROM jobs WHERE id = ?").get(id);
    if (!row) throw new HttpError(404, "Job card not found.");
    const job = JSON.parse(row.data_json);
    if (job.signOutDateTime || job.status === "Collected") {
      throw new HttpError(409, "This job card has already been signed out.");
    }

    Object.assign(job, {
      assignedTechnicians: text(body.assignedTechnicians, "Assigned technicians", { required: true, maxLength: 300 }),
      signedOutBy: text(body.signedOutBy, "Signed out by", { required: true, maxLength: 150 }),
      diagnosis: text(body.diagnosis, "Diagnosis", { required: true, maxLength: 5000 }),
      actionTaken: text(body.actionTaken, "Action taken", { required: true, maxLength: 5000 }),
      signOutDateTime: text(body.signOutDateTime, "Sign-out date and time", { required: true, maxLength: 80 }),
      receiverServiceNumber: text(body.receiverServiceNumber, "Receiver service number", { maxLength: 80 }),
      receiverRank: text(body.receiverRank, "Receiver rank", { maxLength: 80 }),
      receiverName: text(body.receiverName, "Receiver name", { required: true, maxLength: 150 }),
      receiverUnit: text(body.receiverUnit, "Receiver unit", { maxLength: 150 }),
      receiverContactPhone: text(body.receiverContactPhone, "Receiver contact phone", { maxLength: 80 }),
      collectionRemarks: text(body.collectionRemarks, "Collection remarks", { maxLength: 2000 }),
      status: "Collected"
    });
    database.prepare("UPDATE jobs SET status = ?, data_json = ? WHERE id = ?")
      .run(job.status, JSON.stringify(job), id);
    sendJson(response, 200, job);
    return;
  }

  throw new HttpError(404, "API endpoint not found.");
}

async function handleRequest(request, response) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1:3000").pathname);
  } catch {
    sendJson(response, 400, { error: "Invalid request URL." });
    return;
  }

  if (pathname.startsWith("/api/")) {
    try {
      await handleApi(request, response, pathname);
    } catch (error) {
      const statusCode = error instanceof HttpError ? error.statusCode : 500;
      if (statusCode === 500) console.error("API request failed:", error);
      sendJson(response, statusCode, {
        error: statusCode === 500 ? "The server could not complete the request." : error.message
      });
    }
    return;
  }

  if (request.method !== "GET") {
    response.writeHead(405, { Allow: "GET" });
    response.end("Method not allowed");
    return;
  }

  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.resolve(root, "." + requested);
  const relativePath = path.relative(root, filePath);
  const privateDirectory = path.resolve(dataDirectory);
  if (path.isAbsolute(relativePath) || relativePath.startsWith(".." + path.sep) ||
      relativePath === ".." || filePath === privateDirectory ||
      filePath.startsWith(privateDirectory + path.sep)) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    response.writeHead(200, {
      "Content-Type": types[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(content);
  });
}

const server = http.createServer(handleRequest);

server.listen(3000, "127.0.0.1", () => {
  console.log(`Technical Cell running at http://127.0.0.1:3000`);
  console.log(`SQLite database: ${databasePath}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => {
      database.close();
      process.exit(0);
    });
  });
}
