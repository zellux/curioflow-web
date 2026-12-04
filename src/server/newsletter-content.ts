import { JSDOM } from "jsdom";
import { sanitizeArticleHtmlWithToc } from "./reader/rendering.ts";

export const SUBSTACK_MEDIA_ORIGIN = "https://substack-post-media.s3.amazonaws.com";

function substackImageSource(image: Element) {
  if (["width", "height"].some(attribute => {
    const value = image.getAttribute(attribute);
    return value !== null && /^\s*\d+(?:\.\d+)?(?:px)?\s*$/i.test(value) && parseFloat(value) <= 1;
  })) return null;

  try {
    const src = new URL(image.getAttribute("src") ?? "");
    if (src.username || src.password || src.search || src.hash) return null;
    const original = src.origin === "https://substackcdn.com"
      ? /^\/image\/fetch\/[^/]+\/(https:\/\/.+)$/.exec(decodeURIComponent(src.pathname))?.[1]
      : src.href;
    if (!original) return null;
    const media = new URL(original);
    if (media.origin !== SUBSTACK_MEDIA_ORIGIN || media.username || media.password || media.search || media.hash) return null;
    return /^\/public\/images\/[a-z0-9_-]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(media.pathname) ? media.href : null;
  } catch {
    return null;
  }
}

const LAYOUT_CELL_CONTENT = "address, blockquote, div, dl, figure, h1, h2, h3, h4, h5, h6, hr, img, ol, p, pre, table, ul";

// Email templates (Mailchimp, most ESPs) position content with nested tables. The reader styles
// tables as data tables, so a layout table renders as indented, bordered UI-font cells with large
// gaps. Treat a table as layout when it is marked presentational, has at most one cell per row,
// or holds block content in a cell; data tables (only inline cell content across columns) remain.
function isLayoutTable(table: HTMLTableElement) {
  if (/^(?:presentation|none)$/i.test(table.getAttribute("role") ?? "")) return true;
  const rows = Array.from(table.rows);
  if (rows.every(row => row.cells.length <= 1)) return true;
  return Array.from(table.querySelectorAll("td, th"))
    .some(cell => cell.closest("table") === table && cell.querySelector(LAYOUT_CELL_CONTENT));
}

function unwrapLayoutTables(root: Element) {
  const document = root.ownerDocument;
  let changed = true;
  while (changed) {
    changed = false;
    for (const table of Array.from(root.querySelectorAll("table"))) {
      if (!table.isConnected || !isLayoutTable(table)) continue;
      const fragment = document.createDocumentFragment();
      for (const row of Array.from(table.rows)) {
        for (const cell of Array.from(row.cells)) {
          const block = document.createElement("div");
          block.append(...Array.from(cell.childNodes));
          fragment.append(block);
        }
      }
      table.replaceWith(fragment);
      changed = true;
    }
  }
}

export function sanitizeNewsletterContent(input: { html?: string | null; text?: string | null }): {
  html: string | null;
  text: string;
  htmlWithImages?: string;
} {
  const fallback = { html: null, text: input.text?.replace(/\r\n/g, "\n").trim() ?? "" };
  if (!input.html) return fallback;

  const dom = new JSDOM(input.html);
  try {
    const { body } = dom.window.document;
    // Remove hidden preview text while the email's inline styles are still present.
    for (const element of body.querySelectorAll<HTMLElement>("[hidden], [style]")) {
      if (element.hasAttribute("hidden") || element.style?.display === "none" ||
          element.style?.visibility === "hidden" || /(?:^|;)\s*mso-hide\s*:\s*all\b/i.test(element.getAttribute("style") ?? "")) {
        element.remove();
      }
    }

    // Substack wraps the authored post in a separate email template.
    const posts = body.querySelectorAll(".email-body-container .post.typography > .body.markup");
    const post = posts.length === 1 ? posts[0] : null;
    const content = post ?? body;
    post?.querySelectorAll(".subscribe-widget").forEach(element => element.remove());
    // An extracted Substack post is authored markup, so its tables are content, not layout.
    if (!post) unwrapLayoutTables(content);
    // Drop comments, including Outlook-only `<!--[if mso]>` markup that would otherwise be stored.
    const comments = dom.window.document.createTreeWalker(content, dom.window.NodeFilter.SHOW_COMMENT);
    const commentNodes: Node[] = [];
    while (comments.nextNode()) commentNodes.push(comments.currentNode);
    commentNodes.forEach(comment => comment.parentNode?.removeChild(comment));
    for (const image of content.querySelectorAll("img")) {
      const src = post && substackImageSource(image);
      if (src) image.setAttribute("src", src);
      else image.remove();
    }
    const { html } = sanitizeArticleHtmlWithToc(content.innerHTML, input.text, "newsletter");
    if (!html) return fallback;

    const plain = JSDOM.fragment(html);
    for (const block of plain.querySelectorAll("blockquote, br, div, h1, h2, h3, h4, h5, h6, li, p, pre, td, th")) {
      block.before("\n\n");
      block.after("\n\n");
    }
    const text = (plain.textContent ?? "").split(/\n[ \t\r]*\n/)
      .map(part => part.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n\n");
    const images = plain.querySelectorAll("img");
    if (!images.length) return { html, text };

    const local = JSDOM.fragment(html);
    local.querySelectorAll("img").forEach(image => image.remove());
    const container = dom.window.document.createElement("div");
    container.append(local);
    return { html: container.innerHTML, text, htmlWithImages: html };
  } finally {
    dom.window.close();
  }
}
