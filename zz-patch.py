import sys, re
path, P, S, B, FIT, SF = sys.argv[1:7]   # plan, sources, beats names, fit expression, seqFloor name
s = open(path, encoding="utf-8", newline="").read()
start = s.index("    const cap = i => Math.max(0.3, seqFoot(%s[seq[i]]).foot/%s)" % (S, SF))
end_marker = "plan[k].end > most + 0.05" if P == "plan" else "ES.plan[k].end > most + 0.05"
e = s.index(end_marker, start); e = s.index("\n    }\n", e) + len("\n    }\n")
nl = "\r\n" if "\r\n" in s[start:e] else "\n"
new = f"""    // a clip that is several shots (seqKeepCuts) has its footage once for all of them: each shot was let have the whole
    // clip, so 5 shots of 8.5 s were asked of a clip with 5.4 s and went back in it (seen once clips were no longer
    // slowed to fill, 2026-12-17). The limit is the clip's: its shots together, at most what it fills.
    const gCap = si => Math.max(0.3, seqFoot({S}[si]).foot/{SF}), len = i => {P}[i].end - {P}[i].start, shots = new Map();
    seq.forEach((si, i) => {{ if(!shots.has(si)) shots.set(si, []); shots.get(si).push(i); }});
    const gSum = (L, si) => shots.get(si).reduce((a, i) => a + L[i], 0), lens = {P}.map((_, i) => len(i));
    if([...shots.keys()].some(si => gSum(lens, si) > gCap(si) + 0.02)){{
      // each clip's shots at most what the clip fills (each shrunk alike); the time over goes to the clips with room, in
      // proportion to it, and within a clip to its shots in proportion to their lengths
      const L = lens.slice();
      for(const si of shots.keys()){{ const tot = gSum(L, si), c = gCap(si); if(tot > c) shots.get(si).forEach(i => {{ L[i] *= c/tot; }}); }}
      for(let pass = 0; pass < 6; pass++){{
        const D = reelLen - L.reduce((a, b) => a + b, 0), room = new Map([...shots.keys()].map(si => [si, Math.max(0, gCap(si) - gSum(L, si))]));
        const R = [...room.values()].reduce((a, b) => a + b, 0);
        if(D <= 0.01 || R <= 0.01) break;
        for(const [si, r] of room){{ if(r <= 0) continue; const add = Math.min(r, D*r/R), tot = gSum(L, si), idx = shots.get(si);
          idx.forEach(i => {{ L[i] += tot > 0 ? add*L[i]/tot : add/idx.length; }}); }}
      }}
      // the cuts again from these lengths, each on a beat its clip reaches (seqBeatCuts): a shot may reach a beat by its
      // share of its clip's footage still free, never more, so a clip's shots together stay within it
      const spare = new Map([...shots.keys()].map(si => [si, Math.max(0, gCap(si) - gSum(L, si))/shots.get(si).length]));
      const cap = i => Math.max(0.3, L[i] + spare.get(seq[i]));
      const cuts = seqBeatCuts({P}[0].start, L, cap, {B}); let t = {P}[0].start;
      for(let i = 0; i < {P}.length - 1; i++){{ {P}[i] = {{ ...{P}[i], start: t, end: cuts[i] }}; t = cuts[i]; }}
      {P}[{P}.length-1] = {{ ...{P}[{P}.length-1], start: t }};
      // as long as the clips (on): what the clips cannot fill is not shown either. The last shot ends where its clip's footage
      // does (what the clip's shots before it left; on a beat just before it when one is near), never past it: a clip of
      // 8 s under 13 s froze on its last picture (the twin of the other engine: website engine.ts / Android brain/reel.ts)
      if({FIT}){{ const k = {P}.length - 1, s0 = {P}[k].start, before = shots.get(seq[k]).filter(i => i < k).reduce((a, i) => a + len(i), 0);
        const most = s0 + Math.max(0.3, (gCap(seq[k]) - before) * 0.95);
        if({P}[k].end > most + 0.05){{ const b = {B}.filter(x => x > s0 + 0.5 && x <= most).pop(); {P}[k] = {{ ...{P}[k], end: b !== undefined && most - b < 0.6 ? b : most }}; }} }}
    }}
"""
s = s[:start] + new.replace("\n", nl) + s[e:]
open(path, "w", encoding="utf-8", newline="").write(s)
print("ok", path)
