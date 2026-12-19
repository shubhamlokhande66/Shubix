/** The style a person's words ask for, read on the device (no AI): the Fast style or the Smooth one; "" when neither.
 * One list for the website's studio (coreBrain chatLocal) and the Android app's Ask Shubix (styleFromWords). "Slow" is not
 * here: it asks for slow motion (slowWish), as on the website. */
export function styleWish(text: string): "fast" | "smooth" | "" {
  const x = String(text || "").toLowerCase(), has = (...w: string[]) => w.some((k) => x.includes(k));
  if (has("faster", "fast", "energetic", "energy", "jalad", "जलद", "speed up", "quick")) return "fast";
  if (has("calm", "smooth", "cinematic", "shant", "शांत")) return "smooth";
  return "";
}
