// Scratch (Mach E19): picture check of arming the craft fade in one held page. Needs a build with `globalThis.__arm = game.armCraftFade` in main.ts; copy into tools/perf/.
// Do two builds draw the same city? (#795) An optimisation must be lossless,
// so each fix is checked here against the build before it, pixel for pixel,
// at the bench's poses (city.ts POSES), on the GPU, with the run held still.
//
//   npm run perf:same -- --before C:/Users/David/Robotech-perf-dist [--after dist] [--poses spare,street]
//
// For each pose it loads both builds, lets them settle, holds the run, and
// compares a screenshot of each. It also compares two loads of the before
// build, the noise floor (what moves or varies anyway: smoke, the tram, a beacon).
// A difference above that floor is a change to look at; diffs land in --out.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { type Browser } from 'playwright';
import sharp from 'sharp';
import { serveDir } from '../visual/serve.ts';
import { waitForFrames } from '../release/frames.ts';
import { launchBench, POSES, type Pose } from './city.ts';
import { noCard } from '../visual/noCard.ts';

interface Raw {
	data: Buffer;
	width: number;
	height: number;
	channels: number;
	png: Buffer;
}

interface Diff {
	/** Pixels whose largest channel difference is over 3 of 255. */
	pixels: number;
	max: number;
}

function diff(a: Raw, b: Raw): Diff {
	let pixels = 0,
		max = 0;
	for (let i = 0; i < a.data.length; i += a.channels) {
		const d = Math.max(
			Math.abs(a.data[i]! - b.data[i]!),
			Math.abs(a.data[i + 1]! - b.data[i + 1]!),
			Math.abs(a.data[i + 2]! - b.data[i + 2]!)
		);
		if (d > 3) pixels++;
		if (d > max) max = d;
	}
	return { pixels, max };
}

/** Where two shots differ: red over a dimmed copy of the first. */
function heat(a: Raw, b: Raw): Buffer {
	const out = Buffer.alloc(a.width * a.height * 3);
	for (let p = 0, i = 0; i < a.data.length; i += a.channels, p += 3) {
		const d = Math.max(
			Math.abs(a.data[i]! - b.data[i]!),
			Math.abs(a.data[i + 1]! - b.data[i + 1]!),
			Math.abs(a.data[i + 2]! - b.data[i + 2]!)
		);
		const g = (a.data[i]! + a.data[i + 1]! + a.data[i + 2]!) / 12;
		out[p] = d > 3 ? 255 : g;
		out[p + 1] = d > 3 ? 0 : g;
		out[p + 2] = d > 3 ? 0 : g;
	}
	return out;
}

async function shoot(browser: Browser, base: string, pose: Pose & { arm?: boolean }, settleS: number): Promise<Raw[]> {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 720 },
		deviceScaleFactor: 1
	});
	const page = await context.newPage();
	await page.addInitScript(`{ const P = WebGL2RenderingContext.prototype, r = P.shaderSource; P.shaderSource = function (s, t) { if (t.includes('#define BODYFADE') && t.includes('bodyFade <= bfT')) window.__door = (window.__door ?? 0) + 1; return r.call(this, s, t); }; }`);
	try {
		const query = [
			'biome=city',
			'cityseed=5',
			'intro=0',
			// The FPS readout differs by build and by load: not the picture.
			'fps=off', 'biomecard=off',
			`perf=${(pose.hold ?? true) ? 'hold' : 'on'}`,
			pose.query
		]
			.filter(Boolean)
			.join('&');
		await page.goto(`${base}?${noCard(query)}`, { waitUntil: 'load', timeout: 180_000 });
		const notReady = await waitForFrames(page, 30, 180_000);
		if (notReady) throw new Error(`${pose.name}: ${notReady}`);
		// The Earth and the outside battle load on their own (settle.ts): wait for them,
		// or one build's shot has the Earth and the other's not.
		await page
			.waitForFunction(
				() => (globalThis as Record<string, unknown>).__robotechBackdropSettled === true,
				null,
				{
					timeout: 60_000
				}
			)
			.catch(() => {});
		await page.waitForTimeout((pose.settleS ?? settleS) * 1000);
		await page.evaluate(() =>
			(globalThis as { __robotechPerf?: { hold(on: boolean): void } }).__robotechPerf!.hold(true)
		);
		await page.waitForTimeout(1500);
		const out: Raw[] = [];
		for (let i = 0; i < 2; i++) {
			const png = await page.screenshot();
			const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
			out.push({ data, width: info.width, height: info.height, channels: info.channels, png });
			await page.waitForTimeout(500);
 if (i === 0) { if (pose.arm) await page.evaluate('__arm()'); await page.waitForTimeout(12000); }
		}
		console.log(pose.name, 'arm', !!pose.arm, 'door programs', await page.evaluate('window.__door ?? 0'));
		return out;
	} finally {
		await context.close();
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const argv = process.argv.slice(2);
	const arg = (name: string) => {
		const i = argv.indexOf(`--${name}`);
		return i >= 0 ? argv[i + 1] : undefined;
	};
	const before = arg('before');
	if (!before) {
		console.error('usage: perf:same -- --before <dist> [--after dist] [--poses a,b] [--out dir]');
		process.exit(2);
	}
	const names = (arg('poses') ?? 'spare,street').split(',');
	const poses = names.map((n) => POSES.find((p) => p.name === n) ?? { name: n, query: `at=${n}` });
	const out = arg('out') ?? 'test-results/perf-same';
	mkdirSync(out, { recursive: true });
	const a = await serveDir(before);
	const b = await serveDir(arg('after') ?? 'dist');
	const browser = await launchBench();
	let changed = false;
	try {
		for (const pose of poses) {
			// The noise floor is two loads of the same build: what differs between loads anyway.
			const [a1, b1] = await shoot(browser, a.url, { ...pose, arm: true }, 4);
 const [n1, a2] = await shoot(browser, a.url, pose, 4);
 const noise = diff(n1!, a2!); const d = diff(a1!, b1!);
const over = d.pixels > noise.pixels + 50;
			changed ||= over;
			console.log(
				`${pose.name.padEnd(12)} before vs after: ${d.pixels} px (max ${d.max})` +
					`   noise: ${noise.pixels} px (max ${noise.max})   ${over ? 'CHANGED' : 'same'}`
			);
			writeFileSync(`${out}/${pose.name}-before.png`, a1!.png);
			writeFileSync(`${out}/${pose.name}-after.png`, b1!.png);
			for (const [name, x, y] of [
				['diff', a1!, b1!],
				['noise', a1!, a2!]
			] as const)
				await sharp(heat(x, y), { raw: { width: x.width, height: x.height, channels: 3 } })
					.png()
					.toFile(`${out}/${pose.name}-${name}.png`);
		}
	} finally {
		await browser.close();
		await a.close();
		await b.close();
	}
	process.exit(changed ? 1 : 0);
}
