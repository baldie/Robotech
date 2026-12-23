import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { pickMpWorld } from './mpWorld';

describe('mpworld (#2434)', () => {
	it('is off unless the link or the menu says on', () => {
		const picks = ['', '?mpworld=off', '?mpworld=on'].map(pickMpWorld);
		expect(picks).toEqual([false, false, true]);
	});

	it('is in the Experimental section, off as it ships', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'mpworld');
		expect(entry?.options.map((o) => o.value)).toEqual([null, 'on']);
	});
});
