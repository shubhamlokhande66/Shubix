import { describe, it, expect } from "vitest";
import { inAppBrowser } from "@/lib/googlePopup";
// Google refuses to sign anyone in inside an app's own browser (Instagram, Facebook…): the sign-in form says so instead
describe("an app's own browser", () => { it("is told apart from Chrome, Safari and Samsung Internet", () => {
  const ig = "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36 Instagram 356.0.0.41.101 Android";
  const chrome = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
  const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  const igios = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 356.0.0.21.97 (iPhone15,2; iOS 18_1; en_US)";
  const fb = "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0.0.40.109;]";
  const samsung = "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36";
  expect(inAppBrowser(ig)).toBe("Instagram"); expect(inAppBrowser(igios)).toBe("Instagram"); expect(inAppBrowser(fb)).toBe("Facebook");
  expect(inAppBrowser(chrome)).toBe(null); expect(inAppBrowser(safari)).toBe(null); expect(inAppBrowser(samsung)).toBe(null);
});});
