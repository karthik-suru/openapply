#!/usr/bin/env node
// Visual + console QA: boots the built app on a throwaway offline database,
// drives it in real Chrome via playwright-core, captures screenshots of every
// page into screenshots/, and fails if any page throws console/page errors.
//
// Usage: npm run build && npm run screenshots
// Set CHROME_PATH to override browser auto-detection.

import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "screenshots");
fs.mkdirSync(OUT, { recursive: true });

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p));
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

const executablePath = findBrowser();
if (!executablePath) {
  console.error("No Chrome/Edge binary found. Set CHROME_PATH to a Chromium-based browser.");
  process.exit(1);
}
if (!fs.existsSync(path.join(ROOT, "dist", "index.html"))) {
  console.error("dist/ not built — run `npm run build` first.");
  process.exit(1);
}

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const dbPath = path.join(os.tmpdir(), `openapply-shots-${Date.now()}.db`);
const server = spawn(process.execPath, ["server/index.js"], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(port), OPENAPPLY_DB: dbPath, OPENAPPLY_OFFLINE: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});

const issues = [];
let shots = 0;

async function cleanup() {
  if (server.exitCode === null) {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 2500);
      server.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      try {
        server.kill();
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  }
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.rmSync(dbPath + suffix, { force: true });
    } catch {
      /* ignore */
    }
  }
}

