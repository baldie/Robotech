import { describe, expect, it } from 'vitest';
import { choice, toggle } from '../../core/experiments';
import { experimentRow } from './experiments';

const city = toggle({
	param: 'biome',
	on: 'city',
	label: 'Macross City',
	about: 'Fly over the city',
	issue: 216
});
const gravity = choice({
	param: 'gravity',
	label: 'Gravity',
	about: 'How it falls',
	issue: 254,
	options: [
		{ value: 'a', label: 'A · Fast' },
		{ value: 'b', label: 'B · Slow' }
	]
});

describe('an Experimental row (#255)', () => {
	it('shows a switch off, with its issue', () => {
		expect(experimentRow(city, '', {}, {})).toEqual({
			state: 'Off',
			checked: false,
			locked: false,
			pending: false,
			about: 'Fly over the city · #216'
		});
	});
	it('says a change waits for the reload', () => {
		const row = experimentRow(city, '', {}, { biome: 'city' });
		expect(row).toMatchObject({ state: 'On', checked: true, pending: true });
		expect(row.about).toBe('Fly over the city · #216 · on after reload');
	});
	it('says when it will turn off', () => {
		expect(experimentRow(city, '', { biome: 'city' }, {}).about).toBe(
			'Fly over the city · #216 · off after reload'
		);
	});
	it('locks a row the link holds, and names the link', () => {
		expect(experimentRow(city, '?biome=city', {}, {})).toEqual({
			state: 'On',
			checked: true,
			locked: true,
			pending: false,
			about: 'Fly over the city · #216 · set by the link (?biome=city)'
		});
	});
	it('shows a choice by its option, with no checked state', () => {
		expect(experimentRow(gravity, '', {}, {})).toMatchObject({ state: 'A · Fast', checked: null });
		expect(experimentRow(gravity, '', {}, { gravity: 'b' }).about).toBe(
			'How it falls · #254 · B · Slow after reload'
		);
	});
});
