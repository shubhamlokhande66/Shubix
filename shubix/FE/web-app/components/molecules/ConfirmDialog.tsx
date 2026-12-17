"use client";

import { PopupHost, UiKitProvider, confirmAction as ask, type ConfirmAsk } from "@shubix/ui";
import { useText } from "@/hooks/useApi";
import { webKit } from "@/lib/uiKit";

/** "Are you sure?" as a pop-up in the app's own style, for anything that cannot be undone (deleting a Reel, a draft, a
 * project…). Call `confirmAction({...})` from anywhere: it resolves true when the person confirms, false otherwise
 * (Cancel, the backdrop, Escape). The one <ConfirmHost/> (components/templates/Providers, on every page) shows it;
 * never the browser's own confirm box. The popup and its rules are the Android app's too: written once in Shared/ui
 * (feedback.ts, Popup.tsx), drawn here by react-native-web with the website's Button, Icon and colours. */
export type { ConfirmAsk };
export function confirmAction(a: ConfirmAsk): Promise<boolean> {
  if (typeof document === "undefined") return Promise.resolve(false);   // on the server: nobody to ask
  return ask(a);
}

export function ConfirmHost() {
  const text = useText();
  return <UiKitProvider kit={webKit}><PopupHost ok={text("common.ok")} cancel={text("common.cancel")} /></UiKitProvider>;
}
