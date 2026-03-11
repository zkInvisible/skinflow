import { appendFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const STATE_FILE_NAME = "state.json";
const COMPLETED_FILE_NAME = "completed-hourly.ndjson";

function withSnapshotAliases(snapshot) {
  if (!snapshot) {
    return snapshot;
  }

  return {
    ...snapshot,
    enteredTickets: snapshot.enteredTickets ?? snapshot.totalTicketAmount ?? 0
  };
}

function withCompletedAliases(record) {
  return {
    ...record,
    enteredTickets: record.enteredTickets ?? record.totalTicketAmount ?? 0,
    enteredTicketsAtExpiry:
      record.enteredTicketsAtExpiry ??
      record.enteredTickets ??
      record.totalTicketAmount ??
      0,
    participantsAtExpiry:
      record.participantsAtExpiry ?? record.peopleEntered ?? 0
  };
}

async function readTextIfExists(filePath, fallback = "") {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}

export async function ensureDataDir(dataDir) {
  await mkdir(dataDir, { recursive: true });
}

export async function loadState(dataDir) {
  const stateFile = path.join(dataDir, STATE_FILE_NAME);
  const content = await readTextIfExists(stateFile, "");

  if (!content.trim()) {
    return {
      trackedGiveaways: {},
      completedIds: [],
      lastPollStartedAt: null,
      lastPollSucceededAt: null,
      lastReportAt: null,
      lastError: null
    };
  }

  const parsed = JSON.parse(content);
  const trackedGiveaways = Object.fromEntries(
    Object.entries(parsed.trackedGiveaways ?? {}).map(([giveawayId, trackedGiveaway]) => [
      giveawayId,
      {
        ...trackedGiveaway,
        firstSnapshot: withSnapshotAliases(trackedGiveaway.firstSnapshot),
        lastSnapshot: withSnapshotAliases(trackedGiveaway.lastSnapshot)
      }
    ])
  );

  return {
    trackedGiveaways,
    completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
    lastPollStartedAt: parsed.lastPollStartedAt ?? null,
    lastPollSucceededAt: parsed.lastPollSucceededAt ?? null,
    lastReportAt: parsed.lastReportAt ?? null,
    lastError: parsed.lastError ?? null
  };
}

export async function saveState(dataDir, state) {
  const stateFile = path.join(dataDir, STATE_FILE_NAME);
  await writeFile(stateFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

export async function appendSnapshot(dataDir, snapshot) {
  const dayKey = snapshot.polledAt.slice(0, 10);
  const filePath = path.join(dataDir, `snapshots-${dayKey}.ndjson`);
  await appendFile(filePath, `${JSON.stringify(snapshot)}\n`, "utf8");
}

export async function appendCompletedRecords(dataDir, records) {
  if (!records.length) {
    return;
  }

  const filePath = path.join(dataDir, COMPLETED_FILE_NAME);
  const block = `${records.map((record) => JSON.stringify(record)).join("\n")}\n`;
  await appendFile(filePath, block, "utf8");
}

export async function loadCompletedRecords(dataDir) {
  const filePath = path.join(dataDir, COMPLETED_FILE_NAME);
  const content = await readTextIfExists(filePath, "");

  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => withCompletedAliases(JSON.parse(line)));
}

export async function pruneOldSnapshots(dataDir, keepDays) {
  const entries = await readdir(dataDir, { withFileTypes: true });
  const cutoffMs = Date.now() - keepDays * 24 * 60 * 60 * 1000;

  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    if (!entry.name.startsWith("snapshots-") || !entry.name.endsWith(".ndjson")) {
      continue;
    }

    const datePart = entry.name.slice("snapshots-".length, "snapshots-YYYY-MM-DD".length);
    const fileDateMs = Date.parse(`${datePart}T00:00:00.000Z`);
    if (!Number.isFinite(fileDateMs) || fileDateMs >= cutoffMs) {
      continue;
    }

    await rm(path.join(dataDir, entry.name), { force: true });
  }
}
