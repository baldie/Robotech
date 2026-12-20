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
	it('caps active voices to 1 on lowPower and routes through engine bus', () => {
		const { ctx, raw, oscillators } = fakeContext(10);
		const out = {} as AudioNode;
		const engine = {
			bus: () => ({ ctx, out, outside: out })
		};
		const audio = createCasingsAudio(engine as never, { lowPower: true, random: () => 0.5 });

		// Trigger first cascade
		audio.frame({
			nowMs: 1000,
			fired: 3,
			form: 'guardian',
			inCity: true,
			heightM: 3,
			surface: 'concrete'
		});
		audio.frame({
			nowMs: 1000 + CASINGS.burstReleaseMs,
			fired: 0,
			form: 'guardian',
			inCity: true,
			heightM: 3,
			surface: 'concrete'
		});
		const afterFirst = oscillators.length;
		expect(afterFirst).toBeGreaterThan(0);

		// While first voice is still active on ctx.currentTime, a second cascade past cooldown is capped at 1 voice
		const t2 = 1000 + CASINGS.burstReleaseMs + CASINGS.cooldownMs + 10;
		audio.frame({
			nowMs: t2,
			fired: 3,
			form: 'guardian',
			inCity: true,
			heightM: 3,
			surface: 'concrete'
		});
		audio.frame({
			nowMs: t2 + CASINGS.burstReleaseMs,
			fired: 0,
			form: 'guardian',
			inCity: true,
			heightM: 3,
			surface: 'concrete'
		});
		expect(oscillators.length).toBe(afterFirst);

		// Advance ctx.currentTime past the first cascade; now a new cascade plays
		raw.currentTime = 12;
		const t3 = t2 + CASINGS.burstReleaseMs + CASINGS.cooldownMs + 10;
		audio.frame({
			nowMs: t3,
			fired: 3,
			form: 'guardian',
			inCity: true,
			heightM: 3,
			surface: 'concrete'
		});
		audio.frame({
			nowMs: t3 + CASINGS.burstReleaseMs,
			fired: 0,
			form: 'guardian',
			inCity: true,
			heightM: 3,
			surface: 'concrete'
		});
		expect(oscillators.length).toBeGreaterThan(afterFirst);
	});
});
