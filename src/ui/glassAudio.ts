// The sound of breaking glass (#363), played on the engine's bus so the Sound
// mute and the hidden-tab suspend cover it. core/audio/glass decides what plays
// and when; this makes the sounds and plays them.
//
// The shatters are placeholders until David's land, and swapping them is
// dropping files in: every `assets/audio/sfx/glass_*.ogg` (with its `.m4a`
// twin for Safari) is picked up at build time and played in turn instead of
// the synthesised ones below. No list to edit.
import { seeded } from '../core/breach/random';
import {
	SHATTER,
	SHATTER_IDLE,
	stepShatter,
	type Heard,
	type ShatterState
} from '../core/audio/glass';
import type { EngineAudio } from './engineAudio';

/** David's shatters, when there are any: built URLs by file name. */
const FILES = import.meta.glob('../../assets/audio/sfx/glass_*.{ogg,m4a}', {
	query: '?url',
	import: 'default',
	eager: true
}) as Record<string, string>;

/** The files as variants: one per name, both codecs. */
export function glassFiles(
	files: Readonly<Record<string, string>> = FILES
): { name: string; ogg: string | null; aac: string | null }[] {
	const byName = new Map<string, { name: string; ogg: string | null; aac: string | null }>();
	for (const [path, url] of Object.entries(files)) {
		const file = path.slice(path.lastIndexOf('/') + 1);
		const dot = file.lastIndexOf('.');
		const name = file.slice(0, dot);
		const entry = byName.get(name) ?? { name, ogg: null, aac: null };
		if (file.endsWith('.ogg')) entry.ogg = url;
		else entry.aac = url;
		byName.set(name, entry);
	}
	return [...byName.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = () =>
	Object.fromEntries(glassFiles().map(({ name, ogg, aac }) => [name, { ogg, aac }]));

/** How many placeholder shatters there are. */
export const PLACEHOLDERS = 4;
/** The placeholders' level on the bus: a near shatter sits about with the footfalls. Taste call (audio). */
const LEVEL = 0.42;

/**
 * David's shatters' level on the bus (#225): about -19 LUFS shipped, so 0.55
 * puts a plain shatter near -24 and the cascade's lead (1.3) near -21, with
 * the car crumple (-22). Taste call (audio).
 */
const FILE_LEVEL = 0.55;

/**
 * A placeholder shatter, made in code: a bright crack of noise, a short
 * glassy hiss, then a tumble of high, inharmonic pings (glass rings at about
 * 1 : 2.76) that thins out over most of a second. Each variant its own seed.
 */
export function synthShatter(variant: number, sampleRate: number): Float32Array<ArrayBuffer> {
	const r = seeded(9001 + variant * 101);
	const seconds = 1.1;
	const n = Math.floor(seconds * sampleRate);
	const out = new Float32Array(new ArrayBuffer(n * 4));
	// The crack: a few ms of white noise, differentiated so it is all top end.
	let last = 0;
	const crack = 0.004 + 0.004 * r();
	const hiss = 0.05 + 0.04 * r();
	for (let i = 0; i < n; i++) {
		const t = i / sampleRate;
		const noise = r() * 2 - 1;
		const bright = noise - last;
		last = noise;
		const env = Math.exp(-t / crack) + 0.18 * Math.exp(-t / hiss);
		out[i] = bright * env * 0.9;
	}
	// The pings: many, early and loud first, later fewer and softer.
	const pings = 22 + Math.floor(r() * 12);
	for (let k = 0; k < pings; k++) {
		const t0 = 0.55 * r() ** 1.8 + 0.002;
		const f = 2300 + 7000 * r();
		const amp = (0.12 + 0.3 * r()) * (1 - t0 / 0.7);
		const tau = 0.02 + 0.07 * r();
		const start = Math.floor(t0 * sampleRate);
		const length = Math.min(n - start, Math.floor(tau * 6 * sampleRate));
		const phase = r() * Math.PI * 2;
		for (let j = 0; j < length; j++) {
			const t = j / sampleRate;
			const env = Math.exp(-t / tau) * Math.min(1, j / 24);
			out[start + j]! +=
				amp *
				env *
				(Math.sin(phase + 2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 2.76 * t));
		}
		// A tick of grit as each one lands.
		for (let j = 0; j < Math.min(60, n - start); j++)
			out[start + j]! += (r() * 2 - 1) * amp * 0.5 * Math.exp(-j / 12);
	}
	let peak = 0;
	for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]!));
	const k = peak > 0 ? 0.8 / peak : 0;
	// A few ms of fade out at the end, so nothing clicks.
	const fade = Math.floor(0.03 * sampleRate);
	for (let i = 0; i < n; i++) out[i]! *= k * Math.min(1, (n - i) / fade);
	return out;
}

