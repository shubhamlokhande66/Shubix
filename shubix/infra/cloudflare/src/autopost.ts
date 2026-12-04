import { DurableObject } from "cloudflare:workers";
import { Container, getContainer } from "@cloudflare/containers";

/** Autopost on Cloudflare (Marketing/autopost/README.md): the cron triggers start the day's jobs in ONE container
 * (infra/docker/autopost.Dockerfile), which makes the video in Chrome on the Shubix site, then posts it. The container
 * stays up while its job runs and sleeps a few minutes after (billed only while up).
 *   cron "30 0 * * *"   make (06:00 IST)
 *   cron "0 0,6,12,18 * * *" asks the API what is coming; the clock (AutopostClock) wakes at each posting time and starts
 *                       publish (post, collect the numbers, report) when something is due
 * Only when Admin → Autopost says Cloudflare (chosenRunner); else GitHub's workflow runs them.
 * By hand (always, whatever is chosen): POST /run/make | /run/publish | /run/report | /stop and GET /status, with "Authorization: Bearer <AUTOPOST_KEY>". */

interface Env {
  BOX: DurableObjectNamespace<AutopostBox>;
  CLOCK: DurableObjectNamespace<AutopostClock>;
  AUTOPOST_KEY?: string;
  [key: string]: unknown;
}

const MAKE_CRON = "30 0 * * *";
/** a job never keeps the container longer than this (a stuck Chrome): it is stopped */
const MAX_JOB_MS = 100 * 60_000;

export class AutopostBox extends Container<Env> {
  defaultPort = 8080;
  // stopped 30 s after its last job (a 4 vCPU / 12 GiB box is billed while up; a running job keeps it up, see below)
  sleepAfter = "30s";
  constructor(ctx: ConstructorParameters<typeof Container<Env>>[0], env: Env) {
    super(ctx, env);
    // every setting and secret goes to the job as an environment variable; bindings are not strings
    this.envVars = Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => typeof e[1] === "string"));
  }
  /** The idle timer ran out: while a job runs (the server says busy) the container is kept up, up to MAX_JOB_MS. */
  // (the library's stop() sends SIGTERM to every process in the container: a job stopped by it dies mid-video, as the
  // first Cloudflare tests did ~1 min in. So it is stopped only when the server says it is idle, or after MAX_JOB_MS.)
  private upSince = 0;
  override async onActivityExpired() {
    if (!this.ctx.container?.running) return;
    const s = await this.status();
    if (!this.upSince) this.upSince = Date.now();
    const long = Date.now() - (s?.job?.startedAt ?? this.upSince) >= MAX_JOB_MS;
    if ((s === null || s.busy) && !long) { console.log(`autopost box: ${s === null ? "server not answering" : `${s.job?.what} running`}: kept up`); this.renewActivityTimeout(); return; }
    // asked to stop before and still running at this check: killed (a server that does not exit kept it up and billed)
    if (this.stopAsked) { console.warn("autopost box: did not stop after SIGTERM: killed"); this.stopAsked = false; this.upSince = 0; try { await this.destroy(); } catch { /* already gone */ } return; }
    console.log(`autopost box: ${long ? `up ${MAX_JOB_MS / 60_000} min: stopped` : "idle: stopped"}`);
    this.upSince = 0; this.stopAsked = true;
    await this.stop();
  }
  private stopAsked = false;
  override onStop() { console.log("autopost box: container stopped"); this.upSince = 0; this.stopAsked = false; }
  private async status(): Promise<{ busy: boolean; job?: { what: string; startedAt: number } } | null> {
    try {
      const r = await this.ctx.container!.getTcpPort(this.defaultPort).fetch("http://box/status", { signal: AbortSignal.timeout(5000) });
      return (await r.json()) as { busy: boolean; job?: { what: string; startedAt: number } };
    } catch { return null; }
  }
}

const box = (env: Env) => getContainer(env.BOX, "autopost");

async function run(env: Env, what: string): Promise<Response> {
  const c = box(env);
  await c.startAndWaitForPorts();
  return c.fetch(new Request(`http://box/run/${what}`, { method: "POST" }));
}

interface Settings { runner?: string; on?: boolean; due?: boolean; next?: number[]; remake?: boolean }
/** Autopost's settings from the API (Admin → Autopost: where it runs, the posting times; is a publish due, when next).
 * GitHub's workflow asks the same, so only one of them makes and posts. The API may be asleep: asked for up to ~2 min. */
