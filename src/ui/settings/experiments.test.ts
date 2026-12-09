import { describe, expect, it } from 'vitest';
import { choice, EXPERIMENTS, toggle } from '../../core/experiments';
import { experimentRow, focusAfterHide } from './experiments';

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

describe('the Experimental section as it ships (#302)', () => {
	it('offers only the undecided switches, all off on a fresh load', () => {
		const rows = EXPERIMENTS.map((e) => ({ label: e.label, ...experimentRow(e, '', {}, {}) }));
		expect(rows.map((r) => r.label)).toEqual([
			'AI behaviour editor',
			'Start in',
			'Protoculture',
			'Radar look',
			'Zentraedi hear you',
			'Spotted sting',
			'Alert marks',
			'Death',
			'Run meters',
			'Meter look',
			'Building facades'
		]);
		// "Start in" is a choice: its first option, the normal start (#392); so is
		// "Building facades", whose first option is the #419 pass that ships.
		for (const row of rows) {
			if (row.label === 'Start in')
				expect(row).toMatchObject({ state: 'Normal start', checked: null });
			else if (row.label === 'Building facades')
				expect(row).toMatchObject({ state: 'Framed and capped', checked: null });
			else if (row.label === 'Radar look')
				expect(row).toMatchObject({ state: 'A: Pulse', checked: null });
			else if (row.label === 'Spotted sting')
				expect(row).toMatchObject({ state: 'A: Drop', checked: null });
			else if (row.label === 'Alert marks')
				expect(row).toMatchObject({ state: 'A: Tag', checked: null });
			else if (row.label === 'Meter look')
				expect(row).toMatchObject({ state: 'A: Rows', checked: null });
			else expect(row).toMatchObject({ state: 'Off', checked: false });
		}
	});
	it('no longer offers the decided ones: the city, the autopilot, the tactical intruder, Guardian, and those of 2026-12-09', () => {
		const labels = EXPERIMENTS.map((e) => e.label);
		for (const gone of [
			'Macross City',
			'Autopilot and arrival',
			'Tactical intruder',
			'Guardian mode',
			'Battloid mode',
			'Follow the intruder in',
			'Stray salvo',
			'Light transforming fighter',
			'City levels',
			'Impact frames',
			'Plated hold walls',
			'Car colours',
			'Evacuation signs',
			'Speed lines',
			'Slipstream',
			'Enemy glint',
			'Pinpoint barrier'
		]) {
			expect(labels).not.toContain(gone);
		}
	});
});

describe('focusAfterHide (#290)', () => {
	it('keeps focus on the toggle that was changed', () => {
		expect(focusAfterHide([false, false, false], 1)).toBe(1);
	});

	it('moves to the next enabled row when that toggle cannot take focus', () => {
		expect(focusAfterHide([false, true, false], 1)).toBe(2);
		expect(focusAfterHide([false, true, true], 1)).toBe(0);
	});

	it('has nowhere to go when every row is locked', () => {
		expect(focusAfterHide([true, true], 0)).toBeNull();
		expect(focusAfterHide([], 0)).toBeNull();
	});
});
