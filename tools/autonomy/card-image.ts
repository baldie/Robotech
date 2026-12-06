// Capture two to five comparison-page cells and compose them into one labelled
// A|B|… image, the format decision cards use (spec §3, §11).
//
//   npx tsx tools/autonomy/card-image.ts <out.png> <row> <captionA> <captionB> [captionC …]
// Needs `npm run preview` serving http://localhost:4173.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const [out, row, ...captions] = process.argv.slice(2);
if (!out || !row || captions.length < 2 || captions.length > 5) {
	console.error(
		'usage: card-image.ts <out.png> <row title fragment> <captionA> <captionB> [… up to E]'
	);
	process.exit(2);
}

// Chromium no longer falls back to software WebGL by itself (spec §4).
const browser = await chromium.launch({
	args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader']
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:4173/compare.html');

async function shoot(caption: string): Promise<Buffer> {
	const cell = page
		.locator('section')
		.filter({ hasText: row! })
		.locator('.cell')
		.filter({ has: page.locator('.cell-title strong', { hasText: caption }) })
		.first();
	await cell.scrollIntoViewIfNeeded();
	// Loaded once the "not loaded yet" / "loading" status line has gone.
	await cell
		.locator('.status:not(.permanent):not(.bad)')
		.waitFor({ state: 'detached', timeout: 120_000 })
		.catch(() => undefined);
	await page.waitForTimeout(1500);
	return cell.locator('canvas').screenshot();
}

const shots: Buffer[] = [];
for (const caption of captions) shots.push(await shoot(caption));
if (errors.length) console.error(`page errors: ${errors.join(' | ')}`);

const img = (buf: Buffer): string => `data:image/png;base64,${buf.toString('base64')}`;
const compose = await browser.newPage({
	viewport: { width: 600 * captions.length, height: 660 }
});
await compose.setContent(`<!doctype html><body style="margin:0;background:#111;color:#eee;
font:600 34px system-ui;display:flex;gap:16px;padding:16px;box-sizing:border-box">
${captions
	.map((cap, i) => ['ABCDE'[i]!, cap, shots[i]!] as const)
	.map(
		([
			letter,
			cap,
			buf
		]) => `<figure style="margin:0;flex:1;display:flex;flex-direction:column;gap:10px">
<div><span style="background:#e94;color:#111;padding:2px 14px;border-radius:6px">${letter}</span>
<span style="font-weight:400;font-size:26px;margin-left:10px">${cap}</span></div>
<img src="${img(buf)}" style="width:100%;flex:1;object-fit:contain;background:#000;border-radius:8px"></figure>`
	)
	.join('')}</body>`);
writeFileSync(out, await compose.screenshot());
await browser.close();
console.log(`wrote ${out}`);
