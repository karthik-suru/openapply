// Locate and launch a real Chrome/Edge browser with playwright-core.
// We use the system browser (no 300 MB Playwright download) so the app stays
// lightweight and free to self-host.
import fs from "node:fs";
import { chromium } from "playwright-core";

export function browserCandidates() {
  return [
    process.env.OPENAPPLY_CHROME_PATH,
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ].filter(Boolean);
}

export function findBrowser() {
  return browserCandidates().find((p) => {
    try {
      return fs.existsSync(p);
    } catch {
      return false;
    }
  });
}

// headless=false opens a visible window (useful on a desktop to watch or to
// finish a CAPTCHA manually). Never used to hide automation from a site.
export async function launchBrowser({ headless = true } = {}) {
  const executablePath = findBrowser();
  if (!executablePath) {
    throw new Error("No Chrome or Edge browser was found. Install Chrome, or set OPENAPPLY_CHROME_PATH to its executable.");
  }
  const args = ["--no-first-run", "--no-default-browser-check"];
  // Containers (Docker, root user) need the Chromium sandbox disabled.
  // Set OPENAPPLY_CHROME_NO_SANDBOX=1 in the container environment only.
  if (process.env.OPENAPPLY_CHROME_NO_SANDBOX === "1") {
    args.push("--no-sandbox", "--disable-dev-shm-usage");
  }
  return chromium.launch({ executablePath, headless, args });
}
