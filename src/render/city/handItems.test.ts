// What is in the hands while they do a job (#4083): nothing of it floats beside them.
import { describe, expect, it } from 'vitest';
import { beaconHeld, BEACON_GRIP } from '../../core/depot/carry';
import type { ThrownCell } from '../../core/earth/decoy';
import { length, rotateVector, sub, type Vec3 } from '../../core/math';
import { DOWN_MS } from '../../core/onfoot/handJobs';
import { CELL_SIZE } from './cellView';
import {
	beltLeft,
	canisterIn,
	createHandThrows,
	HAND_ITEMS,
	mineFrom,
	type HandsAt
} from './handItems';
import { MINE_GRIP } from './mineModel';
import { beaconFrom } from './setDown';

const off = (a: Vec3, b: Vec3) => length(sub(a, b));
const palm = { at: { x: 1, y: 0.8, z: 2 }, up: { x: 0, y: -0.6, z: 0.8 } };
const hands = (how: HandsAt['how'], ms: number, facing = 0.7): HandsAt => ({
	how,
	ms,
	facing,
	palm
});

describe('a canister in the hand (#4083)', () => {
	it('is gripped round its middle, its top the thumb’s way', () => {
		for (const h of [hands('pour', 10), hands('wind', 200)]) {
			const c = canisterIn(h)!;
			const middle = rotateVector(c.turn!, { x: 0, y: CELL_SIZE.tall / 2, z: 0 });
			expect(
				off({ x: c.x + middle.x, y: c.y + middle.y, z: c.z + middle.z }, palm.at)
			).toBeLessThan(1e-9);
			expect(off(rotateVector(c.turn!, { x: 0, y: 1, z: 0 }), palm.up)).toBeLessThan(1e-9);
		}
		for (const h of [null, hands('wind', 20), hands('throw', 0), hands('scrap', 500)])
			expect(canisterIn(h)).toBeNull();
	});

	it('is one fewer on the belt', () => {
		expect([9, 7, 3, 1, 0].map(beltLeft)).toEqual([6, 6, 0, 0, 0]);
	});

	it('comes out of the hand as it is thrown, and is where core has it soon after', () => {
		const at = { x: 1, y: 1.4, z: 1.8 };
		const cell: ThrownCell = {
			id: 0,
			at,
			before: at,
			yaw: 0,
			v: { x: 0, y: 0, z: 9 },
			thrownAt: 1000
		};
		const throws = createHandThrows();
		const shown = (ms: number) => ({ x: 1, y: 1.4, z: 1.8 + ms * 0.015, yaw: 0 });
		const seen = (ms: number, h: HandsAt | null = hands('throw', ms)) =>
			throws.from(shown(ms), cell, 1000 + ms, h);
		const first = seen(0);
		expect(off({ ...first, y: first.y + CELL_SIZE.tall / 2 }, palm.at)).toBeLessThan(1e-9);
		// It never comes back toward them, and has no jump in it.
		let last = first;
		for (let ms = 16; ms <= 320; ms += 16) {
			const now = seen(ms);
			expect(off(now, last)).toBeLessThan(0.5);
			last = now;
		}
		expect(seen(HAND_ITEMS.freeBy)).toEqual(shown(HAND_ITEMS.freeBy));
		// With no hand drawn (first person) it goes as it did.
		expect(createHandThrows().from(shown(10), cell, 1010, null)).toEqual(shown(10));
	});
});

it('the mine and the beacon go down in the fist, and end where core has them (#4083)', () => {
	const at = { x: 1.1, y: 0, z: 2.1 };
	const mine = { ...at, yaw: 0.7 };
	const view = {
		carried: ({ grip }: { grip?: Vec3 }, turn = 0) => ({
			...grip!,
			y: grip!.y - MINE_GRIP.y,
			z: grip!.z,
			yaw: 0.7 - Math.PI / 2 + turn
		})
	};
	const m = (ms: number) => mineFrom(mine, hands('mine', ms), view);
	expect(m(0).y).toBeCloseTo(palm.at.y - MINE_GRIP.y, 9);
	expect(m(150).yaw).toBeGreaterThan(m(0).yaw);
	expect(m(DOWN_MS)).toEqual(mine);
	const b = (ms: number) => beaconFrom(at, { grip: palm.at, facing: 0.7, ms });
	for (const ms of [0, 90, 170]) {
		const h = b(ms);
		const mast = beaconHeld(
			{ x: -BEACON_GRIP.x, y: BEACON_GRIP.up, z: BEACON_GRIP.z },
			h.yaw,
			h.spin,
			h.tip
		);
		expect(
			off({ x: h.x + mast.x, y: h.y + mast.y, z: h.z + mast.z }, palm.at),
			`${ms}`
		).toBeLessThan(1e-9);
	}
	// Upright, and square as it stands planted, by the time it is let go.
	const last = b(DOWN_MS - 1);
	expect(last.tip).toBeCloseTo(0, 6);
	expect(Math.cos(last.spin! + last.yaw)).toBeCloseTo(1, 6);
	expect(off(last, at)).toBeLessThan(0.01);
	expect(b(DOWN_MS)).toEqual({ ...at, yaw: 0 });
	expect(beaconFrom(at, null)).toEqual({ ...at, yaw: 0 });
});
