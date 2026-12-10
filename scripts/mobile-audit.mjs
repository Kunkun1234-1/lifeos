// Mobile layout audit: screenshots + overflow/tap-target/console-error report.
// Usage: node scripts/mobile-audit.mjs [--device "iPhone 13"] [--routes /,/tasks]
// Base URL: env MOBILE_AUDIT_BASE_URL (default http://localhost:3000)

import { chromium, devices } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE_URL = process.env.MOBILE_AUDIT_BASE_URL || "http://localhost:3000";
const OUT_DIR = ".mobile-audit";

const args = process.argv.slice(2);
const argVal = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : null;
};
const deviceFilter = argVal("device");
const routesFilter = argVal("routes")?.split(",").map((s) => s.trim()).filter(Boolean);

const DESKTOP_FLAG = args.includes("--desktop");
const DEVICES = DESKTOP_FLAG
  ? [
      {
        name: "desktop",
        viewport: { width: 1440, height: 900 },
        isMobile: false,
        hasTouch: false,
      },
    ]
  : [
  { name: "iPhone 13", ...devices["iPhone 13"] },
  {
    name: "Galaxy S9+",
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (Linux; Android 8.0.0; SM-G965F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
  },
];

const ROUTES = [
  "/", "/tasks", "/routines", "/goals", "/projects", "/review", "/notes",
  "/system", "/inventory", "/assets", "/settings", "/habits", "/achievements",
  "/strategy", "/analytics", "/rewards", "/gacha", "/titles", "/battle-pass",
  "/events", "/events/archive", "/equipment", "/principles", "/decisions",
  "/login",
];

const slug = (route) => (route === "/" ? "index" : route.replace(/\//g, "_").replace(/^_/, ""));

const AUDIT_JS = `(() => {
  const innerWidth = window.innerWidth;
  const scrollWidth = document.documentElement.scrollWidth;
  const hasOverflowXScroll = (el) => {
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const ov = getComputedStyle(n).overflowX;
      if (ov === "auto" || ov === "scroll" || ov === "hidden") return true;
    }
    return false;
  };
  const isHiddenOffscreen = (el) => {
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.position === "fixed" && (n.getAttribute("aria-hidden") === "true" || cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0")) return true;
      if (n.getAttribute("aria-hidden") === "true" || cs.display === "none" || cs.visibility === "hidden") return true;
    }
    return false;
  };
  const sel = (el) => {
    const cls = (el.className && typeof el.className === "string" ? el.className : "").trim().split(/\\s+/).slice(0, 2).join(".");
    return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (cls ? "." + cls : "");
  };
  const offenders = [];
  for (const el of document.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.right > innerWidth + 1 || r.left < -1) {
      if (hasOverflowXScroll(el) || isHiddenOffscreen(el)) continue;
      offenders.push({ selector: sel(el), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) });
      if (offenders.length >= 15) break;
    }
  }
  let smallTargets = 0;
  for (const el of document.querySelectorAll("a, button, input, [role=button]")) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.bottom < 0 || r.right < 0 || r.top > window.innerHeight || r.left > innerWidth) continue;
    if (r.width < 32 || r.height < 32) smallTargets++;
  }
  return { innerWidth, scrollWidth, offenders, smallTargets };
})()`;

async function login(browser, device) {
  const context = await browser.newContext(device);
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded", timeout: 30000 });
  const btn = page.getByRole("button", { name: /Dev login/i });
  await btn.waitFor({ timeout: 15000 });
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 }),
    btn.click(),
  ]);
  const state = await context.storageState();
  await context.close();
  return state;
}

async function auditPage(page, route) {
  const consoleErrors = [];
  const listener = (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 300));
  };
  page.on("console", listener);
  try {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "load", timeout: 30000 });
  } catch (e) {
    consoleErrors.push(`goto failed: ${e.message.split("\n")[0]}`);
  }
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1000);
  const metrics = await page.evaluate(AUDIT_JS);
  page.off("console", listener);
  return { ...metrics, consoleErrors };
}

