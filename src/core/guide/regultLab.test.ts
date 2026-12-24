import { describe, expect, it, vi } from 'vitest';
import { createAlert, ALERT } from './alert';
import { choices, decide, validPolicy } from './regultLab';
import policy from './regultPolicy.json';
import { roamRules, roamWorld, startRoam, stepRoam } from './roam';
import { cityLayout } from '../city/layout';
import { cityProxies } from '../city/biome';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';

const at = { x: 1, y: 0, z: 70 };
const eye = { x: 0, y: 13, z: 0 };
const quiet = createAlert();
const lab = { policy, alarms: () => [{ at }] };
describe('Regult decision experiment', () => {
	it('has a complete bounded policy and rejects a damaged table', () => {
		expect(validPolicy(policy)).toBe(true);
		expect(validPolicy(policy.slice(1))).toBe(false);
		expect(validPolicy([[NaN, 0, 0, 0, 0], ...policy.slice(1)])).toBe(false);
	});
	it('will not shoot an unseen target even when attack has the highest score', () => {
		const seen = { ...quiet, state: 'spotted' as const, at, sees: true };
		expect(decide(lab, eye, seen, false, undefined, 17).choice).toBe('attack');
		expect(decide(lab, eye, seen, true, undefined, 17).choice).toBe('withdraw');
		const lure = { ...lab, policy: policy.map(() => [10000, 0, 0, 0, 0]) };
		expect(decide(lure, eye, { ...seen, sees: false }, false, undefined, 17)).toMatchObject({
			choice: 'search',
			target: at
		});
	});
	it('investigates a new alarm, then ignores repetition without teaching a second pod', () => {
		const first = decide(lab, eye, quiet, false, undefined, 17);
		expect(first.choice).toBe('investigate');
		expect(decide(lab, eye, quiet, false, first, 4100).choice).toBe('patrol');
		expect(decide(lab, eye, quiet, false, undefined, 17).choice).toBe('investigate');
		expect(decide(lab, { ...eye, x: 900 }, quiet, false, undefined, 17).choice).toBe('patrol');
	});
	it('steps the city walker identically after two different unseen escapes', () => {
		const layout = cityLayout(7);
		const w = roamWorld(layout, cityProxies(layout), false);
		const rules = { ...roamRules(w, undefined, null, ALERT), lab };
		const position = { x: w.xs[1]!, y: 13, z: w.zs[1]! };
		const pod = startRoam(
			{
				travelled: 0,
				position,
				before: position,
				orientation: { x: 0, y: 0, z: 0, w: 1 },
				moving: true,
				health: createHealth('leader'),
				walker: { stand: 13, grounded: true, stride: 0, hopMs: 5000 }
			},
			rules
		);
		const memory = { ...quiet, state: 'heard' as const, at: position, lookMs: 500 };
		const start = { ...pod, roam: { ...pod.roam!, alert: memory } };
		function escape(x: number) {
			return stepRoam(
				start,
				rules,
				{ position: { x, y: 1, z: -1000 }, afoot: true, forward: null },
				STEP_MS
			);
		}
		const left = escape(-1200);
		expect(left.lead.roam?.trial?.choice).toBe('search');
		expect(left.shots).toHaveLength(0);
		expect(left).toEqual(escape(1200));
		expect(
			stepRoam(
				start,
				{ ...rules, lab: null },
				{ position: at, afoot: true, forward: null },
				STEP_MS
			).lead.roam?.trial
		).toBeUndefined();
	});
});

import {
	EXPERIMENTS,
	EXPERIMENTS_KEY,
	deviceExperiments,
	experimentSearch,
	saveExperiments,
	stepExperiment
} from '../experiments';
import {
	experimentOf,
	GENERATION_LABEL,
	GENERATIONS,
	legalChoices,
	loadGeneration,
	pickGeneration
} from './regultLab';
import candidate from './regultGen2.candidate.json';
import { patientGen2, type Gen2Policy } from './regultGen2';

