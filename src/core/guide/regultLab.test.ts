import { describe, expect, it } from 'vitest';
import { createAlert, ALERT } from './alert';
import { decide, validPolicy } from './regultLab';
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
	deviceExperiments,
	experimentSearch,
	saveExperiments,
	stepExperiment
} from '../experiments';
import { loadTrial } from './regultLab';

it('enables the city policy after a menu reload and restores the default after switching off', async () => {
	const item = EXPERIMENTS.find((e) => e.label === 'Learned Regult AI')!;
	let value = '';
	const store = {
		getItem: () => value,
		setItem: (_key: string, next: string) => {
			value = next;
		}
	};
	const boot = (unlocked = true, query = '') =>
		loadTrial(experimentSearch(query, deviceExperiments(store, unlocked)));
	expect(await boot()).toBeNull();
	saveExperiments(store, stepExperiment({}, item));
	expect(await boot()).toEqual(policy);
	expect(await boot(false)).toBeNull();
	expect(await boot(true, '?regultlab=off')).toBeNull();
	expect(await boot(true, '?regultai=off')).toBeNull();
	saveExperiments(store, stepExperiment(deviceExperiments(store, true), item));
	expect(await boot()).toBeNull();
});
