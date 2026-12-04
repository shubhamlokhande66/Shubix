// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settings } from "../../src/server/core/config";
import { buildSsml, sarvamLanguage, speech, voiceProvider } from "../../src/server/voice";
import { speakOptions } from "../../src/server/studio/speak";

vi.mock("../../src/server/autopostAiSettings", async (orig) => { const m = await orig<typeof import("../../src/server/autopostAiSettings")>(); return { ...m, getAiSettings: async () => m.startingAiSettings() }; });

/** Sarvam's Indian voices (Hindi, Marathi, ...): the language is read from the line itself, the request is the one
 * Sarvam's API takes, and its base64 WAV comes back as the speech. No key: no Sarvam voices are offered. */
const wav = () => { const h = Buffer.alloc(44 + 200); h.write("RIFF", 0); h.write("WAVE", 8); return h.toString("base64"); };
afterEach(() => { vi.unstubAllGlobals(); (settings as { sarvamApiKey: string }).sarvamApiKey = ""; });

describe("Sarvam voices", () => {
  it("picks the language from the line: Marathi, Hindi, Indian English and other Indian scripts", () => {
    expect(sarvamLanguage("तुमचा रोजचा लुक आता आणखी सुंदर आहे.")).toBe("mr-IN");
    expect(sarvamLanguage("आपका रोज़ का लुक अब और भी खूबसूरत।")).toBe("hi-IN");
    expect(sarvamLanguage("Aapka everyday look ab aur bhi elegant.")).toBe("en-IN");
    expect(sarvamLanguage("வணக்கம்")).toBe("ta-IN");
    expect(sarvamLanguage("anything", "mr-IN")).toBe("mr-IN"); // the script's own language wins
    expect(sarvamLanguage("नमस्ते", "en-US")).toBe("hi-IN");
    expect(sarvamLanguage("आज हम सीखेंगे कि पैसे कैसे बचाएं, आपके लिए।")).toBe("hi-IN"); // आपके is Hindi, not आपण
  });
  it("no key: no Sarvam voices; with a key they come first in the studio", async () => {
    expect((await voiceProvider().listVoices()).some((v) => v.provider === "sarvam")).toBe(false);
    (settings as { sarvamApiKey: string }).sarvamApiKey = "k";
    const o = await speakOptions(true);
    expect(o.voices[0].provider).toBe("sarvam");
    expect(o.voices[0].label).toBe("Shubh · warm");
  });
  it("sends Sarvam's request and writes its WAV", async () => {
    (settings as { sarvamApiKey: string }).sarvamApiKey = "k";
    let sent: { url: string; headers: Record<string, string>; body: Record<string, unknown> } | null = null;
    vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string>; body: string }) => {
      sent = { url, headers: init.headers, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ request_id: "r", audios: [wav()] }), { status: 200 });
    });
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sv_")), "a.wav");
    await voiceProvider().synthesize(buildSsml("नमस्कार मित्रांनो, आज आपण शिकणार आहोत.", speech({ emotion: "energetic" })), "sarvam:priya", out);
    expect(fs.readFileSync(out).subarray(0, 4).toString()).toBe("RIFF");
    expect(sent!.url).toBe("https://api.sarvam.ai/text-to-speech");
    expect(sent!.headers["api-subscription-key"]).toBe("k");
    expect(sent!.body).toMatchObject({ text: "नमस्कार मित्रांनो, आज आपण शिकणार आहोत.", language_code: "mr-IN", speaker: "priya", model: "bulbul:v3", output_audio_codec: "wav" });
    expect(sent!.body.pace as number).toBeGreaterThan(1); // energetic: a little faster
  });
  it("a refused key is a clear error, and an unknown Sarvam voice is refused", async () => {
    (settings as { sarvamApiKey: string }).sarvamApiKey = "bad";
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 403 }));
    const out = path.join(os.tmpdir(), "sv_never.wav");
    await expect(voiceProvider().synthesize(buildSsml("Hello", speech()), "sarvam:shubh", out)).rejects.toMatchObject({ code: "VOICE_KEY_INVALID" });
    await expect(voiceProvider().synthesize(buildSsml("Hello", speech()), "sarvam:nobody", out)).rejects.toThrow("does not exist");
  });
});
