import AsyncStorage from "@react-native-async-storage/async-storage";

/** Whether the creator has seen a Create page's intro (the website's create-intro-seen): read once when the app starts,
 * so a Create page opens on its right step at once. Read on the page itself, the intro showed for a moment first, then
 * the song step (owner 2026-12-16: "for 1 sec bottom la blank screen"). */
let seen: boolean | null = null;
void AsyncStorage.getItem("create-intro-seen").then((v) => { seen = !!v; }).catch(() => { seen = false; });

export const introSeen = () => seen;
export function markIntroSeen() { seen = true; void AsyncStorage.setItem("create-intro-seen", "1").catch(() => undefined); }
