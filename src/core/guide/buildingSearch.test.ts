import { describe, expect, it } from 'vitest';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import { cityWorld } from '../world/city';
import { cityRoam } from './cityRoam';
import type { Lead } from './lead';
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
	// Find a building with a street spot ~30-55 m from one of its faces and a sheltered interior.
	for (let b = 0; b < world.buildings.length; b++) {
		const { lot } = world.buildings[b]!;
		const cx = (lot.x0 + lot.x1) / 2;
		const cz = (lot.z0 + lot.z1) / 2;
		const inside: Vec3 = { x: cx, y: 1, z: cz };
		if (shelterOf(world, inside) !== b) continue;
		// Try stepping out from the south face (z0) onto an open street.
		const outside: Vec3 = { x: cx, y: 1, z: lot.z0 - 3 };
		if (sheltered(world, outside)) continue;
		const podStart: Vec3 = { x: cx, y: 13, z: lot.z0 - 38 };
		if (sheltered(world, { x: podStart.x, y: 1, z: podStart.z })) continue;
		// Ensure no other building sits between podStart and outside.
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
		const hiddenExit: Vec3 = { x: cx, y: 1, z: lot.z1 + 120 };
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
	it('keeps searching the witnessed building after alert expires instead of wandering off', () => {
		const enc = witnessedBuildingEncounter(7);
		// 1. Pod watches the pilot outside the building until spotted.
		const outsideQ: Quarry = { position: enc.outside, afoot: true, forward: null };
		const spotted = advance(enc.lead, enc.rules, outsideQ, 1500).lead;
		expect(spotted.roam?.alert?.state).toBe('spotted');
		expect(spotted.roam?.alert?.sees).toBe(true);

		// 2. Pilot enters the building; pod loses sight.
		const insideQ: Quarry = { position: enc.inside, afoot: true, forward: null };
		const afterEntry = advance(spotted, enc.rules, insideQ, 8000).lead;

		// Alert contact has expired (GRUNT lostMs 2500 + heardMs 4000 = 6500 ms),
		// but the pod must still be actively searching the witnessed building.
		expect(afterEntry.roam?.alert?.state).toBe('unaware');
		const bs = (afterEntry.roam as Record<string, unknown> | undefined)?.buildingSearch as
			| { building: number; active: boolean; searchMs: number }
			| undefined;
		expect(bs).toBeDefined();
		expect(bs?.building).toBe(enc.building);
		expect(bs?.active).toBe(true);
		expect(bs?.searchMs).toBeGreaterThan(0);
	});
});
