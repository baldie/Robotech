// Start with Alpha Fighter (#4509): the Dev section's switch, and the Earth run it opens.
import { describe, expect, it } from 'vitest';
import { continueSearch, titleReturnUrl } from './continue/continue';
import { ALPHA_FLIGHT } from './earth/alphaFlight';
import { end, fly, jetOf, phaseOf } from './earth/alphaFlight.checks';
import { ALPHA_HANGAR, atHangar } from './earth/alphaHangar';
import { begin, rulesFor } from './earth/invidWaves.checks';
import { startRun } from './net/start';
import { applyHit, useOffer } from './run';
import { cleanSpeedrunLink } from './score/speedrun';
import {
	loadStartAlpha,
	pickStartAlpha,
	saveStartAlpha,
	START_ALPHA_KEY,
	startAlphaRow,
	startAlphaSearch
} from './startAlpha';
import { START_BIOMES, startBiomeSearch } from './startBiome';
import { startWaveSearch } from './startWave';

function memory(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		removeItem: (key: string) => void data.delete(key)
	};
}
const blocked = () => {
	throw new Error('blocked');
};
const refusing = { getItem: blocked, setItem: blocked, removeItem: blocked };
const earth = startBiomeSearch('', 'earth');
const word = (search: string, name: string) => new URLSearchParams(search).get(name);

describe('the switch, stored (#4509)', () => {
	it('is off by default, and kept on an unlocked device only', () => {
		const store = memory();
		expect(loadStartAlpha(store, true)).toBe(false);
		saveStartAlpha(store, true);
		expect(loadStartAlpha(store, true)).toBe(true);
		expect(loadStartAlpha(store, false)).toBe(false);
		saveStartAlpha(store, false);
		expect(store.data.size).toBe(0);
		for (const odd of [null, refusing, memory({ [START_ALPHA_KEY]: 'yes' })])
			expect(loadStartAlpha(odd, true)).toBe(false);
		expect(() => saveStartAlpha(refusing, true)).not.toThrow();
	});
});

describe('the query it boots with (#4509)', () => {
	it('reaches every start on Earth, in town, and nowhere else; off, no start changes', () => {
		for (const { id } of START_BIOMES) {
			const search = startBiomeSearch('?seed=4', id);
			const out = startAlphaSearch(search, true);
			if (['earth', 'yard', 'opening'].includes(id)) {
				expect(pickStartAlpha(out), id).toBe(true);
				expect([word(out, 'at'), word(out, 'alphahives'), word(out, 'seed')]).toEqual([
					'chase',
					'on',
					'4'
				]);
			} else expect(out, id).toBe(search);
			expect(startAlphaSearch(search, false), id).toBe(search);
			expect(pickStartAlpha(search), id).toBe(false);
		}
		// A visit to the town has no waves, and no such start.
		expect(pickStartAlpha(startAlphaSearch('?biome=earth', true))).toBe(false);
	});

	it('goes with Start on Wave #, and gives way to the link', () => {
		expect(word(startAlphaSearch(startWaveSearch(earth, 5), true), 'wave')).toBe('5');
		for (const no of ['&startalpha=off', '&alphahives=off'])
			expect(startAlphaSearch(earth + no, true)).toBe(earth + no);
		expect(pickStartAlpha(startAlphaSearch(`${earth}&startalpha=on`, false))).toBe(true);
	});

	it('is no speedrun, and is carried on to no other start', () => {
		const search = startAlphaSearch(earth, true);
		expect(cleanSpeedrunLink(search)).toBe(false);
		expect(pickStartAlpha(continueSearch(search))).toBe(false);
		expect(titleReturnUrl('/', search)).not.toContain('startalpha');
	});
});

