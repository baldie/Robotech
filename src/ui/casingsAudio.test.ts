import { describe, expect, it, vi } from 'vitest';
import { CASINGS, type CasingCascade } from '../core/audio/casings';
import { createCasingsAudio, playCasingCascade } from './casingsAudio';

function fakeContext(currentTime = 10) {
	const oscillators: {
		type: string;
		frequency: { value: number; setValueAtTime: ReturnType<typeof vi.fn> };
		connect: ReturnType<typeof vi.fn>;
		disconnect: ReturnType<typeof vi.fn>;
		start: ReturnType<typeof vi.fn>;
		stop: ReturnType<typeof vi.fn>;
		onended: (() => void) | null;
	}[] = [];
	const filters: {
		type: string;
		frequency: { value: number };
		Q: { value: number };
		connect: ReturnType<typeof vi.fn>;
		disconnect: ReturnType<typeof vi.fn>;
	}[] = [];
	const gains: {
		gain: {
			value: number;
			setValueAtTime: ReturnType<typeof vi.fn>;
			linearRampToValueAtTime: ReturnType<typeof vi.fn>;
			exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
		};
		connect: ReturnType<typeof vi.fn>;
		disconnect: ReturnType<typeof vi.fn>;
	}[] = [];

	const ctx = {
		currentTime,
		createOscillator: vi.fn(() => {
			const osc = {
				type: 'sine',
				frequency: { value: 440, setValueAtTime: vi.fn() },
				connect: vi.fn(),
				disconnect: vi.fn(),
				start: vi.fn(),
				stop: vi.fn(),
				onended: null as (() => void) | null
			};
			oscillators.push(osc);
			return osc;
		}),
		createBiquadFilter: vi.fn(() => {
			const f = {
				type: 'lowpass',
				frequency: { value: 1000 },
				Q: { value: 1 },
				connect: vi.fn(),
				disconnect: vi.fn()
			};
			filters.push(f);
			return f;
		}),
		createGain: vi.fn(() => {
			const g = {
				gain: {
					value: 0,
					setValueAtTime: vi.fn(),
					linearRampToValueAtTime: vi.fn(),
					exponentialRampToValueAtTime: vi.fn()
				},
				connect: vi.fn(),
				disconnect: vi.fn()
			};
			gains.push(g);
			return g;
		})
	};
	return { ctx: ctx as unknown as AudioContext, raw: ctx, oscillators, filters, gains };
}

const SAMPLE_CASCADE: CasingCascade = {
	surface: 'concrete',
	gain: 0.25,
	pings: [
		{ delayS: 0.05, freqHz: 1600, gain: 0.9, bounces: 2, brightness: 1 },
		{ delayS: 0.11, freqHz: 1720, gain: 0.8, bounces: 2, brightness: 1 },
		{ delayS: 0.18, freqHz: 1520, gain: 0.7, bounces: 2, brightness: 1 }
	]
};

describe('playCasingCascade', () => {
	it('schedules bandpass-filtered metallic pings and disconnects on onended', () => {
		const { ctx, oscillators, filters, gains } = fakeContext(5);
		const out = {} as AudioNode;
		const dur = playCasingCascade(ctx, out, 5, SAMPLE_CASCADE);
		expect(dur).toBeGreaterThan(0);
		expect(dur).toBeLessThan(0.8);
		expect(filters.length).toBeGreaterThan(0);
		expect(filters.every((f) => f.type === 'bandpass')).toBe(true);
		expect(oscillators.length).toBeGreaterThanOrEqual(SAMPLE_CASCADE.pings.length * 2);
		const withOnEnded = oscillators.find((o) => o.onended !== null);
		expect(withOnEnded).toBeDefined();
		withOnEnded!.onended!();
		expect(gains[0]!.disconnect).toHaveBeenCalled();
	});
});

describe('createCasingsAudio', () => {
	const strike = { at: { x: 0, y: 0, z: 0 }, speed: 6, first: true };

	it('plays a ping per strike, up to the voice cap, on the engine bus', () => {
		const { ctx, raw, oscillators } = fakeContext(10);
		const out = {} as AudioNode;
		const engine = { bus: () => ({ ctx, out, outside: out }) };
		const audio = createCasingsAudio(engine as never, { lowPower: true, random: () => 0.5 });

		audio.strikes([strike], 'concrete', 4);
		const one = oscillators.length;
		expect(one).toBeGreaterThan(0);

		// Past the low-power cap, the rest of the frame's strikes are dropped.
		audio.strikes(Array(10).fill(strike), 'concrete', 4);
		expect(oscillators.length).toBe(one * CASINGS.voices.lowPower);

		// Once those have rung out, new strikes are heard again.
		raw.currentTime = 12;
		audio.strikes([strike], 'concrete', 4);
		expect(oscillators.length).toBe(one * (CASINGS.voices.lowPower + 1));
	});

	it('is silent with the pod too high above the floor', () => {
		const { ctx, oscillators } = fakeContext(10);
		const out = {} as AudioNode;
		const audio = createCasingsAudio({ bus: () => ({ ctx, out }) } as never, { lowPower: false });
		audio.strikes([strike], 'concrete', Infinity);
		expect(oscillators).toHaveLength(0);
	});
});
