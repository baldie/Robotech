import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/layout';
import { landing, type RoamWorld } from '../guide/roam';
import { BIOMES, worldOf } from './biomes';
import { LAYER } from './layers';
import {
	BODY,
	boxOccluders,
	LEGACY_MASKS,
	MASKS,
	occluders,
	pickOcclusion,
	ray,
	stops,
	USES,
	WEAPONS
} from './occlusion';
import {
	BODY_BOX,
	crossings,
	sample,
	layerName,
	layerSets,
	OPEN,
	reaches,
	slab,
	WEAPON_NAMES,
	Y
} from './occlusion.checks';

/**
 * One ray, one hit (#971 S2): every weapon, blast and look through its real
 * entry point, against a slab of every layer set every biome's world holds.
 * What it may pass is read from the one table, MASKS: a weapon reaches its
 * target across a slab exactly when its use's mask lets that slab through.
 * The sweep (occlusion.sweep.test) runs the same checks on real boxes.
 */
const layout = cityLayout(7);

describe('the weapons table (#971 S2)', () => {
	it('has a case for every weapon, and a weapon for every use', () => {
		expect(WEAPON_NAMES.sort()).toEqual(Object.keys(WEAPONS).sort());
		for (const use of USES) expect(Object.values(WEAPONS)).toContain(use);
	});

	it('sight passes cars, rounds stop on them; nothing stops on a footbridge’s rails', () => {
		expect(stops(MASKS.enemySight, LAYER.CAR)).toBe(false);
		expect(stops(MASKS.enemyRound, LAYER.CAR)).toBe(true);
		for (const use of USES) {
			expect(stops(MASKS[use], LAYER.STRUCTURE | LAYER.RAILS)).toBe(false);
			expect(stops(MASKS[use], LAYER.BUILDING | LAYER.GLASS)).toBe(true);
			expect(stops(MASKS[use], LAYER.DECK)).toBe(true);
		}
	});

	it('?occlusion=off is the kill switch', () => {
		expect(pickOcclusion('')).toBe(true);
		expect(pickOcclusion('?occlusion=off')).toBe(false);
	});
});

describe.each(BIOMES)('every weapon in the %s world (#971 S2)', (biome) => {
	const sets = layerSets(worldOf(biome, layout));

	it.each(WEAPON_NAMES)('%s reaches its target with nothing in the way', (weapon) => {
		expect(reaches(weapon, OPEN)).toBe(true);
	});

	describe.each(sets.map((s) => [layerName(s), s] as const))('across %s', (_name, layers) => {
		it.each(WEAPON_NAMES)('%s is stopped exactly as MASKS says', (weapon) => {
			const blocked = stops(MASKS[WEAPONS[weapon]], layers);
			expect(reaches(weapon, slab(layers))).toBe(!blocked);
		});

		it.each(WEAPON_NAMES)('%s with ?occlusion=off reaches as LEGACY_MASKS says', (weapon) => {
			const blocked = stops(LEGACY_MASKS[WEAPONS[weapon]], layers);
			expect(reaches(weapon, slab(layers), undefined, true)).toBe(!blocked);
		});
	});
});

describe('the gaps the audits found (#964, #965), closed (#971 S2)', () => {
	const wall = slab(LAYER.BUILDING | LAYER.GLASS);
	const deck = slab(LAYER.STRUCTURE | LAYER.DECK);

	it('a dumbfire’s blast and a shell’s no longer reach through a wall or a deck', () => {
		for (const w of [wall, deck])
			for (const weapon of [
				'dumbfireBlast',
				'dumbfireBackblast',
				'dumbfireOnPilot',
				'enemyShellOnMachine',
				'enemyShellOnPilot',
				'beaconShell'
			] as const)
				expect(reaches(weapon, w)).toBe(false);
	});

	it('the intruder’s rounds stop on a building in the middle of the line, far from both ends', () => {
		for (const far of [40, 200, 600])
			for (const weapon of ['enemyPulsePilot', 'enemyPulseMachine', 'enemyHavoc'] as const)
				expect(reaches(weapon, wall, far)).toBe(false);
	});

	it('the intruder’s rounds stop on cars, the highway’s barriers and pylons, and the hold', () => {
		for (const layers of [LAYER.CAR, LAYER.STRUCTURE, LAYER.HOLD, LAYER.HOLD_DRESS])
			expect(reaches('enemyPulsePilot', slab(layers))).toBe(false);
	});

	it('the intruder’s rounds stop on another foe’s body', () => {
		const o = boxOccluders([]);
		const w = { occluders: o } as unknown as RoamWorld;
		const muzzle = { x: 0, y: Y, z: -100 };
		const aim = { x: 0, y: Y, z: 100 };
		expect(landing(w, muzzle, aim).z).toBe(100);
		const to = landing(w, muzzle, aim, [BODY_BOX]);
		expect(to.z).toBeCloseTo(-4, 6);
		expect(ray(o, muzzle, aim, 'enemyRound', { bodies: [BODY_BOX] })?.layers).toBe(BODY);
		// The player's lock and its eyes are not stopped by a body: not in their masks.
		expect(ray(o, muzzle, aim, 'enemySight', { bodies: [BODY_BOX] })).toBeNull();
	});

	it('in space, rounds, missiles and the lock stop at the SDF-1’s hull', () => {
		const hull = slab(LAYER.HULL);
		for (const weapon of ['gunPod', 'homingMissile', 'dumbfireFlight', 'lock'] as const) {
			expect(reaches(weapon, hull)).toBe(false);
			// Before S2 they flew through it.
			expect(reaches(weapon, hull, undefined, true)).toBe(true);
		}
	});
});

describe('ray (#971 S2)', () => {
	const wall = occluders(slab(LAYER.BUILDING));

	it('leaves a box it starts in, and stops where it enters one', () => {
		const inside = { x: 0, y: Y, z: 0 };
		expect(ray(wall, inside, { x: 0, y: Y, z: 50 }, 'enemyRound')).toBeNull();
		const hit = ray(wall, { x: 0, y: Y, z: -50 }, { x: 0, y: Y, z: 50 }, 'enemyRound')!;
		expect(hit.point.z).toBeCloseTo(-0.5, 9);
		expect(hit.t).toBeCloseTo(49.5 / 100, 9);
		expect(hit.entry?.layers).toBe(LAYER.BUILDING);
	});

	it('stops `short` of the far end', () => {
		const to = { x: 0, y: Y, z: -0.2 };
		expect(ray(wall, { x: 0, y: Y, z: -50 }, to, 'enemyRound', { short: 0.5 })).toBeNull();
	});
});

describe.each(BIOMES)(
	'real boxes of the %s world stop what MASKS says (#971 S2, a sample)',
	(biome) => {
		it('every line and blast across a sample of each layer set is stopped', () => {
			const world = worldOf(biome, layout);
			expect(crossings(world, sample(world, 6))).toEqual([]);
		});
	}
);
