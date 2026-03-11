import { hasTelegramConfig } from "./config.js";

const TELEGRAM_LIMIT = 4096;

function splitMessage(text, limit = TELEGRAM_LIMIT) {
  if (text.length <= limit) {
    return [text];
  }

  const parts = [];
  let remaining = text;

  while (remaining.length > limit) {
    const slice = remaining.slice(0, limit);
    const lastBreak = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(" "));
    const breakPoint = lastBreak > 0 ? lastBreak : limit;
    parts.push(remaining.slice(0, breakPoint).trim());
    remaining = remaining.slice(breakPoint).trim();
  }

  if (remaining) {
    parts.push(remaining);
  }

  return parts;
}

export async function sendTelegramMessage(config, text) {
  if (!hasTelegramConfig()) {
    return false;
  }

  const chunks = splitMessage(text);
  for (const chunk of chunks) {
    const response = await fetch(
      `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          chat_id: config.telegramChatId,
          text: chunk,
          disable_web_page_preview: true
        })
      }
    );

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Telegram API responded with HTTP ${response.status}: ${body}`);
    }
  }

  return true;
}
