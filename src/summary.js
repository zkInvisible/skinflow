function average(records, key) {
  if (!records.length) {
    return 0;
  }

  const total = records.reduce((sum, record) => sum + (Number(record[key]) || 0), 0);
  return total / records.length;
}

function round(value, digits = 2) {
  return Number(value.toFixed(digits));
}

export function formatNumber(value, digits = 2) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0
  }).format(value);
}

export function formatDateTime(value, timeZone) {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

export function buildSummary(completedRecords, activeHourlyGiveaways, now) {
  const nowMs = now.getTime();
  const last24Hours = completedRecords.filter(
    (record) => Date.parse(record.finalizedAt) >= nowMs - 24 * 60 * 60 * 1000
  );
  const last7Days = completedRecords.filter(
    (record) => Date.parse(record.finalizedAt) >= nowMs - 7 * 24 * 60 * 60 * 1000
  );

  return {
    generatedAt: now.toISOString(),
    activeHourlyCount: activeHourlyGiveaways.length,
    last24Hours: {
      count: last24Hours.length,
      avgParticipants: round(average(last24Hours, "peopleEntered")),
      avgEnteredTickets: round(average(last24Hours, "enteredTickets")),
      avgTicketsPerPerson: round(average(last24Hours, "ticketsPerPerson"))
    },
    last7Days: {
      count: last7Days.length,
      avgParticipants: round(average(last7Days, "peopleEntered")),
      avgEnteredTickets: round(average(last7Days, "enteredTickets")),
      avgTicketsPerPerson: round(average(last7Days, "ticketsPerPerson"))
    },
    allTime: {
      count: completedRecords.length,
      avgParticipants: round(average(completedRecords, "peopleEntered")),
      avgEnteredTickets: round(average(completedRecords, "enteredTickets")),
      avgTicketsPerPerson: round(average(completedRecords, "ticketsPerPerson"))
    }
  };
}

export function buildPeriodicReportMessage(summary, activeHourlyGiveaways, config) {
  const lines = [
    "Skinflow saatlik cekilis raporu",
    `Olusturulma: ${formatDateTime(summary.generatedAt, config.timeZone)}`,
    `Aktif saatlik cekilis: ${summary.activeHourlyCount}`,
    ""
  ];

  if (activeHourlyGiveaways.length) {
    lines.push("Su an aktif:");
    for (const giveaway of activeHourlyGiveaways.slice(0, config.maxActiveItemsInReport)) {
      lines.push(
        `- ${giveaway.itemName} | kisi ${formatNumber(giveaway.peopleEntered, 0)} | bilet ${formatNumber(giveaway.enteredTickets, 0)} | kisi basi ${formatNumber(giveaway.ticketsPerPerson)} | bitis ${formatDateTime(giveaway.endAt, config.timeZone)}`
      );
    }
    if (activeHourlyGiveaways.length > config.maxActiveItemsInReport) {
      lines.push(
        `- arti ${activeHourlyGiveaways.length - config.maxActiveItemsInReport} aktif cekilis daha`
      );
    }
    lines.push("");
  }

  lines.push(
    `Son 24 saat: ${summary.last24Hours.count} | ort kisi ${formatNumber(summary.last24Hours.avgParticipants)} | ort bilet ${formatNumber(summary.last24Hours.avgEnteredTickets)} | ort kisi basi ${formatNumber(summary.last24Hours.avgTicketsPerPerson)}`
  );
  lines.push(
    `Son 7 gun: ${summary.last7Days.count} | ort kisi ${formatNumber(summary.last7Days.avgParticipants)} | ort bilet ${formatNumber(summary.last7Days.avgEnteredTickets)} | ort kisi basi ${formatNumber(summary.last7Days.avgTicketsPerPerson)}`
  );
  lines.push(
    `Tum zamanlar: ${summary.allTime.count} | ort kisi ${formatNumber(summary.allTime.avgParticipants)} | ort bilet ${formatNumber(summary.allTime.avgEnteredTickets)} | ort kisi basi ${formatNumber(summary.allTime.avgTicketsPerPerson)}`
  );

  return lines.join("\n");
}

export function buildNewGiveawayMessage(giveaway, timeZone) {
  return [
    "Yeni saatlik Skinflow cekilisi bulundu",
    `Urun: ${giveaway.itemName}`,
    `Minimum giris: ${formatNumber(giveaway.minTicketEntry, 0)} bilet`,
    `Su an kisi: ${formatNumber(giveaway.peopleEntered, 0)}`,
    `Su an girilen bilet: ${formatNumber(giveaway.enteredTickets, 0)}`,
    `Bitis: ${formatDateTime(giveaway.endAt, timeZone)}`
  ].join("\n");
}

export function buildCompletedGiveawayMessage(record, timeZone) {
  return [
    "Saatlik Skinflow cekilisi bitti",
    `Urun: ${record.itemName}`,
    `Bitis: ${formatDateTime(record.endAt, timeZone)}`,
    `Katilan kisi: ${formatNumber(record.participantsAtExpiry, 0)}`,
    `Girilen toplam bilet: ${formatNumber(record.enteredTicketsAtExpiry, 0)}`,
    `Kisi basi bilet: ${formatNumber(record.ticketsPerPerson)}`,
    `Minimum giris: ${formatNumber(record.minTicketEntry, 0)} bilet`
  ].join("\n");
}
