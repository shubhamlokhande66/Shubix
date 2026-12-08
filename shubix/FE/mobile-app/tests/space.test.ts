import { describe, expect, it } from "vitest";
import { freeBytes, shortOfRoom, videoBytes, SPARE } from "../lib/space";

describe("room on the phone before a copy or an export (lib/space.ts)", () => {
  it("reads the native free space, unknown as null", () => {
    expect(freeBytes()).toBeNull();                 // an older app: no reading
    expect(freeBytes(() => -1)).toBeNull();
    expect(freeBytes(() => { throw new Error("x"); })).toBeNull();
    expect(freeBytes(() => 5e9)).toBe(5e9);
  });
  it("stops only when the file and some spare room do not fit", () => {
    const need = videoBytes(60, 12e6);   // a 1-minute 1080p Reel
    expect(need).toBeGreaterThan(90e6);
    expect(shortOfRoom(need, null, "this Reel")).toBeNull();
    expect(shortOfRoom(need, need + SPARE, "this Reel")).toBeNull();
    const m = shortOfRoom(need, need, "this Reel");
    expect(m).toMatch(/^Not enough free space on your phone for this Reel: it needs about \d+ MB and \d+ MB is free\. Free some space and try again\.$/);
  });
  it("names no file in its message", () => {
    expect(shortOfRoom(2 * 1024 ** 3, 1024 ** 3, "this clip")).toMatch(/for this clip: it needs about 2\.2 GB and 1\.0 GB is free/);
  });
});
