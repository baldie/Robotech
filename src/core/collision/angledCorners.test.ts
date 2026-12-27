import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/layout';
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import {
	createMode,
	defaultGuardianTuning,
	FOOT_RADIUS,
	stepGuardian,
	tapForm,
	tuningAt,
	type GuardianWorld,
	type ModeState
} from '../guardian/guardian';
import { insideAny, openSpot, roofOver } from '../guardian/headroom';
import { STEP_MS } from '../loop';
import type { Quat, Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import { ceilingOver, pushClear } from '../onfoot/pilot';
import { blockedOver } from '../spare/takeoff';
import { cityWorld, solidBoxes } from '../world/city';
import { BODY_KINDS, bodyAt, floorUnder, resolve } from '../world/contact';
import { LAYER } from '../world/layers';
import { boxOccluders } from '../world/occlusion';
import { partBox } from '../world/structure';
import { floorBelow } from './floor';
import { defaultGrazeTuning } from './graze';
import { box, chamferCut, pushOut, raycast, type Box } from './proxy';

/**
 * Angled building corners (#3353): the air a cut corner leaves is air to
 * floors, legs and foes, as it is to rounds and the sweep (#2111).
 */

const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 });
/** 40 m on a side, 20 m tall, 8 m off each corner: the angled face is |x| + |z| = 32. */
const tower = (turn = 0): Box => ({
	...box(
		{ x: 0, y: 10, z: 0 },
		{ x: 20, y: 10, z: 20 },
		{ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) }
	),
	chamfer: 8
});
const corners = [
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1]
] as const;
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const forward: InputIntent = { ...still, pitch: -1 };
const tuning = { ...defaultGuardianTuning };
const settled = (): ModeState => ({ ...tapForm(createMode()), progress: 1, grounded: true });
const worldOf = (ground: readonly Box[]): GuardianWorld => ({
	graze: (_, after) => ({ state: after, contact: null }),
	grazeRadius: defaultGrazeTuning.radius,
	ground,
	minSpeed: 40
});
const at = (position: Vec3, orientation: Quat = lookRotation({ x: 1, y: 0, z: 0 })) =>
	({ position, orientation, speed: 0 }) satisfies FlightState;

