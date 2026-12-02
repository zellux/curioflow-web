import type { SiteExtractor } from "../common.ts";
import { threadsSiteExtractor } from "./threads.ts";
import { twitterSiteExtractor } from "./twitter.ts";
import { weChatSiteExtractor } from "./wechat.ts";

const SITE_EXTRACTORS: readonly SiteExtractor[] = [twitterSiteExtractor, weChatSiteExtractor, threadsSiteExtractor];

export function siteExtractorForUrl(rawUrl: string): SiteExtractor | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  return SITE_EXTRACTORS.find((extractor) => extractor.matches(url)) ?? null;
}
