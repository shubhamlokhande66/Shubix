/** The filter library (2026-12-16, owner: "200+ filters on every tool"): one list for the website's studio
 * (components/studio/engine.ts GRADES) and the Android app's engine (engine/brain/host.ts values.GRADES), so a filter
 * looks the same everywhere and the AI, Ask Shubix and a person all pick from the same names.
 * A filter is only numbers for the studio shader (shaders.ts MAIN_FRAG): con / sat / bri (x1), warm (-1 cool .. +1
 * warm), lift (faded blacks), grain, vig (vignette), teal (teal & orange), mono (black and white), and a tint in the
 * shadows (tsh) and one in the highlights (thi): [r, g, b, amount], 0.5 is no change. New filters are data only:
 * no shader change, no new app build.
 * The first 36 (natural .. clean) stay in engine.ts as they were; this file adds the rest, by category. */

export interface Grade { con: number; sat: number; bri: number; teal: number; mono: number; grain: number; warm?: number; lift?: number; vig?: number; tsh?: number[]; thi?: number[] }
export interface CatalogFilter { id: string; name: string; cat: string; g: Grade }

/** the categories in the picker's order (the first 36 are "Essentials") */
export const FILTER_CATS: [string, string][] = [
  ["essentials", "Essentials"], ["portrait", "Portrait"], ["film", "Film"], ["cinematic", "Cinematic"], ["bw", "Black & white"], ["vintage", "Vintage"],
  ["moody", "Moody"], ["bright", "Bright & clean"], ["pop", "Vivid pop"], ["pastel", "Pastel"], ["neon", "Neon & night"], ["travel", "Travel"],
  ["nature", "Nature"], ["food", "Food"], ["festive", "Festive India"], ["wedding", "Wedding"], ["seasons", "Seasons"], ["city", "City & street"],
  ["fashion", "Fashion & beauty"], ["sport", "Gym & sport"], ["business", "Product & business"], ["duotone", "Duotone"],
];

/** the 36 filters engine.ts already has, in their category */
export const ESSENTIALS = ["natural", "vivid", "cine", "mono", "warmfilm", "cool", "retro", "moody", "wedding", "golden", "tealorange", "faded", "noir", "sepia", "cyber", "pastel",
  "dramatic", "summer", "night", "vintage", "matte", "punchy", "forest", "rose", "kodak", "fuji", "film90", "chrome", "bolly", "sunglow", "neon", "moon", "ice", "desert", "silver", "clean"];

// g(con, sat, bri, warm, lift, grain, vig, teal, shadow tint, highlight tint, mono)
const g = (con: number, sat: number, bri: number, warm = 0, lift = 0, grain = 0, vig = 0, teal = 0, tsh?: number[], thi?: number[], mono = 0): Grade =>
  ({ con, sat, bri, teal, mono, grain, ...(warm ? { warm } : {}), ...(lift ? { lift } : {}), ...(vig ? { vig } : {}), ...(tsh ? { tsh } : {}), ...(thi ? { thi } : {}) });
const bw = (con: number, bri: number, lift = 0, grain = 0, vig = 0, tsh?: number[], thi?: number[]) => g(con, 1, bri, 0, lift, grain, vig, 0, tsh, thi, 1);

