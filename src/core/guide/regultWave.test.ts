/**
 * Every walking Regult on Patient Gen 2 (#3290), through `stepRun` with the
 * brain the page and a server both build (guide/cityRoam): each pod decides
 * from its own record, and one that gives up tells nobody.
 */
import { describe, expect, it } from 'vitest';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { ceilingBreach } from '../arrival/ceiling';
import { allFoes } from '../body/foes';
import { macrossCity } from '../city/levels';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createHealth } from '../combat/damage';
import { defaultTuning } from '../flight/model';
import { PODS } from '../foes/pods';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { WAVES, type Role } from '../waves/waves';
import { cityWorld } from '../world/city';
import { createAlert, type Alert } from './alert';
import type { BuildingSearch } from './buildingSearch';
import { cityRoam } from './cityRoam';
import type { Lead } from './lead';
import { PATIENT_MS } from './regultGen2';
import { roamWorld, startRoam } from './roam';
import { boulevardZ, leadRoute } from './route';

const layout = macrossCity(9);
const world = roamWorld(layout, cityWorld(layout));
const breach = ceilingBreach(layout);
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};
/** Out of everybody's sight and earshot. */
const FAR = { x: 9000, y: 400, z: 9000 };

function rulesOf(search = ''): RunRules {
	return {
		fly: (state) => ({ ...state, position: FAR, velocity: { x: 0, y: 0, z: 0 } }),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		arrival: breach,
		lead: leadRoute(breach, boulevardZ(layout, breach)),
		roam: cityRoam(world, CITY_BEHAVIOUR, search),
		waves: WAVES,
		pods: PODS,
		occluders: world.occluders
	};
}

/** A foe on its legs at an intersection, knowing what `alert` says. */
function foe(r: RunRules, id: number, role: Role, alert: Partial<Alert>, more: Partial<Lead> = {}) {
	const position = { x: world.xs[1 + id]!, y: 13, z: world.zs[1 + (id % 3)]! };
	const made = startRoam(
		{
			id,
			travelled: 0,
			position,
			before: position,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: false,
			health: createHealth('grunt'),
			role,
			walker: { stand: 13, grounded: true, stride: 0, hopMs: 60_000 },
			...more
		},
		r.roam!,
		id
	);
	return { ...made, roam: { ...made.roam!, alert: { ...createAlert(), ...alert } } } as Lead;
}

function begin(r: RunRules, foes: readonly Lead[]): Run {
	const base = createRun(r, 'chase', 150);
	return {
		...base,
		craft: { ...base.craft, position: FAR },
		lead: foes[0]!,
		waves: { ...base.waves!, escorts: foes.slice(1) }
	};
}

const heardAt = (id: number): Partial<Alert> => ({
	state: 'heard',
	at: { x: world.xs[1 + id]! + 60, y: 1, z: world.zs[1 + (id % 3)]! },
	ms: 100
});

/** Three Regults: the first has all but searched a building long enough, the second heard something, the third knows nothing. */
function three(r: RunRules): Lead[] {
	const first = foe(r, 0, 'tactical', heardAt(0));
	const searching: Lead = {
		...first,
		roam: {
			...first.roam!,
			trial: {
				choice: 'search',
				mask: 2,
				target: null,
				listening: false,
				familiar: false,
				elapsed: 0,
				lost: 2,
				lostMs: PATIENT_MS - 200
			},
			buildingSearch: {
				building: 0,
				entrance: heardAt(0).at!,
				viewpoints: [0, 1, 2].map((k) => {
					const { x, z } = heardAt(0).at!;
					return { at: { x, y: 1, z: z + 40 * k }, look: { x, y: 1, z } };
				}),
				index: 0,
				dwellMs: 0,
				legMs: 0,
				searchMs: PATIENT_MS - 200,
				active: true
			} as unknown as BuildingSearch
		}
	};
	return [searching, foe(r, 1, 'tactical', heardAt(1)), foe(r, 2, 'tactical', {})];
}

describe('every Regult decides by Patient Gen 2 (#3290)', () => {
	it('three in one wave each decide from their own record, and one gives up without telling the others', () => {
		const r = rulesOf();
		let run = begin(r, three(r));
		run = stepRun(run, still, r).run;
		expect(allFoes(run).map((f) => f!.roam!.trial?.choice)).toEqual(['search', 'search', 'patrol']);
		let quit = -1;
		for (let t = 0; t < 60 && quit < 0; t++) {
			const was = allFoes(run);
			run = stepRun(run, still, r).run;
			const now = allFoes(run);
			if (!now[0]!.roam!.trial?.gaveUp) continue;
			quit = t;
			expect(was[0]!.roam!.alert!.at).not.toBeNull();
			expect(now[0]!.roam!.alert!.at).toBeNull();
			expect(now[0]!.roam!.buildingSearch).toBeUndefined();
			// The one that heard something still knows it and still looks; the third is no wiser.
			expect(now[1]!.roam!.alert!.at).toEqual(was[1]!.roam!.alert!.at);
			expect(now[1]!.roam!.trial).toMatchObject({ choice: 'search', lost: 1 });
			expect(now[2]!.roam!.alert!.at).toBeNull();
		}
		expect(quit).toBeGreaterThan(0);
	});

	it('only a Regult: an officer, a boss and the Male Power Armor in the same wave stay on Rules', () => {
		const r = rulesOf();
		const wave = [
			foe(r, 0, 'tactical', heardAt(0)),
			foe(r, 1, 'tactical', heardAt(1), { look: 'battlesuit' }),
			foe(r, 2, 'officer', heardAt(2)),
			foe(r, 3, 'boss', heardAt(3)),
			foe(r, 4, 'tactical', heardAt(4))
		];
		const { run } = stepRun(begin(r, wave), still, r);
		expect(allFoes(run).map((f) => !!f!.roam!.trial)).toEqual([true, false, false, false, true]);
	});

	it('do not leave a wave stalled: with no lead at all, each still drifts back toward a player far off (#691)', () => {
		const strays = (search: string) => {
			const r = rulesOf(search);
			let run = begin(
				r,
				[0, 1, 2].map((id) => foe(r, id, 'tactical', {}))
			);
			const from = allFoes(run).map((f) => f!.position);
			for (let t = 0; t < 40 * 60; t++) run = stepRun(run, still, r).run;
			return allFoes(run).map((f, k) => ({
				choice: f!.roam!.trial?.choice,
				nearer:
					Math.hypot(FAR.x - from[k]!.x, FAR.z - from[k]!.z) -
					Math.hypot(FAR.x - f!.position.x, FAR.z - f!.position.z)
			}));
		};
		for (const { nearer } of strays('?regultlab=off')) expect(nearer).toBeGreaterThan(300);
		for (const { choice, nearer } of strays('')) {
			expect(choice).toBe('patrol');
			expect(nearer).toBeGreaterThan(300);
		}
	});

	it('puts them all back on Rules with ?regultlab=off, and only then', () => {
		const decided = (search: string) => {
			const r = rulesOf(search);
			const { run } = stepRun(begin(r, three(r)), still, r);
			return allFoes(run).filter((f) => f!.roam!.trial?.age !== undefined).length;
		};
		expect([decided(''), decided('?regultlab=off'), decided('?regultlab=rules')]).toEqual([
			3, 0, 0
		]);
	});
});
