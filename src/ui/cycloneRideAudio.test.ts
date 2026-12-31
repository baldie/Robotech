import { describe, expect, it } from 'vitest';
import { CYCLONE_RIDE } from '../core/audio/cycloneRide';
import { townLayout } from '../core/earth/town';
import type { EngineAudio } from './engineAudio';
import {
	ROAD_SKID_URLS,
	buildSeamlessLoop,
	createCycloneRideAudio,
	fillRoadTexture,
	fillSandTexture
} from './cycloneRideAudio';

/** Fake Web Audio bench that records nodes, oscillators, filters, buffers and disconnects. */
function bench() {
	interface FakeParam {
		value: number;
		targets: number[];
		/** Time constant of each `setTargetAtTime`. */
		glides: number[];
		setValueAtTime(v: number): void;
		linearRampToValueAtTime(v: number): void;
		exponentialRampToValueAtTime(v: number): void;
		setTargetAtTime(v: number, t: number, tau: number): void;
		cancelScheduledValues(): void;
	}
	const param = (): FakeParam => {
		const p: FakeParam = {
			value: 0,
			targets: [],
			glides: [],
			setValueAtTime(v) {
				p.value = v;
				p.targets.push(v);
			},
			linearRampToValueAtTime(v) {
				p.value = v;
				p.targets.push(v);
			},
			exponentialRampToValueAtTime(v) {
				p.value = v;
				p.targets.push(v);
			},
			setTargetAtTime(v, _t, tau) {
				p.glides.push(tau);
				p.value = v;
				p.targets.push(v);
			},
			cancelScheduledValues() {}
		};
		return p;
	};
	interface FakeNode {
		kind: string;
		type?: string;
		gain?: FakeParam;
		frequency?: FakeParam;
		Q?: FakeParam;
		playbackRate?: FakeParam;
		buffer?: unknown;
		loop?: boolean;
		to: unknown[];
		stoppedAt: number | null;
		onended: (() => void) | null;
		connect(to: unknown): unknown;
		disconnect(): void;
		start(): void;
		stop(t?: number): void;
	}
	const nodes: FakeNode[] = [];
	const make = (kind: string): FakeNode => {
		const n: FakeNode = {
			kind,
			to: [],
			stoppedAt: null,
			onended: null,
			connect(to) {
				n.to.push(to);
				return to;
			},
			disconnect() {
				n.to = [];
			},
			start() {},
			stop(t = 0) {
				n.stoppedAt = t;
				n.onended?.();
			}
		};
		if (kind === 'gain') n.gain = param();
		if (kind === 'filter') {
			n.frequency = param();
			n.Q = param();
		}
		if (kind === 'osc') n.frequency = param();
		if (kind === 'source') n.playbackRate = param();
		nodes.push(n);
		return n;
	};
	const ctx = {
		state: 'running',
		currentTime: 1,
		sampleRate: 2000,
		createGain: () => make('gain'),
		createBiquadFilter: () => make('filter'),
		createOscillator: () => make('osc'),
		createBufferSource: () => make('source'),
		createBuffer: (_ch: number, len: number, rate: number) => {
			const data = new Float32Array(len);
			return {
				duration: len / rate,
				getChannelData: () => data
			};
		}
	};
	const out = make('out');
	const engine = { bus: () => ({ ctx, out }) } as unknown as Pick<EngineAudio, 'bus'>;
	return { ctx, out, nodes, audio: createCycloneRideAudio(engine) };
}

/** Rough high-vs-low energy ratio of a PCM signal (first-difference RMS / signal RMS). */
function brightness(pcm: Float32Array): number {
	let sq = 0;
	let diff = 0;
	for (let i = 1; i < pcm.length; i++) {
		sq += pcm[i]! * pcm[i]!;
		const d = pcm[i]! - pcm[i - 1]!;
		diff += d * d;
	}
	return Math.sqrt(diff / Math.max(sq, 1e-12));
}

