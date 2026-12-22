import { describe, expect, it } from 'vitest';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import { cityWorld } from '../world/city';
import {
	BUILDING_SEARCH,
	stepBuildingSearch,
	type BuildingSearch,
	type BuildingSearchInput
} from './buildingSearch';
import { cityRoam } from './cityRoam';
import type { Lead } from './lead';
import policy from './regultPolicy.json';
import { validPolicy } from './regultLab';
import {
	roamWorld,
	sheltered,
	shelterOf,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules,
	type RoamWorld
} from './roam';

/**
 * Deterministic Macross City encounter (#2115) for a walking Regult watching
 * a pilot enter a building. Exported so #2133's training harness can share it.
 */
export interface BuildingEncounter {
	readonly world: RoamWorld;
	readonly rules: RoamRules;
	readonly building: number;
	readonly podStart: Vec3;
	readonly outside: Vec3;
	readonly inside: Vec3;
	readonly hiddenExit: Vec3;
	readonly lead: Lead;
}

export function witnessedBuildingEncounter(seed = 7): BuildingEncounter {
	const layout = macrossCity(seed);
	const world = roamWorld(layout, cityWorld(layout));
	const rules = cityRoam(world, CITY_BEHAVIOUR, '')!;
	for (let b = 0; b < world.buildings.length; b++) {
		const { lot } = world.buildings[b]!;
		const cx = (lot.x0 + lot.x1) / 2;
		const cz = (lot.z0 + lot.z1) / 2;
		const inside: Vec3 = { x: cx, y: 1, z: cz };
		if (shelterOf(world, inside) !== b) continue;
		const outside: Vec3 = { x: cx, y: 1, z: lot.z0 - 3 };
		if (sheltered(world, outside)) continue;
		const podStart: Vec3 = { x: cx, y: 13, z: lot.z0 - 38 };
		if (sheltered(world, { x: podStart.x, y: 1, z: podStart.z })) continue;
		const blocked = world.buildings.some((other, k) => {
			if (k === b) return false;
			const r = other.lot;
			return (
				cx >= r.x0 - 4 &&
				cx <= r.x1 + 4 &&
				Math.min(podStart.z, outside.z) <= r.z1 &&
				Math.max(podStart.z, outside.z) >= r.z0
			);
		});
		if (blocked) continue;
		const face = { x: 0, y: 0, z: 1 };
		const lead = startRoam(
			{
				travelled: 0,
				position: podStart,
				before: podStart,
				orientation: lookRotation(face),
				moving: true,
				health: createHealth('leader'),
				role: 'tactical',
				walker: { stand: 13, grounded: true, stride: 0, hopMs: 5000 }
			},
			rules
		);
		const hiddenExit: Vec3 = { x: world.xs.at(-1)!, y: 1, z: world.zs.at(-1)! };
		return { world, rules, building: b, podStart, outside, inside, hiddenExit, lead };
	}
	throw new Error(`No suitable building encounter found in city seed ${seed}`);
}

function advance(
	lead: Lead,
	rules: RoamRules,
	quarry: Quarry,
	ms: number
): { lead: Lead; steps: number } {
	let cur = lead;
	const steps = Math.round(ms / STEP_MS);
	for (let i = 0; i < steps; i++) {
		cur = stepRoam(cur, rules, quarry, STEP_MS).lead;
	}
	return { lead: cur, steps };
}

