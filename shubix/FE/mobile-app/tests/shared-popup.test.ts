import { describe, expect, it } from "vitest";
import { answer, askAction, chooseAction, confirmAction, current, subscribe, tell } from "../../../Shared/ui/src/feedback";

/** The one popup's rules (Shared/ui, the website and the Android app alike): what each answer gives, a newer question
 * replacing an unanswered one, a message waiting behind an open question, a success saying nothing. */
describe("the shared popup's questions", () => {
  it("confirm: OK is true; Cancel, the backdrop, Escape or back are false", async () => {
    let p = confirmAction({ title: "Delete this Reel?" });
    expect(current()?.title).toBe("Delete this Reel?");
    answer(0); expect(await p).toBe(true);
    for (const no of [1, -1]) { p = confirmAction({ title: "Delete?" }); answer(no); expect(await p).toBe(false); }
    expect(current()).toBeNull();
  });

  it("a newer question replaces an unanswered one (that one is closed: -1)", async () => {
    const first = askAction({ title: "Keep making?" }), second = chooseAction({ title: "Reel", actions: [{ label: "Share" }, { label: "Delete", danger: true }] });
    expect(await first).toBe(-1);
    expect(current()?.actions?.length).toBe(2);
    answer(1); expect(await second).toBe(1);
  });

  it("a message waits for the open question, is shown once, and a success says nothing", async () => {
    const q = askAction({ title: "Stop?", extra: "Discard" });
    tell("No internet", "danger"); tell("No internet", "danger"); tell("Saved", "success");
    expect(current()?.title).toBe("Stop?");
    answer(2); expect(await q).toBe(2);
    expect(current()).toMatchObject({ title: "No internet", single: true });
    answer(0); expect(current()).toBeNull();
  });

  it("tells whoever draws it on every change", () => {
    let n = 0; const off = subscribe(() => n++);
    tell("One"); answer(0); off(); tell("Two"); answer(0);
    expect(n).toBe(2);
  });
});