async function main() {
  const selectedDevices = DEVICES.filter(
    (d) => !deviceFilter || d.name.toLowerCase() === deviceFilter.toLowerCase()
  );
  const selectedRoutes = ROUTES.filter((r) => !routesFilter || routesFilter.includes(r));
  if (!selectedDevices.length) {
    console.error(`No device matched --device ${deviceFilter}`);
    process.exit(1);
  }

  const browser = await chromium.launch();
  const report = { baseUrl: BASE_URL, generatedAt: new Date().toISOString(), devices: {} };

  for (const device of selectedDevices) {
    const deviceDir = path.join(OUT_DIR, device.name.replace(/\s+/g, "-"));
    await mkdir(deviceDir, { recursive: true });

    const storageState = await login(browser, device);
    const context = await browser.newContext({ ...device, storageState });
    const page = await context.newPage();
    const deviceReport = { viewport: device.viewport, routes: {} };

    // Discover one detail-page link per list page type.
    const detailLinks = [];
    const detailPatterns = [/^\/goals\/./, /^\/projects\/./, /^\/areas\/./, /^\/notes\/./];
    const seenPatterns = new Set();
    if (!routesFilter) {
      for (const listRoute of ["/goals", "/projects", "/notes", "/areas", "/system"]) {
        try {
          await page.goto(`${BASE_URL}${listRoute}`, { waitUntil: "domcontentloaded", timeout: 20000 });
          await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
          const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
          for (const href of hrefs) {
            const pat = detailPatterns.find((p) => p.test(href));
            if (pat && !seenPatterns.has(pat.source)) {
              seenPatterns.add(pat.source);
              detailLinks.push(href);
            }
          }
        } catch {}
      }
    }
    const routes = [...selectedRoutes, ...detailLinks.filter((r) => !routesFilter || routesFilter.includes(r))];

    for (const route of routes) {
      const ctx = route === "/login"
        ? await browser.newContext(device) // logged-out context
        : context;
      const p = route === "/login" ? await ctx.newPage() : page;
      const result = await auditPage(p, route);
      const base = path.join(deviceDir, slug(route));
      await p.screenshot({ path: `${base}.png` });
      await p.screenshot({ path: `${base}-full.png`, fullPage: true });
      deviceReport.routes[route] = result;
      console.log(`${device.name} ${route}: scrollWidth=${result.scrollWidth}/${result.innerWidth} offenders=${result.offenders.length} smallTargets=${result.smallTargets} errors=${result.consoleErrors.length}`);
      if (route === "/login") await ctx.close();

      // On /tasks also open the mobile "more" nav panel and screenshot it.
      if (route === "/tasks") {
        try {
          const trigger = p.getByRole("button", { name: /更多|more/i }).last();
          await trigger.click({ timeout: 5000 });
          await p.waitForTimeout(800);
          await p.screenshot({ path: `${base}-morepanel.png` });
          await p.keyboard.press("Escape").catch(() => {});
          await p.waitForTimeout(300);
        } catch (e) {
          console.log(`  more-panel screenshot failed: ${e.message.split("\n")[0]}`);
        }
      }
    }

    await context.close();
    report.devices[device.name] = deviceReport;
  }

  await browser.close();

  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(path.join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));

  // Markdown summary
  const lines = ["# Mobile Layout Audit", "", `Base URL: ${BASE_URL}`, `Generated: ${report.generatedAt}`, ""];
  for (const [deviceName, dr] of Object.entries(report.devices)) {
    lines.push(`## ${deviceName} (${dr.viewport.width}x${dr.viewport.height})`, "");
    lines.push("| Route | scrollWidth/innerWidth | Overflow offenders | Small tap targets | Console errors |");
    lines.push("|---|---|---|---|---|");
    for (const [route, r] of Object.entries(dr.routes)) {
      lines.push(`| ${route} | ${r.scrollWidth}/${r.innerWidth} | ${r.offenders.length} | ${r.smallTargets} | ${r.consoleErrors.length} |`);
    }
    lines.push("");
    for (const [route, r] of Object.entries(dr.routes)) {
      if (!r.offenders.length && !r.consoleErrors.length && r.scrollWidth <= r.innerWidth + 1) continue;
      lines.push(`### ${route}`);
      if (r.scrollWidth > r.innerWidth + 1) lines.push(`- Horizontal overflow: scrollWidth ${r.scrollWidth} > innerWidth ${r.innerWidth}`);
      for (const o of r.offenders) lines.push(`- offender \`${o.selector}\` left=${o.left} right=${o.right} width=${o.width}`);
      for (const e of r.consoleErrors.slice(0, 10)) lines.push(`- console error: ${e}`);
      lines.push("");
    }
  }
  await writeFile(path.join(OUT_DIR, "report.md"), lines.join("\n"));
  console.log(`\nWrote ${OUT_DIR}/report.json and report.md`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
