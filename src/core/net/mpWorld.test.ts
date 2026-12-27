import { describe, expect, it } from 'vitest';
import { EXPERIMENTS, experimentSearch } from '../experiments';
import { pickMpCoop, pickMpWorld } from './mpWorld';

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

describe('co-op waves are what everyone joins (#3291, kept by David)', () => {
	it('a plain link asks for them; only `?mpcoop=off` the quiet worlds, and `?mpworld=off` neither', () => {
		const picks = [
			'',
			'?mpcoop=',
			'?mpcoop=on',
			'?mpcoop=off',
			'?mpcoop=OFF&mpworld=on',
			'?mpworld=off',
			'?mpcoop=on&mpworld=off'
		].map(pickMpCoop);
		expect(picks).toEqual([true, true, true, false, false, false, false]);
	});

	it('have no Experimental switch, and a pick saved from one changes nothing', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'mpcoop')).toBe(false);
		expect(new URLSearchParams(experimentSearch('', { mpcoop: 'on' })).has('mpcoop')).toBe(false);
	});
});
