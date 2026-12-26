import { describe, expect, it } from "vitest";
import { safeRichHtml } from "@/lib/safeHtml";

describe("rich text shown in editors and previews", () => {
  it("removes markup that could run code", () => {
    const out = safeRichHtml('<p>Hi</p><img src="x" onerror="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)">x</a>');
    expect(out).not.toMatch(/onerror|<script|javascript:/i);
    expect(out).toContain("<p>Hi</p>");
  });

  it("keeps ordinary formatting, links and inline styles", () => {
    const html = '<h2 style="color: red;">Title</h2><p><strong>Bold</strong> <a href="https://nexusflo24.com">link</a></p>';
    expect(safeRichHtml(html)).toBe(html);
  });
});