const LIST: [string, [string, string, Grade][]][] = [
  ["portrait", [
    ["por-soft", "Soft skin", g(0.94, 0.96, 1.04, 0.15, 0.04, 0, 0, 0, undefined, [0.56, 0.5, 0.48, 0.2])],
    ["por-peach", "Peach", g(1.0, 1.02, 1.03, 0.3, 0.03, 0, 0, 0, [0.56, 0.48, 0.46, 0.25], [0.58, 0.5, 0.45, 0.3])],
    ["por-rosy", "Rosy cheeks", g(1.02, 1.05, 1.03, 0.1, 0.02, 0, 0, 0, undefined, [0.6, 0.47, 0.5, 0.3])],
    ["por-honey", "Honey", g(1.04, 1.06, 1.02, 0.5, 0.03, 0.02, 0.15, 0, undefined, [0.6, 0.53, 0.4, 0.3])],
    ["por-porcelain", "Porcelain", g(0.96, 0.82, 1.06, -0.1, 0.06, 0, 0, 0, undefined, [0.5, 0.5, 0.54, 0.2])],
    ["por-glow", "Warm glow", g(1.02, 1.04, 1.05, 0.35, 0.05, 0, 0.1, 0, undefined, [0.6, 0.52, 0.44, 0.25])],
    ["por-bronze", "Bronze", g(1.1, 1.0, 0.98, 0.55, 0.02, 0.03, 0.25, 0, [0.52, 0.46, 0.42, 0.35], [0.62, 0.52, 0.4, 0.3])],
    ["por-studio", "Studio light", g(1.08, 0.98, 1.03, 0.05, 0, 0, 0.2, 0)],
    ["por-golden", "Golden skin", g(1.04, 1.08, 1.03, 0.45, 0.02, 0, 0.1, 0, undefined, [0.62, 0.54, 0.4, 0.3])],
    ["por-blush", "Blush", g(0.98, 0.95, 1.04, 0.05, 0.05, 0, 0, 0, [0.54, 0.46, 0.52, 0.3], [0.6, 0.48, 0.52, 0.25])],
  ]],
  ["film", [
    ["flm-portra", "Portrait 400", g(0.98, 0.92, 1.02, 0.25, 0.06, 0.06, 0.1, 0, [0.48, 0.52, 0.52, 0.25], [0.6, 0.53, 0.46, 0.25])],
    ["flm-gold", "Gold 200", g(1.04, 1.1, 1.02, 0.45, 0.05, 0.07, 0.15, 0, [0.5, 0.48, 0.44, 0.25], [0.62, 0.55, 0.4, 0.35])],
    ["flm-ektar", "Ektar vivid", g(1.12, 1.25, 1.0, 0.2, 0.02, 0.04, 0.15, 0)],
    ["flm-superia", "Superia", g(1.04, 1.02, 1.0, -0.1, 0.05, 0.07, 0.1, 0, [0.44, 0.56, 0.5, 0.35], [0.54, 0.56, 0.5, 0.15])],
    ["flm-velvia", "Velvia", g(1.18, 1.32, 0.98, 0.05, 0, 0.03, 0.2, 0)],
    ["flm-800t", "Tungsten 800", g(1.08, 0.95, 0.96, -0.45, 0.06, 0.09, 0.2, 0, [0.42, 0.5, 0.62, 0.45], [0.62, 0.5, 0.48, 0.25])],
    ["flm-expired", "Expired film", g(0.9, 0.78, 1.03, 0.3, 0.13, 0.12, 0.3, 0, [0.5, 0.42, 0.56, 0.4], [0.6, 0.56, 0.42, 0.35])],
    ["flm-slide", "Slide film", g(1.22, 1.18, 0.98, 0.0, 0, 0.04, 0.3, 0, [0.44, 0.48, 0.58, 0.3])],
    ["flm-pro160", "Pro 160", g(0.96, 0.88, 1.03, 0.05, 0.05, 0.05, 0, 0, [0.48, 0.54, 0.52, 0.2], [0.54, 0.54, 0.5, 0.15])],
    ["flm-cine", "Cine stock", g(1.06, 0.9, 0.98, 0.1, 0.07, 0.08, 0.25, 0.35)],
  ]],
  ["cinematic", [
    ["cin-blockbuster", "Blockbuster", g(1.2, 1.05, 0.98, 0, 0.02, 0.04, 0.3, 1.0)],
    ["cin-thriller", "Thriller", g(1.25, 0.75, 0.92, -0.2, 0.02, 0.06, 0.5, 0.2, [0.42, 0.54, 0.54, 0.4])],
    ["cin-bleach", "Bleach bypass", g(1.4, 0.55, 0.98, 0, 0, 0.06, 0.35, 0)],
    ["cin-scifi", "Sci-fi blue", g(1.18, 0.85, 0.95, -0.55, 0.03, 0.04, 0.4, 0, [0.4, 0.5, 0.64, 0.5], [0.48, 0.56, 0.6, 0.25])],
    ["cin-epic", "Desert epic", g(1.15, 0.95, 1.0, 0.65, 0.03, 0.05, 0.35, 0.3, undefined, [0.64, 0.54, 0.38, 0.4])],
    ["cin-arctic", "Arctic", g(1.08, 0.7, 1.04, -0.7, 0.06, 0.03, 0.2, 0, [0.44, 0.52, 0.6, 0.35])],
    ["cin-western", "Western", g(1.12, 0.8, 1.0, 0.6, 0.05, 0.08, 0.4, 0, [0.52, 0.46, 0.4, 0.4], [0.62, 0.54, 0.4, 0.35])],
    ["cin-heist", "Heist", g(1.22, 0.85, 0.94, -0.1, 0.02, 0.05, 0.45, 0.6, [0.42, 0.52, 0.52, 0.35])],
    ["cin-drama", "Drama gold", g(1.28, 0.9, 0.96, 0.4, 0.02, 0.05, 0.5, 0.2, undefined, [0.62, 0.53, 0.4, 0.35])],
    ["cin-indie", "Indie fade", g(0.92, 0.8, 1.0, 0.1, 0.12, 0.07, 0.2, 0.25, [0.46, 0.5, 0.56, 0.3])],
  ]],
  ["bw", [
    ["bw-classic", "Classic B&W", bw(1.15, 1.0, 0, 0.05)],
    ["bw-high", "High contrast", bw(1.6, 0.98, 0, 0.06, 0.3)],
    ["bw-soft", "Soft grey", bw(0.85, 1.03, 0.1, 0.03)],
    ["bw-screen", "Silver screen", bw(1.3, 0.98, 0.03, 0.1, 0.45)],
    ["bw-ink", "Ink", bw(1.8, 0.95, 0, 0, 0.2)],
    ["bw-charcoal", "Charcoal", bw(1.2, 0.9, 0.06, 0.08, 0.4)],
    ["bw-warm", "Warm tone", bw(1.1, 1.0, 0.04, 0.06, 0.2, [0.56, 0.5, 0.44, 0.5], [0.58, 0.52, 0.46, 0.4])],
    ["bw-cool", "Cool tone", bw(1.12, 1.0, 0.03, 0.05, 0.2, [0.44, 0.5, 0.58, 0.5], [0.48, 0.5, 0.56, 0.35])],
    ["bw-news", "Newspaper", bw(1.35, 1.0, 0.05, 0.14, 0.15)],
    ["bw-lith", "Lith print", bw(1.45, 0.96, 0, 0.09, 0.4, [0.52, 0.48, 0.44, 0.6], [0.6, 0.54, 0.46, 0.45])],
  ]],
  ["vintage", [
    ["vin-70s", "70s", g(0.95, 0.85, 1.0, 0.5, 0.1, 0.1, 0.35, 0, [0.52, 0.48, 0.4, 0.4], [0.62, 0.55, 0.42, 0.35])],
    ["vin-80s", "80s", g(1.05, 1.1, 1.0, 0.15, 0.08, 0.08, 0.3, 0, [0.54, 0.44, 0.58, 0.4], [0.58, 0.54, 0.5, 0.2])],
    ["vin-90s", "90s", g(1.0, 0.95, 1.01, 0.2, 0.08, 0.1, 0.3, 0, [0.48, 0.52, 0.5, 0.3])],
    ["vin-polaroid", "Instant photo", g(0.92, 0.85, 1.05, 0.25, 0.12, 0.06, 0.3, 0, [0.46, 0.52, 0.56, 0.35], [0.6, 0.56, 0.46, 0.3])],
    ["vin-memory", "Faded memory", g(0.86, 0.7, 1.04, 0.3, 0.15, 0.08, 0.35, 0)],
    ["vin-oldphoto", "Old photo", g(0.95, 0.45, 1.0, 0.55, 0.1, 0.12, 0.45, 0, [0.56, 0.48, 0.4, 0.5], [0.6, 0.54, 0.44, 0.45])],
    ["vin-sunbleach", "Sun-bleached", g(0.88, 0.75, 1.07, 0.4, 0.13, 0.05, 0.1, 0, undefined, [0.6, 0.56, 0.48, 0.3])],
    ["vin-cross", "Cross process", g(1.15, 1.15, 1.0, 0, 0.05, 0.06, 0.3, 0, [0.42, 0.56, 0.6, 0.5], [0.62, 0.6, 0.4, 0.45])],
    ["vin-lomo", "Lomo", g(1.25, 1.2, 0.98, 0.1, 0, 0.06, 0.6, 0)],
    ["vin-instant", "Instant", g(0.96, 0.9, 1.03, -0.1, 0.1, 0.05, 0.25, 0, [0.44, 0.54, 0.54, 0.3], [0.58, 0.56, 0.48, 0.2])],
  ]],
  ["moody", [
    ["moo-forest", "Dark forest", g(1.18, 0.7, 0.9, -0.1, 0.03, 0.05, 0.45, 0, [0.42, 0.54, 0.46, 0.45])],
    ["moo-storm", "Storm", g(1.2, 0.6, 0.9, -0.35, 0.04, 0.06, 0.5, 0, [0.44, 0.5, 0.56, 0.4])],
    ["moo-melancholy", "Melancholy", g(1.05, 0.55, 0.94, -0.2, 0.08, 0.06, 0.4, 0)],
    ["moo-smoke", "Smoke", g(0.95, 0.5, 0.96, 0, 0.12, 0.08, 0.35, 0)],
    ["moo-shadow", "Shadow", g(1.3, 0.8, 0.86, 0, 0, 0.05, 0.6, 0)],
    ["moo-rain", "Rainy day", g(1.05, 0.7, 0.95, -0.45, 0.06, 0.04, 0.3, 0, [0.44, 0.5, 0.56, 0.35])],
    ["moo-midnight", "Midnight blue", g(1.15, 0.75, 0.85, -0.6, 0.04, 0.05, 0.5, 0, [0.38, 0.44, 0.64, 0.55])],
    ["moo-teal", "Deep teal", g(1.18, 0.85, 0.92, -0.2, 0.03, 0.04, 0.45, 0.6, [0.4, 0.54, 0.54, 0.45])],
    ["moo-ash", "Ash", g(1.0, 0.4, 0.96, 0, 0.1, 0.07, 0.35, 0)],
    ["moo-dusk", "Dusk", g(1.12, 0.85, 0.9, 0.2, 0.04, 0.04, 0.45, 0, [0.48, 0.44, 0.58, 0.45], [0.62, 0.5, 0.42, 0.3])],
  ]],
  ["bright", [
    ["brt-airy", "Airy", g(0.92, 0.9, 1.08, 0.05, 0.08, 0, 0, 0)],
    ["brt-fresh", "Fresh", g(1.04, 1.08, 1.06, -0.1, 0.03, 0, 0, 0, undefined, [0.5, 0.54, 0.52, 0.15])],
    ["brt-crisp", "Crisp", g(1.14, 1.05, 1.04, 0, 0, 0, 0, 0)],
    ["brt-daylight", "Daylight", g(1.06, 1.06, 1.05, 0.15, 0.02, 0, 0, 0)],
    ["brt-white", "White", g(0.96, 0.85, 1.08, -0.15, 0.06, 0, 0, 0, undefined, [0.5, 0.5, 0.54, 0.15])],
    ["brt-glowup", "Glow up", g(1.0, 1.08, 1.07, 0.25, 0.05, 0, 0, 0, undefined, [0.58, 0.52, 0.48, 0.2])],
    ["brt-pop", "Clean pop", g(1.1, 1.15, 1.05, 0.05, 0.01, 0, 0, 0)],
    ["brt-morning", "Morning", g(1.0, 1.0, 1.06, 0.3, 0.05, 0, 0, 0, undefined, [0.6, 0.55, 0.46, 0.2])],
    ["brt-soft", "Soft bright", g(0.94, 0.96, 1.07, 0.1, 0.06, 0, 0, 0)],
    ["brt-pure", "Pure", g(1.05, 1.0, 1.06, -0.05, 0.02, 0, 0, 0)],
  ]],
  ["pop", [
    ["pop-pop", "Pop", g(1.18, 1.3, 1.03, 0.05, 0, 0, 0, 0)],
    ["pop-candy", "Candy", g(1.12, 1.3, 1.04, 0, 0.03, 0, 0, 0, [0.56, 0.44, 0.58, 0.3], [0.6, 0.5, 0.56, 0.2])],
    ["pop-juicy", "Juicy", g(1.15, 1.35, 1.02, 0.25, 0, 0, 0.1, 0)],
    ["pop-tropical", "Tropical", g(1.12, 1.3, 1.03, 0.1, 0, 0, 0, 0, [0.44, 0.56, 0.54, 0.35], [0.6, 0.56, 0.42, 0.25])],
    ["pop-electric", "Electric", g(1.2, 1.35, 1.0, -0.2, 0, 0.02, 0.15, 0, [0.46, 0.44, 0.62, 0.35])],
    ["pop-rainbow", "Rainbow", g(1.1, 1.4, 1.03, 0, 0, 0, 0, 0)],
    ["pop-super", "Super vivid", g(1.25, 1.4, 1.02, 0.05, 0, 0.01, 0.1, 0)],
    ["pop-boost", "Colour boost", g(1.08, 1.25, 1.02, 0, 0, 0, 0, 0)],
    ["pop-fruit", "Fruit", g(1.12, 1.3, 1.03, 0.35, 0, 0, 0, 0, undefined, [0.62, 0.52, 0.42, 0.25])],
    ["pop-bold", "Bold", g(1.32, 1.25, 1.0, 0, 0, 0.02, 0.25, 0)],
  ]],
  ["pastel", [
    ["pas-cotton", "Cotton candy", g(0.88, 0.75, 1.07, 0, 0.12, 0, 0, 0, [0.56, 0.46, 0.58, 0.35], [0.56, 0.5, 0.58, 0.3])],
    ["pas-mint", "Mint", g(0.9, 0.75, 1.06, -0.15, 0.1, 0, 0, 0, [0.46, 0.58, 0.54, 0.35], [0.5, 0.58, 0.54, 0.25])],
    ["pas-lavender", "Lavender", g(0.9, 0.72, 1.06, -0.05, 0.11, 0, 0, 0, [0.52, 0.46, 0.6, 0.4], [0.54, 0.5, 0.6, 0.3])],
    ["pas-peach", "Peach cream", g(0.9, 0.78, 1.07, 0.3, 0.11, 0, 0, 0, undefined, [0.62, 0.54, 0.48, 0.3])],
    ["pas-baby", "Baby blue", g(0.9, 0.75, 1.07, -0.4, 0.1, 0, 0, 0, [0.46, 0.52, 0.6, 0.35])],
    ["pas-lemon", "Lemon", g(0.9, 0.8, 1.07, 0.2, 0.1, 0, 0, 0, undefined, [0.58, 0.58, 0.44, 0.3])],
    ["pas-dreamy", "Dreamy", g(0.86, 0.8, 1.08, 0.1, 0.13, 0.02, 0.15, 0, [0.54, 0.48, 0.58, 0.3], [0.58, 0.54, 0.54, 0.2])],
    ["pas-pink", "Soft pink", g(0.9, 0.8, 1.06, 0.05, 0.1, 0, 0, 0, [0.58, 0.46, 0.52, 0.35], [0.6, 0.5, 0.54, 0.25])],
    ["pas-sorbet", "Sorbet", g(0.92, 0.85, 1.06, 0.2, 0.1, 0, 0, 0, [0.56, 0.48, 0.54, 0.3], [0.6, 0.56, 0.46, 0.3])],
    ["pas-cloud", "Cloud", g(0.85, 0.65, 1.08, 0, 0.14, 0, 0, 0)],
  ]],
  ["neon", [
    ["neo-cyberpunk", "Cyberpunk", g(1.2, 1.3, 0.96, 0, 0.02, 0.03, 0.4, 0, [0.46, 0.4, 0.64, 0.55], [0.64, 0.42, 0.58, 0.45])],
    ["neo-vapor", "Vaporwave", g(1.05, 1.15, 1.02, 0, 0.08, 0.02, 0.2, 0, [0.5, 0.42, 0.62, 0.5], [0.62, 0.46, 0.58, 0.4])],
    ["neo-club", "Club", g(1.25, 1.3, 0.92, -0.1, 0, 0.04, 0.5, 0, [0.48, 0.38, 0.64, 0.55])],
    ["neo-city", "City lights", g(1.15, 1.15, 0.95, 0.2, 0.02, 0.04, 0.4, 0.5, [0.4, 0.48, 0.6, 0.45])],
    ["neo-pink", "Neon pink", g(1.18, 1.3, 0.98, 0, 0, 0.02, 0.35, 0, [0.6, 0.4, 0.56, 0.5], [0.64, 0.46, 0.56, 0.4])],
    ["neo-blue", "Neon blue", g(1.18, 1.2, 0.96, -0.5, 0, 0.02, 0.35, 0, [0.38, 0.48, 0.66, 0.55], [0.46, 0.56, 0.64, 0.35])],
    ["neo-arcade", "Arcade", g(1.22, 1.35, 1.0, 0, 0, 0.03, 0.3, 0, [0.44, 0.4, 0.62, 0.45], [0.46, 0.62, 0.56, 0.35])],
    ["neo-synth", "Synthwave", g(1.15, 1.25, 0.97, 0.1, 0.04, 0.03, 0.4, 0, [0.52, 0.38, 0.62, 0.55], [0.64, 0.5, 0.44, 0.4])],
    ["neo-drive", "Night drive", g(1.2, 1.0, 0.9, -0.3, 0.02, 0.05, 0.5, 0.4, [0.38, 0.46, 0.64, 0.5])],
    ["neo-glow", "Neon glow", g(1.1, 1.3, 1.02, 0, 0.04, 0.02, 0.25, 0, [0.42, 0.56, 0.62, 0.4], [0.62, 0.44, 0.6, 0.35])],
  ]],
  ["travel", [
    ["trv-beach", "Beach", g(1.08, 1.2, 1.05, 0.15, 0.02, 0, 0, 0, [0.44, 0.56, 0.58, 0.35], [0.6, 0.56, 0.46, 0.2])],
    ["trv-mountain", "Mountain", g(1.12, 1.0, 1.0, -0.25, 0.03, 0.02, 0.2, 0, [0.44, 0.5, 0.58, 0.3])],
    ["trv-desert", "Desert gold", g(1.1, 1.05, 1.02, 0.6, 0.04, 0.03, 0.2, 0, undefined, [0.64, 0.54, 0.4, 0.35])],
    ["trv-sea", "Tropical sea", g(1.1, 1.25, 1.03, -0.15, 0.02, 0, 0, 0, [0.4, 0.56, 0.6, 0.45])],
    ["trv-oldtown", "Old town", g(1.04, 0.9, 1.0, 0.35, 0.06, 0.05, 0.3, 0, [0.5, 0.48, 0.44, 0.3], [0.6, 0.54, 0.44, 0.3])],
    ["trv-snow", "Snow trip", g(1.06, 0.85, 1.06, -0.5, 0.04, 0, 0.1, 0, [0.46, 0.5, 0.58, 0.3])],
    ["trv-safari", "Safari", g(1.12, 0.95, 1.0, 0.5, 0.03, 0.04, 0.3, 0.2, undefined, [0.62, 0.56, 0.4, 0.3])],
    ["trv-island", "Island", g(1.1, 1.22, 1.04, 0.1, 0.02, 0, 0, 0.3)],
    ["trv-road", "Road trip", g(1.08, 0.95, 1.01, 0.3, 0.07, 0.05, 0.25, 0.3)],
    ["trv-lake", "Lake", g(1.04, 1.0, 1.02, -0.3, 0.05, 0.02, 0.1, 0, [0.44, 0.54, 0.56, 0.35])],
  ]],
  ["nature", [
    ["nat-lush", "Lush green", g(1.1, 1.18, 1.0, 0, 0, 0, 0.1, 0, [0.46, 0.58, 0.46, 0.35], [0.54, 0.58, 0.46, 0.2])],
    ["nat-autumn", "Autumn", g(1.08, 1.1, 0.99, 0.55, 0.03, 0.03, 0.2, 0, [0.54, 0.46, 0.4, 0.35], [0.64, 0.52, 0.4, 0.35])],
    ["nat-spring", "Spring", g(1.02, 1.12, 1.05, 0.1, 0.05, 0, 0, 0, undefined, [0.56, 0.58, 0.48, 0.25])],
    ["nat-garden", "Garden", g(1.06, 1.15, 1.03, 0.15, 0.03, 0, 0.05, 0, [0.46, 0.56, 0.48, 0.3])],
    ["nat-monsoon", "Monsoon", g(1.08, 0.95, 0.97, -0.3, 0.04, 0.03, 0.3, 0, [0.42, 0.56, 0.52, 0.4])],
    ["nat-sky", "Sky blue", g(1.06, 1.1, 1.03, -0.35, 0.02, 0, 0, 0, undefined, [0.48, 0.54, 0.6, 0.3])],
    ["nat-sunset", "Sunset orange", g(1.12, 1.2, 1.0, 0.65, 0.02, 0.02, 0.25, 0, [0.54, 0.44, 0.52, 0.35], [0.66, 0.52, 0.38, 0.4])],
    ["nat-sunrise", "Sunrise", g(1.04, 1.1, 1.04, 0.4, 0.05, 0, 0.1, 0, [0.52, 0.46, 0.56, 0.3], [0.62, 0.54, 0.44, 0.3])],
    ["nat-meadow", "Meadow", g(1.0, 1.08, 1.05, 0.25, 0.06, 0.02, 0, 0, undefined, [0.58, 0.58, 0.44, 0.25])],
    ["nat-ocean", "Ocean", g(1.1, 1.15, 1.0, -0.45, 0.02, 0, 0.15, 0, [0.38, 0.52, 0.62, 0.45])],
  ]],
  ["food", [
    ["fod-tasty", "Tasty", g(1.1, 1.25, 1.04, 0.3, 0, 0, 0.1, 0)],
    ["fod-warm", "Warm meal", g(1.08, 1.15, 1.03, 0.5, 0.02, 0, 0.15, 0, undefined, [0.62, 0.54, 0.42, 0.25])],
    ["fod-salad", "Fresh salad", g(1.08, 1.22, 1.05, 0, 0, 0, 0, 0, undefined, [0.52, 0.58, 0.46, 0.2])],
    ["fod-dessert", "Dessert", g(1.0, 1.1, 1.06, 0.15, 0.06, 0, 0, 0, [0.56, 0.48, 0.52, 0.25])],
    ["fod-coffee", "Coffee", g(1.12, 0.9, 0.97, 0.45, 0.04, 0.03, 0.3, 0, [0.52, 0.46, 0.42, 0.35])],
    ["fod-street", "Street food", g(1.15, 1.2, 1.02, 0.35, 0, 0.02, 0.2, 0)],
    ["fod-bakery", "Bakery", g(1.02, 1.05, 1.05, 0.45, 0.06, 0.02, 0.1, 0, undefined, [0.62, 0.55, 0.44, 0.3])],
    ["fod-fruit", "Juicy fruit", g(1.1, 1.3, 1.04, 0.15, 0, 0, 0, 0)],
    ["fod-spice", "Spice", g(1.14, 1.2, 1.0, 0.55, 0, 0.02, 0.25, 0, [0.54, 0.44, 0.4, 0.3])],
    ["fod-chai", "Chai", g(1.06, 0.95, 1.01, 0.55, 0.06, 0.03, 0.2, 0, [0.52, 0.46, 0.42, 0.3], [0.62, 0.54, 0.44, 0.3])],
  ]],
  ["festive", [
    ["fes-diwali", "Diwali gold", g(1.14, 1.2, 1.0, 0.6, 0, 0.02, 0.35, 0, [0.5, 0.42, 0.4, 0.3], [0.66, 0.54, 0.36, 0.45])],
    ["fes-holi", "Holi colours", g(1.15, 1.4, 1.04, 0.05, 0, 0, 0, 0)],
    ["fes-haldi", "Haldi", g(1.06, 1.2, 1.05, 0.5, 0.03, 0, 0.1, 0, undefined, [0.62, 0.6, 0.38, 0.4])],
    ["fes-mehendi", "Mehendi", g(1.08, 1.1, 1.0, 0.3, 0.02, 0.02, 0.2, 0, [0.46, 0.56, 0.44, 0.35], [0.6, 0.56, 0.42, 0.25])],
    ["fes-shaadi", "Shaadi red", g(1.12, 1.25, 1.0, 0.35, 0, 0.02, 0.25, 0, [0.58, 0.42, 0.42, 0.35], [0.62, 0.52, 0.42, 0.3])],
    ["fes-navratri", "Navratri", g(1.18, 1.35, 1.02, 0.2, 0, 0, 0.15, 0, [0.56, 0.42, 0.56, 0.3])],
    ["fes-ganpati", "Ganpati", g(1.12, 1.25, 1.02, 0.45, 0, 0.02, 0.2, 0, [0.58, 0.44, 0.42, 0.3], [0.64, 0.54, 0.38, 0.35])],
    ["fes-eid", "Eid moon", g(1.1, 1.0, 0.98, -0.2, 0.03, 0.02, 0.3, 0, [0.42, 0.5, 0.58, 0.35], [0.62, 0.56, 0.44, 0.3])],
    ["fes-rangoli", "Rangoli", g(1.12, 1.38, 1.03, 0.1, 0, 0, 0.05, 0)],
    ["fes-dhol", "Dhol night", g(1.2, 1.2, 0.94, 0.4, 0, 0.04, 0.45, 0, [0.5, 0.42, 0.52, 0.35], [0.64, 0.52, 0.4, 0.35])],
  ]],
  ["wedding", [
    ["wed-ivory", "Ivory", g(0.95, 0.88, 1.06, 0.2, 0.06, 0, 0.05, 0, undefined, [0.58, 0.55, 0.5, 0.25])],
    ["wed-romance", "Romance", g(0.98, 0.95, 1.04, 0.25, 0.06, 0.02, 0.2, 0, [0.56, 0.46, 0.52, 0.3], [0.6, 0.52, 0.5, 0.25])],
    ["wed-royal", "Royal", g(1.15, 1.1, 0.98, 0.4, 0.02, 0.03, 0.35, 0, [0.5, 0.42, 0.5, 0.35], [0.64, 0.54, 0.38, 0.4])],
    ["wed-vows", "Golden vows", g(1.05, 1.08, 1.03, 0.55, 0.04, 0.02, 0.2, 0, undefined, [0.64, 0.55, 0.4, 0.35])],
    ["wed-blush", "Blush wedding", g(0.95, 0.9, 1.05, 0.1, 0.07, 0, 0.1, 0, [0.56, 0.46, 0.52, 0.3], [0.6, 0.52, 0.54, 0.25])],
    ["wed-film", "Film wedding", g(1.0, 0.9, 1.02, 0.3, 0.08, 0.07, 0.25, 0.2)],
    ["wed-pastel", "Pastel wedding", g(0.9, 0.8, 1.06, 0.15, 0.1, 0, 0.05, 0, [0.54, 0.5, 0.56, 0.3], [0.6, 0.56, 0.52, 0.25])],
    ["wed-sangeet", "Sangeet", g(1.15, 1.25, 1.0, 0.3, 0, 0.02, 0.3, 0, [0.54, 0.42, 0.58, 0.35])],
    ["wed-reception", "Reception night", g(1.18, 1.05, 0.94, 0.35, 0.02, 0.04, 0.45, 0, [0.46, 0.44, 0.58, 0.4], [0.64, 0.54, 0.4, 0.35])],
    ["wed-pheras", "Pheras", g(1.1, 1.12, 1.0, 0.6, 0.02, 0.03, 0.3, 0, [0.54, 0.44, 0.4, 0.3], [0.66, 0.54, 0.38, 0.4])],
  ]],
  ["seasons", [
    ["sea-summer", "Summer heat", g(1.1, 1.2, 1.05, 0.55, 0.02, 0, 0.1, 0, undefined, [0.64, 0.56, 0.4, 0.3])],
    ["sea-winter", "Winter cold", g(1.06, 0.8, 1.04, -0.65, 0.05, 0.02, 0.2, 0, [0.42, 0.5, 0.6, 0.4])],
    ["sea-rain", "Monsoon rain", g(1.08, 0.88, 0.97, -0.35, 0.05, 0.04, 0.3, 0, [0.42, 0.54, 0.54, 0.4])],
    ["sea-spring", "Spring bloom", g(1.0, 1.15, 1.06, 0.1, 0.06, 0, 0, 0, [0.54, 0.48, 0.54, 0.25], [0.56, 0.58, 0.48, 0.2])],
    ["sea-autumn", "Autumn leaves", g(1.1, 1.12, 0.99, 0.6, 0.03, 0.03, 0.25, 0, [0.56, 0.46, 0.4, 0.35], [0.64, 0.52, 0.38, 0.35])],
    ["sea-fog", "Foggy", g(0.82, 0.7, 1.05, -0.1, 0.16, 0.03, 0.1, 0)],
    ["sea-gold", "Golden autumn", g(1.08, 1.05, 1.02, 0.7, 0.04, 0.03, 0.2, 0, undefined, [0.66, 0.56, 0.38, 0.4])],
    ["sea-frost", "Frost", g(1.04, 0.7, 1.06, -0.55, 0.08, 0, 0.1, 0, [0.46, 0.52, 0.58, 0.3], [0.5, 0.54, 0.58, 0.2])],
    ["sea-heat", "Heatwave", g(1.15, 1.1, 1.04, 0.7, 0, 0.02, 0.2, 0, [0.56, 0.46, 0.4, 0.35])],
    ["sea-breeze", "Breeze", g(1.0, 1.0, 1.06, -0.2, 0.06, 0, 0, 0, undefined, [0.5, 0.56, 0.56, 0.2])],
  ]],
  ["city", [
    ["cty-urban", "Urban", g(1.18, 0.8, 0.98, -0.1, 0.03, 0.04, 0.3, 0.4)],
    ["cty-street", "Street", g(1.22, 0.85, 0.97, 0.1, 0.02, 0.06, 0.35, 0)],
    ["cty-concrete", "Concrete", g(1.1, 0.55, 1.0, -0.05, 0.06, 0.05, 0.25, 0)],
    ["cty-rooftop", "Rooftop", g(1.12, 1.0, 1.0, 0.4, 0.04, 0.03, 0.25, 0.3)],
    ["cty-metro", "Metro", g(1.15, 0.85, 0.96, -0.3, 0.04, 0.05, 0.35, 0, [0.42, 0.54, 0.54, 0.4])],
    ["cty-downtown", "Downtown", g(1.2, 0.95, 0.97, 0, 0.02, 0.04, 0.35, 0.7)],
    ["cty-grit", "Grit", g(1.35, 0.7, 0.95, 0.05, 0, 0.1, 0.45, 0)],
    ["cty-alley", "Alley", g(1.2, 0.75, 0.9, -0.2, 0.03, 0.07, 0.5, 0, [0.44, 0.52, 0.52, 0.35])],
    ["cty-skyline", "Skyline", g(1.12, 1.05, 1.0, -0.2, 0.02, 0.02, 0.2, 0.5)],
    ["cty-traffic", "Traffic lights", g(1.15, 1.2, 0.96, 0.3, 0.02, 0.04, 0.4, 0, [0.42, 0.46, 0.6, 0.4], [0.64, 0.5, 0.42, 0.35])],
  ]],
  ["fashion", [
    ["fsh-editorial", "Editorial", g(1.15, 0.8, 1.02, 0, 0.04, 0.02, 0.25, 0)],
    ["fsh-glam", "Glam", g(1.12, 1.1, 1.04, 0.25, 0.02, 0, 0.2, 0, undefined, [0.62, 0.52, 0.48, 0.25])],
    ["fsh-magazine", "Magazine", g(1.2, 1.05, 1.03, 0.05, 0, 0, 0.15, 0)],
    ["fsh-runway", "Runway", g(1.25, 0.9, 0.98, -0.1, 0.02, 0.02, 0.4, 0)],
    ["fsh-luxe", "Luxe", g(1.15, 0.95, 0.98, 0.35, 0.03, 0.02, 0.35, 0, [0.48, 0.46, 0.46, 0.3], [0.62, 0.54, 0.42, 0.3])],
    ["fsh-matte", "Matte beauty", g(0.95, 0.9, 1.03, 0.15, 0.11, 0.02, 0.1, 0)],
    ["fsh-velvet", "Velvet", g(1.1, 1.0, 0.96, 0.1, 0.03, 0.03, 0.35, 0, [0.54, 0.42, 0.52, 0.4])],
    ["fsh-gloss", "Gloss", g(1.18, 1.15, 1.05, 0.05, 0, 0, 0.1, 0)],
    ["fsh-nude", "Nude", g(0.98, 0.85, 1.04, 0.35, 0.06, 0, 0.05, 0, [0.54, 0.48, 0.46, 0.25], [0.6, 0.53, 0.48, 0.25])],
    ["fsh-chic", "Chic", g(1.08, 0.75, 1.03, -0.05, 0.06, 0.02, 0.2, 0, [0.48, 0.5, 0.54, 0.25])],
  ]],
  ["sport", [
    ["spt-gym", "Gym grit", g(1.35, 0.8, 0.96, 0.05, 0, 0.06, 0.45, 0)],
    ["spt-hustle", "Hustle", g(1.3, 0.9, 0.97, 0.2, 0, 0.05, 0.4, 0.4)],
    ["spt-sweat", "Sweat", g(1.25, 1.0, 1.0, 0.4, 0, 0.04, 0.35, 0)],
    ["spt-stadium", "Stadium", g(1.18, 1.15, 1.02, -0.1, 0, 0.02, 0.25, 0.3)],
    ["spt-power", "Power", g(1.4, 1.05, 0.96, 0, 0, 0.04, 0.5, 0)],
    ["spt-action", "Action", g(1.28, 1.1, 0.98, 0, 0.02, 0.04, 0.35, 0.8)],
    ["spt-ride", "Ride", g(1.2, 0.95, 0.98, 0.3, 0.03, 0.05, 0.35, 0.5)],
    ["spt-track", "Track", g(1.15, 1.1, 1.02, 0.2, 0.02, 0.02, 0.2, 0)],
    ["spt-steel", "Steel", g(1.3, 0.6, 0.98, -0.35, 0.02, 0.05, 0.4, 0, [0.44, 0.5, 0.56, 0.35])],
    ["spt-champion", "Champion", g(1.22, 1.12, 1.0, 0.5, 0, 0.03, 0.4, 0, undefined, [0.64, 0.54, 0.38, 0.35])],
  ]],
  ["business", [
    ["biz-white", "Product white", g(1.08, 1.02, 1.08, -0.05, 0.02, 0, 0, 0)],
    ["biz-catalog", "Catalogue", g(1.1, 1.05, 1.05, 0, 0.01, 0, 0, 0)],
    ["biz-showroom", "Showroom", g(1.15, 1.1, 1.03, 0.1, 0, 0, 0.15, 0)],
    ["biz-estate", "Real estate", g(1.06, 1.1, 1.07, 0.15, 0.03, 0, 0, 0, undefined, [0.56, 0.55, 0.5, 0.15])],
    ["biz-car", "Car shine", g(1.25, 1.15, 1.0, -0.1, 0, 0, 0.3, 0.3)],
    ["biz-jewel", "Jewellery", g(1.2, 1.1, 1.03, 0.35, 0, 0, 0.3, 0, undefined, [0.64, 0.56, 0.42, 0.3])],
    ["biz-produce", "Fresh produce", g(1.1, 1.25, 1.05, 0.05, 0, 0, 0, 0)],
    ["biz-tech", "Tech", g(1.15, 0.9, 1.02, -0.4, 0.02, 0, 0.2, 0, [0.44, 0.5, 0.58, 0.3])],
    ["biz-shop", "Clean shop", g(1.06, 1.05, 1.06, 0.05, 0.02, 0, 0, 0)],
    ["biz-luxury", "Luxury", g(1.22, 0.95, 0.96, 0.3, 0.02, 0.02, 0.45, 0, [0.46, 0.46, 0.48, 0.3], [0.62, 0.54, 0.42, 0.3])],
  ]],
  ["duotone", [
    ["duo-tealpink", "Teal & pink", g(1.1, 0.9, 1.0, 0, 0.04, 0.02, 0.2, 0, [0.36, 0.58, 0.6, 0.7], [0.66, 0.44, 0.56, 0.6])],
    ["duo-purplegold", "Purple & gold", g(1.12, 0.9, 1.0, 0, 0.04, 0.02, 0.25, 0, [0.5, 0.36, 0.64, 0.7], [0.68, 0.56, 0.34, 0.6])],
    ["duo-blueorange", "Blue & orange", g(1.12, 0.95, 1.0, 0, 0.03, 0.02, 0.2, 0, [0.34, 0.46, 0.68, 0.7], [0.7, 0.52, 0.34, 0.6])],
    ["duo-greenmag", "Green & magenta", g(1.1, 0.9, 1.0, 0, 0.04, 0.02, 0.2, 0, [0.38, 0.62, 0.42, 0.7], [0.66, 0.4, 0.62, 0.6])],
    ["duo-redblue", "Red & blue", g(1.15, 0.85, 0.98, 0, 0.03, 0.02, 0.25, 0, [0.36, 0.42, 0.68, 0.7], [0.7, 0.4, 0.4, 0.6])],
    ["duo-sunset", "Sunset duo", g(1.1, 0.95, 1.0, 0.2, 0.04, 0.02, 0.2, 0, [0.58, 0.36, 0.56, 0.7], [0.7, 0.56, 0.34, 0.6])],
    ["duo-ocean", "Ocean duo", g(1.1, 0.85, 1.0, 0, 0.04, 0.02, 0.2, 0, [0.3, 0.44, 0.64, 0.7], [0.44, 0.66, 0.62, 0.6])],
    ["duo-fire", "Fire", g(1.2, 1.0, 0.98, 0.3, 0.02, 0.02, 0.3, 0, [0.62, 0.34, 0.3, 0.7], [0.7, 0.6, 0.34, 0.6])],
    ["duo-icefire", "Ice & fire", g(1.15, 0.95, 1.0, 0, 0.03, 0.02, 0.25, 0, [0.34, 0.5, 0.68, 0.7], [0.7, 0.44, 0.34, 0.6])],
    ["duo-mintcoral", "Mint & coral", g(1.06, 0.9, 1.03, 0, 0.06, 0, 0.1, 0, [0.4, 0.62, 0.54, 0.65], [0.68, 0.5, 0.46, 0.55])],
  ]],
];

