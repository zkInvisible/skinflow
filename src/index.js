import process from "node:process";
import { config, hasTelegramConfig } from "./config.js";
import { startKeepAliveServer } from "./keepAlive.js";
import { fetchGiveaways, isHourlyGiveaway } from "./skinflow.js";
import {
  appendCompletedRecords,
  appendSnapshot,
  ensureDataDir,
  loadCompletedRecords,
  loadState,
  pruneOldSnapshots,
  saveState
} from "./storage.js";
import {
  buildCompletedGiveawayMessage,
  buildNewGiveawayMessage,
  buildPeriodicReportMessage,
  buildSummary
} from "./summary.js";
import { sendTelegramMessage } from "./telegram.js";

const SNAPSHOT_KEEP_DAYS = 30;

const runtime = {
  startedAt: new Date().toISOString(),
  pollInProgress: false,
  server: null,
  latestSummary: null,
  latestPoll: {
    activeHourlyCount: 0,
    totalGiveaways: 0,
    newHourlyCount: 0,
    finalizedCount: 0
  },
  completedRecords: [],
  state: null
};

function trackGiveaways(state) {
  if (!state.trackedGiveaways) {
    state.trackedGiveaways = {};
  }
  if (!Array.isArray(state.completedIds)) {
    state.completedIds = [];
  }
  return state.trackedGiveaways;
}

function createCompletedRecord(trackedGiveaway, nowIso) {
  const snapshot = trackedGiveaway.lastSnapshot;
  return {
    giveawayId: snapshot.id,
    type: snapshot.type,
    itemName: snapshot.itemName,
    startAt: snapshot.startAt,
    endAt: snapshot.endAt,
    finalizedAt: nowIso,
    firstSeenAt: trackedGiveaway.firstSeenAt,
    lastSeenAt: trackedGiveaway.lastSeenAt,
    observations: trackedGiveaway.observations,
    minTicketEntry: snapshot.minTicketEntry,
    giveawayOffered: snapshot.giveawayOffered,
    participantsAtExpiry: snapshot.peopleEntered,
    enteredTickets: snapshot.enteredTickets,
    enteredTicketsAtExpiry: snapshot.enteredTickets,
    peopleEntered: snapshot.peopleEntered,
    totalTicketAmount: snapshot.totalTicketAmount,
    ticketsPerPerson: snapshot.ticketsPerPerson
  };
}

function shouldFinalizeExpiredSnapshot(snapshot, now) {
  const endMs = Date.parse(snapshot?.endAt ?? "");
  if (!Number.isFinite(endMs)) {
    return false;
  }

  return now.getTime() >= endMs + config.expirySettleMs;
}

function reconcileHourlyGiveaways(state, currentHourlyGiveaways, now) {
  const tracked = trackGiveaways(state);
  const nowIso = now.toISOString();
  const currentIds = new Set();
  const completedIdSet = new Set(state.completedIds);
  const newGiveaways = [];
  const finalizedRecords = [];
  const giveawaysToDelete = new Set();

  for (const giveaway of currentHourlyGiveaways) {
    currentIds.add(giveaway.id);

    if (completedIdSet.has(giveaway.id)) {
      continue;
    }

    const existing = tracked[giveaway.id];
    if (existing) {
      existing.lastSeenAt = nowIso;
      existing.lastSnapshot = giveaway;
      existing.missingSince = null;
      existing.observations = (existing.observations ?? 0) + 1;
      continue;
    }

    tracked[giveaway.id] = {
      firstSeenAt: nowIso,
      lastSeenAt: nowIso,
      missingSince: null,
      observations: 1,
      firstSnapshot: giveaway,
      lastSnapshot: giveaway
    };
    newGiveaways.push(giveaway);
  }

  for (const [giveawayId, trackedGiveaway] of Object.entries(tracked)) {
    if (!currentIds.has(giveawayId)) {
      continue;
    }

    if (!shouldFinalizeExpiredSnapshot(trackedGiveaway.lastSnapshot, now)) {
      continue;
    }

    if (!completedIdSet.has(giveawayId)) {
      finalizedRecords.push(createCompletedRecord(trackedGiveaway, nowIso));
      completedIdSet.add(giveawayId);
    }

    giveawaysToDelete.add(giveawayId);
  }

  for (const [giveawayId, trackedGiveaway] of Object.entries(tracked)) {
    if (currentIds.has(giveawayId) || giveawaysToDelete.has(giveawayId)) {
      continue;
    }

    if (!trackedGiveaway.missingSince) {
      trackedGiveaway.missingSince = nowIso;
    }

    const endMs = Date.parse(trackedGiveaway.lastSnapshot?.endAt ?? "");
    const missingSinceMs = Date.parse(trackedGiveaway.missingSince ?? "");
    const staleFallbackMs = Date.parse(trackedGiveaway.lastSeenAt ?? "") + 24 * 60 * 60 * 1000;
    const shouldFinalize =
      (Number.isFinite(endMs) && now.getTime() >= endMs + config.expirySettleMs) ||
      (Number.isFinite(missingSinceMs) &&
        now.getTime() >= missingSinceMs + config.finalizeGraceMs) ||
      now.getTime() >= staleFallbackMs;

    if (!shouldFinalize) {
      continue;
    }

    if (!completedIdSet.has(giveawayId)) {
      finalizedRecords.push(createCompletedRecord(trackedGiveaway, nowIso));
      completedIdSet.add(giveawayId);
    }

    delete tracked[giveawayId];
  }

  for (const giveawayId of giveawaysToDelete) {
    delete tracked[giveawayId];
  }

  state.completedIds = [...completedIdSet];
  return { newGiveaways, finalizedRecords };
}

