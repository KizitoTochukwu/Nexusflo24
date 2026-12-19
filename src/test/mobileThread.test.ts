import { describe, expect, it } from "vitest";

import {
  escapeHtml,
  parseThreadId,
  plainText,
  whatsappWindowOpen,
} from "@/lib/api-schemas/mobile-thread";

describe("phone conversations", () => {
  it("reads the channel and address from an inbox thread id", () => {
    expect(parseThreadId("whatsapp:+447517327597")).toEqual({
      channel: "whatsapp",
      key: "+447517327597",
    });
    expect(parseThreadId("email:a:b@example.com")).toEqual({
      channel: "email",
      key: "a:b@example.com",
    });
  });

  it("rejects a thread id without a known channel or address", () => {
    expect(parseThreadId("telegram:123")).toBeNull();
    expect(parseThreadId("sms:")).toBeNull();
    expect(parseThreadId("nothing")).toBeNull();
  });

  it("keeps the WhatsApp reply window open for 24 hours after the customer's last message", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    expect(whatsappWindowOpen("2026-12-18T12:00:01Z", now)).toBe(true);
    expect(whatsappWindowOpen("2026-12-18T12:00:00Z", now)).toBe(false);
    expect(whatsappWindowOpen(null, now)).toBe(false);
  });

  it("shows email HTML as text and escapes typed text before it is sent as HTML", () => {
    expect(
      plainText("<style>p{}</style><p>Hi &amp; welcome</p><p>Bye</p>"),
    ).toBe("Hi & welcome\nBye");
    expect(escapeHtml(`<b>"5 > 3" & more</b>`)).toBe(
      "&lt;b&gt;&quot;5 &gt; 3&quot; &amp; more&lt;/b&gt;",
    );
  });
});
