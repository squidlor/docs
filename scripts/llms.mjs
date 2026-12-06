/**
 * Writes dist/llms.txt (an index of every docs page, llmstxt.org format) and dist/llms-full.txt
 * (the Markdown of every page in one file) from content/. Runs after prerender, and refuses to
 * list a page the prerender step did not produce.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT = join(ROOT, "content");
const DIST = join(ROOT, "dist");
const SITE = "https://docs.squidlor.com";

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) walk(file);
    else if (name.endsWith(".md")) files.push(file);
  }
};
walk(CONTENT);

const pages = files.map((file) => {
  const raw = readFileSync(file, "utf8");
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  if (!match) throw new Error(`llms: ${relative(ROOT, file)} has no front matter`);
  const field = (key) => {
    const line = match[1].split("\n").find((l) => l.startsWith(`${key}:`));
    return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "") : "";
  };
  const title = field("title");
  if (!title) throw new Error(`llms: ${relative(ROOT, file)} has no title`);
  // content/index.md is "/", content/oracle/index.md is "/oracle", content/oracle/feeds.md is "/oracle/feeds".
  const slug = relative(CONTENT, file).replace(/\.md$/, "").replace(/(^|\/)index$/, "");
  const path = slug ? `/${slug}` : "/";
  const built = join(DIST, slug ? `${slug}.html` : "index.html");
  if (!existsSync(built)) throw new Error(`llms: ${path} is in content/ but was not prerendered (${relative(ROOT, built)} is missing)`);
  return { path, title, description: field("description"), body: raw.slice(match[0].length).trim() };
});
if (pages.length < 2) throw new Error(`llms: found ${pages.length} pages in content/, expected the whole site`);
pages.sort((a, b) => a.path.localeCompare(b.path));

const sectionOf = (p) => (p.path === "/" ? "" : p.path.split("/")[1]);
const top = pages.filter((p) => p.path.split("/").filter(Boolean).length <= 1);
const titleOfSection = (key) => top.find((p) => p.path === `/${key}`)?.title ?? key;
const line = (p) => `- [${p.title}](${SITE}${p.path})${p.description ? `: ${p.description}` : ""}`;

const home = pages.find((p) => p.path === "/");
let index = `# Squidlor Docs\n\n> ${home?.description || "Documentation for Squidlor, an on-chain price oracle."}\n\n`;
index += `The full text of every page is at ${SITE}/llms-full.txt\n\n## Start here\n\n`;
index += `${top.filter((p) => !pages.some((q) => q !== p && sectionOf(q) === sectionOf(p) && p.path !== "/")).map(line).join("\n")}\n`;
const sections = [...new Set(pages.map(sectionOf))].filter((key) => key && pages.filter((p) => sectionOf(p) === key).length > 1);
for (const key of sections) {
  index += `\n## ${titleOfSection(key)}\n\n${pages.filter((p) => sectionOf(p) === key).map(line).join("\n")}\n`;
}
writeFileSync(join(DIST, "llms.txt"), index);

const full = pages.map((p) => `# ${p.title}\n\nURL: ${SITE}${p.path}\n\n${p.body}\n`).join("\n---\n\n");
writeFileSync(join(DIST, "llms-full.txt"), full);

const listed = (index.match(/^- \[/gm) ?? []).length;
if (listed !== pages.length) throw new Error(`llms: index lists ${listed} pages, content/ has ${pages.length}`);
console.log(`llms: ${pages.length} pages in dist/llms.txt and dist/llms-full.txt`);
