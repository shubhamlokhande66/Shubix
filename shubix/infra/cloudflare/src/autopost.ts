import { Container, getContainer } from "@cloudflare/containers";

/** Autopost on Cloudflare (Marketing/autopost/README.md): the cron triggers start the day's jobs in ONE container
 * (infra/docker/autopost.Dockerfile), which makes the video in Chrome on the Shubix site, then posts it. The container
 * stays up while its job runs and sleeps a few minutes after (billed only while up).
 *   cron "30 0 * * *"    make     (06:00 IST)
 *   cron "40 7,13 * * *" publish  (13:10 and 19:10 IST: post, collect the numbers, report)
 * By hand: POST /run/make | /run/publish | /run/report and GET /status, with "Authorization: Bearer <AUTOPOST_KEY>". */

interface Env {
  BOX: DurableObjectNamespace<AutopostBox>;
  AUTOPOST_KEY?: string;
  [key: string]: unknown;
}

const MAKE_CRON = "30 0 * * *";
/** a job never keeps the container longer than this (a stuck Chrome): it is stopped */
const MAX_JOB_MS = 100 * 60_000;

export class AutopostBox extends Container<Env> {
  defaultPort = 8080;
  sleepAfter = "3m";
  constructor(ctx: ConstructorParameters<typeof Container<Env>>[0], env: Env) {
    super(ctx, env);
    // every setting and secret goes to the job as an environment variable; bindings are not strings
    this.envVars = Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => typeof e[1] === "string"));
  }
  /** The idle timer ran out: while a job runs (the server says busy) the container is kept up, up to MAX_JOB_MS. */
  override async onActivityExpired() {
    if (!this.ctx.container?.running) return;
    const s = await this.status();
    if (s?.busy && Date.now() - (s.job?.startedAt ?? 0) < MAX_JOB_MS) { this.renewActivityTimeout(); return; }
    if (s?.busy) console.warn(`autopost: ${s.job?.what} still running after ${MAX_JOB_MS / 60_000} min: stopped`);
    await this.stop();
  }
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

export default {
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const what = event.cron === MAKE_CRON ? "make" : "publish";
    ctx.waitUntil(run(env, what).then(async (r) => console.log(`autopost cron ${event.cron}: ${what} ${r.status} ${await r.text()}`)));
  },
  async fetch(req: Request, env: Env): Promise<Response> {
    const key = env.AUTOPOST_KEY;
    if (!key || req.headers.get("authorization") !== `Bearer ${key}`) return new Response("not found", { status: 404 });
    const url = new URL(req.url), m = /^\/run\/(make|publish|report)$/.exec(url.pathname);
    if (req.method === "POST" && m) return run(env, m[1]);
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
