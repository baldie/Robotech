import { describe, expect, it } from 'vitest';
import { choice, EXPERIMENTS, toggle } from '../../core/experiments';
import { experimentRow, experimentRows, focusAfterHide } from './experiments';

const city = toggle({
	param: 'biome',
	on: 'city',
	label: 'Macross City',
	about: 'Fly over the city',
	issue: 216,
	tag: 'sim'
});
const gravity = choice({
	param: 'gravity',
	label: 'Gravity',
	about: 'How it falls',
	issue: 254,
	tag: 'sim',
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
	// Built from the registry, so these hold for whatever is on trial: adding
	// an entry needs no edit here.
	it('renders one row per entry, in the registry’s order', () => {
		const rows = experimentRows(EXPERIMENTS, '', {}, {});
		expect(rows.map((r) => r.param)).toEqual(EXPERIMENTS.map((e) => e.param));
		expect(rows.map((r) => r.label)).toEqual(EXPERIMENTS.map((e) => e.label));
		expect(new Set(rows.map((r) => r.label)).size).toBe(rows.length);
	});
	it('shows each one at today on a fresh load: switches off, choices on their first option', () => {
		const rows = experimentRows(EXPERIMENTS, '', {}, {});
		EXPERIMENTS.forEach((e, i) => {
			const row = rows[i]!;
			expect(row, e.param).toMatchObject({
				state: e.options[0]!.label,
				checked: e.kind === 'switch' ? false : null,
				locked: false,
				pending: false
			});
			expect(row.about, e.param).toContain(`#${e.issue}`);
		});
	});
	it('no longer offers the decided ones (alphabetical: add yours in its place)', () => {
		const labels = EXPERIMENTS.map((e) => e.label);
		for (const gone of [
			'Autopilot and arrival',
			'Battle outside',
			'Battloid grapple, carry and throw',
			'Battloid mode',
			'Boost wake',
			'Building facades',
			'Car colours',
			'City levels',
			'Dumbfire crate',
			'Enemy glint',
			'Evacuation signs',
			'Follow the intruder in',
			'Frame capture',
			'Guardian mode',
			'Impact frames',
			'Light transforming fighter',
			'Macross City',
			'Meter look',
			'Miss Macross billboard',
			'Officer and boss tactics',
			'Pinpoint barrier',
			'Plated hold walls',
			'Protoculture',
			'Radar look',
			'Slipstream',
			'Speed lines',
			'Stray salvo',
			'Tactical intruder',
			'Tunnel'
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
