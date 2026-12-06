// The visual regression check (#107): screenshot the built game at fixed
// frames and compare against committed baselines.
//
//   npm run visual                 compare dist/ against the baselines
//   npm run visual:update          rewrite the baselines from dist/
//   … -- --only spawn,boost        a subset
//
// Needs `npm run build` first. Serves dist/ on an OS-assigned port, never the
// pinned 5173/4173. On a failure it writes expected | actual | diff to
// test-results/visual/<shot>.png, ready to attach to a PR or a decision card.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { CHROMIUM_ARGS } from '../release/boot-check.ts';
import { unexpectedErrors } from '../release/console.ts';
import { capture } from './capture.ts';
import { compareImages, type CompareOptions, type Image } from './compare.ts';
import { serveDir } from './serve.ts';
import { SHOTS } from './shots.ts';

export const BASELINES = 'tools/visual/baselines';
export const RESULTS = 'test-results/visual';

/**
 * Tuned against measured noise (see tools/visual/README in the PR, #107):
 * 16 px blocks, a block fails past a mean difference of 6/255, and no block
 * may fail.
 */
export const TOLERANCE: CompareOptions = { block: 16, blockThreshold: 6, maxBlocks: 0 };

async function decode(png: Buffer): Promise<Image> {
	const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	return { width: info.width, height: info.height, data: new Uint8Array(data) };
}

async function encode(image: Image): Promise<Buffer> {
	return sharp(Buffer.from(image.data), {
		raw: { width: image.width, height: image.height, channels: 4 }
	})
		.png()
		.toBuffer();
}

/** expected | actual | diff, side by side, with a caption bar. */
async function triptych(
	name: string,
	expected: Buffer,
	actual: Buffer,
	diff: Buffer
): Promise<Buffer> {
	const W = 640,
		H = 360,
		BAR = 40,
		GAP = 8;
	const label = (text: string) =>
		Buffer.from(
			`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${BAR}"><text x="4" y="28" font-family="sans-serif" font-size="22" fill="#eee">${text}</text></svg>`
		);
	const tiles = await Promise.all(
		[expected, actual, diff].map(async (png, i) => [
			{
				input: label(`${name}: ${['expected', 'actual', 'diff'][i]}`),
				left: GAP + i * (W + GAP),
				top: 0
			},
			{ input: await sharp(png).resize(W, H).png().toBuffer(), left: GAP + i * (W + GAP), top: BAR }
		])
	);
	return sharp({
		create: { width: GAP + 3 * (W + GAP), height: BAR + H + GAP, channels: 3, background: '#111' }
	})
		.composite(tiles.flat())
		.png()
		.toBuffer();
}

export interface Options {
	update: boolean;
	only?: string[] | undefined;
	dist?: string;
}

export async function runVisual(opts: Options): Promise<boolean> {
	const dist = opts.dist ?? 'dist';
	if (!existsSync(join(dist, 'index.html'))) {
		console.error(`No build in ${dist}/. Run \`npm run build\` first.`);
		return false;
	}
	const shots = SHOTS.filter((s) => !opts.only || opts.only.includes(s.name));
	mkdirSync(BASELINES, { recursive: true });
	mkdirSync(RESULTS, { recursive: true });
	const served = await serveDir(dist);
	const browser = await chromium.launch({ args: CHROMIUM_ARGS });
	let ok = true;
	try {
		for (const shot of shots) {
			const started = Date.now();
			const { png, errors } = await capture(browser, served.url, shot);
			const seconds = ((Date.now() - started) / 1000).toFixed(0);
			const baseline = join(BASELINES, `${shot.name}.png`);
			const unexpected = unexpectedErrors(errors);
			if (unexpected.length > 0) {
				ok = false;
				console.log(
					`FAIL ${shot.name}: ${unexpected.length} console error(s)\n  ${unexpected.join('\n  ')}`
				);
			}
			if (opts.update) {
				writeFileSync(baseline, png);
				console.log(`wrote ${baseline} (${seconds}s)`);
				continue;
			}
			writeFileSync(join(RESULTS, `${shot.name}.actual.png`), png);
			if (!existsSync(baseline)) {
				ok = false;
				console.log(`FAIL ${shot.name}: no baseline at ${baseline} (npm run visual:update)`);
				continue;
			}
			const expected = readFileSync(baseline);
			const result = compareImages(await decode(expected), await decode(png), TOLERANCE);
			const line = `${shot.name}: worst block ${result.worstBlock}/255 (limit ${TOLERANCE.blockThreshold}), ${result.failedBlocks} block(s) over (${seconds}s)`;
			if (result.pass) {
				console.log(`ok   ${line}`);
				continue;
			}
			ok = false;
			const out = join(RESULTS, `${shot.name}.png`);
			writeFileSync(out, await triptych(shot.name, expected, png, await encode(result.diff)));
			console.log(
				`FAIL ${line}${result.sizeMismatch ? ' — size differs' : ''}\n  ${shot.about}\n  diff: ${out}`
			);
		}
	} finally {
		await browser.close();
		await served.close();
	}
	return ok;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const args = process.argv.slice(2);
	const onlyAt = args.indexOf('--only');
	const ok = await runVisual({
		update: args.includes('--update'),
		only: onlyAt >= 0 ? args[onlyAt + 1]?.split(',') : undefined
	});
	process.exit(ok ? 0 : 1);
}
