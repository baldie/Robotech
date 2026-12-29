import { describe, expect, it } from 'vitest';
import { createDeepSandAudio } from './deepSandAudio';

function fakeContext(state: AudioContextState = 'running') {
	const sources: {
		buffer: { id: number; data: Float32Array } | null;
		loop: boolean;
		playbackRate: { value: number; targets: number[] };
		startedAt: number | null;
		stoppedAt: number | null;
		disconnected: boolean;
		onended: (() => void) | null;
	}[] = [];
	const gains: { targets: number[]; sets: number[]; disconnected: boolean }[] = [];
	const filters: { type: string; targets: number[]; disconnected: boolean }[] = [];
	const panners: { pan: number; disconnected: boolean }[] = [];
	let nextBuf = 0;

	const param = () => {
		const p = {
			value: 0,
			targets: [] as number[],
			sets: [] as number[],
			setValueAtTime: (v: number) => p.sets.push(v),
			linearRampToValueAtTime() {},
			cancelScheduledValues() {},
			setTargetAtTime: (v: number) => p.targets.push(v)
		};
		return p;
	};

	const ctx = {
		state,
		currentTime: 2,
		createBuffer: (_channels: number, length: number) => {
			const data = new Float32Array(length);
			return { id: nextBuf++, data, getChannelData: () => data };
		},
		createBufferSource: () => {
			const playbackRate = param();
			const s = {
				buffer: null as { id: number; data: Float32Array } | null,
				loop: false,
				playbackRate,
				startedAt: null as number | null,
				stoppedAt: null as number | null,
				disconnected: false,
				onended: null as (() => void) | null,
				connect: <T>(to: T) => to,
				disconnect: () => (s.disconnected = true),
				start: (t = 0) => (s.startedAt = t),
				stop: (t = 0) => (s.stoppedAt = t)
			};
			sources.push(s);
			return s;
		},
		createGain: () => {
			const g = param();
			const rec = { targets: g.targets, sets: g.sets, disconnected: false };
			gains.push(rec);
			return {
				gain: g,
				connect: <T>(to: T) => to,
				disconnect: () => (rec.disconnected = true)
			};
		},
		createBiquadFilter: () => {
			const freq = param();
			const q = param();
			const rec = { type: '', targets: freq.targets, disconnected: false };
			filters.push(rec);
			return {
				get type() {
					return rec.type;
				},
				set type(v: string) {
					rec.type = v;
				},
				frequency: freq,
				Q: q,
				connect: <T>(to: T) => to,
				disconnect: () => (rec.disconnected = true)
			};
		},
		createStereoPanner: () => {
			const rec = { pan: 0, disconnected: false };
			panners.push(rec);
			return {
				pan: {
					get value() {
						return rec.pan;
					},
					set value(v: number) {
						rec.pan = v;
					}
				},
				connect: <T>(to: T) => to,
				disconnect: () => (rec.disconnected = true)
			};
		}
	};

	return {
		ctx: ctx as unknown as AudioContext,
		out: {} as AudioNode,
		sources,
		gains,
		filters,
		panners
	};
}

describe('createDeepSandAudio (#3463)', () => {
	it('runs one looping wheel voice while bogged, glides its controls, and stops cleanly when silent', () => {
		const f = fakeContext();
		const audio = createDeepSandAudio({ bus: () => ({ ctx: f.ctx, out: f.out }) });

		audio.frame(null);
		expect(audio.churning).toBe(false);
		expect(f.sources).toHaveLength(0);

		audio.frame({ gain: 0.4, rate: 1.05, cutoffHz: 2500 });
		audio.frame({ gain: 0.95, rate: 0.82, cutoffHz: 4200 });
		expect(audio.churning).toBe(true);
		expect(f.sources).toHaveLength(1);
		expect(f.sources[0]!.loop).toBe(true);
		expect(f.gains[0]!.targets).toEqual([0.4, 0.95]);
		expect(f.sources[0]!.playbackRate.targets).toEqual([1.05, 0.82]);
		expect(f.filters[0]!.type).toBe('lowpass');
		expect(f.filters[0]!.targets).toEqual([2500, 4200]);

		audio.frame(null);
		expect(audio.churning).toBe(false);
		expect(f.gains[0]!.targets.at(-1)).toBe(0);
		expect(f.sources[0]!.stoppedAt).not.toBeNull();
		f.sources[0]!.onended?.();
		expect(f.sources[0]!.disconnected).toBe(true);
		expect(f.filters[0]!.disconnected).toBe(true);
		expect(f.gains[0]!.disconnected).toBe(true);
	});

	it('plays non-repeating deep-sand boot steps, pans remote players, and skips while suspended', () => {
		const f = fakeContext();
		const audio = createDeepSandAudio(
			{ bus: () => ({ ctx: f.ctx, out: f.out }) },
			{ random: () => 0.25 }
		);
		audio.warm();

		for (let i = 0; i < 6; i++) audio.step();
		expect(f.sources).toHaveLength(6);
		const ids = f.sources.map((s) => s.buffer!.id);
		for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
		expect(f.panners).toHaveLength(0);

		// Another player's step in deep sand gets distance gain and pan.
		audio.step(undefined, { gain: 0.5, pan: -0.6 });
		expect(f.panners).toHaveLength(1);
		expect(f.panners[0]!.pan).toBe(-0.6);
		f.sources.at(-1)!.onended?.();
		expect(f.panners[0]!.disconnected).toBe(true);

		// Suspended audio context plays no boot steps.
		const suspended = fakeContext('suspended');
		const quiet = createDeepSandAudio({
			bus: () => ({ ctx: suspended.ctx, out: suspended.out })
		});
		quiet.step();
		expect(suspended.sources).toHaveLength(0);
	});
});
