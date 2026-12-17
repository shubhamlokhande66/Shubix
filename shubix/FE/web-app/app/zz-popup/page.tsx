"use client";
import { confirmAction } from "@/components/molecules/ConfirmDialog";
import { askAction, chooseAction } from "@shubix/ui";
import { OldHost, oldConfirm } from "./OldConfirm";

// TEMPORARY trial page (not committed): the old popup and the shared one, side by side
export default function Page() {
  const log = (r: unknown) => console.log("[popup]", JSON.stringify(r));
  return (
    <div style={{ padding: 24, display: "flex", flexWrap: "wrap", gap: 12 }}>
      <OldHost />
      <button id="old-plain" onClick={() => oldConfirm({ title: "Start a new Reel?", body: "Your clips stay in the gallery." }).then(log)}>OLD plain</button>
      <button id="new-plain" onClick={() => confirmAction({ title: "Start a new Reel?", body: "Your clips stay in the gallery." }).then(log)}>NEW plain</button>
      <button id="old-danger" onClick={() => oldConfirm({ title: "Delete this Reel?", body: "This cannot be undone.", ok: "Delete", danger: true }).then(log)}>OLD danger</button>
      <button id="new-danger" onClick={() => confirmAction({ title: "Delete this Reel?", body: "This cannot be undone.", ok: "Delete", danger: true }).then(log)}>NEW danger</button>
      <button id="old-keep" onClick={() => oldConfirm({ title: "Stop making?", ok: "Stop", cancel: "Keep making", keep: true }).then(log)}>OLD keep</button>
      <button id="new-keep" onClick={() => confirmAction({ title: "Stop making?", ok: "Stop", cancel: "Keep making", keep: true }).then(log)}>NEW keep</button>
      <button id="new-choose" onClick={() => chooseAction({ title: "Reel", actions: [{ label: "Share", icon: "share" }, { label: "Delete", icon: "trash", danger: true }] }).then(log)}>NEW choose</button>
      <button id="new-list" onClick={() => askAction({ title: "Pro gives you", list: ["No watermark", "4K export"], ok: "Upgrade" }).then(log)}>NEW list</button>
    </div>
  );
}