describe('Regult witnessed building search (#2115)', () => {
	it('keeps searching the witnessed building after alert expires and eventually gives up', () => {
		const enc = witnessedBuildingEncounter(7);
		const outsideQ: Quarry = { position: enc.outside, afoot: true, forward: null };
		const spotted = advance(enc.lead, enc.rules, outsideQ, 1500).lead;
		expect(spotted.roam?.alert?.state).toBe('spotted');
		expect(spotted.roam?.alert?.sees).toBe(true);

		const insideQ: Quarry = { position: enc.inside, afoot: true, forward: null };
		const afterEntry = advance(spotted, enc.rules, insideQ, 8000).lead;

		// Alert expired (GRUNT lostMs 2500 + heardMs 4000 = 6500 ms), but building search is still active.
		expect(afterEntry.roam?.alert?.state).toBe('unaware');
		const bs = afterEntry.roam?.buildingSearch;
		expect(bs).toBeDefined();
		expect(bs?.building).toBe(enc.building);
		expect(bs?.active).toBe(true);
		expect(bs?.searchMs).toBeGreaterThan(7000);

		// Eventually gives up after a fruitless search (maxMs = 22000 ms).
		const afterGiveUp = advance(afterEntry, enc.rules, insideQ, BUILDING_SEARCH.maxMs).lead;
		expect(afterGiveUp.roam?.buildingSearch).toBeUndefined();
	});

	it('yields identical belief and choices for staying hidden indoors vs slipping out unseen', () => {
		const enc = witnessedBuildingEncounter(7);
		const outsideQ: Quarry = { position: enc.outside, afoot: true, forward: null };
		const spotted = advance(enc.lead, enc.rules, outsideQ, 1500).lead;

		// Cross into the building (witnessed entry).
		const insideQ: Quarry = { position: enc.inside, afoot: true, forward: null };
		const entered = advance(spotted, enc.rules, insideQ, 300).lead;
		expect(entered.roam?.buildingSearch?.building).toBe(enc.building);

		// Branch A: pilot stays hidden indoors.
		const stayHidden = advance(entered, enc.rules, insideQ, 8000).lead;

		// Branch B: pilot slips out unseen far behind the building with no noise.
		const unseenExitQ: Quarry = { position: enc.hiddenExit, afoot: true, forward: null };
		const slippedOut = advance(entered, enc.rules, unseenExitQ, 8000).lead;

		expect(slippedOut.position).toEqual(stayHidden.position);
		expect(slippedOut.orientation).toEqual(stayHidden.orientation);
		expect(slippedOut.roam?.alert).toEqual(stayHidden.roam?.alert);
		expect(slippedOut.roam?.buildingSearch).toEqual(stayHidden.roam?.buildingSearch);
	});

	it.each([7, 34])(
		'walks to its viewpoints rather than standing at the nearest intersection, city seed %i (#2473)',
		(seed) => {
			const enc = witnessedBuildingEncounter(seed);
			const outsideQ: Quarry = { position: enc.outside, afoot: true, forward: null };
			let lead = advance(enc.lead, enc.rules, outsideQ, 1500).lead;
			const insideQ: Quarry = { position: enc.inside, afoot: true, forward: null };
			// Every viewpoint it stood at, by index, over one whole search.
			const reached = new Set<number>();
			let count = 0;
			for (let i = 0; i < BUILDING_SEARCH.maxMs / STEP_MS + 120; i++) {
				lead = stepRoam(lead, enc.rules, insideQ, STEP_MS).lead;
				const bs = lead.roam?.buildingSearch;
				if (!bs) continue;
				count = bs.viewpoints.length;
				const vp = bs.viewpoints[bs.index]!;
				const off = Math.hypot(lead.position.x - vp.at.x, lead.position.z - vp.at.z);
				if (off <= BUILDING_SEARCH.viewpointThere) reached.add(bs.index);
			}
			expect(count).toBeGreaterThanOrEqual(2);
			expect([...reached].length).toBeGreaterThanOrEqual(2);
		}
	);

	it('redirects immediately on a witnessed exit', () => {
		const enc = witnessedBuildingEncounter(7);
		const outsideQ: Quarry = { position: enc.outside, afoot: true, forward: null };
		const spotted = advance(enc.lead, enc.rules, outsideQ, 1500).lead;
		const insideQ: Quarry = { position: enc.inside, afoot: true, forward: null };
		const searching = advance(spotted, enc.rules, insideQ, 3000).lead;
		expect(searching.roam?.buildingSearch?.active).toBe(true);

		// Pilot walks back out in front of the pod (witnessed exit).
		const reSpotted = advance(searching, enc.rules, outsideQ, 1200).lead;
		expect(reSpotted.roam?.alert?.state).toBe('spotted');
		expect(reSpotted.roam?.alert?.sees).toBe(true);
		expect(reSpotted.roam?.buildingSearch).toBeUndefined();
	});

	it('controls: does not trigger on ordinary street loss or unobserved entry', () => {
		const enc = witnessedBuildingEncounter(7);
		const outsideQ: Quarry = { position: enc.outside, afoot: true, forward: null };
		const spotted = advance(enc.lead, enc.rules, outsideQ, 1500).lead;

		// Ordinary street loss: pilot moves far away on the street (not sheltered).
		const streetFar: Quarry = { position: enc.hiddenExit, afoot: true, forward: null };
		expect(sheltered(enc.world, streetFar.position)).toBe(false);
		const afterStreetLoss = advance(spotted, enc.rules, streetFar, 1000).lead;
		expect(afterStreetLoss.roam?.buildingSearch).toBeUndefined();

		// Unobserved entry: pod never saw the pilot outside; pilot starts inside.
		const insideQ: Quarry = { position: enc.inside, afoot: true, forward: null };
		const unobserved = advance(enc.lead, enc.rules, insideQ, 2000).lead;
		expect(unobserved.roam?.buildingSearch).toBeUndefined();
	});

	it('skips a blocked viewpoint instead of staring at a wall and interrupts on stronger evidence or orders', () => {
		const enc = witnessedBuildingEncounter(7);
		const lot = enc.world.buildings[enc.building]!.lot;
		const entrance: Vec3 = { x: (lot.x0 + lot.x1) / 2, y: 1, z: lot.z0 - 2 };
		// Construct a search where viewpoint 0's look target is behind the building (blocked).
		const blockedVp = {
			at: { x: entrance.x, y: 1, z: lot.z0 - 16 },
			look: { x: entrance.x, y: 1, z: lot.z1 + 10 }
		};
		const clearVp = {
			at: { x: entrance.x, y: 1, z: lot.z0 - 16 },
			look: entrance
		};
		const active: BuildingSearch = {
			building: enc.building,
			entrance,
			viewpoints: [blockedVp, clearVp],
			index: 0,
			dwellMs: 0,
			legMs: 0,
			searchMs: 1000,
			active: true
		};
		const base: BuildingSearchInput = {
			world: enc.world,
			eye: { x: blockedVp.at.x, y: 13, z: blockedVp.at.z },
			wasSeeing: false,
			sees: false,
			wasAt: entrance,
			now: 'unaware',
			at: null,
			worldSound: false,
			shot: false,
			crossedBuilding: null,
			interrupted: false,
			dtMs: STEP_MS
		};
		// Blocked viewpoint advances immediately to index 1 instead of dwelling.
		const next = stepBuildingSearch(active, base);
		expect(next?.index).toBe(1);
		expect(next?.dwellMs).toBe(0);

		// Interrupted by orders/danger.
		expect(stepBuildingSearch(active, { ...base, interrupted: true })).toBeUndefined();
		// Interrupted by stronger evidence (shot from out of sight or distant player sound).
		expect(
			stepBuildingSearch(active, { ...base, now: 'heard', at: entrance, shot: true })
		).toBeUndefined();
		expect(
			stepBuildingSearch(active, {
				...base,
				now: 'heard',
				at: { ...entrance, x: entrance.x + BUILDING_SEARCH.interruptMoved + 10 }
			})
		).toBeUndefined();
	});

	it('exposes building evidence to Learned Regult AI without altering the old policy', () => {
		expect(validPolicy(policy)).toBe(true);
		const enc = witnessedBuildingEncounter(7);
		const labRules: RoamRules = { ...enc.rules, lab: { policy, alarms: () => [] } };
		const outsideQ: Quarry = { position: enc.outside, afoot: true, forward: null };
		const spotted = advance(enc.lead, enc.rules, outsideQ, 1500).lead;
		const insideQ: Quarry = { position: enc.inside, afoot: true, forward: null };
		const entered = advance(spotted, enc.rules, insideQ, 300).lead;
		expect(entered.roam?.buildingSearch?.building).toBe(enc.building);
		const duringSearch = advance(
			{ ...entered, walker: { ...entered.walker!, grounded: true, hopMs: 50000 } },
			labRules,
			insideQ,
			500
		).lead;

		// Evidence is exposed on trial without forcing the old 5-bit policy's choice.
		expect(duringSearch.roam?.trial?.evidence?.witnessedBuilding).toBe(enc.building);
		expect(duringSearch.roam?.trial?.evidence?.searchMs).toBeGreaterThan(200);
		expect(duringSearch.roam?.trial?.evidence?.entrance).not.toBeNull();

		// Old 5-bit policy still chooses patrol once alert expires (not forced).
		const unseenExitQ: Quarry = { position: enc.hiddenExit, afoot: true, forward: null };
		const afterAlert = advance(duringSearch, labRules, unseenExitQ, 7500).lead;
		expect(afterAlert.roam?.alert?.state).toBe('unaware');
		const rechecked = stepRoam(
			{ ...afterAlert, walker: { ...afterAlert.walker!, grounded: true, hopMs: 50000 } },
			labRules,
			unseenExitQ,
			STEP_MS
		).lead;
		expect(rechecked.roam?.trial?.choice).toBe('patrol');
	});
});
