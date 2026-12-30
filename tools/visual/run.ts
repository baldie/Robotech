// The visual regression check (#107): screenshot the built game at fixed
// frames and compare against baselines.
//
//   npm run visual                 compare dist/ against this platform's baselines
//   npm run visual:update          rewrite this platform's baselines from dist/
//   npm run visual:accept [run]    take CI's Linux renders as the committed baselines
//   … -- --only spawn,boost        a subset
//   … -- --shard 2/3               one of CI's parallel runners' share (shard.ts)
//   … -- --phone                   add the phone-* shots (#1430; or PHONE_CHECKS=1).
//                                  Off by default; a phone shot with no baseline
//                                  is rendered and checked, not compared
//
// Needs `npm run build` first. Serves dist/ on an OS-assigned port, never the
// pinned 5173/4173. On a failure it writes expected | actual | diff to
// test-results/visual/<shot>.png, ready to attach to a PR or a decision card.
//
// Baselines live per platform in tools/visual/baselines/<platform>/, and only
// linux/ is committed: that is what CI checks. Measured on 2026-12-06, the
// SwiftShader 3D render is byte-identical between Windows and Linux CI, but the
// HUD's system fonts are not (Bahnschrift on Windows, a DejaVu fallback on the
// runner), so a Windows render can never match a Linux baseline. Off Linux,
// `visual:update` before a change and `visual` after it give the same check
// locally against a gitignored baseline.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { launchChromium } from '../release/chromium.ts';
import { unexpectedErrors } from '../release/console.ts';
import { phoneChecksOn } from '../release/devices.ts';
import { capture } from './capture.ts';
import { compareImages, type CompareOptions, type Image } from './compare.ts';
import { retriedReport, takeShot } from './retake.ts';
import { parseShard, shardOf, type Shard } from './shard.ts';
import { serveDir } from './serve.ts';
import { shotSet } from './shots.ts';

export const BASELINES = `tools/visual/baselines/${process.platform}`;
export const RESULTS = 'test-results/visual';

/**
 * Measured noise is zero: the same build renders byte-identical shots run to
 * run, and across Windows and Linux for the 3D. The margin is for a Chromium
 * or SwiftShader update nudging shading. Measured damage on the spawn shot:
 * hiding the fighter's main body + wings mesh, worst block 104/255; the Armor
 * material turned black, 13.7; the instruments panel hidden, 81. A part small
 * enough to score 5.1 (the 13th-widest mesh) is caught at 4 and missed at 6.
 */
export const TOLERANCE: CompareOptions = { block: 16, blockThreshold: 4, maxBlocks: 0 };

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
	// A tile 360 tall for a desktop shot, 720 for a phone's upright one (#1430), at its own aspect.
	const meta = await sharp(actual).metadata();
	const aspect = (meta.width ?? 16) / (meta.height ?? 9);
	const H = aspect < 1 ? 720 : 360;
	const W = Math.max(320, Math.round(H * aspect)),
		BAR = 40,
		GAP = 8;
	const label = (text: string) =>
		Buffer.from(
			`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${BAR}"><text x="4" y="28" font-family="sans-serif" font-size="${W < 480 ? 16 : 22}" fill="#eee">${text}</text></svg>`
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
	shard?: Shard | undefined;
	/** Add the phone-* shots (#1430). Default: PHONE_CHECKS=1. */
	phone?: boolean | undefined;
	dist?: string;
}

