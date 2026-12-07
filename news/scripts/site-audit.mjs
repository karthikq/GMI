#!/usr/bin/env node
// Public-site crawler: checks pages for broken links, missing metadata,
// invalid canonicals, noindex surprises and missing image alt text.
//
// Usage:
//   node scripts/site-audit.mjs [baseUrl] [--max-pages=200] [--external]
//
// Defaults to http://localhost:3000. External links are HEAD-checked only
// with --external and reported separately (a blocked CDN isn't a broken link).

const base = (process.argv[2] && !process.argv[2].startsWith("--")
  ? process.argv[2]
  : process.env.SITE_URL || "http://localhost:3000"
).replace(/\/+$/, "");
const maxPages = Number(process.argv.find((a) => a.startsWith("--max-pages="))?.split("=")[1]) || 200;
const checkExternal = process.argv.includes("--external");
const CONCURRENCY = 5;
const TIMEOUT_MS = 15_000;

const baseHost = new URL(base).host;
const seen = new Set();
const queue = ["/"];
const external = new Set();
const issues = [];
const pages = [];

const SKIP = /^\/(api|_next|admin|profile|following|notifications|analytics|write|signin|unsubscribe|engage)\b/;
const STATIC_EXT = /\.(png|jpe?g|gif|webp|svg|ico|css|js|map|woff2?|ttf|xml|txt|webmanifest|pdf)$/i;

function normalise(href, from) {
  try {
    const url = new URL(href, `${base}${from}`);
    url.hash = "";
    if (url.search && !/^\?page=\d+$/.test(url.search)) url.search = "";
    return url;
  } catch {
    return null;
  }
}

async function fetchPage(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: "follow" });
    const type = res.headers.get("content-type") ?? "";
    const body = type.includes("text/html") ? await res.text() : "";
    return { status: res.status, type, body, url: res.url };
  } finally {
    clearTimeout(timer);
  }
}

function audit(path, html) {
  const page = { path, title: null, problems: [] };
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim();
  page.title = title || null;
  if (!title) page.problems.push("missing <title>");
  if (!/<meta[^>]+name=["']description["']/i.test(html)) page.problems.push("missing meta description");
  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]*>/i)?.[0];
  if (!canonical) {
    page.problems.push("missing canonical");
  } else {
    const href = canonical.match(/href=["']([^"']+)["']/i)?.[1] ?? "";
    if (href.includes("localhost")) page.problems.push(`canonical points at localhost (${href})`);
    else if (!href.startsWith("http")) page.problems.push(`canonical is not absolute (${href})`);
  }
  if (/content=["'][^"']*noindex/i.test(html)) page.problems.push("noindex directive present");
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)];
  for (const img of imgs) {
    if (!/\balt=["'][^"']+["']/i.test(img[0])) {
      const src = img[0].match(/src=["']([^"']+)["']/i)?.[1] ?? "?";
      page.problems.push(`img without alt text: ${src.slice(0, 80)}`);
    }
  }
  if (!/application\/ld\+json/i.test(html)) page.problems.push("no JSON-LD structured data");
  return page;
}

function extractLinks(html) {
  const hrefs = new Set();
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["']/gi)) hrefs.add(match[1]);
  for (const match of html.matchAll(/<img\b[^>]*src=["']([^"']+)["']/gi)) hrefs.add(match[1]);
  return hrefs;
}

async function worker() {
  while (queue.length && seen.size < maxPages) {
    const path = queue.shift();
    if (!path || seen.has(path)) continue;
    seen.add(path);
    let result;
    try {
      result = await fetchPage(`${base}${path}`);
    } catch (error) {
      issues.push({ path, problem: `fetch failed: ${error.message}` });
      continue;
    }
    if (result.status >= 400) {
      issues.push({ path, problem: `HTTP ${result.status}` });
      continue;
    }
    if (!result.type.includes("text/html")) continue;
    const audited = audit(path, result.body);
    pages.push(audited);
    for (const problem of audited.problems) issues.push({ path, problem });
    for (const href of extractLinks(result.body)) {
      const url = normalise(href, path);
      if (!url || url.protocol === "mailto:" || url.protocol === "tel:") continue;
      if (url.host !== baseHost) {
        external.add(url.href);
        continue;
      }
      const p = url.pathname + url.search;
      if (SKIP.test(url.pathname) || STATIC_EXT.test(url.pathname) || seen.has(p)) continue;
      queue.push(p);
    }
  }
}

async function main() {
  console.log(`Crawling ${base} (max ${maxPages} pages)…`);
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  // Assets referenced by crawled pages (images inside img src were queued
  // above only for internal links; fetch them for status, not content).
  const externalResults = [];
  if (checkExternal) {
    for (const url of [...external].slice(0, 100)) {
      try {
        const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (res.status >= 400) externalResults.push({ url, status: res.status });
      } catch {
        externalResults.push({ url, status: "unreachable" });
      }
    }
  }

  const titles = new Map();
  for (const page of pages) {
    if (!page.title) continue;
    titles.set(page.title, [...(titles.get(page.title) ?? []), page.path]);
  }
  for (const [title, paths] of titles) {
    if (paths.length > 1) issues.push({ path: paths.join(", "), problem: `duplicate title "${title}"` });
  }

  console.log(`\nCrawled ${pages.length} pages, ${external.size} external links found.\n`);
  if (issues.length) {
    console.log(`ISSUES (${issues.length}):`);
    for (const issue of issues) console.log(`  ${issue.path}  →  ${issue.problem}`);
  } else {
    console.log("No issues found.");
  }
  if (externalResults.length) {
    console.log(`\nEXTERNAL LINK FAILURES (may be transient blocking):`);
    for (const result of externalResults) console.log(`  ${result.url}  →  ${result.status}`);
  }
  process.exit(issues.some((i) => /HTTP (4|5)/.test(i.problem)) ? 1 : 0);
}

main();
