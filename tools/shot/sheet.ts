// `npm run sheet -- <model>` (#3246): the check sheet. One picture of a model from eight
// places, front, back, both sides, front and back three-quarter, straight above and
// straight below, all at one scale with a line a metre, and, for a model "Model preview"
// knows, every pose under them.
//
//   npm run sheet -- shocktrooper            a word in src/render/city/modelPreviews.ts
//   npm run sheet -- invid-scout             any model id in public/assets/manifest.json
//   npm run sheet -- path/to/any.glb         any GLB in the repo, committed or not
//   npm run sheet -- --list
//
// Needs no build: a Vite server of its own on a free port (never 5173/4173) serves
// src/render/sheet/page.ts, which draws in the game's cel bands with no perspective, so
// a sheet can be measured. Writes test-results/sheet/<model>.png.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { createServer } from 'vite';
import type { SheetModel, SheetView } from '../../src/render/sheet/sheet.ts';
import { PREVIEWS } from '../../src/render/city/modelPreviews.ts';
import { launchChromium } from '../release/chromium.ts';
import { layout, modelUrl, SIDES, type Manifest } from './sheetLayout.ts';
import { mediaPath, uploadShot } from './upload.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const manifest = JSON.parse(
	readFileSync(join(ROOT, 'public/assets/manifest.json'), 'utf8')
) as Manifest;
const args = process.argv.slice(2);
const named = args.find((a) => !a.startsWith('--'));
if (args.includes('--list') || !named) {
	console.log('usage: npm run sheet -- <model> [--upload]\n\nwith every pose:');
	for (const p of PREVIEWS) console.log(`  ${p.word.padEnd(24)} ${p.label}`);
	console.log(`as they stand:\n  ${[...new Set(manifest.map((m) => m.id))].join(', ')}`);
	process.exit(args.includes('--list') ? 0 : 2);
}
const path = resolve(named);
const url = modelUrl(
	named,
	PREVIEWS.map((p) => p.word),
	manifest,
	existsSync(path) && named.endsWith('.glb') ? relative(ROOT, path).replaceAll('\\', '/') : null
);
if (!url) {
	console.error(`no model "${named}": npm run sheet -- --list names them`);
	process.exit(2);
}

const started = Date.now();
const server = await createServer({
	configFile: false,
	root: ROOT,
	cacheDir: join(ROOT, 'node_modules/.vite-sheet'),
	logLevel: 'warn',
	server: { port: 0, host: '127.0.0.1', open: false, hmr: false, watch: null }
});
const browser = await launchChromium();
try {
	await server.listen();
	const address = server.httpServer!.address();
	const port = typeof address === 'object' && address ? address.port : 0;
	const page = await browser.newPage({ viewport: { width: 640, height: 640 } });
	page.on('pageerror', (e) => console.error(`page: ${e.message}`));
	page.on('console', (m) => {
		if (m.type() === 'error') console.error(`page: ${m.text()}`);
	});
	await page.goto(`http://127.0.0.1:${port}/src/render/sheet/sheet.html`);
	await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 60_000 });
	const model = (await page.evaluate(`window.sheet.open(${JSON.stringify(url)})`)) as SheetModel;
	const draw = async (view: SheetView) => {
		const data = (await page.evaluate(`window.sheet.draw(${JSON.stringify(view)})`)) as string;
		return Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
	};
	const plan = layout(named.endsWith('.glb') ? basename(named, '.glb') : named, model);
	const tiles: OverlayOptions[] = [];
	for (const { view, left, top } of plan.cells)
		tiles.push({
			input: await sharp(await draw(view))
				.resize(plan.cell, plan.cell)
				.png()
				.toBuffer(),
			left,
			top
		});
	const out = join(ROOT, 'test-results/sheet');
	mkdirSync(out, { recursive: true });
	const file = join(out, `${plan.name}.png`);
	await sharp({
		create: { width: plan.width, height: plan.height, channels: 3, background: '#1c1f24' }
	})
		.composite([...tiles, { input: Buffer.from(plan.words), left: 0, top: 0 }])
		.png({ palette: true, quality: 90 })
		.toFile(file);
	console.log(
		`${plan.title}\n${SIDES.length} sides, ${model.poses.length} poses in ${((Date.now() - started) / 1000).toFixed(0)} s\nwrote ${relative(ROOT, file)}`
	);
	if (args.includes('--upload')) {
		const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
		console.log(uploadShot(file, mediaPath(`sheet-${plan.name}-${stamp}.png`)));
	}
} finally {
	await browser.close();
	await server.close();
}
