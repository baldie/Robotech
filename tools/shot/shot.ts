// `npm run shot` (#1315): deterministic captures of real gameplay moments, so a
// builder can see what they built before David does.
//
//   npm run build && npm run shot -- destroid-volley
//   npm run shot -- ruin-wounded --camera "building:near,30,~20,-5" --frames 5 --upload
//   npm run shot -- "biome=city&cityseed=5&at=street" --at 12
//   npm run shot -- --list
//
// The page runs on Playwright's fake clock, stepped a frame at a time as the
// visual check does (tools/visual/capture.ts), so a slow machine or a cloud
// runner with no GPU gives the same frames, only later. The moment is set up
// by URL words that core stages on the new run (core/net/start) and then
// stepped by `stepRun`; `?shotcam=` (core/camera/shotCam) aims the eye that
// draws. Writes <out>/<name>.png, and with --frames a strip PNG of them all.
// Serves ./dist on a free port (never 5173/4173), so build first.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { launchChromium } from '../release/chromium.ts';
import { capture, FRAME_MS, shotDeadlineMs } from '../visual/capture.ts';
import { serveDir } from '../visual/serve.ts';
import { CHECK_BUDGET_MS, parseShotArgs, stripFrames, USAGE } from './args.ts';
import { SCENARIOS } from './scenarios.ts';
import { mediaPath, uploadShot } from './upload.ts';

const args = parseShotArgs(process.argv.slice(2));
if (args === 'list') {
	for (const [name, s] of Object.entries(SCENARIOS)) console.log(`${name.padEnd(16)} ${s.about}`);
	process.exit(0);
}
if (typeof args === 'string') {
	console.error(`${args}\n\n${USAGE}`);
	process.exit(2);
}

const { scenario } = args;
const strip = stripFrames(scenario.frame, args.frames, args.every);
mkdirSync(args.out, { recursive: true });
const served = await serveDir(resolve(import.meta.dirname, '../../dist'));
const browser = await launchChromium();
const started = Date.now();
let shot;
try {
	console.log(`shot ${args.name}: ?${args.query} @ frame ${scenario.frame}`);
	shot = await capture(
		browser,
		served.url,
		{
			name: args.name,
			about: scenario.about,
			query: args.query,
			frame: scenario.frame,
			...(scenario.frameMs ? { frameMs: scenario.frameMs } : {}),
			...(scenario.steps ? { steps: scenario.steps } : {}),
			...(scenario.device ? { device: scenario.device } : {}),
			...(args.locked ? { locked: true } : {})
		},
		shotDeadlineMs(scenario),
		{
			strip,
			hud: args.hud,
			...(scenario.loading ? { loading: scenario.loading } : {}),
			...(scenario.servers ? { servers: scenario.servers } : {}),
			...(scenario.scores ? { scores: scenario.scores } : {}),
			...(scenario.viewport ? { viewport: scenario.viewport } : {}),
			...(args.motion || scenario.motion ? { motion: true } : {})
		}
	);
} finally {
	await browser.close();
	await served.close();
}
const seconds = (Date.now() - started) / 1000;
for (const e of shot.errors) console.error(`page: ${e}`);
// What the game says for headless checks (body data-*): the beacon's marks, the pilot's spot, …
for (const [k, v] of Object.entries(shot.said))
	if (args.said.includes('all') || args.said.includes(k)) console.log(`  data-${k}: ${v}`);

const files: string[] = [];
const still = join(args.out, `${args.name}.png`);
writeFileSync(still, shot.png);
files.push(still);
if (shot.strip.length) {
	const frames = [...shot.strip, shot.png];
	const at = [...strip, scenario.frame];
	const ms = scenario.frameMs ?? FRAME_MS;
	const W = 640,
		H = 360,
		BAR = 30,
		GAP = 6;
	const tiles = await Promise.all(
		frames.map(async (png, i) => [
			{
				input: Buffer.from(
					`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${BAR}"><text x="6" y="22" font-family="sans-serif" font-size="18" fill="#eee">frame ${at[i]} · ${((at[i]! * ms) / 1000).toFixed(2)} s</text></svg>`
				),
				left: GAP + i * (W + GAP),
				top: 0
			},
			{ input: await sharp(png).resize(W, H).png().toBuffer(), left: GAP + i * (W + GAP), top: BAR }
		])
	);
	const file = join(args.out, `${args.name}-strip.png`);
	await sharp({
		create: {
			width: GAP + frames.length * (W + GAP),
			height: BAR + H + GAP,
			channels: 3,
			background: '#111'
		}
	})
		.composite(tiles.flat())
		.png()
		.toFile(file);
	files.push(file);
}
for (const f of files) console.log(`wrote ${f}`);
console.log(
	`${scenario.frame} frames in ${seconds.toFixed(1)} s (${((seconds * 1000) / scenario.frame).toFixed(0)} ms a frame)`
);
if (args.check) {
	const ok = seconds * 1000 <= CHECK_BUDGET_MS;
	console.log(
		`timing check: ${scenario.frame}-frame shot in ${seconds.toFixed(1)} s, budget ${CHECK_BUDGET_MS / 1000} s: ${ok ? 'ok' : 'TOO SLOW'}`
	);
	if (!ok) process.exitCode = 1;
}
if (args.upload) {
	const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
	for (const f of files) {
		const name = f
			.split(/[\\/]/)
			.pop()!
			.replace(/\.png$/, `-${stamp}.png`);
		console.log(uploadShot(f, mediaPath(name)));
	}
}
