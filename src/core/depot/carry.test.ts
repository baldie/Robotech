import { describe, expect, it } from 'vitest';
import {
	BEACON_GRIP,
	CARRY,
	TAPE_TIP,
	beaconHeld,
	carriedBeacon,
	carriedKit,
	carriedTape
} from './carry';
import { ITEM_SIZES } from '../city/kits';

describe('the toolkit carried (#862)', () => {
	const pilot = { x: 10, y: 2, z: -4, facing: 0 };

	it('hangs from the hand by its handle, long along the way the pilot faces', () => {
		const grip = { x: 10.4, y: 2.85, z: -3.9 };
		const kit = carriedKit({ ...pilot, grip });
		expect(kit.x).toBeCloseTo(grip.x, 6);
		expect(kit.z).toBeCloseTo(grip.z, 6);
		// The handle in the fist: the box's foot a handle's height under the grip.
		expect(kit.y).toBeCloseTo(grip.y - CARRY.handle, 6);
		expect(kit.yaw).toBeCloseTo(-Math.PI / 2, 6);
	});

	it('holds the handle under the top of the model, not over it', () => {
		const height = ITEM_SIZES['repairkit/repairkit']![1]!;
		expect(CARRY.handle).toBeLessThan(height);
		expect(CARRY.handle).toBeGreaterThan(height - 0.06);
	});

	it('rests on the floor when the hand goes lower than the box is tall: kneeling', () => {
		const kit = carriedKit({ ...pilot, grip: { x: 10.4, y: 2.1, z: -4 } });
		expect(kit.y).toBe(pilot.y);
	});

	it('turns with the pilot', () => {
		const kit = carriedKit({ ...pilot, facing: 1, grip: { x: 10, y: 3, z: -4 } });
		expect(kit.yaw).toBeCloseTo(1 - Math.PI / 2, 6);
	});

	it('without a hand (`?carrypose=off`), at the side as #446 drew it', () => {
		const kit = carriedKit(pilot);
		// Facing +z, the right side is +x.
		expect(kit.x).toBeCloseTo(pilot.x + CARRY.side, 6);
		expect(kit.y).toBeCloseTo(pilot.y + CARRY.up, 6);
		expect(kit.z).toBeCloseTo(pilot.z + CARRY.ahead, 6);
	});
});

describe("Minmei's disc case in the hand (#918, #955)", () => {
	const pilot = { x: 10, y: 2, z: -4, facing: 0 };
	const [, thick, depth] = ITEM_SIZES['tape/tape']!;

	it('is held upright in the same fist as the kit, by its top edge, its thickness in the grip', () => {
		const grip = { x: 10.4, y: 2.85, z: -3.9 };
		const tape = carriedTape({ ...pilot, facing: 1, grip });
		// Its origin half its thickness to the pilot's left of the fist: tipped, it runs back to the right.
		const right = { x: Math.cos(1), z: -Math.sin(1) };
		const half = (thick * CARRY.tapeScale) / 2;
		expect(tape.x).toBeCloseTo(grip.x - right.x * half, 6);
		expect(tape.z).toBeCloseTo(grip.z - right.z * half, 6);
		// Its middle half its height under its top edge, which is just over the fist's centre.
		expect(tape.y + (depth * CARRY.tapeScale) / 2).toBeCloseTo(grip.y + CARRY.tapeBite, 6);
		expect(tape.yaw).toBeCloseTo(1 - Math.PI / 2, 6);
		expect(tape.tip).toBe(TAPE_TIP);
		expect(CARRY.tapeThick).toBe(thick);
		expect(CARRY.tapeDepth).toBe(depth);
	});

	it('without a hand (`?carrypose=off`), upright at the pilot’s right side, its top hand high', () => {
		const tape = carriedTape(pilot);
		const half = (thick * CARRY.tapeScale) / 2;
		expect(tape.x).toBeCloseTo(pilot.x + CARRY.side - half, 6);
		expect(tape.y + (depth * CARRY.tapeScale) / 2).toBeCloseTo(pilot.y + CARRY.tapeUp, 6);
		expect(tape.tip).toBe(TAPE_TIP);
	});
});

describe('the targeting beacon carried (#927)', () => {
	const facing = 0.7;
	const grip = { x: 3, y: 1.1, z: -2 };
	const held = carriedBeacon({ x: 3, y: 0.3, z: -2.2, facing, grip });
	/** A point of the model (its own frame, x mirrored) where it is in the scene. */
	const scene = (x: number, y: number, z: number) => {
		const v = beaconHeld({ x: -x, y, z }, held.yaw);
		return { x: held.x + v.x, y: held.y + v.y, z: held.z + v.z };
	};
	const ahead = (p: { x: number; z: number }) =>
		(p.x - grip.x) * Math.sin(facing) + (p.z - grip.z) * Math.cos(facing);

	it('runs its mast through the middle of the fist', () => {
		const mast = scene(BEACON_GRIP.x, BEACON_GRIP.up, BEACON_GRIP.z);
		expect(mast.x).toBeCloseTo(grip.x, 6);
		expect(mast.y).toBeCloseTo(grip.y, 6);
		expect(mast.z).toBeCloseTo(grip.z, 6);
	});

	it('points the mast the way the pilot faces, level', () => {
		const tip = scene(BEACON_GRIP.x, BEACON_GRIP.up + 0.1, BEACON_GRIP.z);
		expect(ahead(tip)).toBeCloseTo(0.1, 6);
		expect(tip.y).toBeCloseTo(grip.y, 6);
	});

	it('keeps the feet behind the fist and the panels ahead of it, clear of the hand', () => {
		// The feet's top (0.03 m) and the panels' foot (0.16 m) along the mast, from the model's bake.
		const feet = scene(BEACON_GRIP.x, 0.03, BEACON_GRIP.z);
		const panels = scene(BEACON_GRIP.x, 0.16, BEACON_GRIP.z);
		expect(ahead(feet)).toBeLessThan(-CARRY.fist);
		expect(ahead(panels)).toBeGreaterThan(CARRY.fist);
	});

	it('turns the panels upright and the side box outward, away from the pilot', () => {
		const panel = scene(0.2, 0.4, BEACON_GRIP.z);
		const box = scene(BEACON_GRIP.x, 0.2, -0.1);
		const right = (p: { x: number; z: number }) =>
			(p.x - grip.x) * Math.cos(facing) - (p.z - grip.z) * Math.sin(facing);
		expect(Math.abs(panel.y - grip.y)).toBeGreaterThan(0.15);
		expect(right(box)).toBeGreaterThan(0.05);
	});
});
