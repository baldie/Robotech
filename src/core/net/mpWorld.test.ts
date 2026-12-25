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

describe('co-op waves wait behind their switch (#3030)', () => {
	it('only `?mpcoop=on` asks for them, and never without the shared world', () => {
		const picks = [
			'',
			'?mpcoop=',
			'?mpcoop=off',
			'?mpcoop=on&mpworld=off',
			'?mpcoop=on',
			'?mpcoop=ON&mpworld=on'
		].map(pickMpCoop);
		expect(picks).toEqual([false, false, false, false, true, true]);
	});

	it('is an Experimental switch, off by default, whose row says it needs the shared world', () => {
		const row = EXPERIMENTS.find((e) => e.param === 'mpcoop');
		expect(row).toMatchObject({
			label: 'Multiplayer: co-op waves',
			issue: 3030,
			options: [{ value: null }, { value: 'on' }]
		});
		expect(row!.about).toMatch(/shared world/);
	});
});