export interface GlassAudio {
	/** Every frame: the breaks this frame, as heard, and the frame's clock (ms). */
	frame(now: number, heard: readonly Heard[]): void;
}

/**
 * The shatters, on `engine`'s bus once the launch press has built it. Until
 * then (or with no sound at all) the breaks go unheard; nothing queues.
 */
export function createGlassAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ lowPower, random = Math.random }: { lowPower: boolean; random?: () => number }
): GlassAudio {
	const files = glassFiles();
	const voices = lowPower ? SHATTER.voices.lowPower : SHATTER.voices.desktop;
	let state: ShatterState = SHATTER_IDLE;
	let buffers: AudioBuffer[] | null = null;
	let loading = false;
	let made: AudioContext | null = null;
	const playing: AudioBufferSourceNode[] = [];

	function placeholders(ctx: AudioContext): AudioBuffer[] {
		return Array.from({ length: PLACEHOLDERS }, (_, v) => {
			const data = synthShatter(v, ctx.sampleRate);
			const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
			buffer.copyToChannel(data, 0);
			return buffer;
		});
	}

	function load(ctx: AudioContext) {
		if (made === ctx || loading) return;
		made = ctx;
		buffers = null;
		if (!files.length) return;
		// David's files, when there are: they replace the placeholders once all decode.
		loading = true;
		const ogg = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		void Promise.all(
			files.map(async (f) => {
				const url = (ogg ? f.ogg : f.aac) ?? f.ogg ?? f.aac!;
				const response = await fetch(url);
				if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
				return ctx.decodeAudioData(await response.arrayBuffer());
			})
		)
			.then((decoded) => {
				buffers = decoded;
			})
			.catch((error: unknown) => console.warn('Glass sounds: kept the placeholders,', error))
			.finally(() => (loading = false));
	}

	return {
		frame(now, heard) {
			const bus = engine.bus();
			if (!bus) return;
			load(bus.ctx);
			// Made in code only for a break heard with no file in yet: four take over 100 ms (#3221).
			if (!buffers && heard.length) buffers = placeholders(bus.ctx);
			const sounds = buffers;
			if (!sounds?.length) return;
			const step = stepShatter(state, now, heard, sounds.length, random);
			state = step.state;
			const play = step.play;
			if (!play) return;
			const { ctx } = bus;
			// The pilot's own building's windows stay clear; every other's is outside (#719).
			const out = (play.inside ? bus.out : bus.outside) ?? bus.out;
			while (playing.length >= voices) playing.shift()!.stop();
			const source = ctx.createBufferSource();
			source.buffer = sounds[play.variant]!;
			source.playbackRate.value = play.rate;
			const gain = ctx.createGain();
			gain.gain.value = play.gain * (files.length ? FILE_LEVEL : LEVEL);
			source.connect(gain);
			gain.connect(out);
			playing.push(source);
			source.onended = () => {
				source.disconnect();
				gain.disconnect();
				const i = playing.indexOf(source);
				if (i >= 0) playing.splice(i, 1);
			};
			source.start();
		}
	};
}
