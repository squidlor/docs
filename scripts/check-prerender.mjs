/**
 * Fails the build when the static pages in dist/ would leave a crawler empty-handed.
 *
 * Reads only dist/ and src/lib/nav.ts, never the prerender code, so a bug in
 * scripts/prerender.mjs cannot also hide itself from this check. It fails when:
 *
 *  - the number of prerendered pages in dist/ differs from the number of nav entries,
 *  - a nav entry has no static page at the path Hermit serves it from,
 *  - a page's <title>, meta description, or canonical URL is missing or generic,
 *  - a page's rendered markdown body (the .prose block) has less than MIN_BODY_CHARS
 *    of readable text, which is what an empty #root, or a render that kept the page
 *    header but silently dropped the markdown, looks like.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const SITE_URL = "https://docs.squidlor.com";

/**
 * The shortest published body is about 1,600 characters (2026-11-29). Title,
 * description, breadcrumbs and prev/next sit outside .prose, so they cannot
 * push a page whose markdown failed to render over this line.
 */
const MIN_BODY_CHARS = 500;

// Same nav parsing as check-links.mjs: commented-out entries are shelved, not published.
const navSlugs = [
  ...readFileSync(join(ROOT, "src/lib/nav.ts"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^[ \t]*\/\/.*$/gm, "")
    .matchAll(/slug:\s*"([^"]+)"/g),
].map((m) => m[1]);

const walk = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith(".html") ? [full] : [];
  });

const decode = (text) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

const textOf = (html) =>
  decode(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

const errors = [];
const prerendered = walk(DIST).filter((file) => readFileSync(file, "utf8").includes("data-prerendered="));

if (prerendered.length !== navSlugs.length) {
  errors.push(`${prerendered.length} prerendered pages in dist/, but nav.ts has ${navSlugs.length} entries`);
}

const stats = [];
for (const slug of navSlugs) {
  const file = slug === "/" ? join(DIST, "index.html") : join(DIST, `${slug.slice(1)}.html`);
  let html;
  try {
    html = readFileSync(file, "utf8");
  } catch {
    errors.push(`${slug}: no static page at dist/${relative(DIST, file)}`);
    continue;
  }

  if (!html.includes(`data-prerendered="${slug}"`)) errors.push(`${slug}: page is not the prerendered ${slug}`);

  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
  if (!title || title === "Squidlor Docs") errors.push(`${slug}: generic or missing <title> "${title}"`);
  if (!/<meta name="description" content="[^"]{20,}"/.test(html)) errors.push(`${slug}: missing meta description`);
  if (!html.includes(`<link rel="canonical" href="${SITE_URL}${slug}" />`)) errors.push(`${slug}: missing canonical URL`);

  const body = /<div class="prose">([\s\S]*?)(?:<nav aria-label="Previous and next page"|<\/article>)/.exec(html)?.[1] ?? "";
  const chars = textOf(body).length;
  const root = /<div id="root"[^>]*>([\s\S]*)<\/div>\s*<\/body>/.exec(html)?.[1] ?? "";
  stats.push({ slug, chars, rootChars: textOf(root).length });
  if (chars < MIN_BODY_CHARS) {
    errors.push(`${slug}: rendered body has ${chars} characters of text (minimum ${MIN_BODY_CHARS})`);
  }
}

if (errors.length > 0) {
  console.error(`check-prerender: ${errors.length} problem(s)`);
  for (const error of errors) console.error(`  ${error}`);
  process.exit(1);
}

const smallest = stats.reduce((a, b) => (b.chars < a.chars ? b : a));
const home = stats.find((s) => s.slug === "/");
console.log(
  `check-prerender: ${stats.length} pages match ${navSlugs.length} nav entries; ` +
    `/ has ${home?.chars} body chars (${home?.rootChars} in #root); ` +
    `smallest is ${smallest.slug} with ${smallest.chars}`,
);