function run(
	mode: ModeState,
	craft: FlightState,
	ground: readonly Box[],
	seconds: number,
	intent = still
) {
	const world = worldOf(ground);
	for (let t = 0; t < seconds * 1000; t += STEP_MS)
		({ mode, craft } = stepGuardian(mode, craft, intent, STEP_MS, tuning, world));
	return { mode, craft };
}
const soles = (mode: ModeState, craft: FlightState) =>
	craft.position.y - tuningAt(tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight;

/** How far (x, z) is out from the nearest angled face of an upright box: under 0, inside it. */
const offFace = (b: Box, x: number, z: number) =>
	(Math.abs(x - b.center.x) + Math.abs(z - b.center.z) - (b.half.x + b.half.z - chamferCut(b))) *
	Math.SQRT1_2;

describe('a building with angled corners (#3353)', () => {
	it('has no roof over a cut corner, and its roof up to the angled face', () => {
		for (const [sx, sz] of corners) {
			expect(floorBelow([street, tower()], sx * 18, 25, sz * 18)).toBe(0);
			expect(floorBelow([street, tower()], sx * 15.9, 25, sz * 15.9)).toBe(20);
			expect(floorBelow([street, tower()], sx * 19.9, 25, 0)).toBe(20);
		}
		// Turned 45 degrees its cut corner points along x, and is still cut.
		const turned = tower(Math.PI / 4);
		expect(floorBelow([street, turned], 24, 25, 0)).toBe(0);
		expect(floorBelow([street, turned], 22, 25, 0)).toBe(20);
	});

	it('lets a Guardian down past the cut corner to the street', () => {
		for (const [sx, sz] of corners) {
			const { mode, craft } = run(
				{ ...settled(), grounded: false },
				at({ x: sx * 18, y: 21 + tuning.footHeight, z: sz * 18 }),
				[street, tower()],
				12
			);
			expect(mode.grounded).toBe(true);
			expect(soles(mode, craft)).toBeCloseTo(0, 3);
			// Put clear of the angled face by its legs' reach, and no farther.
			expect(offFace(tower(), craft.position.x, craft.position.z)).toBeCloseTo(FOOT_RADIUS, 3);
		}
	});

	it('keeps a Guardian standing on the roof inside the angled face', () => {
		const { mode, craft } = run(
			settled(),
			at({ x: 15, y: 20 + tuning.footHeight, z: 15 }),
			[street, tower()],
			1
		);
		expect(soles(mode, craft)).toBeCloseTo(20, 3);
		expect(craft.position).toMatchObject({ x: 15, z: 15 });
	});

	it('stops a Guardian walking into the angled face at the face, not at a square corner', () => {
		// Straight at the middle of the face from the street.
		const way = lookRotation({ x: -Math.SQRT1_2, y: 0, z: -Math.SQRT1_2 });
		const start = at({ x: 30, y: tuning.footHeight, z: 30 }, way);
		const { craft } = run(settled(), start, [street, tower()], 6, forward);
		expect(offFace(tower(), craft.position.x, craft.position.z)).toBeCloseTo(FOOT_RADIUS, 1);
		expect(craft.position.x).toBeCloseTo(craft.position.z, 3);
	});

	it('pushes a circle out to its radius from the face, wherever it is, as the sweep does', () => {
		for (const b of [tower(), tower(Math.PI / 4), tower(1)])
			for (let i = 0; i < 40; i++)
				for (let r = 12; r < 32; r += 1.7) {
					const a = (i / 40) * 2 * Math.PI;
					const p = { x: r * Math.cos(a), z: r * Math.sin(a) };
					const want = pushOut([{ ...b, half: { ...b.half, y: 500 } }], { ...p, y: 10 }, 3)
						?.position ?? { ...p, y: 10 };
					pushClear([b], p, 1, 9, 3);
					expect(p.x).toBeCloseTo(want.x, 5);
					expect(p.z).toBeCloseTo(want.z, 5);
				}
	});

	it('leaves a foe beside the angled face where it stands, and no floor of the roof', () => {
		const world = boxOccluders([tower()], LAYER.BUILDING);
		const r = BODY_KINDS.regult.wall.radius;
		for (const [sx, sz] of corners) {
			const beside = (gap: number) => {
				const k = 16 + (r + gap) * Math.SQRT1_2;
				return { x: sx * k, y: 0, z: sz * k };
			};
			const push = (p: Vec3) =>
				resolve([bodyAt('regult', p, 0, p, { grounded: true })], world).push[0]!;
			expect(push(beside(0.1))).toEqual({ x: 0, y: 0, z: 0 });
			// Half a metre into the face: out along it by that much.
			const out = push(beside(-0.5));
			expect(out.x).toBeCloseTo(sx * 0.5 * Math.SQRT1_2, 5);
			expect(out.z).toBeCloseTo(sz * 0.5 * Math.SQRT1_2, 5);
			// This world is the tower alone: past its corner there is no floor at all.
			expect(floorUnder(world, sx * 18, sz * 18, 20)).toBe(-Infinity);
			expect(floorUnder(world, sx * 15, sz * 15, 20)).toBe(20);
		}
	});

	it('is no ceiling, no solid and no blocked runway in a cut corner', () => {
		const over = { ...tower(), center: { x: 0, y: 18, z: 0 } };
		expect(roofOver([over], 18, 18, 2, 12)).toBeNull();
		expect(roofOver([over], 15, 15, 2, 12)).toBeCloseTo(8, 6);
		expect(ceilingOver([over], { x: 18, z: 18 }, 2, 12, 0.4)).toBeNull();
		expect(ceilingOver([over], { x: 15, z: 15 }, 2, 12, 0.4)).toBeCloseTo(8, 6);
		expect(insideAny([tower()], { x: 18, y: 6, z: 18 })).toBe(false);
		expect(insideAny([tower()], { x: 15, y: 6, z: 15 })).toBe(true);
		const blocked = blockedOver([street, tower()], 0);
		expect(blocked(18, 18)).toBe(false);
		expect(blocked(15, 15)).toBe(true);
		// Legs' reach clear of the angled face is open ground, though over the square's edge.
		const spot = openSpot([street, tower()], 19, 19, 0, tuning.stepUp, 12, 3.5);
		expect(spot).toMatchObject({ x: 19, z: 19, ground: 0 });
	});

	it('does so on the shipped city: seed 1, building 1', () => {
		const layout = cityLayout(1);
		const part = layout.buildings[1]!.parts[0]!;
		const b = partBox(part);
		const cut = chamferCut(b);
		expect(cut).toBeGreaterThan(5);
		const world = cityWorld(layout);
		const ground = solidBoxes(world);
		const roof = b.center.y + b.half.y;
		for (const [sx, sz] of corners) {
			const x = b.center.x + sx * (b.half.x - cut / 4);
			const z = b.center.z + sz * (b.half.z - cut / 4);
			// The cut-aware ray: nothing under the spot at the roof's height.
			expect(raycast(ground, { x, y: roof + 1, z }, { x: 0, y: -1, z: 0 }, 3)).toBeNull();
			const { mode, craft } = run(
				{ ...settled(), grounded: false },
				at({ x, y: roof + 0.5 + tuning.footHeight, z }),
				ground,
				3
			);
			expect(soles(mode, craft)).toBeLessThan(roof - 3);
			// A Regult just off the angled face, by this building alone.
			const k = cut / 2 - (BODY_KINDS.regult.wall.radius + 0.1) * Math.SQRT1_2;
			const p = {
				x: b.center.x + sx * (b.half.x - k),
				y: b.center.y - b.half.y,
				z: b.center.z + sz * (b.half.z - k)
			};
			const alone = boxOccluders([b], LAYER.BUILDING);
			expect(resolve([bodyAt('regult', p, 0, p, { grounded: true })], alone).push[0]).toEqual({
				x: 0,
				y: 0,
				z: 0
			});
		}
	});
});
