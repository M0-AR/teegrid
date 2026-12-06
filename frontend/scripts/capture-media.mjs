import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
const outDir = resolve(process.env.OUT_DIR ?? "../preview/assets");
const shotsDir = join(outDir, "screenshots");
const videoDir = join(outDir, "video");
mkdirSync(shotsDir, { recursive: true });
mkdirSync(videoDir, { recursive: true });

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

async function login(page) {
  await page.goto(`${baseURL}/login`);
  await page.getByRole("button", { name: "Enter the club" }).click();
  await page.waitForURL("**/app");
  await page.waitForTimeout(1400);
}

async function shot(page, name, options = {}) {
  await page.waitForTimeout(options.wait ?? 550);
  await page.screenshot({
    path: join(shotsDir, `${name}.png`),
    fullPage: options.fullPage ?? false,
    animations: "disabled",
  });
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 960 },
  deviceScaleFactor: 1,
  recordVideo: { dir: videoDir, size: { width: 1440, height: 960 } },
});
const page = await context.newPage();
page.setDefaultTimeout(12000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

await page.goto(baseURL);
await page.waitForTimeout(1200);
await shot(page, "landing", { fullPage: true });

await login(page);
await shot(page, "dashboard", { fullPage: true });
await page.mouse.wheel(0, 520);
await sleep(900);
await page.mouse.wheel(0, -520);
await page.mouse.move(720, 300);
await sleep(700);

await page.getByRole("link", { name: "Tee sheet", exact: true }).click();
await page.waitForTimeout(1500);
await shot(page, "tee-sheet", { fullPage: true });
await page.getByRole("tab", { name: /Championship Course/ }).click();
await sleep(600);
await page.getByRole("button", { name: /^Booked \d+$/ }).click();
await sleep(500);
await shot(page, "tee-sheet-booked");
const booked = page.locator('[role="button"][aria-label$="· Booked"]').first();
if (await booked.count()) {
  await booked.click();
  await sleep(800);
  await shot(page, "tee-sheet-booking");
  await page.keyboard.press("Escape");
  await sleep(300);
}
await page.getByRole("button", { name: "All 144" }).click();
await sleep(500);

await page.getByRole("link", { name: "Point of sale", exact: true }).click();
await page.waitForTimeout(1300);
await shot(page, "pos", { fullPage: true });
const greenFee = page.getByText("Championship Green Fee", { exact: true }).first();
if (await greenFee.count()) {
  await greenFee.click();
  await sleep(350);
  await greenFee.click();
  await sleep(900);
  await shot(page, "pos-order");
}

await page.getByRole("link", { name: "Reports", exact: true }).click();
await page.waitForTimeout(1500);
await shot(page, "reports", { fullPage: true });
await page.mouse.wheel(0, 700);
await sleep(900);
await shot(page, "reports-ledger");
await page.mouse.wheel(0, -700);
await sleep(500);

await page.getByRole("link", { name: "Customers", exact: true }).click();
await page.waitForTimeout(1200);
await page.getByText("Members", { exact: true }).first().click().catch(() => {});
await sleep(700);
await shot(page, "customers", { fullPage: true });

await page.getByRole("link", { name: "Settings", exact: true }).click();
await page.waitForTimeout(1200);
await shot(page, "settings", { fullPage: true });
await page.getByText("Integrations", { exact: true }).first().click().catch(() => {});
await sleep(800);
await shot(page, "settings-integrations");

const video = page.video();
await context.close();
await browser.close();

const webm = await video.path();
const finalWebm = join(videoDir, "teegrid-demo.webm");
if (existsSync(webm)) {
  renameSync(webm, finalWebm);
  execFileSync("ffmpeg", [
    "-y", "-i", finalWebm,
    "-vf", "fps=12,scale=1080:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer",
    "-loop", "0", join(outDir, "teegrid-demo.gif"),
  ], { stdio: "ignore" });
  execFileSync("ffmpeg", [
    "-y", "-i", finalWebm,
    "-vf", "fps=30,scale=1280:-2:flags=lanczos",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-movflags", "+faststart",
    join(outDir, "teegrid-demo.mp4"),
  ], { stdio: "ignore" });
}

for (const file of readdirSync(videoDir)) {
  if (file.endsWith(".webm") && file !== "teegrid-demo.webm") rmSync(join(videoDir, file));
}

if (errors.length) {
  console.error("Page errors:", errors);
  process.exitCode = 1;
}
console.log(JSON.stringify({ shotsDir, videoDir, video: existsSync(finalWebm) }, null, 2));