/** every catalogue filter, in the picker's order */
export const CATALOG_FILTERS: CatalogFilter[] = LIST.flatMap(([cat, items]) => items.map(([id, name, gr]) => ({ id, name, cat, g: gr })));
/** id -> numbers, to merge into GRADES */
export const CATALOG_GRADES: Record<string, Grade> = Object.fromEntries(CATALOG_FILTERS.map((f) => [f.id, f.g]));
/** id -> name, to merge into the looks' names */
export const CATALOG_NAMES: Record<string, string> = Object.fromEntries(CATALOG_FILTERS.map((f) => [f.id, f.name]));
/** a filter's category (the first 36 are "essentials") */
export const filterCat = (id: string) => CATALOG_FILTERS.find((f) => f.id === id)?.cat ?? "essentials";
/** the plan a catalogue filter needs by default: none (the editor is open to everyone, owner 2026-12-16: no PRO in it);
 * the administrator can still move any of them (Admin → Settings → Plan locks) */
export const catalogPlan = (_id: string): "free" | "creator" | "pro" => "free";

/** a filter at a strength (the picker's Strength slider, 0..1): every number blends towards the untouched picture
 * (x1 for con / sat / bri, 0 for the rest, the studio's usual 0.22 vignette, tints at no strength), so 0 is the clip
 * as shot and 1 the filter as made. The website's renderer and the Android engine both draw from this. */
export function gradeAt<G extends Partial<Grade>>(g: G, amt: number): G {
  const a = Math.max(0, Math.min(1, Number.isFinite(amt) ? amt : 1));
  if (a >= 1) return { ...g };
  const one = (v: number | undefined) => 1 + ((v ?? 1) - 1) * a, zero = (v: number | undefined) => (v ?? 0) * a;
  const tint = (t: number[] | undefined) => (t ? [t[0], t[1], t[2], t[3] * a] : t);
  const out: Partial<Grade> = { ...g, con: one(g.con), sat: one(g.sat), bri: one(g.bri), teal: zero(g.teal), mono: zero(g.mono), grain: zero(g.grain) };
  if (g.warm !== undefined) out.warm = zero(g.warm);
  if (g.lift !== undefined) out.lift = zero(g.lift);
  if (g.vig !== undefined) out.vig = 0.22 + (g.vig - 0.22) * a;
  if (g.tsh) out.tsh = tint(g.tsh); if (g.thi) out.thi = tint(g.thi);
  return out as G;
}
