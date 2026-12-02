/**
 * Numbers written as the voice should say them (the owner, 2026-12-02: "1980" was read "one nine eight zero"): a Hindi
 * line gets its numbers in Hindi words before it is sent to the voice. A year is read the way people say it
 * ("1980" -> "उन्नीस सौ अस्सी", "2024" -> "दो हज़ार चौबीस"), other numbers in the Indian way (हज़ार, लाख, करोड़), and
 * a few short forms as words (km -> किलोमीटर, % -> प्रतिशत).
 */
const UPTO_99 = ("शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस "
  + "इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस "
  + "इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ "
  + "इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी "
  + "इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानबे बानबे तिरानबे चौरानबे पंचानबे छियानबे सत्तानबे अट्ठानबे निन्यानबे").split(" ");

/** a whole number in Hindi words, the Indian way */
export function hindiNumber(n: number): string {
  if (!Number.isInteger(n) || n < 0) return String(n);
  if (n < 100) return UPTO_99[n];
  const parts: string[] = [];
  for (const [size, word] of [[1e7, "करोड़"], [1e5, "लाख"], [1e3, "हज़ार"], [100, "सौ"]] as const) {
    if (n >= size) { parts.push(`${hindiNumber(Math.floor(n / size))} ${word}`); n %= size; }
  }
  if (n) parts.push(UPTO_99[n]);
  return parts.join(" ");
}

/** a year as it is said: 1980 -> उन्नीस सौ अस्सी, 1900 -> उन्नीस सौ, 2005 -> दो हज़ार पाँच */
export function hindiYear(y: number): string {
  if (y >= 1100 && y < 2000) return `${UPTO_99[Math.floor(y / 100)]} सौ${y % 100 ? ` ${UPTO_99[y % 100]}` : ""}`;
  return hindiNumber(y);
}

/** a Hindi line with its numbers and short forms in words (a decimal, like 2.5, is read as "दो दशमलव पाँच") */
export function speakHindiNumbers(text: string): string {
  return text
    .replace(/(\d)\s*%/g, "$1 प्रतिशत")
    .replace(/(\d)\s*(km|किमी)\b/gi, "$1 किलोमीटर")
    .replace(/(\d)\s*(m|मी)\b(?![a-z])/gi, "$1 मीटर")
    .replace(/₹\s*([\d,]+)/g, "$1 रुपये")
    .replace(/\d[\d,]*(\.\d+)?/g, (m) => {
      const [whole, dec] = m.replace(/,/g, "").split(".");
      const n = Number(whole);
      if (!Number.isSafeInteger(n)) return m;
      // a 4-digit number from 1100 to 2099 with no comma is a year
      const said = !m.includes(",") && !dec && whole.length === 4 && n >= 1100 && n < 2100 ? hindiYear(n) : hindiNumber(n);
      return dec ? `${said} दशमलव ${[...dec].map((d) => UPTO_99[Number(d)]).join(" ")}` : said;
    });
}
