// Screenshot the real game under two to five URL variants from the same spawn
// pose and compose them into one labelled A|B|… image for a decision card.
// card-image.ts does the same for comparison-page cells.
//
//   npx tsx tools/autonomy/game-card.ts <out.png> <query>=<caption> <query>=<caption> […]
//   e.g. game-card.ts sky.png "stars=a=Dense points" "stars=b=Nebula band"
// The caption is everything after the last '='. Needs `npm run preview` on :4173.
// Shots skip the launch intro (`intro=0`) unless the query sets `intro=` itself.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { CHROMIUM_ARGS } from '../release/boot-check.ts';
import { cardQuery } from './card-query.ts';

const [out, ...variants] = process.argv.slice(2);
if (!out || variants.length < 2 || variants.length > 5) {
	console.error('usage: game-card.ts <out.png> <query>=<caption> <query>=<caption> [… up to E]');
	process.exit(2);
}
const FRAMES = Number(process.env['CARD_FRAMES'] ?? 40);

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
		const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
		page.on('pageerror', (e) => console.error(`${query}: ${e.message}`));
		await page.goto(`http://localhost:4173/?${cardQuery(query)}`);
		await page.waitForFunction(
			(min) => {
				const g = globalThis as { __robotechReady?: boolean; __robotechFrames?: number };
				return g.__robotechReady === true && (g.__robotechFrames ?? 0) >= min;
			},
			FRAMES,
			{ timeout: 180_000 }
		);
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
		shots.push(await page.locator('#scene').screenshot());
		await page.close();
	}
} finally {
	await browser.close();
}

// Composed with sharp rather than a second page: a page that wide is past what
// headless Chromium will screenshot under SwiftShader.
const W = 960,
	H = 540,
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