try {
  // Wait for server
  let up = false;
  for (let i = 0; i < 120 && !up; i++) {
    try {
      up = (await fetch(`${base}/api/health`)).ok;
    } catch {
      /* retry */
    }
    if (!up) await new Promise((r) => setTimeout(r, 120));
  }
  if (!up) throw new Error("server did not start");

  const browser = await chromium.launch({ executablePath, headless: true, args: ["--hide-scrollbars", "--force-device-scale-factor=1"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (/fonts\.(googleapis|gstatic)\.com|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED/.test(text)) return;
      issues.push(`console error on ${page.url()}: ${text}`);
    }
  });
  page.on("pageerror", (err) => issues.push(`page error on ${page.url()}: ${err.message}`));
  page.on("requestfailed", (req) => {
    const u = req.url();
    if (/fonts\.(googleapis|gstatic)\.com/.test(u)) return;
    if (req.failure()?.errorText === "net::ERR_ABORTED") return; // navigations cancelling old requests
    issues.push(`request failed on ${page.url()}: ${u} — ${req.failure()?.errorText}`);
  });

  async function shot(name, { fullPage = false } = {}) {
    await page.waitForTimeout(450);
    const file = path.join(OUT, `${name}.png`);
    await page.screenshot({ path: file, fullPage });
    shots += 1;
    const kb = Math.round(fs.statSync(file).size / 1024);
    console.log(`  📸 ${name}.png (${kb} KB)`);
  }

  async function gotoApp(route, waitFor = ".page") {
    await page.goto(`${base}${route}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(waitFor, { timeout: 20000 });
    await page.waitForFunction(() => !document.querySelector(".page-loader"), null, { timeout: 20000 });
    await page.waitForTimeout(350);
  }

  // ---------- public pages ----------
  await page.goto(base, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForSelector(".lp-hero", { timeout: 20000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, "landing.png") });
  shots += 1;
  console.log("  📸 landing.png");
  await page.screenshot({ path: path.join(OUT, "landing-full.png"), fullPage: true });
  shots += 1;
  console.log("  📸 landing-full.png");

  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".auth-card", { timeout: 15000 });
  await shot("login");

  await page.goto(`${base}/signup`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".auth-card", { timeout: 15000 });
  await shot("signup");

  // ---------- sign in via the demo button ----------
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /try the live demo account/i }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
  await page.waitForSelector(".page", { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector(".page-loader"), null, { timeout: 25000 });
  await page.waitForTimeout(700);
  await shot("dashboard");

  // ---------- jobs ----------
  await gotoApp("/app/jobs", ".job-card");
  await shot("jobs");

  // first job card link
  const firstJobHref = await page.locator(".job-card__body").first().getAttribute("href");
  if (!firstJobHref) throw new Error("no job card link found");
  await gotoApp(firstJobHref, ".job-hero");
  await shot("job-detail");

  // ---------- kit creation on job detail (if a "Prepare" button exists) ----------
  const prepBtn = page.getByRole("button", { name: /prepare (my )?application kit|open (an? )?fresh kit|tailor.*kit|prepare kit|build.*kit/i }).first();
  if (await prepBtn.count()) {
    await prepBtn.click().catch(() => {});
    await page.waitForTimeout(2500);
    await shot("job-detail-kit");
    await page.keyboard.press("Escape");
  }

  // ---------- resumes ----------
  await gotoApp("/app/resumes", ".page");
  await shot("resumes");

  const resumeHref = await page.locator('a[href^="/app/resumes/"]').first().getAttribute("href").catch(() => null);
  if (resumeHref) {
    await gotoApp(resumeHref, ".editor-grid");
    await page.waitForTimeout(600);
    await shot("resume-editor");
    // Side tabs
    const tabs = page.locator(".editor-side__tabs button");
    const tabCount = await tabs.count();
    for (let i = 0; i < Math.min(tabCount, 3); i++) {
      await tabs.nth(i).click().catch(() => {});
      await page.waitForTimeout(400);
      await shot(`resume-editor-tab-${i + 1}`);
    }
  }

  // ---------- cover letters ----------
  await gotoApp("/app/cover-letters", ".page");
  await page.waitForTimeout(500);
  await shot("cover-letters");

  // ---------- applications ----------
  await gotoApp("/app/applications", ".page");
  await page.waitForTimeout(500);
  await shot("applications");

  // ---------- interview ----------
  await gotoApp("/app/interview", ".page");
  await page.waitForTimeout(500);
  await shot("interview");

  // ---------- tools ----------
  await gotoApp("/app/tools", ".page");
  await page.waitForTimeout(500);
  await shot("tools");

  // ---------- settings ----------
  await gotoApp("/app/settings", ".page");
  await page.waitForTimeout(500);
  await shot("settings");

  // ---------- mobile ----------
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, storageState: await context.storageState() });
  const mpage = await mobile.newPage();
  mpage.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (/fonts\.(googleapis|gstatic)\.com|ERR_NAME_NOT_RESOLVED/.test(text)) return;
      issues.push(`mobile console error on ${mpage.url()}: ${text}`);
    }
  });
  mpage.on("pageerror", (err) => issues.push(`mobile page error on ${mpage.url()}: ${err.message}`));

  async function mshot(name) {
    await mpage.waitForTimeout(500);
    await mpage.screenshot({ path: path.join(OUT, `${name}.png`) });
    shots += 1;
    console.log(`  📸 ${name}.png (mobile)`);
  }

  await mpage.goto(base, { waitUntil: "domcontentloaded" });
  await mpage.waitForSelector(".lp-hero", { timeout: 20000 });
  await mshot("mobile-landing");

  await mpage.goto(`${base}/app`, { waitUntil: "domcontentloaded" });
  await mpage.waitForSelector(".page", { timeout: 20000 });
  await mpage.waitForFunction(() => !document.querySelector(".page-loader"), null, { timeout: 25000 });
  await mshot("mobile-dashboard");

  await mpage.locator(".mobile-bar button").first().click();
  await mpage.waitForTimeout(450);
  await mshot("mobile-sidebar");

  // horizontal overflow checks
  for (const [label, pg] of [["desktop", page], ["mobile", mpage]]) {
    const overflow = await pg.evaluate(() => {
      const doc = document.documentElement;
      return { scrollW: doc.scrollWidth, clientW: doc.clientWidth };
    });
    if (overflow.scrollW > overflow.clientW + 2) {
      issues.push(`${label} horizontal overflow: scrollWidth ${overflow.scrollW} > clientWidth ${overflow.clientW} at ${pg.url()}`);
    }
  }

  await browser.close();

  console.log(`\n  Captured ${shots} screenshots in screenshots/`);
  if (issues.length) {
    console.error(`\n  ${issues.length} issue(s) found:`);
    for (const i of issues) console.error(`   ✗ ${i}`);
    process.exitCode = 1;
  } else {
    console.log("  No console errors, page errors or failed requests. ✓\n");
  }
} catch (err) {
  console.error(`\n  ✗ screenshots failed: ${err?.stack || err}\n`);
  process.exitCode = 1;
} finally {
  await cleanup();
}
process.exit(process.exitCode || 0);
