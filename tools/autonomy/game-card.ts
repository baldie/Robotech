// Screenshot the real game under two to five URL variants from the same spawn
// pose and compose them into one labelled A|B|… image for a decision card.
//
//   npx tsx tools/autonomy/game-card.ts <out.png> <query>=<caption> <query>=<caption> […]
//   e.g. game-card.ts light.png "light=a=Sun with sky fill" "light=b=Hard sun"
// The caption is everything after the last '='. Serves ./dist on a free port,
// so run `npm run build` first; parallel agents never collide on :4173.
// Shots skip the launch intro (`intro=0`) unless the query sets `intro=` itself.
// CARD_TURN, CARD_SCRIPT and CARD_PAGE (below) bring something into frame or the HUD into the shot.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import { CHROMIUM_ARGS } from '../release/boot-check.ts';
import { waitForFrames } from '../release/frames.ts';
import { serveDir } from '../visual/serve.ts';
import { cardQuery } from './card-query.ts';

const [out, ...variants] = process.argv.slice(2);
if (!out || variants.length < 2 || variants.length > 5) {
	console.error('usage: game-card.ts <out.png> <query>=<caption> <query>=<caption> [… up to E]');
	process.exit(2);
}
const FRAMES = Number(process.env['CARD_FRAMES'] ?? 40);
// CARD_VIEWPORT=<w>x<h> shoots at another size, and CARD_PHONE=1 as a phone:
// a touch screen with no hover, so the phone's HUD and thumb buttons show (#687).
const [VW, VH] = (process.env['CARD_VIEWPORT'] ?? '1280x720').split('x').map(Number) as [
	number,
	number
];
const PHONE = process.env['CARD_PHONE'] === '1';

const served = await serveDir(resolve(import.meta.dirname, '../../dist'));
const browser = await chromium.launch({ args: CHROMIUM_ARGS });
const shots: Buffer[] = [];
const captions: string[] = [];
// Closed whatever happens, so a failed variant never strands a Chromium.
try {
	for (const variant of variants) {
		const cut = variant.lastIndexOf('=');
		const query = variant.slice(0, cut),
			caption = variant.slice(cut + 1);
		captions.push(caption);
		const page = await browser.newPage({
			viewport: { width: VW, height: VH },
			...(PHONE ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {})
		});
		page.on('pageerror', (e) => console.error(`${query}: ${e.message}`));
		await page.goto(`${served.url}?${cardQuery(query)}`);
		const notReady = await waitForFrames(page, FRAMES, 180_000);
		if (notReady) throw new Error(`${query}: ${notReady}`);
		// Optional "Key:ms" turn before the shot, to bring something into frame.
		// Only roughly repeatable: under SwiftShader a frame takes ~250 ms and the
		// step accumulator drops time on slow frames, so the same hold can land
		// tens of degrees apart. Check the shots before using them.
		const turn = process.env['CARD_TURN'];
		if (turn) {
			const [key, ms] = turn.split(':');
			await page.locator('#scene').focus();
			// main.ts clears held keys on window focus, which lands a moment later.
			await page.waitForTimeout(500);
			await page.keyboard.down(key!);
			await page.waitForTimeout(Number(ms));
			await page.keyboard.up(key!);
			await page.waitForTimeout(300);
		}
		// CARD_SCRIPT=<module> runs its default export, `(page, query) => Promise`,
		// before the shot: to get out on foot and walk somewhere, say.
		const script = process.env['CARD_SCRIPT'];
		if (script) {
			const run = (await import(pathToFileURL(resolve(script)).href)) as {
				default: (page: Page, query: string) => Promise<void>;
			};
			await run.default(page, query);
		}
		// CARD_PAGE=1 shoots the page, so the HUD over the scene is in the shot.
		shots.push(
			process.env['CARD_PAGE'] === '1'
				? await page.screenshot()
				: await page.locator('#scene').screenshot()
		);
		await page.close();
	}
} finally {
	await browser.close();
	await served.close();
}

// Composed with sharp rather than a second page: a page that wide is past what
// headless Chromium will screenshot under SwiftShader.
const W = 960,
	H = Math.round((W * VH) / VW),
	BAR = 64,
	GAP = 16;
const escape = (t: string) =>
	t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const tiles = await Promise.all(
	shots.map(async (shot, i) => {
		const label = Buffer.from(
			`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${BAR}">
<rect x="0" y="10" width="56" height="46" rx="6" fill="#e94"/>
<text x="28" y="45" font-family="Segoe UI, system-ui, sans-serif" font-size="32" font-weight="700" text-anchor="middle" fill="#111">${'ABCDE'[i]}</text>
<text x="72" y="45" font-family="Segoe UI, system-ui, sans-serif" font-size="28" fill="#eee">${escape(captions[i]!)}</text></svg>`
		);
		const picture = await sharp(shot).resize(W, H).png().toBuffer();
		return [
			{ input: label, left: GAP + i * (W + GAP), top: GAP },
			{ input: picture, left: GAP + i * (W + GAP), top: GAP + BAR }
		];
	})
);
await sharp({
	create: {
		width: GAP + shots.length * (W + GAP),
		height: GAP * 2 + BAR + H,
		channels: 3,
		background: '#111'
	}
})
	.composite(tiles.flat())
	.png()
	.toFile(out);
console.log(`wrote ${out}`);
