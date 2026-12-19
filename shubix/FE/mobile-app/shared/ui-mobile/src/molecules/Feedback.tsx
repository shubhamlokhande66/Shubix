import { PopupHost, UiKitProvider } from "@shubix/ui";
import { useAppKit } from "../kit";

/** The app's messages and questions (tell, confirmAction, chooseAction, askAction) and the one popup that shows them are
 * the website's own, written once in Shared/ui (feedback.ts, Popup.tsx). The one <FeedbackHost/> in the app's frame
 * draws it with the app's Button, Icon and the look in use. */
export { askAction, chooseAction, confirmAction, tell, type ChoiceAsk, type ConfirmAsk, type TellTone } from "@shubix/ui";

export function FeedbackHost({ ok, cancel }: { ok: string; cancel: string }) {
  return <UiKitProvider kit={useAppKit()}><PopupHost ok={ok} cancel={cancel} /></UiKitProvider>;
}
