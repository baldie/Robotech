import { describe, expect, it, vi } from 'vitest';
import { gearStepWarm } from './gearWarm';

// #3793: warm() ran once at import, before the AudioContext existed. Main must
// warm again on every step of a run that has the gear, so the clip is loaded by the cue.
describe('the gear sound is warmed each step (#3793)', () => {
	it('asks for the module and warms again on every step of a run with gear', () => {
		const warm = vi.fn();
		const ask = vi.fn();
		const gear = { warm, step: vi.fn() };
		gearStepWarm(gear, true, ask);
		gearStepWarm(gear, true, ask);
		expect(ask).toHaveBeenCalledTimes(2);
		expect(warm).toHaveBeenCalledTimes(2);
	});
	it('does nothing for a run without gear, or before the module is there', () => {
		const warm = vi.fn();
		const ask = vi.fn();
		gearStepWarm({ warm, step: vi.fn() }, false, ask);
		expect(() => gearStepWarm(null, true, ask)).not.toThrow();
		expect(warm).not.toHaveBeenCalled();
		expect(ask).toHaveBeenCalledTimes(1);
	});
});
