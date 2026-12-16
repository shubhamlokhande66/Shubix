/** The app in a browser: the fonts the phone build has inside it (app.json, expo-font), as @font-face with the same
 * family names, so Text looks the same as on the phone. */
const FONTS: [string, number, number][] = [
  ["Manrope", 400, require("../assets/fonts/Manrope-Regular.ttf")], ["Manrope", 500, require("../assets/fonts/Manrope-Medium.ttf")],
  ["Manrope", 600, require("../assets/fonts/Manrope-SemiBold.ttf")], ["Manrope", 700, require("../assets/fonts/Manrope-Bold.ttf")],
  ["Manrope", 800, require("../assets/fonts/Manrope-ExtraBold.ttf")],
  ["Bricolage", 700, require("../assets/fonts/Bricolage-Bold.ttf")], ["Bricolage", 800, require("../assets/fonts/Bricolage-ExtraBold.ttf")],
];
const url = (m: unknown) => (typeof m === "string" ? m : (m as { uri?: string; default?: string })?.uri ?? (m as { default?: string })?.default ?? "");
if (typeof document !== "undefined" && !document.getElementById("shubix-fonts")) {
  const s = document.createElement("style");
  s.id = "shubix-fonts";
  s.textContent = FONTS.map(([family, weight, m]) => `@font-face{font-family:"${family}";font-weight:${weight};font-style:normal;font-display:swap;src:url("${url(m)}") format("truetype")}`).join("\n");
  document.head.appendChild(s);
}
export {};