describe('Rules, Gen 1, Gen 2 or Patient Gen 2 from the menu (#2100, #2887)', () => {
	const item = EXPERIMENTS.find((e) => e.param === 'regultlab')!;
	function device(raw = '') {
		let value = raw;
		const store = {
			getItem: (key: string) => (key === EXPERIMENTS_KEY ? value : null),
			setItem: (_key: string, next: string) => {
				value = next;
			}
		};
		return {
			store,
			boot: (unlocked = true, query = '') =>
				pickGeneration(experimentSearch(query, deviceExperiments(store, unlocked)))
		};
	}

	it('offers them all on an unlocked device, Rules first, and steps back round to Rules', () => {
		expect(item.kind).toBe('choice');
		expect(item.options.map((o) => o.label)).toEqual(GENERATIONS.map((g) => GENERATION_LABEL[g]));
		const { store, boot } = device();
		expect(boot()).toBe('rules');
		for (const expected of ['gen1', 'gen2', 'patient', 'rules'] as const) {
			saveExperiments(store, stepExperiment(deviceExperiments(store, true), item));
			expect(boot()).toBe(expected);
			expect(boot(false)).toBe('rules');
			expect(boot(true, '?regultlab=off')).toBe('rules');
			expect(boot(true, '?regultai=off')).toBe('rules');
		}
	});

	it('keeps a pick saved by the old switch: on is Gen 1, off is Rules', () => {
		expect(device('{"regultlab":"on"}').boot()).toBe('gen1');
		expect(device('{}').boot()).toBe('rules');
		expect(device('{"regultlab":"off"}').boot()).toBe('rules');
	});

	it('loads each generation whole: Gen 1 is the 60-step table alone', async () => {
		expect(await loadGeneration('rules')).toBeNull();
		const gen1 = (await loadGeneration('gen1'))!;
		expect(gen1).toEqual({ generation: 'gen1', policy, gen2: null });
		expect(experimentOf(gen1, () => [])).not.toHaveProperty('gen2');
		const gen2 = (await loadGeneration('gen2'))!;
		expect(gen2).toEqual({ generation: 'gen2', policy, gen2: candidate });
		expect(experimentOf(gen2, () => []).gen2).toEqual(candidate);
		const patient = (await loadGeneration('patient'))!;
		expect(patient.policy).toEqual(policy);
		expect(patient.gen2).toEqual(patientGen2(candidate as Gen2Policy));
	});

	it('plays by the rules when a table is missing or malformed', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const missing = async () => {
			throw new Error('404');
		};
		const good = { gen1: async () => policy, gen2: async () => candidate };
		for (const gen2 of [
			missing,
			async () => undefined,
			async () => ({}),
			async () => ({ ...candidate, schema: 'regult-gen2/obs-v0' }),
			async () => ({ ...candidate, rows: candidate.rows.slice(1) })
		]) {
			expect(await loadGeneration('gen2', { ...good, gen2 })).toBeNull();
			expect(await loadGeneration('patient', { ...good, gen2 })).toBeNull();
			// Gen 1 never asks for Gen 2's table, so a bad one cannot take it down.
			expect(await loadGeneration('gen1', { ...good, gen2 })).not.toBeNull();
		}
		for (const gen1 of [missing, async () => null, async () => policy.slice(1)])
			for (const g of ['gen1', 'gen2', 'patient'] as const)
				expect(await loadGeneration(g, { ...good, gen1 })).toBeNull();
		expect(warn).toHaveBeenCalled();
		warn.mockRestore();
	});

	it('lists the choices an observation allows', () => {
		// Bits: 1 sees it, 2 remembers it, 4 vulnerable, 8 hears an alarm.
		const names = (mask: number) => choices.filter((_, k) => legalChoices(mask)[k]);
		expect(names(0)).toEqual(['patrol']);
		expect(names(1)).toEqual(['attack']);
		expect(names(1 + 4)).toEqual(['attack', 'withdraw']);
		expect(names(2 + 4 + 8)).toEqual(['search']);
		expect(names(8)).toEqual(['investigate', 'patrol']);
	});
});