export async function runVisual(opts: Options): Promise<boolean> {
	const dist = opts.dist ?? 'dist';
	if (!existsSync(join(dist, 'index.html'))) {
		console.error(`No build in ${dist}/. Run \`npm run build\` first.`);
		return false;
	}
	const phone = opts.phone ?? phoneChecksOn();
	// The phone shots split on their own, so the desktop split is main's either way.
	const desktop = shotSet(false);
	const phones = shotSet(true).filter((s) => s.device === 'phone');
	const mine = opts.shard
		? [
				...shardOf(desktop, opts.shard.index, opts.shard.count),
				...(phone ? shardOf(phones, opts.shard.index, opts.shard.count) : [])
			]
		: shotSet(phone);
	const shots = mine.filter((s) => !opts.only || opts.only.includes(s.name));
	if (opts.shard) {
		console.log(
			`shard ${opts.shard.index}/${opts.shard.count}: ${shots.map((s) => s.name).join(', ')}`
		);
	}
	mkdirSync(BASELINES, { recursive: true });
	mkdirSync(RESULTS, { recursive: true });
	const served = await serveDir(dist);
	const browser = await launchChromium();
	let ok = true;
	const retried: { name: string; loads: string[] }[] = [];
	try {
		for (const shot of shots) {
			const started = Date.now();
			const baseline = join(BASELINES, `${shot.name}.png`);
			const compare = async (png: Buffer) =>
				compareImages(await decode(readFileSync(baseline)), await decode(png), TOLERANCE);
			// A slow load alone earns one fresh try (#3898, retake.ts); a missing
			// desktop baseline is a failure already, a phone's is only not compared.
			const { png, errors, layout, propsMs } = await takeShot(
				() => capture(browser, served.url, shot),
				async (taken) => {
					if (opts.update) return true;
					if (!existsSync(baseline)) return shot.device === 'phone';
					return (await compare(taken.png)).pass;
				},
				(loads) => {
					retried.push({ name: shot.name, loads });
					console.log(`retry ${shot.name}: ${loads.join(', ')} not settled in time, one fresh try`);
				}
			);
			// A city shot names its props' wait against the budget (#1692).
			const seconds =
				`${((Date.now() - started) / 1000).toFixed(0)}s` +
				(propsMs !== undefined ? `, props ${(propsMs / 1000).toFixed(1)} s` : '');
			const unexpected = unexpectedErrors(errors);
			if (unexpected.length > 0) {
				ok = false;
				console.log(
					`FAIL ${shot.name}: ${unexpected.length} console error(s)\n  ${unexpected.join('\n  ')}`
				);
			}
			if (layout.length > 0) {
				ok = false;
				console.log(`FAIL ${shot.name}: touch controls\n  ${layout.join('\n  ')}`);
			}
			if (opts.update) {
				writeFileSync(baseline, png);
				console.log(`wrote ${baseline} (${seconds})`);
				continue;
			}
			writeFileSync(join(RESULTS, `${shot.name}.actual.png`), png);
			if (!existsSync(baseline) && shot.device === 'phone') {
				// Phone baselines are not committed yet (#1430): compare only what exists.
				console.log(`skip ${shot.name}: no baseline, rendered only (${seconds})`);
				continue;
			}
			if (!existsSync(baseline)) {
				ok = false;
				console.log(
					`FAIL ${shot.name}: no baseline at ${baseline}` +
						(process.platform === 'linux'
							? ' (npm run visual:accept, or visual:update)'
							: ' (committed baselines are Linux-only: run `npm run visual:update` on a build without your change first)')
				);
				continue;
			}
			const result = await compare(png);
			const line = `${shot.name}: worst block ${result.worstBlock}/255 (limit ${TOLERANCE.blockThreshold}), ${result.failedBlocks} block(s) over (${seconds})`;
			if (result.pass) {
				console.log(`ok   ${line}`);
				continue;
			}
			ok = false;
			const out = join(RESULTS, `${shot.name}.png`);
			writeFileSync(
				out,
				await triptych(shot.name, readFileSync(baseline), png, await encode(result.diff))
			);
			console.log(
				`FAIL ${line}${result.sizeMismatch ? ' — size differs' : ''}\n  ${shot.about}\n  diff: ${out}`
			);
		}
	} finally {
		// A warning on the job too, so a scene that is always slow shows on a green run.
		const report = retriedReport(retried);
		if (report) console.log(process.env.GITHUB_ACTIONS ? `::warning::visual ${report}` : report);
		await browser.close();
		await served.close();
	}
	return ok;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const args = process.argv.slice(2);
	const onlyAt = args.indexOf('--only');
	const shardAt = args.indexOf('--shard');
	const ok = await runVisual({
		update: args.includes('--update'),
		only: onlyAt >= 0 ? args[onlyAt + 1]?.split(',') : undefined,
		shard: shardAt >= 0 ? parseShard(args[shardAt + 1] ?? '') : undefined,
		phone: args.includes('--phone') || undefined
	});
	process.exit(ok ? 0 : 1);
}
