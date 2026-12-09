import { describe, expect, it } from 'vitest';
import {
	choice,
	EXPERIMENTS,
	EXPERIMENTS_KEY,
	experimentSearch,
	experimentState,
	loadExperiments,
	needsReload,
	saveExperiments,
	stepExperiment,
	toggle,
	type Experiment
} from './experiments';

function memory(initial?: string) {
	const data = new Map<string, string>();
	if (initial !== undefined) data.set(EXPERIMENTS_KEY, initial);
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value)
	};
}

const city = toggle({
	param: 'biome',
	on: 'city',
	label: 'Macross City',
	about: 'City',
	issue: 216
});
const pilot = toggle({
	param: 'autopilot',
	on: 'on',
	label: 'Autopilot',
	about: 'Breach',
	issue: 200
});
const gravity = choice({
	param: 'gravity',
	label: 'Gravity',
	about: 'How it falls',
	issue: 254,
	options: [
		{ value: 'a', label: 'A' },
		{ value: 'b', label: 'B' },
		{ value: 'c', label: 'C' }
	]
});
const registry: readonly Experiment[] = [city, pilot, gravity];

describe('switches David has decided (#302)', () => {
	it('drops what a player stored for them: the city, the autopilot and the tactical intruder', () => {
		const store = memory(
			JSON.stringify({ biome: 'city', autopilot: 'on', enemy: 'utility', at: 'inside' })
		);
		const stored = loadExperiments(store);
		expect(stored).toEqual({ at: 'inside' });
		// A stale stored `biome: city` must not open the page in the city.
		expect(experimentSearch('', stored)).toBe('?at=inside');
	});
	it('drops the switches decided on 2026-12-09, standard or removed, harmlessly', () => {
		const stale = {
			battloid: 'on',
			scent: 'on',
			impact: 'on',
			levels: 'on',
			herolite: 'on',
			stray: 'on'
		};
		const stored = loadExperiments(memory(JSON.stringify(stale)));
		expect(stored).toEqual({});
		// Nothing reaches the link: the stray salvo is gone, the rest need no word.
		expect(experimentSearch('', stored)).toBe('');
	});
});

describe('the experiment registry (#255)', () => {
	it('builds a switch as two options, off first: off is today, the link has no word', () => {
		expect(city.options).toEqual([
			{ value: null, label: 'Off' },
			{ value: 'city', label: 'On' }
		]);
	});
	it('builds a choice with its first option as today: no word in the link', () => {
		expect(gravity.options.map((o) => o.value)).toEqual([null, 'b', 'c']);
		expect(gravity.options[0]!.label).toBe('A');
	});
	it('ships the features on trial today, all off', () => {
		const params = EXPERIMENTS.map((e) => e.param);
		// Only what is still undecided: the building interiors (#217, ?at=inside),
		// kept until the pilot can walk round the city (David, 2026-12-09),
		// the protoculture pickups (#361),
		// and the run meters with their look (#442), and the car alarms (#430),
		// and the Miss Macross billboard (#271), and the Zentraedi hearing you,
		// its sting and its marks (#449), and the waves (#447).
		expect([...params].sort()).toEqual([
			'aiedit',
			'alertmark',
			'at',
			'billboard',
			'caralarm',
			'death',
			'hear',
			'meterlook',
			'meters',
			'protoculture',
			'sting',
			'waves'
		]);
		// Decided, and how the game plays now: Guardian (#251), the city reached
		// through the arrival (#216, #215), the tactical intruder (#192); and on
		// 2026-12-09 Battloid (#219), the guide in (#226), impact frames (#263),
		// the city's levels (#297), the lite fighter on low power only (#258) and
		// the stray salvo, removed (#262); and the car colours (#366), plated hold
		// walls (#368), evacuation signs (#376), enemy glint (#268), slipstream (#267)
		// speed lines (#270) and the pinpoint barrier (#265), now standard; and the
		// radar's pulse look (#434) and the framed facades (#432).
		for (const decided of [
			'guardian',
			'biome',
			'autopilot',
			'enemy',
			'battloid',
			'scent',
			'impact',
			'levels',
			'herolite',
			'stray',
			'carcolours',
			'plated',
			'evacuation',
			'glint',
			'slipstream',
			'speedlines',
			'barrier',
			'glass',
			'breakables',
			'foot',
			'office',
			'radar',
			'facades'
		]) {
			expect(params).not.toContain(decided);
		}
		expect(new Set(params).size).toBe(params.length);
		for (const e of EXPERIMENTS) {
			expect(e.options[0]!.value, e.param).toBeNull();
			expect(e.issue, e.param).toBeGreaterThan(0);
			expect(e.label.length, e.param).toBeGreaterThan(0);
			expect(e.about.length, e.param).toBeGreaterThan(0);
		}
	});
});

