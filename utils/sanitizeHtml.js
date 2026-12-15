const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "ul",
  "ol",
  "li",
  "span",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "a",
]);

/**
 * Sanitizes API-provided HTML descriptions by stripping executable tags,
 * event handlers, and unsafe URLs while preserving basic formatting tags.
 */
export function sanitizeHtml(input) {
  if (typeof input !== "string" || !input.trim()) return "";

  let html = input
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|form|textarea|select|input|button)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|form|input|link|meta|base)[^>]*\/?\s*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  html = html.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (match, rawTag, rawAttrs) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return "";
    if (match.startsWith("</")) return `</${tag}>`;

    if (tag === "a") {
      const hrefMatch = rawAttrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const href = (hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || "").trim();
      const safeHref = /^(https?:\/\/|\/)/i.test(href) ? href.replace(/"/g, "&quot;") : "";
      if (!safeHref) return "<a>";
      return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">`;
    }

    if (tag === "br") return "<br />";
    return `<${tag}>`;
  });

  return html.trim();
}
