/**
 * Live regression check for article URLs that once failed full-text extraction.
 *
 * Cases live in test/evals/extraction-failures.json. Each real failure report should add a case
 * there (URL, what went wrong, the fixing commit, and a few strings the extracted text must
 * contain). This hits the real sites, so run it occasionally — before a release or after changing
 * fetching/extraction — rather than in CI or on every change:
 *
 *   npm run test:extraction-cases                 # all cases
 *   npm run test:extraction-cases -- --case gizmodo-cloudflare-browser-ua
 *
 * Exits non-zero when any case fails. Live pages change or disappear, so a failure means "look at
 * this case", not necessarily a regression.
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { extractArticleOrPdf } from "../src/server/ingest/extractors/article.ts";

type ExtractionCase = {
  id: string;
  url: string;
  reported: string;
  failure: string;
  fix?: string;
  expect: {
    titleIncludes?: string;
    textIncludes?: string[];
    minTextLength?: number;
  };
};

const DELAY_BETWEEN_CASES_MS = 1500;

const argv = process.argv.slice(2);
const caseFilter = argv.includes("--case") ? argv[argv.indexOf("--case") + 1] : null;

const suitePath = resolve(import.meta.dirname, "../test/evals/extraction-failures.json");
const suite = JSON.parse(await readFile(suitePath, "utf8")) as { cases: ExtractionCase[] };
const cases = suite.cases.filter((item) => !caseFilter || item.id === caseFilter);
if (cases.length === 0) {
  console.error(caseFilter ? `No case named ${caseFilter}` : "No cases found");
  process.exit(1);
}

function problemsFor(item: ExtractionCase, title: string, text: string) {
  const problems: string[] = [];
  const { titleIncludes, textIncludes = [], minTextLength } = item.expect;
  if (titleIncludes && !title.includes(titleIncludes)) problems.push(`title lacks "${titleIncludes}": ${title}`);
  for (const needle of textIncludes) {
    if (!text.includes(needle)) problems.push(`text lacks "${needle}"`);
  }
  if (minTextLength && text.length < minTextLength) problems.push(`text is ${text.length} chars, expected ≥ ${minTextLength}`);
  return problems;
}

let failures = 0;
for (const [index, item] of cases.entries()) {
  if (index > 0) await new Promise((done) => setTimeout(done, DELAY_BETWEEN_CASES_MS));
  const started = Date.now();
  let problems: string[];
  let detail = "";
  try {
    const result = await extractArticleOrPdf(item.url);
    if (result.kind === "pdf") {
      problems = ["extracted a PDF instead of an article"];
    } else {
      problems = problemsFor(item, result.title ?? "", result.text);
      detail = `${result.text.length} chars`;
    }
  } catch (error) {
    problems = [error instanceof Error ? `${error.name}: ${error.message}` : String(error)];
  }
  const elapsed = `${Date.now() - started}ms`;
  if (problems.length === 0) {
    console.log(`PASS ${item.id} (${detail}, ${elapsed})`);
  } else {
    failures += 1;
    console.log(`FAIL ${item.id} (${elapsed})\n  ${item.url}\n  ${problems.join("\n  ")}`);
  }
}

console.log(`\n${cases.length - failures}/${cases.length} cases passed`);
process.exit(failures > 0 ? 1 : 0);