describe('the menu row (#4509)', () => {
	const off = { biome: 'earth', alpha: false } as const;
	it('offers the reload only when the next run would start otherwise', () => {
		expect(startAlphaRow('', off, off)).toMatchObject({ checked: false, pending: false });
		const on = startAlphaRow('', off, { ...off, alpha: true });
		expect(on).toMatchObject({ checked: true, locked: false, pending: true });
		expect(on.about).toContain('On after reload');
		const back = startAlphaRow('', { ...off, alpha: true }, off);
		expect(back).toMatchObject({ checked: false, pending: true });
		expect(back.about).toContain('Off after reload');
		const space = { biome: 'space', alpha: false } as const;
		const idle = startAlphaRow('', space, { ...space, alpha: true });
		expect(idle).toMatchObject({ checked: true, pending: false });
		expect(idle.about).toContain('only when Start in is Earth');
	});

	it('shows the link’s word, and holds to it', () => {
		const row = startAlphaRow(`${earth}&startalpha=off`, off, { ...off, alpha: true });
		expect(row).toMatchObject({ checked: false, locked: true, pending: false });
		expect(row.about).toContain('set by the link (?startalpha=off)');
	});
});

describe('the run it opens (#4509)', () => {
	const words = (on: boolean) =>
		startAlphaSearch('?biome=earth&at=chase', on).replace('?biome=earth', '');
	const rules = rulesFor(words(true));
	const open = () =>
		startRun(rules, { from: 'deck', speed: 0, stages: [{ kind: 'hangar', state: 'apron' }] });

	it('has the pilot in the repaired Alpha before its hangar, its tank full and whole', () => {
		const run = open();
		expect(run.foot).toBeNull();
		expect(run.drive ?? null).toBeNull();
		expect(phaseOf(run)).toBe('wheels');
		expect(run.alphaHangar).toMatchObject({ stage: ALPHA_HANGAR.stages.length, paid: 0 });
		expect(run.alphaHangar!.levels).toBeUndefined();
		expect(jetOf(run)).toMatchObject({ fuel: ALPHA_FLIGHT.tank, harm: 0 });
		const { x, z } = run.craft.position;
		expect(atHangar(rules.alphaHangar!.at, x, z, 2)).toBe(true);
		// The rest of the run is any run's: its first wave, and the Cyclone left standing.
		const usual = begin(rules);
		expect(run.waves).toEqual(usual.waves);
		const bike = rules.drive!.standing![0]!.id;
		expect(run.cars!.find((c) => c.id === bike)).toMatchObject({ dead: false });
	});

	it('takes off at once, shoots, and sets its pilot down on foot', () => {
		const run = open();
		expect(useOffer(run, rules)).toBe('out');
		const quiet = { ...run, scouts: [] };
		// The throttle where a run begins with it, then opened.
		const idle = () => ({ stick: { throttle: 0.5 } });
		const waits = end(quiet, fly(quiet, rules, 1000, idle));
		expect(waits.craft.position).toEqual(quiet.craft.position);
		const go = () => ({ stick: { throttle: 0.7 } });
		const flown = fly(waits, rules, 15_000, go, (r) => phaseOf(r) === 'fly');
		const up = end(waits, flown);
		expect(phaseOf(up)).toBe('fly');
		const fires = fly(up, rules, 500, (_, t) => ({
			...go(),
			fire: () => true,
			missile: () => t === 2
		}));
		expect(fires.some((s) => s.gun?.shots.length)).toBe(true);
		expect(fires.some((s) => s.missiles?.launched)).toBe(true);
		const out = end(
			quiet,
			fly(quiet, rules, 100, (_, t) => ({ exit: () => t === 0 }))
		);
		expect(out.foot).not.toBeNull();
		expect(out).not.toHaveProperty('alphaFlight');
	}, 20_000);

	it('lost in the air, it is the jet any pilot loses: on foot, and a stage down', () => {
		const run = open();
		const hit = applyHit(run, { victim: { kind: 'pilot' }, damage: 50, invid: 'scout' }, rules).run;
		expect(hit.foot).not.toBeNull();
		expect(hit.death.mia).toBeFalsy();
		expect(hit.alphaHangar!.stage).toBe(ALPHA_HANGAR.stages.length - 1);
	});

	it('off, is the usual start: no hangar, and riding in', () => {
		const usual = rulesFor(words(false));
		const run = begin(usual);
		expect(run).not.toHaveProperty('alphaHangar');
		expect(run).not.toHaveProperty('alphaFlight');
		expect(run.drive?.cls).toBe('cyclone');
	});
});
