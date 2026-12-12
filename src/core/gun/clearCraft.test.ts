import { describe, expect, it } from 'vitest';
import { clearOfCraft, pickClearAim, rectOfCorners, type AimRect } from './clearCraft';

/** The 8 corners of an axis-aligned box in view space (x right, y up, z ahead). */
function boxCorners(min: [number, number, number], max: [number, number, number]) {
	const out = [];
	for (const x of [min[0], max[0]])
		for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) out.push({ x, y, z });
	return out;
}

describe('rectOfCorners (#891)', () => {
	it('is the box as the camera sees it, in tangents off the view centre', () => {
		// A box 20 m ahead, 4 m wide, from 2 m below the eye to level with it.
		const r = rectOfCorners(boxCorners([-2, -2, 20], [2, 0, 20]))!;
		expect(r.left).toBeCloseTo(-0.1);
		expect(r.right).toBeCloseTo(0.1);
		expect(r.bottom).toBeCloseTo(-0.1);
		expect(r.top).toBeCloseTo(0);
	});

	it('takes the widest view of a box with depth: its near face', () => {
		const r = rectOfCorners(boxCorners([-2, -2, 10], [2, 2, 20]))!;
		expect(r.right).toBeCloseTo(0.2);
		expect(r.top).toBeCloseTo(0.2);
	});

	it('gives nothing for a box the eye is in or behind', () => {
		expect(rectOfCorners(boxCorners([-2, -2, -1], [2, 2, 5]))).toBeNull();
		expect(rectOfCorners(boxCorners([-2, -2, -9], [2, 2, -5]))).toBeNull();
	});
});

describe('clearOfCraft (#891: the reticle never sits on the Veritech)', () => {
	const limits = { x: 0.7, y: 0.5 };
	const none = { x: 0, y: 0 };
	// The craft low in the middle of the screen, a backpack over its body.
	const body: AimRect = { left: -0.3, right: 0.3, bottom: -0.5, top: -0.1 };
	const pack: AimRect = { left: -0.1, right: 0.1, bottom: -0.2, top: -0.02 };

	it('leaves an aim in the clear alone', () => {
		const a = { x: 0.1, y: 0.2 };
		expect(clearOfCraft(a, [body, pack], none, limits)).toEqual(a);
		const side = { x: 0.5, y: -0.3 };
		expect(clearOfCraft(side, [body, pack], none, limits)).toEqual(side);
	});

	it('lifts an aim on the craft to just over it, keeping its side to side', () => {
		const a = clearOfCraft({ x: 0.25, y: -0.3 }, [body, pack], none, limits);
		expect(a.x).toBe(0.25);
		expect(a.y).toBeCloseTo(-0.1);
	});

	it('climbs over every part stacked in its column', () => {
		const a = clearOfCraft({ x: 0, y: -0.4 }, [pack, body], none, limits);
		expect(a.y).toBeCloseTo(-0.02);
	});

	it("keeps the reticle's own brackets off the craft too", () => {
		const pad = { x: 0.03, y: 0.04 };
		// Beside the body by less than the reticle's half width: still on it.
		const a = clearOfCraft({ x: 0.32, y: -0.3 }, [body], pad, limits);
		expect(a.y).toBeCloseTo(-0.1 + 0.04);
		// Clear of it by more: left alone.
		expect(clearOfCraft({ x: 0.34, y: -0.3 }, [body], pad, limits).y).toBe(-0.3);
	});

	it('never lifts past the top of the aim cone', () => {
		const tall: AimRect = { left: -0.3, right: 0.3, bottom: -0.5, top: 0.9 };
		expect(clearOfCraft({ x: 0, y: 0 }, [tall], none, limits).y).toBe(0.5);
	});

	it('with no craft drawn, the aim is as it was', () => {
		const a = { x: 0, y: -0.4 };
		expect(clearOfCraft(a, [], none, limits)).toBe(a);
	});
});

it('pickClearAim: on unless ?clearaim=off', () => {
	expect(pickClearAim('')).toBe(true);
	expect(pickClearAim('?clearaim=off')).toBe(false);
	expect(pickClearAim('?clearaim=0')).toBe(false);
	expect(pickClearAim('?clearaim=on')).toBe(true);
});