async function settings(env: Env): Promise<Settings | null> {
  const api = typeof env.AUTOPOST_API === "string" ? env.AUTOPOST_API.replace(/\/$/, "") : "", key = env.AUTOPOST_KEY;
  if (!api || !key) return null;
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(`${api}/api/autopost/runner`, { headers: { "x-autopost-key": key }, signal: AbortSignal.timeout(20_000) });
      if (r.ok) return (await r.json()) as Settings;
    } catch { /* asleep: asked again */ }
    await new Promise((ok) => setTimeout(ok, 5000));
  }
  return null;
}

/** The clock: an alarm at the next moment a publish run has work (a video's posting time, numbers to collect), so a
 * video goes out at its minute while the API is asked only every 6 hours (the cron) and at those moments. */
export class AutopostClock extends DurableObject<Env> {
  /** the alarm set for the first coming moment within the next 6 hours and a bit (the next cron sets later ones) */
  async plan(next: number[] = []) {
    const now = Date.now(), soon = next.filter((t) => t > now && t < now + 6.5 * 3_600_000).sort((a, b) => a - b)[0];
    if (soon) { await this.ctx.storage.setAlarm(soon + 30_000); console.log(`autopost clock: publish at ${new Date(soon).toISOString()}`); }
    else await this.ctx.storage.deleteAlarm();
  }
  override async alarm() { await check(this.env, "alarm"); }
}
const clock = (env: Env) => env.CLOCK.get(env.CLOCK.idFromName("autopost"));

/** asks the API: when Cloudflare runs Autopost and a publish is due, the publish run is started; the clock is set for
 * the next moment either way */
async function check(env: Env, why: string) {
  const s = await settings(env);
  if (s?.runner !== "cloudflare") { console.log(`autopost ${why}: not run here (Admin → Autopost runs it on ${s?.runner ?? "? (the API did not answer)"})`); await clock(env).plan([]); return; }
  // Admin → Autopost Off: nothing made, nothing posted
  if (s.on === false) { console.log(`autopost ${why}: Autopost is off (Admin)`); await clock(env).plan([]); return; }
  await clock(env).plan(s.next);
  // posting first (a video's minute); else a rejected video waiting to be made again (its make could not start: busy)
  if (!s.due && !s.remake) { console.log(`autopost ${why}: nothing due`); return; }
  const what = s.due ? "publish" : "make", r = await run(env, what);
  console.log(`autopost ${why}: ${what} ${r.status} ${await r.text()}`);
}

export default {
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (event.cron !== MAKE_CRON) { ctx.waitUntil(check(env, `cron ${event.cron}`)); return; }
    ctx.waitUntil((async () => {
      const s = await settings(env);
      if (s?.runner !== "cloudflare") { console.log(`autopost make: not run here (Admin → Autopost runs it on ${s?.runner ?? "? (the API did not answer)"})`); return; }
      if (s.on === false) { console.log("autopost make: Autopost is off (Admin): nothing made"); return; }
      const r = await run(env, "make");
      console.log(`autopost make: ${r.status} ${await r.text()}`);
    })());
  },
  async fetch(req: Request, env: Env): Promise<Response> {
    const key = env.AUTOPOST_KEY;
    if (!key || req.headers.get("authorization") !== `Bearer ${key}`) return new Response("not found", { status: 404 });
    const url = new URL(req.url), m = /^\/run\/(make|publish|report)$/.exec(url.pathname);
    if (req.method === "POST" && m) return run(env, m[1]);
    // Admin → Autopost → Stop now: the box shut down at once (the video being made is cancelled)
    if (req.method === "POST" && url.pathname === "/stop") {
      const c = box(env), state = await c.getState().catch(() => null);
      if (state?.status !== "running" && state?.status !== "healthy") return Response.json({ stopped: false, container: state?.status ?? "stopped" });
      await c.destroy();
      console.log("autopost box: stopped from Admin (Stop now)");
      return Response.json({ stopped: true });
    }
    if (req.method === "GET" && url.pathname === "/status") {
      const c = box(env);
      // a sleeping container is not woken to say it has nothing to do
      const state = await c.getState().catch(() => null);
      if (state?.status !== "running" && state?.status !== "healthy") return Response.json({ busy: false, container: state?.status ?? "stopped" });
      return c.fetch(new Request("http://box/status"));
    }
    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