describe('the Cyclone ride audio assets and seamless buffers (#3450)', () => {
	it('resolves both codecs for the reused city tire squeals', () => {
		for (const clip of ['tire_squeal_1', 'tire_squeal_2'] as const) {
			expect(ROAD_SKID_URLS[clip].ogg).toMatch(/\.ogg/);
			expect(ROAD_SKID_URLS[clip].aac).toMatch(/\.m4a/);
		}
	});

	it('builds >= 5 s loops with no audible seam join and distinct road / sand textures', () => {
		const sr = 8000;
		const road = buildSeamlessLoop(sr, CYCLONE_RIDE.roll.loopS, fillRoadTexture);
		const sand = buildSeamlessLoop(sr, CYCLONE_RIDE.roll.loopS, fillSandTexture);

		for (const pcm of [road, sand]) {
			expect(pcm.length / sr).toBeGreaterThanOrEqual(5);
			// RMS in the last 50 ms matches the first 50 ms closely (no audible dip or swell at the join).
			const win = Math.round(0.05 * sr);
			const rms = (from: number) => {
				let s = 0;
				for (let i = 0; i < win; i++) s += pcm[from + i]! ** 2;
				return Math.sqrt(s / win);
			};
			const startRms = rms(0);
			const endRms = rms(pcm.length - win);
			expect(startRms).toBeGreaterThan(0.01);
			expect(Math.abs(startRms - endRms) / Math.max(startRms, endRms)).toBeLessThan(0.5);
			// The wrap transition (n-1 -> 0) stays within the texture's own interior sample-to-sample range.
			let maxInterior = 0;
			for (let i = 1; i < pcm.length; i++) {
				const d = Math.abs(pcm[i]! - pcm[i - 1]!);
				if (d > maxInterior) maxInterior = d;
			}
			expect(Math.abs(pcm[0]! - pcm[pcm.length - 1]!)).toBeLessThanOrEqual(maxInterior);
		}

		// Spectral contrast: road (warm asphalt rumble) < sand (dry high hiss).
		expect(brightness(road)).toBeLessThan(brightness(sand));
	});
});

