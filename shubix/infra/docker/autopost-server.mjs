// The Autopost container's only server (infra/cloudflare/src/autopost.ts asks it): one job at a time, run by the same
// command line as the GitHub workflow did (Marketing/autopost/src/run.mjs), its last lines kept to be read back.
//   POST /run/make | /run/publish (publish, then collect, then report) | /run/report   GET /status
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { execSync } from "node:child_process";
const shm = () => { try { return execSync("df -h /dev/shm | tail -1", { encoding: "utf8" }).trim(); } catch { return "?"; } };

const DIR = process.env.AUTOPOST_DIR || "/app/autopost/brands/shubix", RUN = "/app/autopost/src/run.mjs";
const STEPS = { make: ["make"], publish: ["publish", "collect", "report"], report: ["report"] };
let job = null, last = null;
const lines = [];
const keep = (s) => { for (const l of String(s).split("\n")) if (l.trim()) { lines.push(`${new Date().toISOString().slice(11, 19)} ${l}`); console.log(l); } if (lines.length > 400) lines.splice(0, lines.length - 400); };

const step = (cmd) => new Promise((done) => {
  const c = spawn(process.execPath, [RUN, cmd], { cwd: DIR, env: process.env });
  c.stdout.on("data", keep); c.stderr.on("data", keep);
  // a job killed from outside (memory) says nothing itself: its signal and the container's memory events tell why
  c.on("close", (code, signal) => {
    if (code !== 0) { let oom = ""; try { oom = fs.readFileSync("/sys/fs/cgroup/memory.events", "utf8").replace(/\s+/g, " "); } catch { /* no cgroup v2 */ }
      keep(`${cmd}: exit ${code ?? "-"} signal ${signal ?? "-"} · memory events: ${oom || "?"} · shm: ${shm()}`); }
    done(code ?? 1);
  });
  c.on("error", (e) => { keep(`${cmd}: ${e.message}`); done(1); });
});

/** memory while a job runs (every 10 s): free memory and the biggest processes, so a job killed for memory shows it */
const memory = () => { try { return execSync("free -m | sed -n 2p; ps -eo rss,comm --sort=-rss | sed -n 2,4p | awk '{printf \"%s %dMB; \", $2, $1/1024}'", { encoding: "utf8" }).replace(/\s+/g, " ").trim(); } catch (e) { return "? " + e.message; } };
async function start(what) {
  job = { what, startedAt: Date.now() };
  const watch = setInterval(() => keep(`memory: ${memory()}`), 10_000);
  lines.length = 0; keep(`== ${what}`);
  let code = 0;
  for (const s of STEPS[what]) { code = await step(s); if (code) { keep(`== ${s} failed (${code})`); break; } }
  clearInterval(watch);
  last = { what, startedAt: job.startedAt, endedAt: Date.now(), ok: code === 0 };
  keep(`== ${what} ${code === 0 ? "done" : "failed"} in ${Math.round((Date.now() - job.startedAt) / 60000)} min`);
  job = null;
}

http.createServer((req, res) => {
  const send = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  const m = /^\/run\/(make|publish|report)$/.exec(req.url || "");
  if (req.method === "POST" && m) {
    if (job) return send(409, { busy: true, job });
    start(m[1]).catch((e) => { keep(String(e?.stack || e)); job = null; });
    return send(202, { started: m[1] });
  }
  if (req.url === "/status") return send(200, { busy: !!job, job, last, log: lines.slice(-120) });
  send(404, { error: "not found" });
}).listen(Number(process.env.PORT || 8080), () => console.log("autopost container ready"));
// the container asked to stop (Cloudflare's stop(): every process gets it): said in the log, so a job ended by it is
// known, and the server exits. (It only logged before: a SIGTERM handler replaces node's own exit, so the container
// never stopped and was billed all day, a SIGTERM every 3 min, 2026-12-01.) The box asks only when idle or after MAX_JOB_MS.
process.on("SIGTERM", () => { keep(`server: SIGTERM${job ? ` while ${job.what} runs` : ""}: exit`); setTimeout(() => process.exit(0), 200); });
