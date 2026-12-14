
/* Clip tools of the current shot (as in VN / CapCut's clip toolbar): one row of tools, the open tool's controls under it.
 * Everything is a field of the shot's settings (the engine's e.cs), so preview, export, Undo and saved Reels all keep it,
 * and the AI can set the same fields. One-tap tools (Rotate, Mirror, Flip, Fit) act at once; the others open controls. */

export type ClipCs = {
  i: number; rev: boolean; zoom: number; cx: number | null; cy: number | null; vol: number; rot: number; fh: boolean; fv: boolean; fit: boolean; bg: string; bgc: string; bd: number; bdc: string;
  bri: number; con: number; sat: number; warm: number; hi?: number; sh?: number; hue?: number; sharp?: number; vig?: number; beauty?: number; stab?: number; smooth?: number; enh?: boolean; kx?: number; kxHere?: boolean; kxOp?: "add" | "del" | "clear"; all?: boolean; crown?: string[]; pitch?: number; mus?: number; curve?: { a: number; b: number; c: number; d: number; e: number } | null; fin: number; fout: number;
  mz: { x: number; y: number; w: number; h: number; s: number } | null; mg: { x: number; y: number; r: number; z: number } | null;
  mk?: Mask | null;
  /** green screen: the key colour, how much around it goes (0.05-0.9), the colour shown behind */
  ck?: { c: string; tol: number; bg: string } | null;
  /** Curves: per channel (m = all three) 5 outputs at the inputs 0, ¼, ½, ¾, 1; HSL: per colour band [hue, saturation, lightness] -1..1 */
  cv?: Partial<Record<"m" | "r" | "g" | "b", number[]>> | null;
  hsl?: Partial<Record<string, number[]>> | null;
};
/** a mask on the shot (CapCut's Mask): its shape, centre, size, turn (degrees), soft edge, inverted, the colour outside it */
export type Mask = { s: string; x: number; y: number; w: number; h: number; a: number; f: number; inv: boolean; c: string };
export const MASKS: [string, string][] = [["circle", "Circle"], ["rect", "Rectangle"], ["heart", "Heart"], ["star", "Star"], ["split", "Split"], ["film", "Filmstrip"]];
export type ClipApi = { shotCs: () => ClipCs | null; shotSet: (p: Partial<ClipCs> | null) => void; shotSlip: (d: number) => boolean; shotTrim: (d: number) => boolean; shotExtract: () => unknown; shotReverse: () => Promise<boolean> };

const I = (d: string) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
/** every clip tool: [key, name, icon] (the phones' clip toolbar shows them too, components/studio/views.ts) */
export const CLIP_TOOLS: [string, string, string][] = [
  ["kf", "Keyframe", I('<path d="M12 3l5 9-5 9-5-9z"/><path d="M3 12h3M18 12h3" opacity=".5"/>')],
  ["vol", "Volume", I('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>')],
  ["extract", "Extract audio", I('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>')],
  ["crop", "Crop", I('<path d="M6 2v16h16M2 6h16v16"/>')],
  ["rev", "Reverse", I('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>')],
  ["rot", "Rotate", I('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>')],
  ["fh", "Mirror", I('<path d="M12 3v18M8 7L3 12l5 5zM16 7l5 5-5 5z"/>')],
  ["fv", "Flip", I('<path d="M3 12h18M7 8l5-5 5 5zM7 16l5 5 5-5z"/>')],
  ["fit", "Fit", I('<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="7" y="7" width="10" height="10"/>')],
  ["canvas", "Canvas", I('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 15l5-5 4 4 3-3 6 6"/>')],
  ["border", "Border", I('<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="6.5" y="6.5" width="11" height="11" rx="1"/>')],
  ["adjust", "Adjust", I('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>')],
  ["curve", "Speed curve", I('<path d="M3 18c4 0 4-12 9-12s5 12 9 12"/><circle cx="12" cy="6" r="1.5"/>')],
  ["smooth", "Smooth slow-mo", I('<path d="M3 17c3 0 3-4 6-4s3 4 6 4 3-4 6-4"/><path d="M3 9h3M9 9h3M15 9h3" opacity=".5"/>')],
  ["stab", "Stabilize", I('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M2 12h2M20 12h2M12 2v2M12 20v2"/>')],
  ["beauty", "Beauty", I('<circle cx="12" cy="10" r="6"/><path d="M9 9h.01M15 9h.01M9.5 12.5a3.5 3.5 0 0 0 5 0M6 21c1.5-3 4-4 6-4s4.5 1 6 4"/>')],
  ["fade", "Fade", I('<path d="M3 20L12 4l9 16z"/><path d="M12 4v16" stroke-dasharray="2 2"/>')],
  ["mosaic", "Mosaic", I('<rect x="3" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6"/><rect x="9" y="9" width="6" height="6"/><rect x="3" y="15" width="6" height="6"/><rect x="15" y="15" width="6" height="6"/>')],
  ["mask", "Mask", I('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" opacity=".35"/>')],
  ["curves", "Curves", I('<path d="M4 20C9 20 9 4 20 4"/><path d="M4 4v16h16" opacity=".4"/>')],
  ["hsl", "HSL", I('<circle cx="12" cy="12" r="9"/><path d="M12 3v9l7.8 4.5M12 12L4.2 16.5"/>')],
  ["chroma", "Chroma key", I('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 15l5-5 4 4 3-3 6 6" /><circle cx="16" cy="8" r="1.5"/>')],
  ["lens", "Magnifier", I('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M8 10.5h5M10.5 8v5"/>')],
  ["slip", "Slip", I('<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>')],
  ["trim", "Trim", I('<path d="M7 4v16M17 4v16M7 12h10"/>')],
];
