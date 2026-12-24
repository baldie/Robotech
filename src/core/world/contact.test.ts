import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { FOE_LOOKS, FOE_MODELS } from '../foes/pods';
import type { Form } from '../guardian/mode';
import { add } from '../math';
import { BIOMES } from './biomes';
import {
	BODY_KINDS,
	bodyAt,
	CONTACT,
	deepest,
	floorUnder,
	KINDS,
	LEGACY_CONTACT,
	pickContact,
	resolve,
	STEP_UP,
	type BodyKind,
	type ContactTable
} from './contact';
import {
	applied,
	checkPair,
	checkTable,
	checkWall,
	EMPTY,
	pairsByBiome,
	wallAt
} from './contact.checks';
import { LAYER } from './layers';
import { boxOccluders, occluders } from './occlusion';
import { CITY_BOUNDS } from './city';

/**
 * The contact step (#971 S3): every body kind against every other in every
 * biome they share, from a sample of headings (contact.sweep.test runs all
 * eight), and the world.
 */

describe('the body registry (#971 S3)', () => {
	it('has every foe model, every form of the Veritech, the pilot, the parked machine, the intruder and cars', () => {
		const want: BodyKind[] = [
			...(Object.keys(FOE_LOOKS) as BodyKind[]),
			...(Object.values(FOE_MODELS) as BodyKind[]),
			...(['fighter', 'guardian', 'battloid'] satisfies Form[] as BodyKind[]),
			'pilot',
			'parked',
			'spaceIntruder',
			'car'
		];
		for (const k of want) expect(KINDS, k).toContain(k);
	});

	it('has the pilot and cars in the Earth town (#2889), and nothing of space', () => {
		expect(BODY_KINDS.pilot.biomes).toContain('earth');
		expect(BODY_KINDS.car.biomes).toContain('earth');
		expect(BODY_KINDS.spaceIntruder.biomes).not.toContain('earth');
	});

	it('gives every kind a biome, a mass, a shape and a reach against walls', () => {
		for (const k of KINDS) {
			const s = BODY_KINDS[k];
			expect(s.biomes.length, k).toBeGreaterThan(0);
			for (const b of s.biomes) expect(BIOMES, k).toContain(b);
			expect(s.mass, k).toBeGreaterThan(0);
			expect(s.parts.length, k).toBeGreaterThan(0);
			expect(s.wall.to, k).toBeGreaterThan(s.wall.from);
		}
	});
});

describe('the rule table (#971 S3)', () => {
	it('is whole, reads the same both ways, and says why every pair passes', () => {
		checkTable(CONTACT);
		checkTable(LEGACY_CONTACT);
	});

	it('goes red when a pair that meets is said never to (the mutation check)', () => {
		const broken = {
			...CONTACT,
			regult: { ...CONTACT.regult, glaug: { pass: 'never in the same biome' } },
			glaug: { ...CONTACT.glaug, regult: { pass: 'never in the same biome' } }
		} as ContactTable;
		expect(() => checkTable(broken)).toThrow();
	});

	it('has the fixes of #965 in it', () => {
		// Foes separate; the Veritech meets them in every form; they stop at the parked machine and the pilot.
		for (const foe of ['regult', 'glaug', 'queadluun'] as const) {
			for (const other of ['regult', 'glaug', 'queadluun', 'parked', 'pilot'] as const)
				expect(CONTACT[foe][other], `${foe} vs ${other}`).toBe('push');
			expect(CONTACT.fighter[foe]).toBe('ram');
			expect(CONTACT.guardian[foe]).toBe('push');
			expect(CONTACT.battloid[foe]).toBe('push');
		}
		for (const form of ['fighter', 'guardian', 'battloid'] as const)
			expect(CONTACT[form].spaceIntruder).toBe('ram');
		// Walkers stand on the world and knock cars over.
		expect(CONTACT.regult.world).toBe('stand');
		expect(CONTACT.glaug.world).toBe('stand');
		expect(CONTACT.regult.car).toBe('break');
		expect(CONTACT.glaug.car).toBe('break');
	});

	it('?contact=off reads the old pairs', () => {
		expect(pickContact('?contact=off')).toBe(LEGACY_CONTACT);
		expect(pickContact('')).toBe(CONTACT);
		expect(pickContact('?contact=on')).toBe(CONTACT);
	});
});

