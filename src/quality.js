const REPORT_KEY = "latest-quality-report-v1";
const MAX_BYTES = 900000;
// Eight pages and at most four requests per redirect trace keep each invocation below 50 subrequests.
const PAGE_LIMIT = 8;
const GENERIC_PATTERNS = [
  /MyCalcTools calculators are designed for quick everyday estimates/i,
  /Checking a quick estimate before making a decision/i,
  /Comparing two or more everyday scenarios side by side/i,
  /Enter the values requested in the calculator fields/i,
  /Enter the dates, numbers or options requested/i,
  /when you need a quick answer without creating an account/i,
  /This page is written so the main purpose of the tool/i,
  /household planning, school or work tasks, content planning/i,
  /Getting a ballpark figure before speaking to a broker or accountant/i
];

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function count(html, pattern) {
  return [...html.matchAll(pattern)].length;
}

// Cloudflare randomises the XOR key in protected email markup on each response.
// Restore the actual address for comparison, rather than ignoring email changes.
export function normalizeContentForSignature(html) {
  const decode = value => {
    if (!/^(?:[0-9a-f]{2}){2,}$/i.test(value)) return null;
    const key = parseInt(value.slice(0, 2), 16);
    try {
      const address = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(value.slice(2).match(/../g), pair => parseInt(pair, 16) ^ key));
      return /^[^\s<>"'&]+@[^\s<>"'&]+$/.test(address) ? address : null;
    } catch { return null; }
  };
  return html
    .replace(/<a\b(?=[^>]*\bhref=["']\/cdn-cgi\/l\/email-protection["'])(?=[^>]*\bclass=["']__cf_email__["'])[^>]*\bdata-cfemail=["']([0-9a-f]+)["'][^>]*>\[email(?:&#160;|&nbsp;|\u00a0| )protected\]<\/a>/gi, (whole, encoded) => decode(encoded) || whole)
    .replace(/(<a\b[^>]*\bhref=)(["'])\/cdn-cgi\/l\/email-protection#([0-9a-f]+)\2/gi, (whole, prefix, quote, encoded) => {
      const address = decode(encoded);
      return address ? `${prefix}${quote}mailto:${address}${quote}` : whole;
    })
    .replace(/<span\b(?=[^>]*\bclass=["']__cf_email__["'])[^>]*\bdata-cfemail=["']([0-9a-f]+)["'][^>]*>\[email(?:&#160;|&nbsp;|\u00a0| )protected\]<\/span>/gi, (whole, encoded) => decode(encoded) || whole)
    .replace(/<script\s+data-cfasync=["']false["']\s+src=["']\/cdn-cgi\/scripts\/[a-z0-9]+\/cloudflare-static\/email-decode\.min\.js["']\s*><\/script>/gi, '')
    .replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim();
}

async function structuralSignature(html) {
  const normalized = normalizeContentForSignature(html);
  return {
    content_sha256: await sha256(normalized),
    h1_count: count(html, /<h1\b/gi),
    heading_count: count(html, /<h[1-6]\b/gi),
    footer_count: count(html, /<footer\b/gi),
    image_count: count(html, /<img\b/gi),
    lazy_image_count: count(html, /<img\b[^>]*\bloading=["']lazy["']/gi),
    explicitly_sized_image_count: [...html.matchAll(/<img\b[^>]*>/gi)].filter(match => /\bwidth=["'][^"']+["']/i.test(match[0]) && /\bheight=["'][^"']+["']/i.test(match[0])).length,
    high_priority_image_count: count(html, /<img\b[^>]*\bfetchpriority=["']high["']/gi),
    internal_link_count: hrefs(html).filter(value => /^\/(?!\/)/.test(value)).length,
    form_control_count: count(html, /<(?:input|select|textarea|button)\b/gi)
  };
}

const SHARED_SOURCES = {
  mycalctools: ["/style.css", "/script.js", "/cookie-consent.js"],
  mycalendartools: ["/style.css", "/components.js", "/cookie-consent.js"],
  wheel: ["/cookie-consent.js"]
};

const CRITICAL_ROUTES = {
  mycalctools: ["/bmi-calculator", "/calorie-calculator"],
  mycalendartools: ["/privacy/", "/days-until-christmas/", "/days-between/"],
  wheel: ["/coin-toss", "/dice-roller", "/random-number-picker"]
};

function host(value) {
  return new URL(value).hostname.toLowerCase().replace(/^www\./, "");
}

function norm(value) {
  const u = new URL(value);
  u.hash = "";
  u.hostname = host(value);
  if (u.pathname !== "/") u.pathname = u.pathname.replace(/\/$/, "");
  return u.href;
}

function stripHtml(value) {
  return value
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z0-9#]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wordCount(html) {
  return stripHtml(html).split(/\s+/).filter(Boolean).length;
}

function canonical(html, pageUrl) {
  const m = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)
    || html.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);
  if (!m) return null;
  try { return new URL(m[1], pageUrl).href; } catch { return null; }
}

function hrefs(html) {
  return [...html.matchAll(/\bhref=(["'])([^"']+)\1/gi)].map(m => m[2]);
}

function sameSite(value, site) {
  try { return host(value) === host(site.url); } catch { return false; }
}

function legacyLink(raw, base, site) {
  if (!raw || /^(?:#|mailto:|tel:|javascript:|data:)/i.test(raw)) return null;
  try {
    const u = new URL(raw, base);
    if (!sameSite(u.href, site)) return null;
    const reasons = [];
    if (u.protocol !== "https:") reasons.push("http");
    if (/\/index\.html$/i.test(u.pathname)) reasons.push("index.html");
    else if (/\.html$/i.test(u.pathname)) reasons.push(".html");
    if (u.hostname.toLowerCase().startsWith("www.")) reasons.push("www");
    return reasons.length ? { raw, resolved: u.href, reasons } : null;
  } catch {
    return null;
  }
}

async function readBody(response) {
  const len = Number(response.headers.get("content-length") || 0);
  if (len > MAX_BYTES) throw new Error(`Response exceeds ${MAX_BYTES} bytes`);
  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BYTES) throw new Error(`Response exceeds ${MAX_BYTES} bytes`);
  return text;
}

async function tracedFetch(url) {
  const chain = [];
  const seen = new Set();
  let current = url;
  for (let i = 0; i < 4; i++) {
    if (seen.has(current)) throw new Error(`Redirect loop at ${current}`);
    seen.add(current);
    const response = await fetch(current, {
      redirect: "manual",
      headers: { "User-Agent": "ADG-Monitor-v4-Quality/1.0", "Cache-Control": "no-cache" }
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return { response, finalUrl: current, chain, error: `HTTP ${response.status} without Location` };
      const next = new URL(location, current).href;
      chain.push({ from: current, to: next, status: response.status });
      current = next;
      continue;
    }
    return { response, finalUrl: current, chain, error: null };
  }
  throw new Error(`Too many redirects from ${url}`);
}

async function sitemapPages(site) {
  const sitemap = `${site.url}/sitemap.xml`;
  const response = await fetch(sitemap, {
    headers: { "User-Agent": "ADG-Monitor-v4-Quality/1.0", "Cache-Control": "no-cache" }
  });
  if (!response.ok) throw new Error(`Sitemap HTTP ${response.status}`);
  const xml = await readBody(response);
  return [...xml.matchAll(/<loc\b[^>]*>([\s\S]*?)<\/loc>/gi)]
    .map(m => m[1].replace(/&amp;/g, "&").trim())
    .filter(url => {
      try { return new URL(url).protocol === "https:" && sameSite(url, site); } catch { return false; }
    });
}

async function rotate(env, site, pages) {
  if (!pages.length) return [];
  const key = `quality-cursor-v1:${site.id}`;
  const cursor = Number(await env.MONITOR_KV?.get(key) || 0) % pages.length;
  const count = Math.min(PAGE_LIMIT, pages.length);
  const batch = Array.from({ length: count }, (_, i) => pages[(cursor + i) % pages.length]);
  await env.MONITOR_KV?.put(key, String((cursor + count) % pages.length));
  return batch;
}

function toolLike(site, url) {
  if (site.id !== "mycalctools") return false;
  const path = new URL(url).pathname.replace(/^\/+|\/+$/g, "");
  if (!path) return false;
  return !/^(?:about|contact|privacy|terms|cookies|sitemap|converters)$/.test(path);
}

async function auditPage(site, url) {
  try {
    const traced = await tracedFetch(url);
    const ct = traced.response.headers.get("content-type") || "";
    const html = traced.response.ok && ct.includes("text/html") ? await readBody(traced.response) : "";
    const issues = [];
    const advisories = [];

    if (traced.error) issues.push(traced.error);
    if (!traced.response.ok) issues.push(`HTTP ${traced.response.status}`);
    if (norm(url) !== norm(traced.finalUrl)) issues.push(`Sitemap URL redirects to ${traced.finalUrl}`);
    if (html) {
      const can = canonical(html, traced.finalUrl);
      if (!can) issues.push("Missing canonical");
      else if (norm(can) !== norm(traced.finalUrl)) issues.push(`Canonical points to ${can}`);

      const badLinks = hrefs(html).map(raw => legacyLink(raw, traced.finalUrl, site)).filter(Boolean);
      if (badLinks.length) issues.push(`${badLinks.length} legacy/non-canonical internal link(s)`);

      const genericMatches = GENERIC_PATTERNS.filter(pattern => pattern.test(stripHtml(html))).map(pattern => pattern.source);
      if (genericMatches.length) issues.push(`${genericMatches.length} generic/repeated content pattern(s)`);

      const unfinishedLinks = [
        ...html.matchAll(/(?:INSERT BROKER LEAD FORM LINK|href=["']\s*(?:#|javascript:void\(0\))\s*["'])/gi)
      ].map(match => match[0]);
      if (unfinishedLinks.length) issues.push(`${unfinishedLinks.length} unfinished/placeholder link(s)`);

      const adsenseBeforeConsent = site.id === "mycalctools"
        && /<script\b[^>]*src=["'][^"']*pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js/i.test(html);
      if (adsenseBeforeConsent) issues.push("AdSense script loads statically before the consent controller");

      const uniqueMarker = /data-adg-unique-info=["']true["']/i.test(html);
      if (toolLike(site, traced.finalUrl) && !uniqueMarker) advisories.push("Editorial review marker absent; assess the actual page content");

      const words = wordCount(html);
      if (toolLike(site, traced.finalUrl) && words < 300) advisories.push(`Thin-content advisory: approximately ${words} visible words`);

      return {
        url,
        final_url: traced.finalUrl,
        http: traced.response.status,
        redirect_chain: traced.chain,
        canonical: can,
        legacy_internal_links: badLinks.slice(0, 20),
        legacy_internal_link_count: badLinks.length,
        generic_pattern_count: genericMatches.length,
        unfinished_link_count: unfinishedLinks.length,
        adsense_before_consent: adsenseBeforeConsent,
        unique_content_marker: uniqueMarker,
        word_count: words,
        signature: await structuralSignature(html),
        issues,
        advisories,
        passed: issues.length === 0,
        audited_at: new Date().toISOString()
      };
    }

    return {
      url,
      final_url: traced.finalUrl,
      http: traced.response.status,
      redirect_chain: traced.chain,
      issues,
      advisories,
      passed: issues.length === 0,
      audited_at: new Date().toISOString()
    };
  } catch (error) {
    return { url, passed: false, issues: [error.message], advisories: [], audited_at: new Date().toISOString() };
  }
}

async function auditSharedSource(site) {
  const paths = SHARED_SOURCES[site.id] || [];
  if (!paths.length) return [];
  const results = [];
  for (const path of paths) {
  try {
    const response = await fetch(`${site.url}${path}`, {
      headers: { "User-Agent": "ADG-Monitor-v4-Quality/1.0", "Cache-Control": "no-cache" }
    });
    const text = response.ok ? await readBody(response) : "";
    const contentType = response.headers.get("content-type") || "";
    const expectedType = path.endsWith(".css") ? "text/css" : "javascript";
    const correctType = contentType.toLowerCase().includes(expectedType);
    const htmlRefs = [...text.matchAll(/(?:\/|["'`])[^"'`\s]*\.html(?:[#?"'`]|\b)/gi)].map(m => m[0]).slice(0, 50);
    results.push({
      path,
      http: response.status,
      content_type: contentType,
      content_sha256: response.ok ? await sha256(text.replace(/\r\n/g, "\n")) : null,
      byte_length: new TextEncoder().encode(text).byteLength,
      legacy_html_reference_count: htmlRefs.length,
      examples: htmlRefs.slice(0, 12),
      passed: response.ok && correctType && htmlRefs.length === 0
    });
  } catch (error) {
    results.push({ path, passed: false, error: error.message, legacy_html_reference_count: 0, examples: [] });
  }
  }
  return results;
}

async function auditCriticalRoutes(site) {
  const routes = CRITICAL_ROUTES[site.id] || [];
  const results = [];
  for (const path of routes) {
    const requested = `${site.url}${path}`;
    try {
      const traced = await tracedFetch(requested);
      const contentType = traced.response.headers.get("content-type") || "";
      const passed = traced.response.ok && contentType.includes("text/html") && norm(traced.finalUrl) === norm(requested);
      results.push({
        path,
        requested_url: requested,
        final_url: traced.finalUrl,
        http: traced.response.status,
        redirect_chain: traced.chain,
        content_type: contentType,
        passed,
        issue: passed ? null : `Critical route failed clean resolution: HTTP ${traced.response.status}, final ${traced.finalUrl}`
      });
    } catch (error) {
      results.push({ path, requested_url: requested, passed: false, issue: error.message });
    }
  }
  return results;
}

async function readReport(env) {
  return await env.MONITOR_KV?.get(REPORT_KEY, "json") || { version: 1, sites: [] };
}

async function writeReport(env, report) {
  await env.MONITOR_KV?.put(REPORT_KEY, JSON.stringify(report));
}

export async function auditSiteQuality(env, sites) {
  const previous = await readReport(env);
  const freshAfter = Date.now() - 48 * 60 * 60 * 1000;
  const updates = [];

  for (const site of sites) {
    try {
      const pages = await sitemapPages(site);
      const batch = await rotate(env, site, pages);
      const current = [];
      for (const url of batch) current.push(await auditPage(site, url));

      const old = previous.sites?.find(item => item.id === site.id);
      const map = new Map((old?.pages || []).filter(p => p.audited_at && Date.parse(p.audited_at) >= freshAfter).map(p => [p.url, p]));
      for (const page of current) map.set(page.url, page);
      const known = pages.map(url => map.get(url)).filter(Boolean);
      const sharedAssets = await auditSharedSource(site);
      const shared = sharedAssets[0] || null;
      const criticalRoutes = await auditCriticalRoutes(site);

      const issuePages = known.filter(page => !page.passed);
      const criticalRouteFailures = criticalRoutes.filter(route => !route.passed);
      const legacyLinks = known.reduce((n, page) => n + (page.legacy_internal_link_count || 0), 0);
      const genericCount = known.reduce((n, page) => n + (page.generic_pattern_count || 0), 0);
      const missingUnique = known.filter(page => toolLike(site, page.url) && page.unique_content_marker === false).length;
      const thin = known.reduce((n, page) => n + (page.advisories?.filter(x => /Thin-content/i.test(x)).length || 0), 0);
      const sharedLegacy = sharedAssets.reduce((total, asset) => total + (asset.legacy_html_reference_count || 0), 0);
      const sharedFailures = sharedAssets.filter(asset => !asset.passed).length;

      updates.push({
        id: site.id,
        name: site.name,
        url: site.url,
        discovered_count: pages.length,
        checked_this_run: current.length,
        known_recent_count: known.length,
        full_recent_coverage: known.length === pages.length,
        issue_page_count: issuePages.length,
        legacy_internal_link_count: legacyLinks,
        shared_source_legacy_reference_count: sharedLegacy,
        generic_content_pattern_count: genericCount,
        missing_unique_content_count: missingUnique,
        thin_content_advisory_count: thin,
        critical_route_failure_count: criticalRouteFailures.length,
        critical_routes: criticalRoutes,
        shared_source: shared,
        shared_assets: sharedAssets,
        pages: known,
        status: issuePages.length || sharedLegacy || sharedFailures || criticalRouteFailures.length ? "needs_attention" : "clean",
        run_at: new Date().toISOString()
      });
    } catch (error) {
      updates.push({
        id: site.id,
        name: site.name,
        url: site.url,
        status: "monitor_error",
        error: error.message,
        pages: [],
        run_at: new Date().toISOString()
      });
    }
  }

  const merged = [
    ...(previous.sites || []).filter(old => !updates.some(next => next.id === old.id)),
    ...updates
  ];

  const report = {
    version: 2,
    run_at: new Date().toISOString(),
    policy: "Checks sitemap pages for redirect/canonical hygiene, exact final-readiness critical routes, internal .html links, generic repeated copy, MyCalcTools unique-content markers, thin-content advisories and image-delivery attributes. Shared navigation scripts are scanned separately for legacy .html references.",
    sites: merged
  };
  await writeReport(env, report);
  return report;
}

export async function latestSiteQuality(env) {
  return readReport(env);
}
