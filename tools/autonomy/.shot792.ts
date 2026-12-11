import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { CHROMIUM_ARGS } from '../release/boot-check.ts';
import { waitForFrames } from '../release/frames.ts';
import { serveDir } from '../visual/serve.ts';
const [dist, out, frames, query] = process.argv.slice(2);
const served = await serveDir(resolve(dist!));
const browser = await chromium.launch({ args: CHROMIUM_ARGS });
try {
	const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
	page.on('pageerror', (e) => console.error(e.message));
	await page.goto(`${served.url}?${query}`);
	const bad = await waitForFrames(page, Number(frames), 400_000);
	if (bad) throw new Error(bad);
	await page.locator('#scene').screenshot({ path: out! });
} finally {
	await browser.close();
	await served.close();
}
