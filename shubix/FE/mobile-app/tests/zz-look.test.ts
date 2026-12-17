import { it } from "vitest";
import { world } from "./helpers/world";
it("look", async () => {
  const w = world(4, 2), e = w.e;
  await e.call("song", { path: "/s.mp3", name: "s.mp3" });
  await e.call("choose", { order: "order", fit: true, text: "none", aspect: "1:1", mode: "auto" });
  await e.call("clips", { paths: w.paths });
  await e.call("choose", { length: 28 });
  await e.call("ready");
  const ES = (e.host() as any).ES;
  const rows = ES.edit.map((x: any) => ({ src: x.src, dur: ES.sources[x.src].dur, in: +x.in.toFixed(2), len: +(x.end - x.start).toFixed(2), scaleR: +(x.scaleR || 1).toFixed(2), sp: x.sp?.name ?? "", need: +(x.sp.pos(x.end - x.start) * (x.scaleR || 1)).toFixed(2) }));
  require("node:fs").writeFileSync("C:/Users/acer/AppData/Local/Temp/claude/s/235456294025/scratchpad/look.json", JSON.stringify(rows, null, 1));
}, 300000);
