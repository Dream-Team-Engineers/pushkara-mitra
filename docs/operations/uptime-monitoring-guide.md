# Uptime monitoring with UptimeRobot (owner guide)

Why: if the Worker or the custom domain stops answering, nothing inside Cloudflare can tell you. An outside service must. This takes about 10 minutes and is free.

## Set up

1. Go to uptimerobot.com, create a free account with the project mailbox (not a personal one).
2. **Add alert contacts** (My Settings, Alert Contacts): your email, and WhatsApp or Telegram if offered on the free plan (Telegram bot is the usual free route). Add a second person if you have one, so an alert is not missed when you are asleep.
3. **Monitor 1, health:** Add New Monitor.
   - Type: HTTP(s)
   - Name: Pushkara Mitra health
   - URL: `https://pushkaramitra.app/healthz`
   - Interval: 5 minutes (free plan minimum)
   - Advanced: Keyword monitoring is better: type "Keyword exists", keyword `ok`. This catches a page that loads but is wrong.
4. **Monitor 2, home page:** type HTTP(s), URL `https://pushkaramitra.app/`, 5 minutes.
5. **Monitor 3, API:** type Keyword, URL `https://pushkaramitra.app/api/public/weather`, keyword `tempC`. Failure here also shows weather outages, which you may choose to ignore: set it to alert after 3 failures.
6. Do not monitor `admin.pushkaramitra.app`: it is behind Cloudflare Access and will always redirect.
7. Alert settings: send an alert after 2 consecutive failures (avoids one-off blips); also send "back up" notices.
8. Optional: create a public status page (free) and keep it private.

## Test it

Pause nothing. Instead add a fourth monitor for a URL that does not exist (for example `https://pushkaramitra.app/healthz-test-404`). It should alert within about 10 minutes. Delete that monitor afterwards.

## Cloudflare usage alerts (free plan, important)

In the Cloudflare dashboard, Notifications, Add: choose "Workers usage" or the nearest usage notification, and set it at 50% and 80% of the daily request limit. On the free plan the Worker returns errors after 100,000 requests a day (OQ-028), so these warnings are your early signal on event days.

Also add one rate-limiting rule (Security, WAF, Rate limiting rules; the free plan allows one) on paths starting `/api/`: for example 60 requests per minute per IP, action Block for 10 minutes.

## What to do when an alert arrives

1. Open `https://pushkaramitra.app/healthz` on your phone.
2. If it is down after a recent release, roll back: see the runbook, "Rollback". Command: `npx wrangler rollback --env production`, or in the Cloudflare dashboard open the Worker, Deployments, and roll back to the previous version.
3. If it is the daily request limit, nothing to roll back; the Worker recovers when the limit resets at 00:00 UTC (5:30 am IST). Consider the paid plan then.
4. Write what happened in PROJECT_STATUS.

## Tell me when done

Say "UptimeRobot is set up" with who receives alerts (names or roles only, no phone numbers or passwords). I will fill the TBD rows in the runbook with the monitor names and the responder.
