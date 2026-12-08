// 逐帧导出：node render.mjs [--fps 24] [--from 0] [--to 72]
// 需要本地静态服务（python -m http.server 8777）已在本目录启动。
import { mkdirSync, rmSync } from "node:fs";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : dflt;
};

const FPS = arg("fps", 24);
const FROM = arg("from", 0);
const TO = arg("to", 72);
const OUT = process.env.SKYKIT_OUT ?? "frames";
const PORT = arg("port", 8777);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  channel: process.env.SKYKIT_BROWSER ?? "msedge",
  headless: false,
  args: [
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--disable-features=CalculateNativeWinOcclusion",
    "--force-device-scale-factor=1",
    "--window-size=1920,1080",
  ],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on("pageerror", (e) => console.error("pageerror:", e.message));
await page.goto(`http://127.0.0.1:${PORT}/index.html?capture=1`);
await page.bringToFront();
await page.waitForFunction(() => window.__film !== undefined);
await page.evaluate(() => window.__film.ready);

const total = Math.round((TO - FROM) * FPS);
const t0 = Date.now();
for (let i = 0; i < total; i++) {
  const t = FROM + i / FPS;
  await page.evaluate((time) => window.__film.seek(time), t);
  await page.screenshot({
    path: `${OUT}/${String(i + 1).padStart(5, "0")}.png`,
    clip: { x: 0, y: 0, width: 1920, height: 1080 },
  });
  if (i % 48 === 0) {
    const el = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`frame ${i + 1}/${total}  t=${t.toFixed(2)}s  elapsed=${el}s`);
  }
}
console.log(`done ${total} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
await browser.close();
