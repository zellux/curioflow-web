import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { JSDOM } from "jsdom";
import { cacheNewsletterImages } from "./newsletter-images.ts";
import { sanitizeNewsletterContent } from "./newsletter-content.ts";

test("sanitizes newsletter HTML and strips remote images", () => {
  const content = sanitizeNewsletterContent({
    html: `<article><h1>Weekly</h1><script>alert(1)</script><p onclick="bad()">Read <a href="https://example.com/post">this</a>.</p><img src="https://tracker.example/pixel.gif" width="1" height="1"></article>`
  });

  assert.equal(content.text, "Weekly\n\nRead this.");
  assert.doesNotMatch(content.html ?? "", /script|onclick|tracker\.example/i);
  assert.match(content.html ?? "", /https:\/\/example\.com\/post/);
});

test("extracts the authored Substack post from the email template", () => {
  const content = sanitizeNewsletterContent({
    html: `<!doctype html><html><head><title>Mail title</title></head><body>
      <div class="preview">Preview &#847; &shy; &nbsp;</div>
      <table class="email-body-container"><tr><td>
        <h1>Mail title</h1><p>Subscribe here for more</p>
        <div class="post typography"><div class="body markup">
          <p>正文含有<a href="https://example.com/post">链接</a>。</p>
          <table><tr><td>正文里的表格</td></tr></table>
          <p>作者附注</p>
        </div></div>
        <p>Invite friends · Like · Comment · Restack · Unsubscribe</p>
      </td></tr></table></body></html>`
  });

  assert.equal(content.text, "正文含有链接。\n\n正文里的表格\n\n作者附注");
  assert.doesNotMatch(content.html ?? "", /Mail title|Preview|Subscribe|Invite|Unsubscribe|email-body-container/);
  assert.match(content.html ?? "", /<table>[\s\S]*正文里的表格[\s\S]*<\/table>/);
  assert.match(content.html ?? "", /href="https:\/\/example\.com\/post"/);
});

test("drops explicitly hidden content and keeps the body of other senders", () => {
  const content = sanitizeNewsletterContent({ html: `
    <div hidden>Hidden attribute</div>
    <div style="display: none !important">CSS preview</div>
    <span style="mso-hide: all">Outlook preview</span>
    <div class="post typography"><div class="body markup"><p>First</p></div></div>
    <p>Second</p>` });

  assert.equal(content.text, "First\n\nSecond");
  assert.doesNotMatch(content.html ?? "", /hidden|preview/i);
});

test("uses the plain text part when HTML is absent", () => {
  assert.deepEqual(sanitizeNewsletterContent({ text: "Hello\r\nworld" }), {
    html: null,
    text: "Hello\nworld"
  });
});

test("caches public Substack illustrations and excludes template images, trackers, and failed downloads", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "curioflow-newsletter-images-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const media = "https://substack-post-media.s3.amazonaws.com/public/images/";
  const chart = `${media}chart_800x360.png`;
  const cdn = `https://substackcdn.com/image/fetch/w_550/${encodeURIComponent(chart)}`;
  const content = sanitizeNewsletterContent({ html: `
    <img src="${media}header.png">
    <table class="email-body-container"><tr><td>
      <div class="post typography"><div class="body markup">
        <p>Article body.</p>
        <div class="subscribe-widget"><img src="${media}button.png">Subscribed</div>
        <img src="${cdn}" alt="Article chart">
        <img src="${media}pixel.png" width="1">
        <img src="${media}unique.png?recipient=token">
        <img src="https://tracker.example/pixel.png">
        <img src="${media}unavailable.png">
      </div></div>
    </td></tr></table>` });

  assert.equal(content.text, "Article body.");
  assert.doesNotMatch(content.html ?? "", /<img|Subscribed/);
  assert.ok(content.htmlWithImages);
  const requested: string[] = [];
  const cached = await cacheNewsletterImages(content.htmlWithImages, "newsletter-image-test", {
    directory,
    fetchImage: async (url, options) => {
      requested.push(url);
      assert.equal(options.redirectLimit, 0);
      if (url !== chart) throw new Error("Unavailable image");
      return {
        bytes: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aI9cAAAAASUVORK5CYII=", "base64"),
        contentType: "image/png", finalUrl: url, headers: new Headers(), status: 200
      };
    }
  });
  assert.deepEqual(requested.sort(), [chart, `${media}unavailable.png`]);
  assert.match(cached ?? "", /<img src="\/api\/article-images\/st\/newsletter-image-test\/[a-f0-9]{64}\.png" alt="Article chart"/);
  assert.doesNotMatch(cached ?? "", /pixel|unavailable|recipient|tracker|Subscribed/);
  const reused = await cacheNewsletterImages(content.htmlWithImages, "newsletter-image-test", {
    directory,
    previousHtml: cached,
    fetchImage: async url => {
      requested.push(url);
      throw new Error("Unavailable image");
    }
  });
  assert.equal(requested.at(-1), `${media}unavailable.png`);
  assert.equal(requested.filter(url => url === chart).length, 1);
  assert.equal(reused, cached);
});

test("unwraps email layout tables but keeps data tables", () => {
  const html = readFileSync(new URL("../../test/fixtures/newsletters/mailchimp-layout.html", import.meta.url), "utf8");
  const result = sanitizeNewsletterContent({ html });
  const fragment = JSDOM.fragment(result.html ?? "");

  const tables = fragment.querySelectorAll("table");
  assert.equal(tables.length, 1);
  assert.deepEqual(Array.from(tables[0].querySelectorAll("th")).map(cell => cell.textContent), ["Region", "2025", "2026"]);
  assert.equal(fragment.querySelector("h1")?.textContent, "My work");
  assert.doesNotMatch(result.html ?? "", /<!--|mso|Preview text for the inbox/);
  assert.match(result.text, /Example Co’s annual survey/);
});
