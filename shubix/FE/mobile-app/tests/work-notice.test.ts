// @ts-nocheck: reads the app's own files with Node (the app's typecheck has no Node types)
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The work notice (2026-12-17, the owner): none while the person is in the app (they see the work there); only once they
// leave it with work running. Its icon is Shubix's own, never the upload arrow (it looked like the phone sending their
// data while a song was read or a Reel exported), and its words name the job running now.
const kt = (f: string) => fs.readFileSync(path.join(__dirname, "../modules/shubix-video/android/src/main/java/expo/modules/shubixvideo", f), "utf8");
const service = kt("ShubixWorkService.kt"), mod = kt("ShubixVideoModule.kt"), engine = fs.readFileSync(path.join(__dirname, "../lib/engine.ts"), "utf8");

describe("the work notice", () => {
  it("has Shubix's own icon, not the upload arrow", () => {
    expect(service).not.toContain("stat_sys_upload");
    expect(service).toContain("setSmallIcon(R.drawable.shubix_work)");
    expect(fs.existsSync(path.join(__dirname, "../modules/shubix-video/android/src/main/res/drawable/shubix_work.xml"))).toBe(true);
  });
  it("is shown only while the person is away from the app", () => {
    expect(mod).toContain("if (c != null) { if (!on) ShubixWorkService.stop(c) else if (!inFront) ShubixWorkService.start(c, title) }");
    expect(mod).toMatch(/OnActivityEntersBackground \{\s*inFront = false[\s\S]*?if \(working && c != null\) ShubixWorkService\.start\(c, workWords\)/);
    expect(mod).toMatch(/OnActivityEntersForeground \{\s*inFront = true[\s\S]*?ShubixWorkService\.stop\(it\)/);
  });
  it("names the job running now (a song read, clips, the export), not the first job's words", () => {
    expect(engine).toContain("keepAwake(true, WORK_WORDS[op])");
    expect(engine).toContain('song: "Shubix is listening to your song"');
    expect(engine).toContain("if (awake) ShubixVideo?.workTitle?.(title);");
    expect(mod).toContain('Function("workTitle")');
  });
});
