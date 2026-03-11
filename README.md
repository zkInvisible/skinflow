# Skinflow Hourly Tracker

This project watches `https://api.skinflow.gg/ticket-giveaway`, keeps a local history of hourly giveaways, calculates participant and ticket averages, and can forward updates to Telegram.

## What it records

- Every poll writes a snapshot to `data/snapshots-YYYY-MM-DD.ndjson`
- Finished hourly giveaways are appended to `data/completed-hourly.ndjson`
- Runtime state is stored in `data/state.json`

Each completed hourly record contains:

- giveaway id
- item name
- start and end time
- min ticket entry
- people entered at expiry
- entered tickets at expiry
- tickets per person

## Local setup

1. Install Node.js 20 or newer.
2. Install dependencies:

```bash
npm install
```

3. Copy `.env.example` to `.env` and fill in the Telegram values.
4. Run once for a quick smoke test:

```bash
npm run run:once
```

5. Run continuously:

```bash
npm start
```

Health endpoints:

- `GET /health`
- `GET /summary`

## Telegram config

Required environment variables:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`

All other settings already have defaults in code and do not need to be added to `.env` or Render unless you want to override them.

## Render deployment

Important:

- Free Render web services may sleep when idle.
- If you plan to keep the service awake with an external ping tool, target `GET /health`.
- Free or restarted instances do not guarantee persistent local files. `state.json`, snapshots, and completed history can be lost after restart or redeploy.

Manual Render steps:

1. Push this project to GitHub.
2. In Render, create a new `Web Service` from the repo.
3. Use `npm ci` as the build command.
4. Use `npm start` as the start command.
5. In Render, set only:
   `TELEGRAM_BOT_TOKEN`
   `TELEGRAM_CHAT_ID`
6. Deploy.

Keep-alive:

- Root endpoint `GET /` returns `I'm alive`
- JSON status endpoint `GET /health`
- You can use an external ping service such as UptimeRobot to call the root URL every 5 minutes

## Notes

- Poll interval defaults to 1 minute.
- Varsayilan davranis yalnizca biten saatlik cekilisleri Telegram'a gondermektir.
- Diger ayarlar kod icinde default olarak tanimli; env'e yazman gerekmez.
- The HTML `Entered` value on the site maps to the API field `total_ticket_amount`; this project also saves it as `enteredTickets`.
- Completed giveaway averages are based on the last observed state before the giveaway disappears from the API.
- If the giveaway remains visible after its timer ends, the bot finalizes it shortly after expiry and stores the final `Entered` value.
- If Render restarts or redeploys the app without persistent storage, the recorded history is lost.
- Review Skinflow's terms and rate-limit expectations before long-running use.
