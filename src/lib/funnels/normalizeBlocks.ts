import {
  BLOCK_DEFAULTS,
  generateId,
  type Block,
  type BlockType,
} from "@/components/funnels/builder/blockTypes";

/** Ensure saved and AI-generated blocks use the renderer's complete prop schema. */
export function normalizeBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((b: any) => {
    const type: BlockType = b.type && b.type in BLOCK_DEFAULTS ? b.type : "text";
    const defaults = BLOCK_DEFAULTS[type]();
    const incomingProps = b.props || {};
    const mappedProps: Record<string, unknown> = {};

    if (type === "heading") {
      mappedProps["text"] = incomingProps.text || incomingProps.content || defaults["text"];
      mappedProps["level"] = incomingProps.level || defaults["level"];
      mappedProps["align"] = incomingProps.align || defaults["align"];
    } else if (type === "text") {
      mappedProps["text"] = incomingProps.content || incomingProps.text || defaults["text"];
      mappedProps["align"] = incomingProps.align || defaults["align"];
    } else if (type === "button") {
      mappedProps["text"] = incomingProps.label || incomingProps.text || defaults["text"];
      mappedProps["link"] = incomingProps.url || incomingProps.link || defaults["link"];
      mappedProps["align"] = incomingProps.align || defaults["align"];
      if (incomingProps.variant === "secondary") {
        mappedProps["backgroundColor"] = "#0B1F3B";
      } else if (incomingProps.variant === "outline") {
        mappedProps["backgroundColor"] = "transparent";
        mappedProps["textColor"] = "#D4AF37";
      }
    } else if (type === "form") {
      mappedProps["fields"] = incomingProps.fields || defaults["fields"];
      mappedProps["buttonText"] = incomingProps.buttonText || defaults["buttonText"];
    } else if (type === "image") {
      mappedProps["alt"] = incomingProps.alt || defaults["alt"];
      if (incomingProps.width === "medium") mappedProps["width"] = "60%";
      else if (incomingProps.width === "small") mappedProps["width"] = "40%";
    } else if (type === "spacer") {
      const h = incomingProps.height;
      if (h === "sm") mappedProps["height"] = "20px";
      else if (h === "md") mappedProps["height"] = "40px";
      else if (h === "lg") mappedProps["height"] = "60px";
    }

    return {
      id: b.id || generateId(),
      type,
      props: { ...defaults, ...incomingProps, ...mappedProps },
      children: b.children ? normalizeBlocks(b.children) : undefined,
    };
  });
}
