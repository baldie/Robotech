import { describe, expect, it } from 'vitest';
import { BURNER_GAIN, engineMix, JET_GAIN, pickEngineLevel } from './engine';
import { afterburnerLevel, BOOST_THRUST, thrustTarget } from '../exhaust/plume';

describe('engineMix', () => {
	it('plays the jet loop near its recorded pitch at the default half throttle', () => {
		expect(engineMix(thrustTarget(0.5, false)).jetRate).toBeCloseTo(1, 1);
	});

	it('raises the jet pitch and level with thrust', () => {
		const steps = [0, 0.25, 0.5, 0.75, 1].map((t) => engineMix(t));
		for (let i = 1; i < steps.length; i++) {
			expect(steps[i]!.jetRate).toBeGreaterThan(steps[i - 1]!.jetRate);
			expect(steps[i]!.jetGain).toBeGreaterThan(steps[i - 1]!.jetGain);
		}
		// Idle is quieter, never silent: the engine is still running.
		expect(steps[0]!.jetGain).toBeGreaterThan(0);
		expect(steps[4]!.jetGain).toBeCloseTo(JET_GAIN);
	});

	it('keeps the afterburner silent on the throttle alone, as the boost plumes stay dark', () => {
		expect(engineMix(thrustTarget(1, false)).burnerGain).toBe(0);
		expect(engineMix(BOOST_THRUST).burnerGain).toBeCloseTo(BURNER_GAIN);
	});

	it('drives the afterburner from the same level the boost plumes use, so sight and sound agree', () => {
		for (const t of [0.7, 0.8, 0.85, 0.9, 0.95, 1]) {
			expect(engineMix(t).burnerGain).toBeCloseTo(afterburnerLevel(t) * BURNER_GAIN);
		}
	});

	it('clamps thrust outside 0..1', () => {
		expect(engineMix(-1)).toEqual(engineMix(0));
		expect(engineMix(2)).toEqual(engineMix(1));
	});

	it('scales the gains, never the pitch, by the level', () => {
		const full = engineMix(1);
		const half = engineMix(1, 0.5);
		expect(half.jetRate).toBe(full.jetRate);
		expect(half.burnerRate).toBe(full.burnerRate);
		expect(half.jetGain).toBeCloseTo(full.jetGain / 2);
		expect(half.burnerGain).toBeCloseTo(full.burnerGain / 2);
	});
});

describe('pickEngineLevel', () => {
	it('defaults to unity', () => {
		expect(pickEngineLevel('')).toBe(1);
		expect(pickEngineLevel('?engine=loud')).toBe(1);
	});

	it('turns the engine off with ?engine=off', () => {
		expect(pickEngineLevel('?engine=off')).toBeNull();
	});

	it('reads ?engine=<dB> as a trim', () => {
		expect(pickEngineLevel('?engine=-6')).toBeCloseTo(0.501, 3);
		expect(pickEngineLevel('?engine=6')).toBeCloseTo(1.995, 3);
	});
});
