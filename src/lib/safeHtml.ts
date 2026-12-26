import DOMPurify from "dompurify";

/**
 * Cleans rich text before it is shown as HTML in an editor or preview:
 * formatting, links, images and tables stay; scripts, event handlers and
 * other markup that could run code are removed. On the server, where no
 * browser is available to parse HTML, tags are stripped instead.
 */
export function safeRichHtml(html: string | null | undefined): string {
  const value = html ?? "";
  if (!value) return "";
  if (typeof window === "undefined") return value.replace(/<[^>]*>/g, "");
  return DOMPurify.sanitize(value, { ALLOW_DATA_ATTR: false });
}
