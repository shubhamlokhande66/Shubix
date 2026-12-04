import { describe, expect, it } from "vitest";
import { hindiNumber, hindiYear, speakHindiNumbers } from "../../src/server/voice/spokenNumbers";

/** numbers said in Hindi words, never digit by digit ("1980" was read "one nine eight zero", 2026-12-02) */
describe("numbers said in Hindi", () => {
  it("reads years the way people say them", () => {
    expect(hindiYear(1980)).toBe("उन्नीस सौ अस्सी");
    expect(hindiYear(1960)).toBe("उन्नीस सौ साठ");
    expect(hindiYear(1900)).toBe("उन्नीस सौ");
    expect(hindiYear(2024)).toBe("दो हज़ार चौबीस");
  });
  it("reads other numbers the Indian way", () => {
    expect(hindiNumber(22)).toBe("बाईस");
    expect(hindiNumber(110)).toBe("एक सौ दस");
    expect(hindiNumber(150000)).toBe("एक लाख पचास हज़ार");
    expect(hindiNumber(25000000)).toBe("दो करोड़ पचास लाख");
  });
  it("puts them into a line, with short forms as words", () => {
    expect(speakHindiNumbers("उसने 1960 से 22 साल काम किया")).toBe("उसने उन्नीस सौ साठ से बाईस साल काम किया");
    expect(speakHindiNumbers("अस्पताल 55 km दूर था")).toBe("अस्पताल पचपन किलोमीटर दूर था");
    expect(speakHindiNumbers("1,00,000 लोग, 40%")).toBe("एक लाख लोग, चालीस प्रतिशत");
    expect(speakHindiNumbers("110 m लंबा")).toBe("एक सौ दस मीटर लंबा");
    expect(speakHindiNumbers("2.5 घंटे")).toBe("दो दशमलव पाँच घंटे");
  });
});
