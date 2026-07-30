/**
 * Runs the campaign sweep locally.
 *
 * In production a scheduled job calls `/api/cron/campaigns` every five minutes;
 * that is what resumes a campaign once the calling window reopens and releases
 * calls whose report never arrived. Nothing schedules it on a developer's
 * machine, so a paused campaign there stays paused forever and the feature
 * looks broken when it is only unattended.
 *
 *   pnpm sweep          one sweep, then exit
 *   pnpm sweep:watch    every 60 seconds, like the deployed cron
 */

const BASE = process.env.SWEEP_URL ?? "http://localhost:3000";
const SECRET = process.env.CRON_SECRET;
const WATCH = process.argv.includes("--watch");
const INTERVAL_MS = 60_000;

async function sweepOnce(): Promise<void> {
  if (SECRET === undefined || SECRET === "") {
    console.error("CRON_SECRET is not set — the sweep route refuses every request.");
    process.exit(1);
  }

  const stamp = new Date().toLocaleTimeString();

  try {
    const response = await fetch(`${BASE}/api/cron/campaigns`, {
      headers: { Authorization: `Bearer ${SECRET}` },
    });

    if (!response.ok) {
      console.error(`${stamp}  HTTP ${String(response.status)} — ${(await response.text()).slice(0, 200)}`);
      return;
    }

    const result = (await response.json()) as Record<string, number>;
    const moved = Object.values(result).some((value) => value > 0);

    console.log(
      `${stamp}  ${moved ? "▸" : "·"} launched=${String(result.launchedCampaigns ?? 0)} resumed=${String(result.resumedCampaigns ?? 0)} released=${String(result.releasedEntries ?? 0)} advanced=${String(result.advancedCampaigns ?? 0)}`,
    );
  } catch (error) {
    console.error(`${stamp}  could not reach ${BASE} —`, (error as Error).message);
  }
}

async function main(): Promise<void> {
  await sweepOnce();

  if (!WATCH) {
    return;
  }

  console.log(`watching — sweeping every ${String(INTERVAL_MS / 1000)}s. Ctrl-C to stop.`);
  setInterval(() => void sweepOnce(), INTERVAL_MS);
}

void main();
