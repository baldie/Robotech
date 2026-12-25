// Renders the Cyclone's hums (#2904) to files with the game's own code, in
// headless Chromium's OfflineAudioContext, and measures them: what
// core/audio/cycloneHum's `gain`s are set from, and the clips on David's card.
//
//   npx tsx tools/audio/hum-clips.ts <folder>
//
// Each clip: it starts, idles, climbs to its top, is floored, slows, idles, and
// dies with the tank empty; then, 2 s on, the same hum as you are being noticed.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { HUM, HUMS, type EngineHeard, type HumName } from '../../src/core/audio/cycloneHum.ts';
import { launchChromium } from '../release/chromium.ts';

/** [until this second, engine, speed, boost, noticed], each eased from the one before. */
type Leg = readonly [number, 'on' | 'dying' | 'off', number, number, number];
const RIDE: readonly Leg[] = [
	[5, 'on', 0, 0, 0],
	[9, 'on', 1, 0, 0],
	[11, 'on', 1, 0, 0],
	[12, 'on', 1, 1, 0],
	[14, 'on', 1, 1, 0],
	[16.5, 'on', 0, 0, 0],
	[18.5, 'on', 0, 0, 0],
	[23.5, 'dying', 0, 0, 0],
	[29, 'off', 0, 0, 1],
	[32, 'off', 0, 0, 0]
];
/** Held long enough to measure, past the start. */
const HELD: Record<string, readonly Leg[]> = {
	still: [[12, 'on', 0, 0, 0]],
	top: [[12, 'on', 1, 0, 0]],
	noticed: [[12, 'off', 0, 0, 1]]
};

/** What the page holds, restated: tools have no DOM types. */
interface OfflineCtx {
	readonly currentTime: number;
	readonly destination: unknown;
	suspend(at: number): Promise<void>;
	resume(): Promise<void>;
	startRendering(): Promise<{ getChannelData(channel: number): Float32Array }>;
}
interface HumPage {
	readonly OfflineAudioContext: new (channels: number, frames: number, rate: number) => OfflineCtx;
	readonly Hum: {
		createCycloneHumAudio(
			engine: { bus(): { ctx: OfflineCtx; out: unknown } },
			name: HumName
		): { frame(heard: { engine: EngineHeard; noticed: number }): void };
	};
}

const root = resolve(import.meta.dirname, '../..');
const out = resolve(process.argv[2] ?? 'test-results/hums');
mkdirSync(out, { recursive: true });

const made = await build({
	root,
	configFile: false,
	logLevel: 'error',
	build: {
		write: false,
		lib: {
			entry: join(root, 'src/ui/cycloneHumAudio.ts'),
			formats: ['iife'],
			name: 'Hum'
		}
	}
});
const bundle = (Array.isArray(made) ? made[0]! : made) as { output: { code?: string }[] };
const code = bundle.output[0]!.code!;

const browser = await launchChromium();
const page = await browser.newPage();
// tsx names the functions it hands the page with a helper the page lacks.
await page.addScriptTag({ content: `window.__name = (f) => f;${code}` });

async function render(name: HumName, legs: readonly Leg[], file: string): Promise<number> {
	const { bytes, tookMs } = await page.evaluate(
		async ({ name, legs }) => {
			const rate = 48000;
			const seconds = legs.at(-1)![0];
			const { Hum, OfflineAudioContext } = globalThis as unknown as HumPage;
			const ctx = new OfflineAudioContext(1, seconds * rate, rate);
			const audio = Hum.createCycloneHumAudio({ bus: () => ({ ctx, out: ctx.destination }) }, name);
			const frame = () => {
				const t = ctx.currentTime;
				const i = Math.max(
					0,
					legs.findIndex((l) => t < l[0])
				);
				const [until, engine, speed, boost, noticed] = legs[i]!;
				const [from, , speed0, boost0] = legs[i - 1] ?? [0, 'off', speed, boost, 0];
				const u = (t - from) / (until - from);
				audio.frame({
					engine: {
						engine,
						speed: speed0 + (speed - speed0) * u,
						boost: boost0 + (boost - boost0) * u
					},
					noticed
				});
			};
			frame();
			for (let t = 1 / 60; t < seconds - 0.01; t += 1 / 60)
				void ctx.suspend(t).then(() => {
					frame();
					void ctx.resume();
				});
			const began = performance.now();
			const pcm = (await ctx.startRendering()).getChannelData(0);
			const raw = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
			let text = '';
			for (let i = 0; i < raw.length; i += 32768)
				text += String.fromCharCode(...raw.subarray(i, i + 32768));
			return { bytes: btoa(text), tookMs: performance.now() - began };
		},
		{ name, legs }
	);
	const raw = ['-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', '-'];
	const run = spawnSync('ffmpeg', ['-y', '-v', 'error', ...raw, file], {
		input: Buffer.from(bytes, 'base64')
	});
	if (run.status !== 0) throw new Error(run.stderr.toString());
	return tookMs;
}

/** Integrated loudness (LUFS) past the first 3 s, and the true peak (dBFS). */
function measure(file: string): { lufs: number; peak: number } {
	const said = spawnSync(
		'ffmpeg',
		['-ss', '3', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
		{ encoding: 'utf8' }
	).stderr;
	const last = (re: RegExp) => Number([...said.matchAll(re)].at(-1)?.[1]);
	return { lufs: last(/I:\s+(-?[\d.]+) LUFS/g), peak: last(/Peak:\s+(-?[\d.]+) dBFS/g) };
}

for (const name of Object.keys(HUMS) as HumName[]) {
	for (const [held, legs] of Object.entries(HELD)) {
		const file = join(out, `${name}-${held}.wav`);
		await render(name, legs, file);
		const { lufs, peak } = measure(file);
		const want = HUM.lufs[held as keyof typeof HUM.lufs];
		const by = 10 ** ((want - lufs) / 20);
		console.log(
			`${name} ${held}: ${lufs} LUFS (want ${want}: gain x${by.toFixed(3)}), peak ${peak}`
		);
	}
	const ride = join(out, `cyclone-hum-${name}.wav`);
	const tookMs = await render(name, RIDE, ride);
	console.log(
		`${name} ride: 32 s rendered in ${Math.round(tookMs)} ms, peak ${measure(ride).peak}`
	);
	spawnSync('ffmpeg', [
		'-y',
		'-v',
		'error',
		'-i',
		ride,
		'-b:a',
		'128k',
		ride.replace(/wav$/, 'm4a')
	]);
}
await browser.close();
