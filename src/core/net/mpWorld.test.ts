import { describe, expect, it } from 'vitest';
import { EXPERIMENTS, experimentSearch } from '../experiments';
import { pickMpWorld } from './mpWorld';

describe('the shared world is the multiplayer everyone joins (#3023, kept by David)', () => {
	it('a plain link lists the shared worlds, and only `?mpworld=off` the relay’s', () => {
		const picks = ['', '?mpworld=on', '?mpworld=', '?mpworld=off', '?mpworld=OFF'].map(pickMpWorld);
		expect(picks).toEqual([true, true, true, false, false]);
	});

	it('has no Experimental switch, and a pick saved from one changes nothing', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'mpworld')).toBe(false);
		expect(new URLSearchParams(experimentSearch('', { mpworld: 'on' })).has('mpworld')).toBe(false);
	});
});
