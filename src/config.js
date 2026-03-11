import path from "node:path";
import process from "node:process";
import "dotenv/config";

function readNumber(name, fallback) {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }

  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`Environment variable ${name} must be a number.`);
  }

  return value;
}

function readBoolean(name, fallback) {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }

  const normalized = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }

  throw new Error(`Environment variable ${name} must be a boolean.`);
}

export const config = {
  skinflowApiUrl:
    process.env.SKINFLOW_API_URL ?? "https://api.skinflow.gg/ticket-giveaway",
  pollIntervalMs: readNumber("POLL_INTERVAL_MS", 60 * 1000),
  finalizeGraceMs: readNumber("FINALIZE_GRACE_MS", 2 * 60 * 1000),
  expirySettleMs: readNumber("EXPIRY_SETTLE_MS", 30 * 1000),
  reportIntervalMinutes: readNumber("REPORT_INTERVAL_MINUTES", 180),
  requestTimeoutMs: readNumber("REQUEST_TIMEOUT_MS", 20_000),
  dataDir: path.resolve(process.cwd(), process.env.DATA_DIR ?? "./data"),
  timeZone: process.env.TIME_ZONE ?? "Europe/Istanbul",
  port: readNumber("PORT", 3000),
  sendStartAlerts: readBoolean("SEND_START_ALERTS", false),
  sendEndAlerts: readBoolean("SEND_END_ALERTS", true),
  sendPeriodicReports: readBoolean("SEND_PERIODIC_REPORTS", false),
  maxActiveItemsInReport: readNumber("MAX_ACTIVE_ITEMS_IN_REPORT", 5),
  runOnce: readBoolean("RUN_ONCE", false),
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? "",
  telegramChatId: process.env.TELEGRAM_CHAT_ID ?? ""
};

export function hasTelegramConfig() {
  return Boolean(config.telegramBotToken && config.telegramChatId);
}
