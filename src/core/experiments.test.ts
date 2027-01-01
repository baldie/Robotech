import { describe, expect, it } from 'vitest';
import {
	choice,
	deviceExperiments,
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
import { cleanSpeedrunLink } from './score/speedrun';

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
	issue: 216,
	tag: 'sim'
});
const pilot = toggle({
	param: 'autopilot',
	on: 'on',
	label: 'Autopilot',
	about: 'Breach',
	issue: 200,
	tag: 'sim'
});
const gravity = choice({
	param: 'gravity',
	label: 'Gravity',
	about: 'How it falls',
	issue: 254,
	tag: 'sim',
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
		expect(stored).toEqual({});
		// A stale stored `biome: city` must not open the page in the city.
		expect(experimentSearch('', stored)).toBe('');
	});
	it('drops the AI editor and Start in entries, now debug links only (#1791)', () => {
		for (const stale of [{ aiedit: 'on' }, { at: 'inside' }, { at: 'chase' }, { at: 'normal' }]) {
			const stored = loadExperiments(memory(JSON.stringify(stale)));
			expect(stored).toEqual({});
			expect(experimentSearch('', stored)).toBe('');
			// The link still wins: the words keep working by hand.
			expect(experimentSearch('?at=chase', stored)).toBe('?at=chase');
		}
		const params = EXPERIMENTS.map((e) => e.param);
		for (const gone of ['aiedit', 'at']) expect(params).not.toContain(gone);
	});
	it('drops the switches decided on 2026-12-23: crossfire, the doll stare, the silence before the boom (#2846)', () => {
		const stale = { crossfire: 'on', dollstare: 'on', boomsilence: 'on' };
		const stored = loadExperiments(memory(JSON.stringify(stale)));
		expect(stored).toEqual({});
		expect(experimentSearch('', stored)).toBe('');
		const params = EXPERIMENTS.map((e) => e.param);
		for (const gone of Object.keys(stale)) expect(params).not.toContain(gone);
	});
	it('drops the Regis’s switch, hers in every Earth run since #4340: a stored pick does no harm', () => {
		const stored = loadExperiments(memory(JSON.stringify({ regis: 'on' })));
		expect(stored).toEqual({});
		// No word of it reaches the link, so the run still counts for Fastest runs.
		expect(cleanSpeedrunLink(experimentSearch('', stored))).toBe(true);
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('regis');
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
	it('drops the entries David kept on 2026-12-12 (#1027): tunnel, battle outside, tactics', () => {
		for (const stale of [
			{ tunnel: 'on' },
			{ skybattle: 'low' },
			{ skybattle: 'high' },
			{ tactics: 'off' },
			{ tactics: 'on' }
		]) {
			const stored = loadExperiments(memory(JSON.stringify(stale)));
			expect(stored).toEqual({});
			// No word reaches the link, so each boots as the kept standard.
			expect(experimentSearch('', stored)).toBe('');
		}
		const params = EXPERIMENTS.map((e) => e.param);
		for (const gone of ['tunnel', 'skybattle', 'tactics']) expect(params).not.toContain(gone);
	});
	it('drops the switches made standard in #919 (muffle, ship hits, every inside), harmlessly', () => {
		const stored = loadExperiments(
			memory(JSON.stringify({ muffle: 'on', shiphits: 'on', interiors: 'all' }))
		);
		expect(stored).toEqual({});
		// No word reaches the link: each is on by default now.
		expect(experimentSearch('', stored)).toBe('');
	});
	it('drops the five entries David kept on 2026-12-12 (#1082), harmlessly', () => {
		for (const stale of [
			{ footfeel: 'off' },
			{ cars: 'old' },
			{ raids: 'on' },
			{ beacon: 'on' },
			{ nearradar: 'off' },
			{ footfeel: 'off', cars: 'old', raids: 'on', beacon: 'on', nearradar: 'off' }
		]) {
			const stored = loadExperiments(memory(JSON.stringify(stale)));
			expect(stored).toEqual({});
			// No word reaches the link, so each boots as the kept standard: raids and the beacon on.
			expect(experimentSearch('', stored)).toBe('');
		}
		const params = EXPERIMENTS.map((e) => e.param);
		for (const gone of ['footfeel', 'cars', 'raids', 'beacon', 'nearradar'])
			expect(params).not.toContain(gone);
	});
	it('drops the four entries David kept on 2026-12-13 (#1176), harmlessly', () => {
		for (const stale of [
			{ lookaround: 'on' },
			{ hopcracks: 'on' },
			{ roads: 'old' },
			{ acunits: 'off' },
			{ lookaround: 'on', hopcracks: 'on', roads: 'old', acunits: 'off' }
		]) {
			const stored = loadExperiments(memory(JSON.stringify(stale)));
			expect(stored).toEqual({});
			// No word reaches the link, so each boots as the kept standard: look-around,
			// hop cracks, the Japanese street's road and the falling AC units all on.
			expect(experimentSearch('', stored)).toBe('');
		}
		const params = EXPERIMENTS.map((e) => e.param);
		for (const gone of ['lookaround', 'hopcracks', 'roads', 'acunits'])
			expect(params).not.toContain(gone);
	});
	it('drops the target acquire entry David kept on 2026-12-13 (#1326), harmlessly', () => {
		for (const stale of [{ acquire: 'on' }, { acquire: 'off' }, { acquire: 7 }]) {
			const stored = loadExperiments(memory(JSON.stringify(stale)));
			expect(stored).toEqual({});
			// No word reaches the link, so it boots as the kept standard: acquire on.
			expect(experimentSearch('', stored)).toBe('');
		}
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('acquire');
	});
	it('drops the local-server switch made standard in #1176, harmlessly', () => {
		for (const stale of [{ netloop: 'on' }, { netloop: 'off' }, { netloop: 42 }]) {
			const stored = loadExperiments(memory(JSON.stringify(stale)));
			expect(stored).toEqual({});
			// No word reaches the link: every run goes through the local server now.
			expect(experimentSearch('', stored)).toBe('');
		}
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('netloop');
	});
	it('drops the multiplayer tracer switches deleted by #1880 A (#1898), harmlessly', () => {
		// An old stored pick hung the launch on LOADING… (#1897) and turned the waves off (#1870).
		const old = { mptabs: 'on', mphost: 'on' };
		for (const stale of [old, { mptabs: 'on' }, { mphost: 'on' }]) {
			const stored = deviceExperiments(memory(JSON.stringify(stale)), true);
			expect(stored).toEqual({});
			// No word reaches the link, so the page boots the normal game: no city visit, waves on.
			expect(experimentSearch('', stored)).toBe('');
		}
		const params = EXPERIMENTS.map((e) => e.param);
		expect(params).not.toContain('mptabs');
		expect(params).not.toContain('mphost');
	});
	it('drops the ten entries David made standard on 2026-12-13 (#1252), harmlessly', () => {
		const old = {
			props: 'old',
			usefacing: 'off',
			bunkerdress: 'off',
			evacthings: 'old',
			relief: 'old',
			towers: 'old',
			depotstores: 'off',
			roofplant: 'old',
			checkpoints: 'off',
			alleys: 'off'
		};
		for (const stale of [old, ...Object.entries(old).map(([k, v]) => ({ [k]: v }))]) {
			const stored = loadExperiments(memory(JSON.stringify(stale)));
			expect(stored).toEqual({});
			// No word reaches the link, so each boots as the kept standard.
			expect(experimentSearch('', stored)).toBe('');
		}
		const params = EXPERIMENTS.map((e) => e.param);
		for (const gone of Object.keys(old)) expect(params).not.toContain(gone);
	});
	it('drops the radar map underlay switch made standard in #1302, harmlessly', () => {
		for (const value of ['off', 'on']) {
			const stored = loadExperiments(memory(JSON.stringify({ radarmap: value })));
			expect(stored).toEqual({});
			// No word reaches the link, so a stored "Marks only" boots with the map.
			expect(experimentSearch('', stored)).toBe('');
		}
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('radarmap');
	});
	it('drops the nine entries David kept on 2026-12-14 (#1385), harmlessly', () => {
		// Each stored as its old menu would have stored it: the non-default option.
		const old = {
			drive: 'on',
			canopy: 'soft',
			falldeath: 'off',
			reliefdamage: 'off',
			breakprops: 'old',
			holdjoin: 'off',
			transformers: 'on',
			shopfit: 'off',
			signs: 'old'
		};
		for (const stale of [old, ...Object.entries(old).map(([k, v]) => ({ [k]: v }))]) {
			const stored = loadExperiments(memory(JSON.stringify(stale)));
			expect(stored).toEqual({});
			// No word reaches the link, so each boots as the kept standard.
			expect(experimentSearch('', stored)).toBe('');
		}
		const params = EXPERIMENTS.map((e) => e.param);
		for (const gone of Object.keys(old)) expect(params).not.toContain(gone);
	});
	it('drops the space chase dressing, decided on #2440 and standard since #2457, harmlessly', () => {
		const stored = loadExperiments(memory(JSON.stringify({ spacedress: 'deck' })));
		expect(stored).toEqual({});
		expect(experimentSearch('', stored)).toBe('');
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('spacedress');
	});
	it('drops the ceiling dust switch made standard in #986, harmlessly', () => {
		const stored = loadExperiments(memory(JSON.stringify({ ceilingdust: 'on' })));
		expect(stored).toEqual({});
		// No word reaches the link: the dust is on by default now.
		expect(experimentSearch('', stored)).toBe('');
	});
	it('drops the removed Hits ring switch (#3735) and ignores an old link harmlessly', () => {
		const stored = loadExperiments(memory(JSON.stringify({ hitring: 'on' })));
		expect(stored).toEqual({});
		expect(experimentSearch('', stored)).toBe('');
		expect(experimentSearch('?hitring=on', stored)).toBe('?hitring=on');
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('hitring');
	});
	it('drops the Swing onto the Cyclone switch David kept on 2026-12-31 (#4181), harmlessly', () => {
		const stored = loadExperiments(memory(JSON.stringify({ legswing: 'on' })));
		expect(stored).toEqual({});
		// No word reaches the link: everyone swings a leg over now.
		expect(experimentSearch('', stored)).toBe('');
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('legswing');
	});
	it('drops the Arm blade switch David kept on 2026-12-31 (#4140), harmlessly', () => {
		const stored = loadExperiments(memory(JSON.stringify({ armblade: 'on' })));
		expect(stored).toEqual({});
		// No word reaches the link: everyone has the blade now.
		expect(experimentSearch('', stored)).toBe('');
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('armblade');
	});
	it('drops the sun goes down switch David kept on 2026-12-31 (#4318, #4344), harmlessly', () => {
		for (const pick of ['on', 'off']) {
			const stored = loadExperiments(memory(JSON.stringify({ sundown: pick })));
			expect(stored).toEqual({});
			// No word reaches the link: the sun goes down on Earth for everyone now.
			expect(experimentSearch('', stored)).toBe('');
		}
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('sundown');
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
	// The registry changes with every feature on trial, so these check what
	// every entry must be rather than listing them: adding one needs no edit here.
	it('gives every entry a unique URL word, a label, a line and an issue', () => {
		const params = EXPERIMENTS.map((e) => e.param);
		expect(params.length).toBeGreaterThan(0);
		expect(new Set(params).size).toBe(params.length);
		for (const e of EXPERIMENTS) {
			expect(e.param, e.param).toMatch(/^[a-z][a-z0-9]*$/);
			expect(e.label.trim().length, e.param).toBeGreaterThan(0);
			expect(e.about.trim().length, e.param).toBeGreaterThan(0);
			expect(Number.isInteger(e.issue) && e.issue > 0, e.param).toBe(true);
		}
	});
	it('ships everything off: each entry defaults to today, its first option, with no word in the link', () => {
		for (const e of EXPERIMENTS) {
			expect(e.options.length, e.param).toBeGreaterThanOrEqual(2);
			expect(e.options[0]!.value, e.param).toBeNull();
			const words = e.options.slice(1).map((o) => o.value);
			for (const word of words) expect(word, e.param).toMatch(/^[a-z0-9]+$/);
			expect(new Set(words).size, e.param).toBe(words.length);
			if (e.kind === 'switch') expect(e.options.map((o) => o.label)).toEqual(['Off', 'On']);
			expect(experimentState(e, '', {}).index, e.param).toBe(0);
		}
	});
	it('no longer offers what David has decided or removed', () => {
		const params = EXPERIMENTS.map((e) => e.param);
		// Decided, and how the game plays now (alphabetical: add yours in its
		// place). Guardian (#251), the city reached through the arrival (#216,
		// #215), the tactical intruder (#192), Battloid (#219), the guide in
		// (#226), impact frames (#263), the city's levels (#297), the lite fighter
		// (#258), the stray salvo (#262), car colours (#366), plated walls (#368),
		// evacuation signs (#376), enemy glint (#268), slipstream (#267), speed
		// lines (#270), the pinpoint barrier (#265), the radar's look (#434), the
		// facades (#432), the meters' look (#461), the Miss Macross billboard (#271),
		// protoculture (#361), the alert marks and spotted sting (#469), the
		// dumbfire crate's look (#445, replaced by David's model in #539), and
		// death, the spare, the run meters, building destruction and the battle
		// pods (#619), Minmei's cassette (#623), the gun fire look (#608 A,
		// Kanada kept, #638), and repair (#605 A).
		for (const decided of [
			'alertmark',
			'autopilot',
			'barrier',
			'barrieraudio',
			'battloid',
			'bigger',
			'billboard',
			'biome',
			'breakables',
			'buildings',
			'carcolours',
			'cassette',
			'catapultsteam',
			'death',
			'deckstrobes',
			'dumbcrate',
			'enemy',
			'evacuation',
			'facades',
			'foot',
			'glass',
			'glint',
			'gunfx',
			'guardian',
			'herolite',
			'hitring',
			'impact',
			'interiors',
			'levels',
			'meterlook',
			'meters',
			'muffle',
			'office',
			'plated',
			'pods',
			'protoculture',
			'radar',
			'repair',
			'scent',
			'shiphits',
			'slipstream',
			'spare',
			'speedlines',
			'sting',
			'stray',
			'sundown',
			'wingtiptrails'
		]) {
			expect(params).not.toContain(decided);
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
	it('ignores a stored On foot (or glass, breakables, office, billboard, protoculture) the menu used to offer', () => {
		const old = JSON.stringify({
			foot: 'on',
			glass: 'on',
			breakables: 'on',
			office: 'on',
			billboard: 'on',
			protoculture: 'on'
		});
		expect(loadExperiments(memory(old), EXPERIMENTS)).toEqual({});
		expect(experimentSearch('?biome=city', { foot: 'on' }, EXPERIMENTS)).toBe('?biome=city');
	});
	it('ignores a stored hearing, car alarm or waves switch: all three are standard now (#545)', () => {
		const old = JSON.stringify({ hear: 'on', caralarm: 'on', waves: 'on', biome: 'city' });
		expect(loadExperiments(memory(old), EXPERIMENTS)).toEqual({});
		expect(experimentSearch('', { hear: 'on', caralarm: 'on', waves: 'on' }, EXPERIMENTS)).toBe('');
		for (const param of ['hear', 'caralarm', 'waves'])
			expect(EXPERIMENTS.some((e) => e.param === param)).toBe(false);
	});
	it('ignores a stored Death, Spare Veritech, Run meters, Building destruction or Battle pods switch: standard now (#619)', () => {
		const five = { death: 'on', spare: 'on', meters: 'on', buildings: 'on', pods: 'on' };
		expect(loadExperiments(memory(JSON.stringify(five)), EXPERIMENTS)).toEqual({});
		expect(experimentSearch('', five, EXPERIMENTS)).toBe('');
		for (const param of Object.keys(five))
			expect(EXPERIMENTS.some((e) => e.param === param)).toBe(false);
	});
	it('ignores a stored Gun fire look: Kanada is standard (#608 A, #638), clean only by link', () => {
		const old = { gunfx: 'kanada' };
		expect(loadExperiments(memory(JSON.stringify(old)), EXPERIMENTS)).toEqual({});
		expect(loadExperiments(memory(JSON.stringify({ gunfx: 'clean' })), EXPERIMENTS)).toEqual({});
		expect(experimentSearch('', { gunfx: 'clean' }, EXPERIMENTS)).toBe('');
		expect(EXPERIMENTS.some((e) => e.param === 'gunfx')).toBe(false);
	});
	it('ignores a stored Wings sweep on boost pick: standard now (#3021)', () => {
		const old = { wingsweep: 'on' };
		expect(loadExperiments(memory(JSON.stringify(old)), EXPERIMENTS)).toEqual({});
		expect(experimentSearch('', old, EXPERIMENTS)).toBe('');
		expect(EXPERIMENTS.some((e) => e.param === 'wingsweep')).toBe(false);
	});

	it('ignores a stored Chat, Catapult crouch, Meter background or Feet steer pick: standard now (#3020)', () => {
		const old = { mpchat: 'on', crouch: 'on', meterbg: 'invisible', feetsteer: 'on' };
		expect(loadExperiments(memory(JSON.stringify(old)), EXPERIMENTS)).toEqual({});
		expect(experimentSearch('', old, EXPERIMENTS)).toBe('');
		for (const param of Object.keys(old))
			expect(EXPERIMENTS.some((e) => e.param === param)).toBe(false);
	});
	it("ignores a stored Minmei's cassette switch: standard now (#623)", () => {
		const old = { cassette: 'on' };
		expect(loadExperiments(memory(JSON.stringify(old)), EXPERIMENTS)).toEqual({});
		expect(experimentSearch('', old, EXPERIMENTS)).toBe('');
		expect(EXPERIMENTS.some((e) => e.param === 'cassette')).toBe(false);
	});
	it('ignores a stored Repair switch: standard now (#605 A)', () => {
		const old = { repair: 'on' };
		expect(loadExperiments(memory(JSON.stringify(old)), EXPERIMENTS)).toEqual({});
		expect(experimentSearch('', old, EXPERIMENTS)).toBe('');
		expect(EXPERIMENTS.some((e) => e.param === 'repair')).toBe(false);
	});
	it('ignores a stored Cyclone engine pick, any of them: Glass is standard now (#3307)', () => {
		for (const pick of ['car', 'throb', 'glass', 'wire']) {
			const old = { cyclonehum: pick };
			expect(loadExperiments(memory(JSON.stringify(old)), EXPERIMENTS)).toEqual({});
			expect(experimentSearch('', old, EXPERIMENTS)).toBe('');
		}
		expect(EXPERIMENTS.some((e) => e.param === 'cyclonehum')).toBe(false);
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

describe('stored picks on a locked device (#1597)', () => {
	const registry = [city, pilot];
	it('ignores stored picks when locked: the shipped defaults', () => {
		expect(deviceExperiments(memory('{"biome":"city"}'), false, registry)).toEqual({});
	});
	it('keeps stored picks when unlocked', () => {
		expect(deviceExperiments(memory('{"biome":"city"}'), true, registry)).toEqual({
			biome: 'city'
		});
	});
	it('still applies URL words when locked', () => {
		const stored = deviceExperiments(memory('{"autopilot":"on"}'), false, registry);
		expect(experimentSearch('?biome=city', stored, registry)).toBe('?biome=city');
		expect(experimentState(city, '?biome=city', stored).index).toBe(1);
	});
});

describe('removed model previews (#3184)', () => {
	it('are not in the menu, and a pick saved on a device no longer reaches the link', () => {
		for (const param of ['cycloneshow', 'scoutshow']) {
			expect(EXPERIMENTS.some((e) => e.param === param)).toBe(false);
		}
		const saved = JSON.stringify({ cycloneshow: 'on', scoutshow: 'on' });
		const stored = loadExperiments(memory(saved));
		expect(stored).toEqual({});
		expect(experimentSearch('?biome=earth', stored)).toBe('?biome=earth');
	});
});