async function safeTelegramSend(text) {
  if (!hasTelegramConfig()) {
    return;
  }

  try {
    await sendTelegramMessage(config, text);
  } catch (error) {
    console.error(`[telegram] ${error.message}`);
  }
}

async function maybeSendPeriodicReport(state, activeHourlyGiveaways, now) {
  if (!config.sendPeriodicReports || !hasTelegramConfig()) {
    return;
  }

  const lastReportMs = state.lastReportAt ? Date.parse(state.lastReportAt) : 0;
  const reportIntervalMs = config.reportIntervalMinutes * 60 * 1000;
  if (lastReportMs && now.getTime() - lastReportMs < reportIntervalMs) {
    return;
  }

  const summary = buildSummary(runtime.completedRecords, activeHourlyGiveaways, now);
  runtime.latestSummary = summary;
  await safeTelegramSend(buildPeriodicReportMessage(summary, activeHourlyGiveaways, config));
  state.lastReportAt = now.toISOString();
}

async function runPoll(reason) {
  if (runtime.pollInProgress) {
    return;
  }

  runtime.pollInProgress = true;
  const now = new Date();
  runtime.state.lastPollStartedAt = now.toISOString();

  try {
    const giveaways = await fetchGiveaways(config);
    const hourlyGiveaways = giveaways.filter(isHourlyGiveaway);
    const { newGiveaways, finalizedRecords } = reconcileHourlyGiveaways(
      runtime.state,
      hourlyGiveaways,
      now
    );

    runtime.latestPoll = {
      activeHourlyCount: hourlyGiveaways.length,
      totalGiveaways: giveaways.length,
      newHourlyCount: newGiveaways.length,
      finalizedCount: finalizedRecords.length
    };

    await appendSnapshot(config.dataDir, {
      polledAt: now.toISOString(),
      reason,
      totalGiveaways: giveaways.length,
      activeHourlyCount: hourlyGiveaways.length,
      hourlyGiveaways
    });

    if (finalizedRecords.length) {
      await appendCompletedRecords(config.dataDir, finalizedRecords);
      runtime.completedRecords.push(...finalizedRecords);
    }

    if (config.sendStartAlerts) {
      for (const giveaway of newGiveaways) {
        await safeTelegramSend(buildNewGiveawayMessage(giveaway, config.timeZone));
      }
    }

    if (config.sendEndAlerts) {
      for (const record of finalizedRecords) {
        await safeTelegramSend(buildCompletedGiveawayMessage(record, config.timeZone));
      }
    }

    runtime.latestSummary = buildSummary(runtime.completedRecords, hourlyGiveaways, now);
    await maybeSendPeriodicReport(runtime.state, hourlyGiveaways, now);
    runtime.state.lastPollSucceededAt = now.toISOString();
    runtime.state.lastError = null;
    await pruneOldSnapshots(config.dataDir, SNAPSHOT_KEEP_DAYS);
  } catch (error) {
    runtime.state.lastError = {
      message: error.message,
      at: new Date().toISOString()
    };
    console.error(`[poll] ${error.stack ?? error.message}`);
  } finally {
    await saveState(config.dataDir, runtime.state);
    runtime.pollInProgress = false;
  }
}

async function shutdown(signal) {
  console.log(`[system] received ${signal}, shutting down`);
  if (runtime.state) {
    await saveState(config.dataDir, runtime.state);
  }

  if (!runtime.server) {
    process.exit(0);
    return;
  }

  runtime.server.close(() => process.exit(0));
}

async function main() {
  await ensureDataDir(config.dataDir);
  runtime.state = await loadState(config.dataDir);
  runtime.completedRecords = await loadCompletedRecords(config.dataDir);

  if (!runtime.state.completedIds.length && runtime.completedRecords.length) {
    runtime.state.completedIds = runtime.completedRecords.map((record) => record.giveawayId);
  }

  await runPoll("startup");

  if (config.runOnce) {
    return;
  }

  runtime.server = startKeepAliveServer({
    port: config.port,
    getPayload() {
      return {
        ok: true,
        startedAt: runtime.startedAt,
        now: new Date().toISOString(),
        lastPoll: runtime.latestPoll,
        lastPollStartedAt: runtime.state?.lastPollStartedAt ?? null,
        lastPollSucceededAt: runtime.state?.lastPollSucceededAt ?? null,
        lastError: runtime.state?.lastError ?? null,
        latestSummary: runtime.latestSummary
      };
    },
    onListen() {
      console.log(`[http] listening on 0.0.0.0:${config.port}`);
      console.log(`[storage] data dir: ${config.dataDir}`);
      console.log(`[telegram] enabled: ${hasTelegramConfig()}`);
    }
  });

  setInterval(() => {
    void runPoll("interval");
  }, config.pollIntervalMs);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

await main();
