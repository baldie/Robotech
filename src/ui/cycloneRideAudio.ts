/**
 * The Cyclone's ground, brake, mount and landing sounds (#3450), played on the
 * engine's bus so Sound mute, the hidden-tab suspend, tunnel acoustics and the
 * MIA hush cover every voice.
 *
 * Road braking/sliding reuses David's existing `tire_squeal_1` and
 * `tire_squeal_2` clips (#810, per his #3480 A rule). Rolling tyre loops on
 * road, grass and sand (each >= 5 s, equal-power crossfaded so there is no
 * audible join), off-road scrubbing slides, mount/dismount and landings are
 * synthesised in code from seeded noise and oscillators, with energy in
 * 200–4500 Hz so every sound reads clearly on a phone speaker.
 */
import squeal1Ogg from '../../assets/audio/sfx/tire_squeal_1.ogg?url';
import squeal1Aac from '../../assets/audio/sfx/tire_squeal_1.m4a?url';
import squeal2Ogg from '../../assets/audio/sfx/tire_squeal_2.ogg?url';
import squeal2Aac from '../../assets/audio/sfx/tire_squeal_2.m4a?url';
import {
	CYCLONE_RIDE,
	CYCLONE_TAKES_IDLE,
	cycloneRideCues,
	cycloneRoll,
	cycloneSurface,
	type CycloneRideCue,
	type CycloneRoll,
	type CycloneSurface,
	type CycloneTakeState,
	type RoadSkidClip
} from '../core/audio/cycloneRide';
import type { DriveHeard } from '../core/audio/drive';
import { seeded } from '../core/breach/random';
import type { CityLayout } from '../core/city/layout';
import type { Drive } from '../core/drive';
import type { Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';

/** David's road tyre squeals (#810), already registered in lazySfxFiles via driveUrls. */
export const ROAD_SKID_URLS: Readonly<Record<RoadSkidClip, { ogg: string; aac: string }>> = {
	tire_squeal_1: { ogg: squeal1Ogg, aac: squeal1Aac },
	tire_squeal_2: { ogg: squeal2Ogg, aac: squeal2Aac }
};

/** Equal-power crossfade length (s) folded onto the loop start so the wrap has no audible join. */
const LOOP_FADE_S = 0.35;
/** Fade-out tail (s) at the end of a trimmed road tyre squeal. */
const SQUEAL_TAIL_S = 0.18;

export interface CycloneRideAudio {
	/** Fetches David's road tyre squeals ahead of the first brake. */
	warm(): void;
	/** One step's `drive` event on a Cyclone: mount, dismount, road/dirt skid, landing. */
	step(
		heard: DriveHeard,
		layout: Pick<CityLayout, 'streets' | 'land' | 'garages'> | null | undefined,
		at: Vec3 | null | undefined,
		pick: number
	): void;
	/** Every frame: the ridden Cyclone (or null when stopped/paused/ended/not on a Cyclone). */
	frame(
		drive:
			| (Pick<Drive, 'x' | 'y' | 'z' | 'vx' | 'vz' | 'air' | 'armour'> & {
					readonly cls: Drive['cls'];
			  })
			| null
			| undefined,
		layout: Pick<CityLayout, 'streets' | 'land' | 'garages'> | null | undefined,
		flatOut?: number
	): void;
	/** Which surface loop is currently active (for headless checks and tests); null when silent. */
	readonly rolling: CycloneSurface | null;
}

/**
 * Builds a seamless `loopS`-second mono PCM array by generating `n + fade`
 * samples via `fill` and folding the overhang onto the start with an
 * equal-power sine/cosine crossfade. Exported for seam-continuity tests.
 */
export function buildSeamlessLoop(
	sampleRate: number,
	loopS: number,
	fill: (raw: Float32Array, sampleRate: number) => void
): Float32Array {
	const n = Math.max(64, Math.round(loopS * sampleRate));
	const fade = Math.min(Math.floor(n / 4), Math.max(8, Math.round(LOOP_FADE_S * sampleRate)));
	const raw = new Float32Array(n + fade);
	fill(raw, sampleRate);
	const out = raw.subarray(0, n).slice();
	for (let i = 0; i < fade; i++) {
		const a = ((i / fade) * Math.PI) / 2;
		out[i] = raw[i]! * Math.sin(a) + raw[n + i]! * Math.cos(a);
	}
	return out;
}

/** Road surface texture: pink-ish rubber-on-asphalt rumble plus fine old-asphalt grit pops. */
export function fillRoadTexture(raw: Float32Array, sampleRate: number): void {
	const rnd = seeded(345001);
	let pink = 0;
	for (let i = 0; i < raw.length; i++) {
		const w = rnd() * 2 - 1;
		pink = 0.76 * pink + 0.24 * w;
		raw[i] = pink * 1.45 + w * 0.22;
	}
	// Fine asphalt grit micro-impulses (old rough road texture).
	const grains = Math.round((raw.length / sampleRate) * 95);
	for (let g = 0; g < grains; g++) {
		const at = Math.floor(rnd() * (raw.length - 16));
		const len = Math.max(2, Math.round((0.0005 + rnd() * 0.0012) * sampleRate));
		const amp = 0.14 + 0.22 * rnd();
		const sign = rnd() < 0.5 ? -1 : 1;
		for (let k = 0; k < len && at + k < raw.length; k++) {
			const env = Math.sin((Math.PI * k) / len);
			raw[at + k] = Math.max(-1, Math.min(1, raw[at + k]! + sign * amp * env));
		}
	}
}

/** Grass surface texture: overlapping soft tearing brush swells over a light fibrous bed. */
export function fillGrassTexture(raw: Float32Array, sampleRate: number): void {
	const rnd = seeded(345002);
	const n = raw.length;
	const env = new Float32Array(n).fill(0.16);
	const brushes = Math.round((n / sampleRate) * 16);
	for (let b = 0; b < brushes; b++) {
		const len = Math.max(4, Math.round((0.045 + rnd() * 0.105) * sampleRate));
		const from = Math.floor(rnd() * Math.max(1, n - len));
		const hard = 0.35 + 0.65 * rnd();
		for (let i = 0; i < len && from + i < n; i++) {
			const s = Math.sin((Math.PI * i) / len);
			env[from + i] = Math.min(1, env[from + i]! + hard * s * s);
		}
	}
	let smooth = 0;
	let prev = 0;
	for (let i = 0; i < n; i++) {
		const w = rnd() * 2 - 1;
		// Band-shaped soft fibrous noise: softer than sand hiss, lighter than road rumble.
		smooth = 0.48 * smooth + 0.52 * w;
		const leafy = smooth - 0.25 * prev;
		prev = smooth;
		raw[i] = Math.max(-1, Math.min(1, leafy * 1.05 * env[i]!));
	}
}

/** Sand surface texture: crisp dry high-passed hiss plus discrete thrown-up grain clicks. */
export function fillSandTexture(raw: Float32Array, sampleRate: number): void {
	const rnd = seeded(345003);
	let prev = 0;
	for (let i = 0; i < raw.length; i++) {
		const w = rnd() * 2 - 1;
		const dry = w - 0.91 * prev;
		prev = w;
		raw[i] = dry * 0.42;
	}
	// Dry sand grains thrown off the tyres.
	const grains = Math.round((raw.length / sampleRate) * 140);
	for (let g = 0; g < grains; g++) {
		const at = Math.floor(rnd() * (raw.length - 12));
		const len = Math.max(2, Math.round((0.0003 + rnd() * 0.0009) * sampleRate));
		const amp = 0.2 + 0.4 * rnd() * rnd();
		for (let k = 0; k < len && at + k < raw.length; k++) {
			const pulse = (rnd() * 2 - 1) * Math.sin((Math.PI * k) / len);
			raw[at + k] = Math.max(-1, Math.min(1, raw[at + k]! + amp * pulse));
		}
	}
}

function makeLoopBuffer(
	ctx: BaseAudioContext,
	fill: (raw: Float32Array, sampleRate: number) => void
): AudioBuffer {
	const pcm = buildSeamlessLoop(ctx.sampleRate, CYCLONE_RIDE.roll.loopS, fill);
	const buffer = ctx.createBuffer(1, pcm.length, ctx.sampleRate);
	buffer.getChannelData(0).set(pcm);
	return buffer;
}

function makeNoiseBuffer(ctx: BaseAudioContext, seed: number, seconds: number): AudioBuffer {
	const n = Math.max(32, Math.ceil(seconds * ctx.sampleRate));
	const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	const rnd = seeded(seed);
	for (let i = 0; i < n; i++) data[i] = rnd() * 2 - 1;
	return buffer;
}

interface RollVoice {
	readonly surface: CycloneSurface;
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
	readonly filters: readonly {
		readonly node: BiquadFilterNode;
		readonly lo: number;
		readonly hi: number;
	}[];
	readonly windGain?: GainNode | undefined;
	readonly nodes: readonly AudioNode[];
}

export function createCycloneRideAudio(engine: Pick<EngineAudio, 'bus'>): CycloneRideAudio {
	let made: BaseAudioContext | null = null;
	const squeals = new Map<RoadSkidClip, AudioBuffer>();
	let loopBuffers: Readonly<Record<CycloneSurface, AudioBuffer>> | null = null;
	let noiseBuffer: AudioBuffer | null = null;
	const voices = new Map<CycloneSurface, RollVoice>();
	let activeSurface: CycloneSurface | null = null;
	let takes: CycloneTakeState = CYCLONE_TAKES_IDLE;
	let skidUntil = 0;
	let landUntil = 0;

	function initContext(ctx: BaseAudioContext) {
		if (made === ctx) return;
		made = ctx;
		squeals.clear();
		voices.clear();
		activeSurface = null;
		skidUntil = 0;
		landUntil = 0;
		loopBuffers = {
			road: makeLoopBuffer(ctx, fillRoadTexture),
			grass: makeLoopBuffer(ctx, fillGrassTexture),
			sand: makeLoopBuffer(ctx, fillSandTexture)
		};
		noiseBuffer = makeNoiseBuffer(ctx, 345099, 1.3);
		// Fetch David's road tyre squeals lazily when on a real AudioContext with decodeAudioData.
		if (typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') return;
		const vorbis =
			typeof Audio === 'function' && new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(ROAD_SKID_URLS) as RoadSkidClip[]) {
			const u = ROAD_SKID_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) squeals.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Cyclone skid ${clip} unavailable:`, error));
		}
	}

	function startRollVoice(
		ctx: BaseAudioContext,
		out: AudioNode,
		surface: CycloneSurface
	): RollVoice {
		const t = ctx.currentTime;
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, t);
		gain.connect(out);
		const source = ctx.createBufferSource();
		source.buffer = loopBuffers![surface];
		source.loop = true;
		const nodes: AudioNode[] = [gain];
		const filters: { node: BiquadFilterNode; lo: number; hi: number }[] = [];
		let windGain: GainNode | undefined;

		const addBand = (
			type: BiquadFilterType,
			lo: number,
			hi: number,
			q: number,
			level: number
		): GainNode => {
			const f = ctx.createBiquadFilter();
			f.type = type;
			f.frequency.setValueAtTime(lo, t);
			f.Q.value = q;
			const g = ctx.createGain();
			g.gain.setValueAtTime(level, t);
			source.connect(f);
			f.connect(g);
			g.connect(gain);
			filters.push({ node: f, lo, hi });
			nodes.push(f, g);
			return g;
		};

		if (surface === 'road') {
			addBand('bandpass', 240, 620, 0.85, 1.15);
			addBand('bandpass', 1050, 2400, 1.2, 0.65);
			windGain = addBand('bandpass', 650, 1450, 1.7, 0);
		} else if (surface === 'grass') {
			addBand('bandpass', 750, 1350, 0.9, 0.9);
			addBand('bandpass', 1950, 3400, 1.15, 1.05);
		} else {
			addBand('highpass', 2400, 3400, 0.7, 0.85);
			addBand('bandpass', 1900, 3300, 1.4, 0.95);
		}

		source.start(t);
		return { surface, source, gain, filters, windGain, nodes };
	}

	function stopRollVoice(ctx: BaseAudioContext, v: RollVoice, glideS: number) {
		const t = ctx.currentTime;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setTargetAtTime(0, t, glideS / 3);
		v.source.onended = () => {
			for (const n of [v.source, ...v.nodes]) n.disconnect();
		};
		v.source.stop(t + glideS * 2.5);
	}

	function stopAllRolls(ctx: BaseAudioContext, glideS: number) {
		for (const v of voices.values()) stopRollVoice(ctx, v, glideS);
		voices.clear();
		activeSurface = null;
	}

	/** Plays a short one-shot oscillator envelope and disconnects when done. */
	function playTone(
		ctx: BaseAudioContext,
		out: AudioNode,
		type: OscillatorType,
		[fromHz, toHz]: readonly [number, number],
		peak: number,
		[waitS, durS]: readonly [number, number],
		attackS = 0.006
	) {
		const t = ctx.currentTime + waitS;
		const osc = ctx.createOscillator();
		osc.type = type;
		osc.frequency.setValueAtTime(fromHz, t);
		osc.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), t + durS);
		const env = ctx.createGain();
		env.gain.setValueAtTime(0.0001, t);
		env.gain.linearRampToValueAtTime(peak, t + attackS);
		env.gain.exponentialRampToValueAtTime(0.0004, t + durS);
		osc.connect(env);
		env.connect(out);
		osc.onended = () => {
			osc.disconnect();
			env.disconnect();
		};
		osc.start(t);
		osc.stop(t + durS + 0.015);
	}

	/** Plays a filtered noise burst from the shared noise buffer and disconnects when done. */
	function playNoise(
		ctx: BaseAudioContext,
		out: AudioNode,
		type: BiquadFilterType,
		[fromHz, toHz]: readonly [number, number],
		q: number,
		peak: number,
		[waitS, attackS, holdS, releaseS]: readonly [number, number, number, number],
		offsetS = 0
	) {
		if (!noiseBuffer) return;
		const t = ctx.currentTime + waitS;
		const dur = attackS + holdS + releaseS;
		const src = ctx.createBufferSource();
		src.buffer = noiseBuffer;
		src.loop = true;
		const filter = ctx.createBiquadFilter();
		filter.type = type;
		filter.Q.value = q;
		filter.frequency.setValueAtTime(fromHz, t);
		if (toHz !== fromHz) filter.frequency.exponentialRampToValueAtTime(Math.max(40, toHz), t + dur);
		const env = ctx.createGain();
		env.gain.setValueAtTime(0.0001, t);
		env.gain.linearRampToValueAtTime(peak, t + attackS);
		if (holdS > 0) env.gain.setValueAtTime(peak, t + attackS + holdS);
		env.gain.exponentialRampToValueAtTime(0.0004, t + dur);
		src.connect(filter);
		filter.connect(env);
		env.connect(out);
		src.onended = () => {
			src.disconnect();
			filter.disconnect();
			env.disconnect();
		};
		src.start(t, offsetS % Math.max(0.1, noiseBuffer.duration || 1.3));
		src.stop(t + dur + 0.02);
	}

	function playCue(ctx: BaseAudioContext, out: AudioNode, cue: CycloneRideCue) {
		if (cue.kind === 'skidRoad') {
			const buffer = squeals.get(cue.clip);
			if (!buffer) return;
			const t = ctx.currentTime;
			const src = ctx.createBufferSource();
			src.buffer = buffer;
			src.playbackRate.value = cue.rate;
			const env = ctx.createGain();
			const dur = Math.min(cue.durationS, (buffer.duration || cue.durationS) / cue.rate);
			env.gain.setValueAtTime(cue.gain, t);
			env.gain.setValueAtTime(cue.gain, t + Math.max(0, dur - SQUEAL_TAIL_S));
			env.gain.linearRampToValueAtTime(0, t + dur);
			src.connect(env);
			env.connect(out);
			src.onended = () => {
				src.disconnect();
				env.disconnect();
			};
			src.start(t);
			src.stop(t + dur + 0.015);
			return;
		}

		if (cue.kind === 'skidDirt') {
			// Long scrubbing off-road slide, no tonal squeal: two distinct takes, grass vs sand tailored.
			const off = cue.take === 0 ? 0.05 : 0.55;
			const dur = cue.durationS;
			const hold = cue.take === 0 ? dur * 0.42 : dur * 0.48;
			const rel = dur - 0.03 - hold;
			if (cue.surface === 'grass') {
				const lo: readonly [number, number] = cue.take === 0 ? [920, 560] : [820, 510];
				const hi: readonly [number, number] = cue.take === 0 ? [2250, 1380] : [2050, 1260];
				playNoise(ctx, out, 'bandpass', lo, 0.9, cue.gain * 0.85, [0, 0.03, hold, rel], off);
				playNoise(
					ctx,
					out,
					'bandpass',
					hi,
					1.1,
					cue.gain * 0.95,
					[0.01, 0.04, hold, rel],
					off + 0.2
				);
			} else {
				const lo: readonly [number, number] = cue.take === 0 ? [1850, 1180] : [1680, 1080];
				const hi: readonly [number, number] = cue.take === 0 ? [3900, 2600] : [3550, 2350];
				playNoise(ctx, out, 'bandpass', lo, 1.0, cue.gain * 0.8, [0, 0.025, hold, rel], off);
				playNoise(
					ctx,
					out,
					'highpass',
					hi,
					0.7,
					cue.gain * 0.9,
					[0.01, 0.03, hold, rel],
					off + 0.25
				);
			}
			return;
		}

		if (cue.kind === 'getOn') {
			// Weight on the seat (~0.00 s), then kickstand snapping up (~0.20 s). Two takes.
			const g = cue.gain;
			const t0 = cue.take === 0;
			playTone(ctx, out, 'triangle', t0 ? [148, 66] : [136, 60], g * 0.95, [0, 0.14], 0.008);
			playNoise(
				ctx,
				out,
				'bandpass',
				t0 ? [440, 280] : [390, 250],
				1.1,
				g * 0.45,
				[0, 0.015, 0.03, 0.11],
				t0 ? 0.1 : 0.4
			);
			const standAt = t0 ? 0.19 : 0.23;
			playTone(
				ctx,
				out,
				'triangle',
				t0 ? [860, 790] : [930, 850],
				g * 0.42,
				[standAt, 0.085],
				0.003
			);
			playTone(
				ctx,
				out,
				'sine',
				t0 ? [1720, 1580] : [1880, 1710],
				g * 0.24,
				[standAt, 0.065],
				0.003
			);
			playNoise(
				ctx,
				out,
				'bandpass',
				[2600, 1800],
				2.0,
				g * 0.35,
				[standAt, 0.004, 0.008, 0.028],
				t0 ? 0.2 : 0.6
			);
			playTone(
				ctx,
				out,
				'sine',
				t0 ? [490, 560] : [460, 525],
				g * 0.14,
				[standAt + 0.06, 0.14],
				0.01
			);
			return;
		}

		if (cue.kind === 'getOff') {
			// Kickstand going down and planting (~0.00–0.10 s), then springs coming back up (~0.22 s). Two takes.
			const g = cue.gain;
			const t0 = cue.take === 0;
			playTone(ctx, out, 'triangle', t0 ? [1120, 760] : [1040, 710], g * 0.32, [0, 0.065], 0.003);
			const footAt = t0 ? 0.085 : 0.1;
			playTone(ctx, out, 'triangle', t0 ? [310, 135] : [285, 125], g * 0.65, [footAt, 0.09], 0.004);
			playTone(
				ctx,
				out,
				'sine',
				t0 ? [1480, 1280] : [1360, 1180],
				g * 0.28,
				[footAt, 0.065],
				0.003
			);
			playNoise(
				ctx,
				out,
				'bandpass',
				[1900, 1200],
				1.8,
				g * 0.3,
				[footAt, 0.005, 0.01, 0.04],
				t0 ? 0.15 : 0.5
			);
			const springAt = t0 ? 0.21 : 0.24;
			playTone(
				ctx,
				out,
				'triangle',
				t0 ? [220, 345] : [240, 370],
				g * 0.32,
				[springAt, 0.25],
				0.02
			);
			playNoise(
				ctx,
				out,
				'bandpass',
				t0 ? [520, 680] : [480, 630],
				1.2,
				g * 0.28,
				[springAt, 0.02, 0.04, 0.14],
				t0 ? 0.3 : 0.7
			);
			return;
		}

		// Landing: tyres taking the impact + fork/rear springs compressing and settling. Three takes.
		const g = cue.gain;
		const thumpHz: readonly [number, number] =
			cue.take === 0 ? [155, 56] : cue.take === 1 ? [142, 50] : [168, 62];
		const springNoiseHz: readonly [number, number] =
			cue.take === 0 ? [500, 250] : cue.take === 1 ? [440, 220] : [540, 270];
		const springToneHz: readonly [number, number] =
			cue.take === 0 ? [290, 205] : cue.take === 1 ? [265, 190] : [315, 220];
		const scuffHz: readonly [number, number] =
			cue.surface === 'sand' ? [3100, 2100] : cue.surface === 'grass' ? [1750, 1100] : [680, 420];
		const off = cue.take * 0.33;
		playTone(ctx, out, 'triangle', thumpHz, g * 0.95, [0, 0.15], 0.004);
		playTone(ctx, out, 'sine', [thumpHz[0] * 1.45, thumpHz[1] * 1.3], g * 0.45, [0, 0.11], 0.004);
		playNoise(ctx, out, 'bandpass', scuffHz, 1.1, g * 0.55, [0, 0.008, 0.02, 0.095], off);
		playNoise(
			ctx,
			out,
			'bandpass',
			springNoiseHz,
			1.3,
			g * (0.38 + 0.22 * cue.hard),
			[0.03, 0.02, 0.05, 0.2],
			off + 0.15
		);
		playTone(
			ctx,
			out,
			'triangle',
			springToneHz,
			g * (0.24 + 0.12 * cue.hard),
			[0.045, 0.28],
			0.012
		);
	}

	function applyRoll(ctx: BaseAudioContext, out: AudioNode, roll: CycloneRoll) {
		const { surfaceGlideS } = CYCLONE_RIDE.roll;
		const t = ctx.currentTime;
		const tau = surfaceGlideS / 3;
		// Fade out any surface voices that are no longer active.
		for (const [s, v] of voices) {
			if (s === roll.surface) continue;
			voices.delete(s);
			stopRollVoice(ctx, v, surfaceGlideS);
		}
		let voice = voices.get(roll.surface);
		if (!voice) {
			voice = startRollVoice(ctx, out, roll.surface);
			voices.set(roll.surface, voice);
		}
		activeSurface = roll.surface;
		voice.gain.gain.setTargetAtTime(roll.gain, t, tau);
		voice.source.playbackRate.setTargetAtTime(roll.rate, t, tau);
		for (const f of voice.filters) {
			f.node.frequency.setTargetAtTime(f.lo + (f.hi - f.lo) * roll.speed, t, tau);
		}
		if (voice.windGain) {
			voice.windGain.gain.setTargetAtTime(roll.wind * 0.9, t, tau);
		}
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) initContext(bus.ctx);
		},
		step(heard, layout, at, pick) {
			if (!heard.bike && !heard.in?.bike) return;
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			initContext(ctx);
			if ('state' in ctx && ctx.state !== 'running') return;
			const now = ctx.currentTime;
			const surface = at ? cycloneSurface(layout, at) : 'road';
			const said = cycloneRideCues(heard, surface, takes, pick, {
				skidding: now < skidUntil,
				landedRecently: now < landUntil
			});
			takes = said.takes;
			if (said.skid) skidUntil = now + CYCLONE_RIDE.skid.gapS;
			if (said.land) landUntil = now + CYCLONE_RIDE.land.gapS;
			for (const cue of said.cues) playCue(ctx, out, cue);
		},
		frame(drive, layout, flatOut) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			if (made && made !== ctx) {
				voices.clear();
				activeSurface = null;
			}
			const roll =
				drive && drive.cls === 'cyclone'
					? cycloneRoll(drive, cycloneSurface(layout, drive), flatOut)
					: null;
			if (!roll) {
				if (voices.size) stopAllRolls(ctx, CYCLONE_RIDE.roll.stopGlideS);
				return;
			}
			initContext(ctx);
			if ('state' in ctx && ctx.state !== 'running') return;
			applyRoll(ctx, out, roll);
		},
		get rolling() {
			return activeSurface;
		}
	};
}