describe('stored experiments', () => {
	it('starts empty: every experiment off', () => {
		expect(loadExperiments(memory(), registry)).toEqual({});
	});
	it('round-trips through the store', () => {
		const store = memory();
		saveExperiments(store, { biome: 'city', gravity: 'c' });
		expect(loadExperiments(store, registry)).toEqual({ biome: 'city', gravity: 'c' });
	});
	it('drops what the registry no longer offers: a removed toggle, a value it never had', () => {
		const store = memory(
			JSON.stringify({ biome: 'city', guardian: 'on', gravity: 'z', autopilot: 1 })
		);
		expect(loadExperiments(store, registry)).toEqual({ biome: 'city' });
	});
	it('ignores a stored On foot (or glass, breakables, office) the menu used to offer', () => {
		const old = JSON.stringify({ foot: 'on', glass: 'on', breakables: 'on', office: 'on' });
		expect(loadExperiments(memory(old), EXPERIMENTS)).toEqual({});
		expect(experimentSearch('?biome=city', { foot: 'on' }, EXPERIMENTS)).toBe('?biome=city');
	});
	it('reads a corrupt, blocked or missing store as empty, and never throws', () => {
		expect(loadExperiments(memory('{nope'), registry)).toEqual({});
		expect(loadExperiments(memory('"city"'), registry)).toEqual({});
		expect(loadExperiments(memory('null'), registry)).toEqual({});
		expect(loadExperiments(null, registry)).toEqual({});
		const refusing = {
			getItem: () => {
				throw new Error('SecurityError');
			},
			setItem: () => {
				throw new Error('QuotaExceededError');
			}
		};
		expect(loadExperiments(refusing, registry)).toEqual({});
		expect(() => saveExperiments(refusing, { biome: 'city' })).not.toThrow();
	});
});

describe('experimentSearch: what the game boots with', () => {
	it('is the link unchanged when nothing is stored', () => {
		expect(experimentSearch('?intro=0', {}, registry)).toBe('?intro=0');
		expect(experimentSearch('', {}, registry)).toBe('');
	});
	it('adds each stored experiment as its link word', () => {
		const search = new URLSearchParams(
			experimentSearch('?intro=0', { biome: 'city', gravity: 'b' }, registry)
		);
		expect(search.get('intro')).toBe('0');
		expect(search.get('biome')).toBe('city');
		expect(search.get('gravity')).toBe('b');
		expect(search.get('autopilot')).toBeNull();
	});
	it('lets the link win: a debug alias holds for the visit, whatever is stored', () => {
		const search = new URLSearchParams(
			experimentSearch('?biome=space&autopilot=off', { biome: 'city', autopilot: 'on' }, registry)
		);
		expect(search.get('biome')).toBe('space');
		expect(search.get('autopilot')).toBe('off');
	});
	it('ignores what the registry does not offer', () => {
		expect(experimentSearch('', { guardian: 'on' }, registry)).toBe('');
	});
	it('starts with ? whenever it says anything', () => {
		expect(experimentSearch('', { biome: 'city' }, registry)).toBe('?biome=city');
	});
});

describe('experimentState: what the menu shows', () => {
	it('shows the stored option, unlocked', () => {
		expect(experimentState(city, '', { biome: 'city' })).toEqual({ index: 1, link: null });
		expect(experimentState(city, '', {})).toEqual({ index: 0, link: null });
	});
	it("shows the link's word, locked, when the link says one", () => {
		expect(experimentState(city, '?biome=city', {})).toEqual({ index: 1, link: '?biome=city' });
		expect(experimentState(city, '?biome=space', { biome: 'city' })).toEqual({
			index: 0,
			link: '?biome=space'
		});
		expect(experimentState(gravity, '?gravity=c', {})).toEqual({ index: 2, link: '?gravity=c' });
	});
	it("matches the link's word as the pickers do: trimmed, any case", () => {
		expect(experimentState(city, '?biome=%20CITY', {}).index).toBe(1);
		expect(experimentState(pilot, '?autopilot=ON', {}).index).toBe(1);
	});
	it('reads a word no option has as today', () => {
		expect(experimentState(pilot, '?autopilot=yes', { autopilot: 'on' }).index).toBe(0);
	});
});

describe('stepExperiment: a tap', () => {
	it('flips a switch on and off, storing nothing for off', () => {
		const on = stepExperiment({}, city);
		expect(on).toEqual({ biome: 'city' });
		expect(stepExperiment(on, city)).toEqual({});
	});
	it('steps a choice through its options and back to the first', () => {
		let stored = {};
		const seen: (string | undefined)[] = [];
		for (let i = 0; i < 3; i++) {
			stored = stepExperiment(stored, gravity);
			seen.push((stored as Record<string, string>)['gravity']);
		}
		expect(seen).toEqual(['b', 'c', undefined]);
	});
	it('leaves the other experiments alone', () => {
		expect(stepExperiment({ autopilot: 'on' }, city)).toEqual({ autopilot: 'on', biome: 'city' });
	});
});

describe('needsReload: the change waits for a reload', () => {
	it('is false until a tap changes what the next boot would run', () => {
		expect(needsReload('', {}, {}, registry)).toBe(false);
		expect(needsReload('', {}, { biome: 'city' }, registry)).toBe(true);
		expect(needsReload('', { biome: 'city' }, { biome: 'city' }, registry)).toBe(false);
	});
	it('is false when tapped back to what is running', () => {
		const booted = { gravity: 'b' };
		const back = stepExperiment(stepExperiment(stepExperiment(booted, gravity), gravity), gravity);
		expect(needsReload('', booted, back, registry)).toBe(false);
	});
	it('is false for a change the link overrides anyway', () => {
		expect(needsReload('?biome=space', {}, { biome: 'city' }, registry)).toBe(false);
	});
});
