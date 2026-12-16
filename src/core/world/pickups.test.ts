import { describe, expect, it } from 'vitest';
import { SUPPLIES, SUPPLY_KINDS, reaches, type Supply, type SupplyKind } from '../meters/supplies';
import { add, type Vec3 } from '../math';
import { EMPTY } from './contact.checks';
import {
	bodyAt,
	BODY_KINDS,
	CONTACT,
	deepest,
	KINDS,
	LEGACY_CONTACT,
	resolve,
	type BodyKind
} from './contact';
import { offFootprint, supplyAsBody, supplyBody, supplyBox, SUPPLY_PARTS } from './pickups';

/**
 * The mech pickups are solid to the pilot on foot (#987): every supply kind,
 * walked into from every side, pushes the pilot out and stays put; the
 * Veritech in every form goes through it.
 */

const supply = (kind: SupplyKind, yaw: number, at: Vec3 = { x: 0, y: 0, z: 0 }): Supply => ({
	id: 0,
	kind,
	...at,
	yaw
});

const FORMS = ['fighter', 'guardian', 'battloid'] as const;
const YAWS = [0, 0.7, Math.PI / 2, 2.6];
/** Where the pilot is put, in the supply's own frame as fractions of its half-size: its middle, ends, sides and corners. */
const INTO: readonly [number, number][] = [
	[0, 0],
	[0.9, 0],
	[-0.9, 0],
	[0, 0.8],
	[0, -0.8],
	[0.85, 0.7],
	[-0.85, -0.7]
];

describe('mech pickups as bodies (#987)', () => {
	it('give every supply kind a body kind, a box and rows', () => {
		for (const k of SUPPLY_KINDS) {
			const kind = supplyBody(k);
			expect(KINDS, k).toContain(kind);
			expect(BODY_KINDS[kind].mass, k).toBe(Infinity);
			expect(BODY_KINDS[kind].parts).toEqual([SUPPLY_PARTS[k]]);
			expect(CONTACT.pilot[kind], k).toBe('push');
			for (const form of FORMS)
				expect(CONTACT[form][kind], `${form} vs ${k}`).toHaveProperty('pass');
			expect(CONTACT[kind].world, k).toHaveProperty('pass');
			// ?contact=off: walked through, as before.
			expect(LEGACY_CONTACT.pilot[kind], k).toHaveProperty('pass');
		}
	});

	it('turns its box along its kerb as the model is drawn', () => {
		for (const k of SUPPLY_KINDS)
			for (const yaw of YAWS) {
				const s = supply(k, yaw, { x: 12, y: 0.15, z: -40 });
				const b = supplyBox(s);
				const p = SUPPLY_PARTS[k];
				// Its long end lies along (cos, 0, -sin): just inside is on it, just past is off.
				const end = (f: number) => ({
					x: s.x + Math.cos(yaw) * p.half.x * f,
					z: s.z - Math.sin(yaw) * p.half.x * f
				});
				expect(offFootprint(s, end(0.99).x, end(0.99).z), `${k} ${yaw}`).toBe(0);
				expect(offFootprint(s, end(1.2).x, end(1.2).z), `${k} ${yaw}`).toBeGreaterThan(0);
				expect(b.center.y - b.half.y).toBeCloseTo(s.y, 9);
			}
	});

	it('pushes the pilot on foot out of every kind, from every side, and the supply stays put', () => {
		for (const k of SUPPLY_KINDS)
			for (const yaw of YAWS)
				for (const [fx, fz] of INTO) {
					const s = supply(k, yaw);
					const p = SUPPLY_PARTS[k];
					const lx = fx * p.half.x;
					const lz = fz * p.half.z;
					const c = Math.cos(yaw);
					const sn = Math.sin(yaw);
					const at = { x: c * lx + sn * lz, y: 0, z: -sn * lx + c * lz };
					const pilot = bodyAt('pilot', at, 0, at, { grounded: true });
					const thing = supplyAsBody(s);
					const label = `${k} yaw ${yaw.toFixed(2)} at (${fx}, ${fz})`;
					expect(deepest(pilot.boxes, thing.boxes), label).not.toBeNull();
					const r = resolve([pilot, thing], EMPTY.city);
					expect(r.push[1], label).toEqual({ x: 0, y: 0, z: 0 });
					// Out on plan, on its own floor: never lifted onto the supply's top.
					expect(r.push[0]!.y, label).toBe(0);
					const moved = pilot.boxes.map((b) => ({ ...b, center: add(b.center, r.push[0]!) }));
					expect(deepest(moved, thing.boxes)?.depth ?? 0, label).toBeLessThan(1e-6);
					expect(
						r.contacts.some((e) => e.b === 1 && e.what === 'bump'),
						label
					).toBe(true);
					// Pushed against it, the pilot still has it in reach.
					const after = add(at, r.push[0]!);
					expect(reaches(s, after, true), label).toBe(true);
				}
	});

	it('lets every Veritech form through every kind untouched', () => {
		for (const k of SUPPLY_KINDS)
			for (const form of FORMS) {
				const s = supply(k, 0.4);
				const at = { x: 0.5, y: form === 'fighter' ? 1 : 0, z: 0 };
				const machine = bodyAt(form as BodyKind, at, 0, at, { grounded: form !== 'fighter' });
				expect(deepest(machine.boxes, supplyAsBody(s).boxes), `${form} ${k}`).not.toBeNull();
				const r = resolve([machine, supplyAsBody(s)], EMPTY.city);
				expect(r.push, `${form} ${k}`).toEqual([
					{ x: 0, y: 0, z: 0 },
					{ x: 0, y: 0, z: 0 }
				]);
				expect(r.contacts, `${form} ${k}`).toEqual([]);
			}
	});

	it('is still out of the pilot’s reach a pace off its side', () => {
		const s = supply('dumbfire', 0);
		const off = SUPPLY_PARTS.dumbfire.half.z + SUPPLIES.footReach + 0.1;
		expect(reaches(s, { x: 0, y: 0, z: off }, true)).toBe(false);
	});
});
