const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const MONTHISH_MS = 32 * DAY_MS;

export function classifyGiveaway(rawGiveaway) {
  const startMs = Date.parse(rawGiveaway.start_date);
  const endMs = Date.parse(rawGiveaway.end_date);
  const durationMs = endMs - startMs;

  if (durationMs <= HOUR_MS) {
    return "Hourly";
  }
  if (durationMs <= DAY_MS) {
    return "Daily";
  }
  if (durationMs <= WEEK_MS) {
    return "Weekly";
  }
  if (durationMs <= MONTHISH_MS && Number(rawGiveaway.min_ticket_entry) === 400) {
    return "Spooky";
  }
  if (durationMs <= MONTHISH_MS && Number(rawGiveaway.min_ticket_entry) === 300) {
    return "Monthly";
  }

  return "Yearly";
}

export function normalizeGiveaway(rawGiveaway) {
  const startAt = new Date(rawGiveaway.start_date).toISOString();
  const endAt = new Date(rawGiveaway.end_date).toISOString();
  const peopleEntered = Number(rawGiveaway.people_entered) || 0;
  const totalTicketAmount = Number(rawGiveaway.total_ticket_amount) || 0;
  const durationMs = Date.parse(endAt) - Date.parse(startAt);

  return {
    id: rawGiveaway.id,
    type: classifyGiveaway(rawGiveaway),
    startAt,
    endAt,
    durationMs,
    ticketGiveawayStatus: Number(rawGiveaway.ticket_giveaway_status) || 0,
    minTicketEntry: Number(rawGiveaway.min_ticket_entry) || 0,
    peopleEntered,
    enteredTickets: totalTicketAmount,
    totalTicketAmount,
    ticketsPerPerson: peopleEntered > 0 ? totalTicketAmount / peopleEntered : 0,
    giveawayOffered: Number(rawGiveaway.giveaway_offered) || 0,
    itemId: rawGiveaway.item?.id ?? null,
    itemName: rawGiveaway.item?.market_hash_name ?? "Unknown item",
    itemIcon: rawGiveaway.item?.icon_url_large ?? null,
    claimDate: rawGiveaway.claim_date ?? null
  };
}

export function isHourlyGiveaway(giveaway) {
  return giveaway.type === "Hourly";
}

export async function fetchGiveaways({ skinflowApiUrl, requestTimeoutMs }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);

  try {
    const response = await fetch(skinflowApiUrl, {
      headers: {
        "user-agent": "skinflow-hourly-tracker/1.0"
      },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`Skinflow API responded with HTTP ${response.status}.`);
    }

    const payload = await response.json();
    if (!Array.isArray(payload)) {
      throw new Error("Skinflow API payload was not an array.");
    }

    return payload.map(normalizeGiveaway);
  } finally {
    clearTimeout(timeout);
  }
}
