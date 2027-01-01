// Renders the Cyclone's engine (#4284) and the noticed hum on foot (#3468) to
// files with the game's own code, in headless Chromium's OfflineAudioContext,
// and measures them on two speakers: what core/audio/cycloneEngine's and
// cycloneHum's levels are checked against, and a clip to listen to.
//
//   npx tsx tools/audio/hum-clips.ts <folder>
//
// The clip: got on, idling, pulling away, up to the top, floored, let go,
// braked to a stop, off; on again, run dry; an empty tank tried; armour.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { CYCLONE_ENGINE, type EngineHeard } from '../../src/core/audio/cycloneEngine.ts';
import { HUM } from '../../src/core/audio/cycloneHum.ts';
import { launchChromium } from '../release/chromium.ts';

/** [until this second, engine, speed, boost, gas, armour, a press as it begins], each number eased from the leg before. */
type Leg = readonly [
	number,
	EngineHeard['engine'],
	number,
	number,
	number,
	number,
	('rev' | 'fail')?
];
const RIDE: readonly Leg[] = [
	[0.5, 'off', 0, 0, 0, 0],
	[5, 'on', 0, 0, 0, 0],
	[8, 'on', 1, 0, 1, 0, 'rev'],
	[10, 'on', 1, 0, 0, 0],
	[12, 'on', 1.63, 1, 1, 0],
	[15, 'on', 1.63, 1, 0, 0],
	[17, 'on', 1, 0, 0, 0],
	[19, 'on', 0, 0, 0, 0],
	[21, 'on', 0, 0, 0, 0],
	[22.5, 'off', 0, 0, 0, 0],
	[25, 'on', 0, 0, 0, 0],
	[27, 'on', 1, 0, 1, 0],
	[31, 'dying', 0, 0, 0, 0],
	[32.5, 'dying', 0, 0, 0, 0, 'fail'],
	[36, 'on', 0, 0, 0, 0],
	[37, 'on', 0, 0, 0, 1],
	[40, 'on', 0, 0, 0, 1]
];
/** Held long enough to measure past the first 3 s, and what each should land at. */
const { lufs } = CYCLONE_ENGINE;
const HELD: Record<string, { legs: readonly Leg[]; want: number }> = {
	still: { legs: [[13, 'on', 0, 0, 0, 0]], want: lufs.still },
	top: { legs: [[13, 'on', 1, 0, 0, 0]], want: lufs.top },
	'flat-out': { legs: [[13, 'on', 1.63, 1, 0, 0]], want: lufs.top },
	armour: { legs: [[13, 'on', 0, 0, 0, 1]], want: lufs.armour }
};

/** What the page holds, restated: tools have no DOM types. */
interface OfflineCtx {
	readonly currentTime: number;
	readonly destination: unknown;
	suspend(at: number): Promise<void>;
	resume(): Promise<void>;
	startRendering(): Promise<{ getChannelData(channel: number): Float32Array }>;
}
type Bus = { bus(): { ctx: OfflineCtx; out: unknown } };
interface SoundPage {
	readonly OfflineAudioContext: new (channels: number, frames: number, rate: number) => OfflineCtx;
	readonly Engine: {
		createCycloneEngineAudio(engine: Bus): {
			warm(): void;
			rev(): void;
			fail(): void;
			frame(heard: { engine: EngineHeard }): void;
		};
	};
	readonly Hum: {
		createCycloneHumAudio(engine: Bus): { frame(heard: { noticed: number }): void };
	};
}

const root = resolve(import.meta.dirname, '../..');
const out = resolve(process.argv[2] ?? 'test-results/hum');
mkdirSync(out, { recursive: true });

/** `file` as one script, its sounds inlined. */
async function bundled(file: string, name: string): Promise<string> {
	const made = await build({
		root,
		configFile: false,
		logLevel: 'error',
		build: { write: false, lib: { entry: join(root, file), formats: ['iife'], name } }
	});
	const bundle = (Array.isArray(made) ? made[0]! : made) as { output: { code?: string }[] };
	return bundle.output[0]!.code!;
}
const scripts = await Promise.all([
	bundled('src/ui/cycloneEngineAudio.ts', 'Engine'),
	bundled('src/ui/cycloneHumAudio.ts', 'Hum')
]);