describe('createCycloneRideAudio (#3450)', () => {
	const layout = townLayout(42, true);

	it('rolls on road and sand, is silent on grass, and cleans up when stopped or airborne', () => {
		const { ctx, nodes, audio } = bench();
		// Stopped: creates no rolling voices.
		audio.frame(null, layout);
		expect(audio.rolling).toBeNull();
		expect(nodes.filter((n) => n.kind === 'source')).toHaveLength(0);

		// Riding on Main Street -> road loop.
		audio.frame({ cls: 'cyclone', x: 0, y: 0, z: 0, vx: 20, vz: 0 }, layout);
		expect(audio.rolling).toBe('road');
		expect(nodes.filter((n) => n.kind === 'source' && n.stoppedAt === null)).toHaveLength(1);

		// Veer onto a green yard -> the road loop stops and no tyre loop starts (#4285).
		ctx.currentTime += 0.5;
		audio.frame({ cls: 'cyclone', x: 40, y: 0, z: 25, vx: 20, vz: 0 }, layout);
		expect(audio.rolling).toBeNull();
		expect(nodes.filter((n) => n.kind === 'source')).toHaveLength(1);
		expect(nodes.filter((n) => n.kind === 'source' && n.stoppedAt === null)).toHaveLength(0);

		// Ride out to the desert -> switches to sand loop.
		ctx.currentTime += 0.5;
		audio.frame({ cls: 'cyclone', x: 640, y: 0, z: 0, vx: 30, vz: 0 }, layout);
		expect(audio.rolling).toBe('sand');

		// Jump into the air -> silences and disconnects every rolling voice.
		ctx.currentTime += 0.5;
		audio.frame({ cls: 'cyclone', x: 640, y: 2, z: 0, vx: 30, vz: 0, air: true }, layout);
		expect(audio.rolling).toBeNull();
		expect(nodes.filter((n) => n.kind === 'source' && n.stoppedAt === null)).toHaveLength(0);
		expect(nodes.filter((n) => n.kind !== 'out').every((n) => n.to.length === 0)).toBe(true);
	});

	it('fades the old loop out onto grass and a new one in off it, with no click (#4285)', () => {
		const { surfaceGlideS } = CYCLONE_RIDE.roll;
		const onGrass = { cls: 'cyclone', x: 40, y: 0, z: 25, vx: 20, vz: 0 } as const;
		for (const from of [
			{ cls: 'cyclone', x: 0, y: 0, z: 0, vx: 20, vz: 0 },
			{ cls: 'cyclone', x: 640, y: 0, z: 0, vx: 20, vz: 0 }
		] as const) {
			const { ctx, out, nodes, audio } = bench();
			const live = () => nodes.filter((n) => n.kind === 'source' && n.stoppedAt === null);
			audio.frame(from, layout);
			const surface = audio.rolling;
			const source = live()[0]!;
			const level = nodes.find((n) => n.kind === 'gain' && n.to.includes(out))!.gain!;
			// It starts from silence and glides up.
			expect(level.targets[0]).toBe(0);
			expect(level.value).toBeGreaterThan(0);

			ctx.currentTime += 0.5;
			audio.frame(onGrass, layout);
			// The level glides to nothing over the surface glide, and the source outlives the glide.
			expect(audio.rolling).toBeNull();
			expect(level.value).toBe(0);
			expect(level.glides.at(-1)).toBeCloseTo(surfaceGlideS / 3);
			expect(source.stoppedAt!).toBeGreaterThanOrEqual(ctx.currentTime + surfaceGlideS * 2);

			// Staying on the grass starts nothing; riding off it brings the loop back, once.
			ctx.currentTime += 0.5;
			audio.frame(onGrass, layout);
			expect(live()).toHaveLength(0);
			audio.frame(from, layout);
			expect(audio.rolling).toBe(surface);
			expect(live()).toHaveLength(1);
		}
	});

	it('plays mount, dismount, off-road dirt scrub (no squeal) and landing cues, and ignores city cars', () => {
		const { ctx, nodes, audio } = bench();
		// City car event: creates nothing.
		audio.step(
			{ in: { runs: true }, step: { slide: 8, brake: 20 } },
			layout,
			{ x: 0, y: 0, z: 0 },
			0
		);
		expect(nodes.filter((n) => n.kind !== 'out')).toHaveLength(0);

		// Get on Cyclone.
		audio.step({ in: { runs: true, bike: true } }, layout, { x: 0, y: 0, z: 0 }, 1);
		const afterOn = nodes.length;
		expect(afterOn).toBeGreaterThan(2);

		// Off-road braking on grass: pure filtered noise scrubbing slide (zero new oscillators = no squeal!).
		const oscBefore = nodes.filter((n) => n.kind === 'osc').length;
		const srcBefore = nodes.filter((n) => n.kind === 'source').length;
		audio.step({ bike: true, step: { slide: 0, brake: 18 } }, layout, { x: 40, y: 0, z: 25 }, 2);
		expect(nodes.filter((n) => n.kind === 'osc').length).toBe(oscBefore);
		expect(nodes.filter((n) => n.kind === 'source').length).toBeGreaterThan(srcBefore);

		// Landing after drop on sand.
		ctx.currentTime += 1.5;
		const beforeLand = nodes.length;
		audio.step({ bike: true, step: { slide: 0, landed: 8 } }, layout, { x: 420, y: 0, z: 0 }, 3);
		expect(nodes.length).toBeGreaterThan(beforeLand);

		// Getting off Cyclone.
		const beforeOff = nodes.length;
		audio.step({ out: true, bike: true }, layout, { x: 420, y: 0, z: 0 }, 4);
		expect(nodes.length).toBeGreaterThan(beforeOff);

		// Every one-shot scheduled stop() and cleaned up cleanly on onended.
		expect(
			nodes
				.filter((n) => n.kind === 'osc' || n.kind === 'source')
				.every((n) => n.stoppedAt !== null)
		).toBe(true);
	});
});
