import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ScreenKitProvider } from "@shubix/ui/screenKit";
import { CreateChoices, HelpTalk, PublishBody, ReviewBody, TOO_SOON, helpHidden, moving, shortCount, tooSoon, useHelpChat, usePublish, useReview, type HelpApi, type PublishApi, type PublishState } from "@shubix/ui/popups";
import { Providers } from "@/components/templates/Providers";
import { webScreenKit } from "@/lib/screenKit";

// the windows the website and the app share (Shared/ui/src/popups)
const say = (t: string) => t;
const draw = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}><ScreenKitProvider kit={webScreenKit}>{ui}</ScreenKitProvider></QueryClientProvider>);

describe("Help chat", () => {
  function Chat({ api, contact = () => {} }: { api: HelpApi; contact?: (q: string) => void }) { return <HelpTalk say={say} chat={useHelpChat(api, "/reels")} contact={contact} />; }

  it("asks a starter, shows the answer, and the way to the team carries the question", async () => {
    const api = { ask: vi.fn().mockResolvedValue({ answer: "Use **My Reels**.", needsHuman: true, suggestions: ["And then?"] }), why: String, keep: vi.fn() }, contact = vi.fn();
    draw(<Chat api={api} contact={contact} />);
    await userEvent.click(screen.getByRole("button", { name: "help.q1" }));
    expect(await screen.findByText("My Reels")).toBeInTheDocument();
    expect(api.ask).toHaveBeenCalledWith([{ role: "user", content: "help.q1" }], "/reels");
    expect(api.keep).toHaveBeenLastCalledWith([expect.objectContaining({ role: "user" }), expect.objectContaining({ role: "assistant", human: true })]);
    expect(screen.getByRole("button", { name: "And then?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /help\.contact/ }));
    expect(contact).toHaveBeenCalledWith("help.q1");
  });
  it("says why when the answer does not come", async () => {
    draw(<Chat api={{ ask: vi.fn().mockRejectedValue(new Error("x")), why: () => "Try again", keep: () => {} }} />);
    await userEvent.click(screen.getByRole("button", { name: "help.q2" }));
    expect(await screen.findByText("Try again")).toBeInTheDocument();
  });
  it("is not where a Reel is made, nor in the admin", () => {
    expect(["/create/music", "/editor", "/admin"].map(helpHidden)).toEqual([true, true, true]);
    expect(["/", "/reels", "/contact"].map(helpHidden)).toEqual([false, false, false]);
  });
});

describe("How was your Reel?", () => {
  function Review({ send, sent }: { send: () => Promise<unknown>; sent: (id: string) => void }) {
    const r = useReview({ send, sent, why: String }, say);
    return <ReviewBody say={say} review={r} send={() => void r.send("reel1")} close={() => {}} star={(on) => (on ? "★" : "☆")} />;
  }
  it("needs the stars first, then sends and says thank you", async () => {
    const send = vi.fn().mockResolvedValue({}), sent = vi.fn();
    draw(<Review send={send} sent={sent} />);
    await userEvent.click(screen.getByRole("button", { name: "Send review" }));
    expect(screen.getByText("Tap the stars first.")).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "4 / 5" }));
    expect(screen.getByText("Good")).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText("What did you like about Shubix?"), " Fast ");
    await userEvent.click(screen.getByRole("button", { name: "Send review" }));
    expect(await screen.findByText("Thank you!")).toBeInTheDocument();
    expect(send).toHaveBeenCalledWith({ reelId: "reel1", rating: 4, comment: "Fast", improvement: "" });
    expect(sent).toHaveBeenCalledWith("reel1");
  });
  it("a review that was not sent is not marked as sent", async () => {
    const sent = vi.fn();
    draw(<Review send={vi.fn().mockRejectedValue(new Error("No connection"))} sent={sent} />);
    await userEvent.click(screen.getByRole("radio", { name: "5 / 5" }));
    await userEvent.click(screen.getByRole("button", { name: "Send review" }));
    expect(await screen.findByText(/No connection/)).toBeInTheDocument();
    expect(sent).not.toHaveBeenCalled();
  });
});

