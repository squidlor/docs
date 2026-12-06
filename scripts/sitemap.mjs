/**
 * Writes dist/sitemap.xml from the pages the prerender step produced, so the sitemap can
 * never list a page that does not exist or miss one that does. Runs after prerender.
 */
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "dist");
const SITE = "https://docs.squidlor.com";

const pages = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) walk(file);
    else if (name.endsWith(".html")) pages.push(relative(DIST, file));
  }
};
walk(DIST);

// dist/index.html is "/", dist/oracle/feeds.html is "/oracle/feeds" (see prerender.mjs).
const urls = pages
  .map((p) => (p === "index.html" ? "/" : `/${p.replace(/\.html$/, "")}`))
  .sort();
if (urls.length < 2 || !urls.includes("/")) throw new Error(`sitemap: found ${urls.length} pages in dist, expected the whole site`);

const xml =
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>\n`).join("") +
  `</urlset>\n`;
writeFileSync(join(DIST, "sitemap.xml"), xml);
console.log(`sitemap: ${urls.length} URLs in dist/sitemap.xml`);
