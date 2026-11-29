/**
 * Build-time entry for the static HTML pages (scripts/prerender.mjs).
 *
 * The browser bundle renders everything client-side, so without this a crawler
 * that does not run JavaScript sees only the splash. This module renders each
 * published page with the app's own components (DocPage, and through it the
 * same Markdown pipeline the browser uses), plus a plain list of every page so
 * a crawler can follow links from any page to all the others.
 *
 * It never runs in the browser. On load, main.tsx's createRoot() discards this
 * markup and renders the app as before, behind the splash that covers it.
 */
import { StrictMode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Link, StaticRouter } from "react-router";
import { docs } from "@/lib/content";
import { flatNav, nav } from "@/lib/nav";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";
import { DocPage, SITE_URL, pageTitle } from "@/pages/DocPage";

export type PrerenderedPage = {
  slug: string;
  title: string;
  description: string | undefined;
  /** Markup that goes inside #root. */
  html: string;
};

/** Every page in the sidebar, every group expanded, as ordinary links. */
function StaticNav({ current }: { current: string }) {
  return (
    <nav aria-label="All documentation pages" className="pb-10">
      {nav.map((group) => (
        <div key={group.title} className="mb-5">
          <p className="font-display mb-1.5 px-2.5 text-[0.7rem] font-semibold tracking-[0.06em] text-[var(--fg-muted)] uppercase">
            {group.title}
          </p>
          <ul className="ml-[1.1rem] border-l border-[var(--border)] pl-2">
            {group.items.map((item) => (
              <li key={item.slug}>
                <Link
                  to={item.slug}
                  aria-current={item.slug === current ? "page" : undefined}
                  className={`-ml-2 block rounded-md py-[0.3rem] pr-2 pl-3 text-[0.845rem] ${
                    item.slug === current
                      ? "font-medium text-[var(--accent)]"
                      : "text-[var(--fg-muted)]"
                  }`}
                >
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function StaticPage({ slug }: { slug: string }) {
  return (
    <StaticRouter location={slug}>
      <header className="border-b border-[var(--border)]">
        <div className="mx-auto flex h-[var(--header-h)] max-w-[110rem] items-center px-4 sm:px-6">
          <Logo />
        </div>
      </header>
      <div className="mx-auto flex max-w-[110rem] flex-col lg:flex-row">
        <main id="doc-content" className="flex min-w-0 flex-1 flex-col lg:order-2">
          <DocPage />
          <SiteFooter />
        </main>
        <aside className="border-t border-[var(--border)] px-3 pt-6 lg:order-1 lg:w-[var(--sidebar-w)] lg:shrink-0 lg:border-t-0 lg:border-r">
          <StaticNav current={slug} />
        </aside>
      </div>
    </StaticRouter>
  );
}

/** Routes in sidebar order. check-links has already proved nav and content agree. */
export const routes: readonly string[] = flatNav.map((item) => item.slug);

export { SITE_URL };

export function renderPage(slug: string): PrerenderedPage {
  const doc = docs.find((candidate) => candidate.slug === slug);
  if (!doc) throw new Error(`prerender: no published page for nav entry ${slug}`);

  const html = renderToStaticMarkup(
    <StrictMode>
      <StaticPage slug={slug} />
    </StrictMode>,
  );

  return { slug, title: pageTitle(doc), description: doc.description, html };
}