const browser = await launchChromium();
const page = await browser.newPage();
// tsx names the functions it hands the page with a helper the page lacks.
await page.addScriptTag({ content: `window.__name = (f) => f;${scripts.join('\n')}` });

/** `legs` of the engine, or the noticed hum in full, as a stereo file. */
async function render(legs: readonly Leg[] | 'noticed', file: string): Promise<void> {
	const bytes = await page.evaluate(async (legs) => {
		const rate = 48000;
		const seconds = legs === 'noticed' ? 13 : legs.at(-1)![0];
		const { Engine, Hum, OfflineAudioContext } = globalThis as unknown as SoundPage;
		const ctx = new OfflineAudioContext(2, seconds * rate, rate);
		const bus = { bus: () => ({ ctx, out: ctx.destination }) };
		let frame: () => void;
		if (legs === 'noticed') {
			const hum = Hum.createCycloneHumAudio(bus);
			frame = () => hum.frame({ noticed: 1 });
		} else {
			const audio = Engine.createCycloneEngineAudio(bus);
			audio.warm();
			// Its files decode before the clock runs.
			await new Promise((done) => setTimeout(done, 2000));
			let was = -1;
			frame = () => {
				const t = ctx.currentTime;
				const i = Math.max(
					0,
					legs.findIndex((l) => t < l[0])
				);
				const [until, engine, ...to] = legs[i]!;
				const [from, , ...of] = legs[i - 1] ?? [0, 'off', ...to];
				const u = (t - from) / (until - from);
				const at = (k: 0 | 1 | 2 | 3) => of[k] + (to[k] - of[k]) * u;
				audio.frame({
					engine: { engine, speed: at(0), boost: at(1), gas: at(2), armour: at(3) }
				});
				if (i !== was && to[4]) audio[to[4]]();
				was = i;
			};
		}
		frame();
		for (let t = 1 / 60; t < seconds - 0.01; t += 1 / 60)
			void ctx.suspend(t).then(() => {
				frame();
				void ctx.resume();
			});
		const made = await ctx.startRendering();
		const [l, r] = [made.getChannelData(0), made.getChannelData(1)];
		const both = new Float32Array(l.length * 2);
		for (let i = 0; i < l.length; i++) {
			both[2 * i] = l[i]!;
			both[2 * i + 1] = r[i]!;
		}
		const raw = new Uint8Array(both.buffer);
		let text = '';
		for (let i = 0; i < raw.length; i += 32768)
			text += String.fromCharCode(...raw.subarray(i, i + 32768));
		return btoa(text);
	}, legs);
	const raw = ['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', '-'];
	const run = spawnSync('ffmpeg', ['-y', '-v', 'error', ...raw, file], {
		input: Buffer.from(bytes, 'base64')
	});
	if (run.status !== 0) throw new Error(run.stderr.toString());
}

/** Integrated loudness (LUFS) from `from` s on, and the true peak (dBFS). */
function measure(file: string, from = 3): { lufs: number; peak: number } {
	const said = spawnSync(
		'ffmpeg',
		['-ss', String(from), '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
		{ encoding: 'utf8' }
	).stderr;
	const last = (re: RegExp) => Number([...said.matchAll(re)].at(-1)?.[1]);
	return { lufs: last(/I:\s+(-?[\d.]+) LUFS/g), peak: last(/Peak:\s+(-?[\d.]+) dBFS/g) };
}

const held: [string, readonly Leg[] | 'noticed', number][] = [
	...Object.entries(HELD).map(
		([name, { legs, want }]) => [name, legs, want] as [string, readonly Leg[], number]
	),
	// Its level is said on one channel, which both speakers play.
	['noticed', 'noticed', HUM.lufs.noticed + 3]
];
for (const [name, legs, want] of held) {
	const file = join(out, `${name}.wav`);
	await render(legs, file);
	const { lufs, peak } = measure(file);
	console.log(`${name}: ${lufs} LUFS (want ${want}), peak ${peak}`);
}
const ride = join(out, 'cyclone-engine.wav');
await render(RIDE, ride);
console.log(`ride: peak ${measure(ride, 0).peak}, ${ride}`);
spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', ride, '-b:a', '128k', ride.replace(/wav$/, 'm4a')]);
await browser.close();
