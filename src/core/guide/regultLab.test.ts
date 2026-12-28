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
	it('searches instead of attacking when it sees the quarry only through glass, without treating contact as lost (#3635)', () => {
		const glassy = { ...quiet, state: 'spotted' as const, at, sees: true, glass: true as const };
		expect(decide(lab, eye, glassy, false, undefined, 17)).toMatchObject({
			choice: 'search',
			target: at
		});
		const gen2Lab = { ...lab, gen2: constantGen2('patrol') };
		const d = decide(gen2Lab, eye, glassy, false, undefined, 100);
		expect(d).toMatchObject({ choice: 'search', target: at, lost: 0, mayGiveUp: false });
		expect(d.gaveUp).toBeUndefined();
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

import { EXPERIMENTS, EXPERIMENTS_KEY, deviceExperiments, experimentSearch } from '../experiments';
import {
	editorAsked,
	experimentOf,
	legalChoices,
	loadGeneration,
	pickGeneration
} from './regultLab';
import candidate from './regultGen2.candidate.json';
import { constantGen2, patientGen2, type Gen2Policy } from './regultGen2';

describe('Patient Gen 2 for every Regult, the others for debug (#3290, #2100)', () => {
	it('is Patient Gen 2 on a plain link, and ?regultlab=off or rules is the kill switch', () => {
		const picks = ['', '?regultlab=patient', '?regultlab=off', '?regultlab=rules'].map(
			pickGeneration
		);
		expect(picks).toEqual(['patient', 'patient', 'rules', 'rules']);
		expect(pickGeneration('?regultlab=nonsense')).toBe('patient');
		// The training comparisons' words.
		expect(['?regultlab=on', '?regultlab=gen2'].map(pickGeneration)).toEqual(['gen1', 'gen2']);
		// The older motor experiment stays exclusive.
		expect(pickGeneration('?regultai=off')).toBe('rules');
	});

	it('is off the Experimental menu, and a pick saved there no longer changes anything', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'regultlab')).toBe(false);
		for (const word of ['on', 'gen2', 'rules', 'off']) {
			const store = {
				getItem: (key: string) =>
					key === EXPERIMENTS_KEY ? JSON.stringify({ regultlab: word }) : null,
				setItem: () => {}
			};
			const search = experimentSearch('', deviceExperiments(store, true));
			expect(pickGeneration(search), word).toBe('patient');
			expect(editorAsked(search), word).toBe(false);
		}
	});

	it('mounts the AI editor and sends the minds only for ?aiedit=on or a debug word, never on a plain link', () => {
		expect(pickGeneration('')).toBe('patient');
		const plain = ['', '?biome=city', '?regultlab=off', '?regultlab=rules', '?regultai=off'];
		expect(plain.map(editorAsked)).toEqual(plain.map(() => false));
		const debug = ['?aiedit=on', '?regultlab=on', '?regultlab=gen2', '?regultlab=patient'];
		expect(debug.map(editorAsked)).toEqual(debug.map(() => true));
	});
});

// Named for the menu it was picked from until #3290, so its cases are still the ones #2100 added.
describe('Rules, Gen 1, Gen 2 or Patient Gen 2 from the menu (#2100, #2887)', () => {
	it('loads each generation whole: Gen 1 is the 60-step table alone', () => {
		expect(loadGeneration('rules')).toBeNull();
		const gen1 = loadGeneration('gen1')!;
		expect(gen1).toEqual({ generation: 'gen1', policy, gen2: null });
		expect(experimentOf(gen1, () => [])).not.toHaveProperty('gen2');
		const gen2 = loadGeneration('gen2')!;
		expect(gen2).toEqual({ generation: 'gen2', policy, gen2: candidate });
		expect(experimentOf(gen2, () => []).gen2).toEqual(candidate);
		const patient = loadGeneration('patient')!;
		expect(patient.policy).toEqual(policy);
		expect(patient.gen2).toEqual(patientGen2(candidate as Gen2Policy));
	});

	it('plays by the rules when a table is missing or malformed', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const good = { gen1: policy, gen2: candidate };
		for (const gen2 of [
			undefined,
			{},
			{ ...candidate, schema: 'regult-gen2/obs-v0' },
			{ ...candidate, rows: candidate.rows.slice(1) }
		]) {
			expect(loadGeneration('gen2', { ...good, gen2 })).toBeNull();
			expect(loadGeneration('patient', { ...good, gen2 })).toBeNull();
			// Gen 1 never reads Gen 2's table, so a bad one cannot take it down.
			expect(loadGeneration('gen1', { ...good, gen2 })).not.toBeNull();
		}
		for (const gen1 of [undefined, null, {}, [null], policy.slice(1)])
			for (const g of ['gen1', 'gen2', 'patient'] as const)
				expect(loadGeneration(g, { ...good, gen1 })).toBeNull();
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
