import { router } from "expo-router";
import { Linking } from "react-native";
import type { StudioTemplate } from "@mobile/core/lib/studio-templates";

/** A page of the app, another site, or your credits when the page is on a higher plan. */
export const open = (href: string, locked = false) =>
  locked ? router.push({ pathname: "/credits", params: { need: href } }) : /^https?:/.test(href) ? void Linking.openURL(href) : router.push(href as never);
/** A tab or a menu page (the website opens it in place): Home goes back to the Home already open; another page opens
 * over Home, or takes the place of the page open now, so the app never piles up copies of its pages (each tap used to
 * add one, every one kept and redrawn: the app grew slow and heavy) */
export function openTab(href: string, pathname: string) {
  if (href === pathname) return;
  if (href === "/") { if (router.canDismiss()) router.dismissTo("/"); else router.replace("/"); return; }
  if (pathname === "/") router.push(href as never); else router.replace(href as never);
}
/** A template opens the Create flow of its kind with it picked (or your credits when it is on a higher plan). */
export const openTemplate = (t: StudioTemplate, locked = false) =>
  locked ? open(`template:${t.id}`, true) : router.push({ pathname: "/create/[kind]", params: { kind: t.kind === "talk" ? "talking" : t.kind, templateId: t.id } });
