import assert from "node:assert/strict";
import test from "node:test";
import { parseFeedXml } from "./ingest/rss.ts";
import { extractFeedContent, FEED_CONTENT_MAX_CHARS, pickFeedEntryContent } from "./ingest/feed-content.ts";

const PARAGRAPH = "Full article paragraph carried inside the feed so readers never need the page. ";
const FULL_BODY = `<p>${PARAGRAPH.repeat(4)}</p><p><a href="/related">Related</a> <img src="/img/chart.png" alt="Chart"></p>`;

const RSS_WITH_BODIES = `<?xml version="1.0"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Bodies</title>
    <link>https://feeds.example/</link>
    <item>
      <guid>cdata</guid>
      <title>CDATA body</title>
      <link>https://feeds.example/posts/cdata</link>
      <description>Short teaser.</description>
      <content:encoded><![CDATA[${FULL_BODY}]]></content:encoded>
    </item>
    <item>
      <guid>escaped</guid>
      <title>Escaped body</title>
      <link>https://feeds.example/posts/escaped</link>
      <description>&lt;p&gt;Tom &amp;amp; Jerry ${PARAGRAPH.repeat(4)}&lt;/p&gt;</description>
    </item>
    <item>
      <guid>none</guid>
      <title>No body</title>
      <link>https://feeds.example/posts/none</link>
    </item>
  </channel>
</rss>`;

const ATOM_WITH_BODIES = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom bodies</title>
  <entry>
    <id>atom-html</id>
    <title>Atom HTML</title>
    <link rel="alternate" href="https://feeds.example/atom/html" />
    <summary>Teaser</summary>
    <content type="html">&lt;p&gt;${PARAGRAPH.repeat(4)}&lt;/p&gt;</content>
  </entry>
  <entry>
    <id>atom-xhtml</id>
    <title>Atom XHTML</title>
    <link rel="alternate" href="https://feeds.example/atom/xhtml" />
    <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Structured</p></div></content>
  </entry>
</feed>`;

test("feed parser keeps the longest entry body and skips structured XHTML", () => {
  const rss = parseFeedXml(RSS_WITH_BODIES, "https://feeds.example/feed");
  assert.ok(rss);
  const [cdata, escaped, none] = rss.entries;
  assert.match(cdata.contentHtml ?? "", /^<p>Full article paragraph/);
  assert.match(escaped.contentHtml ?? "", /^<p>Tom &amp; Jerry/);
  assert.equal(none.contentHtml, null);

  const atom = parseFeedXml(ATOM_WITH_BODIES, "https://feeds.example/atom");
  assert.ok(atom);
  assert.match(atom.entries[0].contentHtml ?? "", /^<p>Full article paragraph/);
  assert.equal(atom.entries[1].contentHtml, null);
});

test("feed body selection drops oversized bodies instead of truncating them", () => {
  assert.equal(pickFeedEntryContent(["x".repeat(FEED_CONTENT_MAX_CHARS + 1), "short"]), "short");
  assert.equal(pickFeedEntryContent([null, "  ", undefined]), null);
});

test("feed content becomes an article only when it is long enough", () => {
  const extraction = extractFeedContent(`${FULL_BODY}<script>alert(1)</script>`, "https://feeds.example/posts/cdata", "HTTP 403");
  assert.ok(extraction);
  assert.equal(extraction.parserVersion, "feed-content-v1");
  assert.equal(extraction.metadata.extractor, "feed-content");
  assert.equal(extraction.metadata.pageFetchError, "HTTP 403");
  assert.match(extraction.contentHtml ?? "", /href="https:\/\/feeds\.example\/related"/);
  assert.doesNotMatch(extraction.contentHtml ?? "", /<script/);
  assert.doesNotMatch(extraction.text, /alert/);

  assert.equal(extractFeedContent("<p>Only a teaser.</p>", "https://feeds.example/posts/teaser"), null);

  const plain = extractFeedContent(`${PARAGRAPH.repeat(2)}\n\n${PARAGRAPH.repeat(2)} <not html`, "https://feeds.example/posts/plain");
  assert.ok(plain);
  assert.equal((plain.contentHtml?.match(/<p>/g) ?? []).length, 2);
});
