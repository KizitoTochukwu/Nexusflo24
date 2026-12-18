import { describe, expect, it } from "vitest";
import { normalizeBlocks } from "./normalizeBlocks";

describe("AI-generated funnel blocks", () => {
  it("maps generated paragraph content to visible text", () => {
    const [block] = normalizeBlocks([
      { type: "text", props: { content: "Practical AI for salon owners." } },
    ]);

    expect(block!.props["text"]).toBe("Practical AI for salon owners.");
  });

  it("maps generated button labels and destinations", () => {
    const [block] = normalizeBlocks([
      { type: "button", props: { label: "Register now", url: "/register" } },
    ]);

    expect(block!.props["text"]).toBe("Register now");
    expect(block!.props["link"]).toBe("/register");
  });

  it("maps generated heading content without losing its level", () => {
    const [block] = normalizeBlocks([
      { type: "heading", props: { text: "Workshop title", level: "h1" } },
    ]);

    expect(block!.props["text"]).toBe("Workshop title");
    expect(block!.props["level"]).toBe("h1");
  });

  it("normalizes blocks nested inside generated sections", () => {
    const [section] = normalizeBlocks([
      {
        type: "section",
        props: {},
        children: [{ type: "text", props: { content: "Nested paragraph" } }],
      },
    ]);

    expect(section!.children?.[0]!.props["text"]).toBe("Nested paragraph");
  });
});
