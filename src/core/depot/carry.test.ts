import { describe, expect, it } from 'vitest';
import { CARRY, TAPE_TIP, carriedKit, carriedTape } from './carry';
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
