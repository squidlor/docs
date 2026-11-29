/**
 * Writes a static HTML page for every docs route, after `vite build`.
 *
 * Without this, every URL serves the same index.html with an empty #root, so a
 * crawler that does not run JavaScript (search engines on first pass, AI
 * assessors, link unfurlers) reads only the splash. Each page here carries the
 * route's real rendered content inside #root, its own <title>, meta
 * description, and canonical URL, plus a list of every page to follow.
 *
 * Output layout: "/" is dist/index.html, every other route is dist/<route>.html
 * (dist/oracle.html, dist/oracle/architecture.html). That matches how Hermit's
 * Caddy serves an SPA site: `try_files {path} {path}.html {path}index.html
 * /index.html`, so /oracle/architecture is answered from
 * oracle/architecture.html. A <route>/index.html layout would not work there:
 * Hermit 301-redirects /oracle to /oracle/ whenever oracle/index.html exists,
 * which would change every URL.
 *
 * Visitors with JavaScript see no change: the splash still covers the page
 * until React paints, and createRoot() in main.tsx replaces this markup.
 * Without JavaScript, a <noscript> rule hides the splash so the page shows.
 *
 * scripts/check-prerender.mjs then verifies the output independently.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const SSR_OUT = join(ROOT, "dist-ssr");

// The SSR bundle inlines React; give it the production build.
process.env.NODE_ENV = "production";

await build({
  root: ROOT,
  configFile: join(ROOT, "vite.config.ts"),
  logLevel: "warn",
  build: {
    ssr: "src/prerender.tsx",
    outDir: SSR_OUT,
    emptyOutDir: true,
    copyPublicDir: false,
  },
  // Bundle every dependency so the script does not depend on how pnpm laid
  // out node_modules (it does not hoist).
  ssr: { noExternal: true },
});

const { routes, renderPage, SITE_URL } = await import(
  pathToFileURL(join(SSR_OUT, "prerender.js")).href
);

const template = readFileSync(join(DIST, "index.html"), "utf8");

const escapeAttr = (value) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeText = (value) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Replaces exactly one match, so a changed index.html fails loudly instead of shipping stale tags. */
function replaceOnce(html, pattern, replacement, what) {
  const matches = html.match(new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`));
  if (!matches || matches.length !== 1) {
    throw new Error(`prerender: expected one ${what} in dist/index.html, found ${matches?.length ?? 0}`);
  }
  return html.replace(pattern, () => replacement);
}

/** "/" -> dist/index.html; "/oracle/feeds" -> dist/oracle/feeds.html */
const outputPath = (slug) => (slug === "/" ? join(DIST, "index.html") : join(DIST, `${slug.slice(1)}.html`));

for (const slug of routes) {
  const page = renderPage(slug);
  const canonical = `${SITE_URL}${slug}`;

  let html = template;
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${escapeText(page.title)}</title>`, "<title>");
  if (page.description) {
    html = replaceOnce(
      html,
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
      `<meta name="description" content="${escapeAttr(page.description)}" />`,
      "meta description",
    );
  }
  html = replaceOnce(
    html,
    /<\/head>/,
    [
      `  <link rel="canonical" href="${escapeAttr(canonical)}" />`,
      // Without JavaScript nothing would ever dismiss the splash; let the page show instead.
      `    <noscript><style>#splash{display:none}</style></noscript>`,
      `  </head>`,
    ].join("\n"),
    "</head>",
  );
  html = replaceOnce(
    html,
    /<div id="root"><\/div>/,
    `<div id="root" data-prerendered="${escapeAttr(slug)}">${page.html}</div>`,
    "empty #root",
  );

  const file = outputPath(slug);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

rmSync(SSR_OUT, { recursive: true, force: true });
console.log(`prerender: wrote ${routes.length} static pages to dist/`);