describe('every pair in every biome (#971 S3, a sample of headings)', () => {
	const pairs = pairsByBiome();
	for (const t of [
		['CONTACT', CONTACT],
		['LEGACY_CONTACT', LEGACY_CONTACT]
	] as const)
		it(`${t[0]}: each meets each as its cell says`, () => {
			for (const { a, b, biome } of pairs)
				for (const heading of [0.3, 2.4]) checkPair(t[1], a, b, biome, heading, 0.9);
		});

	it('covers every kind in every biome it can be in', () => {
		for (const k of KINDS)
			for (const biome of BODY_KINDS[k].biomes)
				expect(
					pairs.some((p) => p.a === k && p.biome === biome),
					`${k} in ${biome}`
				).toBe(true);
	});
});

describe('the world (#971 S3)', () => {
	it('keeps every body that stands or flies by the table out of a wall; leaves the rest to their own sweep', () => {
		for (const k of KINDS) for (const heading of [0, 1.2]) checkWall(CONTACT, k, heading);
	});

	it('stands a walker on what is under it, never on a bridge over its head', () => {
		const terrace = box({ x: 0, y: 1, z: 0 }, { x: 10, y: 1, z: 10 });
		const bridge = box({ x: 40, y: 11, z: 0 }, { x: 10, y: 1, z: 10 });
		const curb = box({ x: -40, y: 0.1, z: 0 }, { x: 10, y: 0.1, z: 10 });
		const world = occluders({
			biome: 'city',
			boxes: [
				{ box: terrace, layers: LAYER.STRUCTURE },
				{ box: bridge, layers: LAYER.STRUCTURE },
				{ box: curb, layers: LAYER.GROUND }
			],
			bounds: CITY_BOUNDS
		});
		expect(floorUnder(world, 0, 0, 0)).toBeCloseTo(2);
		expect(floorUnder(world, 40, 0, 0)).toBe(0);
		expect(floorUnder(world, -40, 0, 0)).toBeCloseTo(0.2);
		expect(floorUnder(world, 100, 0, 0)).toBe(0);
		// A step up is a step; a wall is not.
		expect(STEP_UP).toBeGreaterThan(2);
		const r = resolve(
			[
				bodyAt(
					'regult',
					{ x: 0, y: 13, z: 0 },
					0,
					{ x: 0, y: 13, z: 0 },
					{ base: 0, grounded: true }
				)
			],
			world
		);
		expect(r.floor[0]).toBeCloseTo(2);
	});

	it('pins a pilot against a wall: the foe walking into them gives way instead', () => {
		const wall = wallAt({ x: 0, y: 0, z: 0 }, 0.3);
		const world = boxOccluders([wall], LAYER.BUILDING);
		const pilot = bodyAt('pilot', { x: 0, y: 0, z: 0 }, 0, undefined, { grounded: true });
		// The Regult's legs into the pilot from -x, walking at them.
		const foe = bodyAt(
			'regult',
			{ x: -3, y: 0, z: 0 },
			Math.PI / 2,
			{ x: -3.3, y: 0, z: 0 },
			{
				base: 0,
				grounded: true
			}
		);
		expect(deepest(pilot.boxes, foe.boxes)).not.toBeNull();
		const r = resolve([pilot, foe], world);
		const after = applied([pilot, foe], r);
		expect(after[0]!.at.x).toBeLessThanOrEqual(1e-6);
		expect(deepest(after[0]!.boxes, after[1]!.boxes)?.depth ?? 0).toBeLessThan(1e-6);
		expect(r.push[1]!.x).toBeLessThan(0);
	});

	it('keeps the wave apart: three Regults in one spot end apart', () => {
		const o = { x: 0, y: 0, z: 0 };
		const bodies = [0, 1, 2].map((k) =>
			bodyAt('regult', add(o, { x: k * 0.5, y: 0, z: k * 0.3 }), k, undefined, {
				base: 0,
				grounded: true
			})
		);
		let now = bodies;
		for (let s = 0; s < 4; s++) now = applied(now, resolve(now, EMPTY.city));
		for (let i = 0; i < 3; i++)
			for (let j = i + 1; j < 3; j++)
				expect(deepest(now[i]!.boxes, now[j]!.boxes)?.depth ?? 0).toBeLessThan(1e-3);
	});
});