describe("the + sheet", () => {
  it("is two links on the website, and the app's own pages in the app", async () => {
    const { unmount } = draw(<CreateChoices say={say} close={() => {}} />);
    expect(screen.getByRole("link", { name: "create.auto" })).toHaveAttribute("href", "/create/music");
    expect(screen.getByRole("link", { name: "create.manual" })).toHaveAttribute("href", "/create/manual");
    unmount();
    const go = vi.fn();
    draw(<CreateChoices say={say} close={() => {}} go={go} />);
    await userEvent.click(screen.getByRole("button", { name: "create.manual" }));
    expect(go).toHaveBeenCalledWith("/create/manual");
  });
  // (2026-12-19: the sheet was outside the kit it draws with, and the + crashed every page)
  it("opens from a + link on a page inside the site's own Providers", async () => {
    render(<Providers><span data-create><a href="/create/music">New Reel</a></span></Providers>);
    await userEvent.click(screen.getByRole("link", { name: "New Reel" }));
    const sheet = await screen.findByRole("dialog");
    expect(sheet.querySelectorAll("a")).toHaveLength(2);
    expect(sheet.querySelector("a")).toHaveFocus();
  });
});

describe("Publish", () => {
  const account = { id: "instagram" as const, ready: true, connected: true, name: "@me", needsReconnect: false };
  const make = (over: Partial<PublishApi> = {}): PublishApi => ({
    read: vi.fn().mockResolvedValue({ platforms: [account, { ...account, id: "youtube", connected: false, name: "" }], posts: [] }),
    connect: vi.fn(), disconnect: vi.fn().mockResolvedValue({}), publish: vi.fn().mockResolvedValue({}), cancel: vi.fn(), caption: vi.fn().mockResolvedValue({ title: "T", caption: "C" }), why: (e) => (e as Error).message, ...over,
  });
  let state: PublishState;
  const REEL = { id: "r1", name: "Trip" };
  function Panel({ api, at = null }: { api: PublishApi; at?: Date | null }) { const p = usePublish(api, REEL); state = p; return <PublishBody p={p} when={null} later={!!at} onPost={() => void p.post(at)} />; }

  it("posts now to the accounts that are connected", async () => {
    const api = make();
    draw(<Panel api={api} />);
    expect(await screen.findByRole("checkbox", { name: "Instagram Reels" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("button", { name: "Publish now" }));
    expect(api.publish).toHaveBeenCalledWith({ reelId: "r1", platforms: ["instagram"], caption: "", title: "Trip", at: null });
  });
  it("posts nothing with no account ticked, nor at a time too close", async () => {
    const api = make();
    draw(<Panel api={api} at={new Date(Date.now() + 60_000)} />);
    await userEvent.click(await screen.findByRole("button", { name: "Schedule" }));
    expect(await screen.findByText(TOO_SOON)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Instagram Reels" }));
    expect(screen.getByRole("button", { name: "Schedule" })).toBeDisabled();
    expect(api.publish).not.toHaveBeenCalled();
  });
  it("writes the caption, and asks again only while a post is on its way", async () => {
    const post = { id: "p", platform: "instagram" as const, reelId: "r1", at: new Date().toISOString(), status: "working" as const, step: "Uploading", url: "", error: "", stats: null };
    const read = vi.fn().mockResolvedValueOnce({ platforms: [account], posts: [post] }).mockResolvedValue({ platforms: [account], posts: [{ ...post, status: "published", step: "" }] });
    draw(<Panel api={make({ read })} />);
    expect(await screen.findByText("Publishing…")).toBeInTheDocument();
    await act(async () => { await state.write(); });
    expect(state.caption).toBe("C");
    await waitFor(() => expect(screen.getByText("Published")).toBeInTheDocument(), { timeout: 6000 });
    expect(read).toHaveBeenCalledTimes(2);
  }, 10_000);
  it("its small rules", () => {
    const now = Date.parse("2026-12-19T10:00:00Z"), at = (min: number) => new Date(now + min * 60_000);
    expect([undefined, 950, 1200, 3_400_000].map(shortCount)).toEqual(["–", "950", "1.2K", "3.4M"]);
    expect([tooSoon(at(4), now), tooSoon(at(5), now), tooSoon(new Date("x"), now)]).toEqual([true, false, true]);
    expect([moving({ status: "scheduled", at: at(30).toISOString() }, now), moving({ status: "scheduled", at: at(0).toISOString() }, now), moving({ status: "failed", at: at(0).toISOString() }, now)]).toEqual([false, true, false]);
  });
});
