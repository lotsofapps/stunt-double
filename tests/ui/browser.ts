import { existsSync } from "node:fs";
import type { Browser } from "playwright";

// Prefer a locally installed Chrome, then fall back to the Chromium that
// Playwright installs in CI. Set CHROME_PATH to force a specific browser.
function chromePaths(): string[] {
  const paths: string[] = [];
  const override = process.env["CHROME_PATH"];
  if (override !== undefined && override !== "") paths.push(override);
  paths.push(
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  );
  return paths;
}

// Load Playwright lazily: callers run ensureBuilt() first, which installs the
// workspace dependencies in a fresh tree before this import runs.
export async function launchBrowser(): Promise<Browser> {
  const { chromium } = await import("playwright");
  const failures: string[] = [];
  for (const executablePath of chromePaths()) {
    if (!existsSync(executablePath)) continue;
    try {
      return await chromium.launch({ executablePath, headless: true });
    } catch (error) {
      failures.push(`${executablePath}: ${String(error)}`);
    }
  }
  try {
    return await chromium.launch({ headless: true });
  } catch (error) {
    failures.push(`Playwright Chromium: ${String(error)}`);
  }
  throw new Error(
    `Could not launch a Chromium browser for UI tests.\n${failures.join("\n")}`,
  );
}
