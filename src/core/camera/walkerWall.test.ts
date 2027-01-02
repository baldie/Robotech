/**
 * Regression tests for #4579: Guardian and Battloid stay clearly visible when
 * backed up against a building, and a wall on either side at any angle never
 * lets the near plane slice into a building or into the machine itself.
 */
import { describe, expect, it } from 'vitest';
import { BODY_FADE, bodyFade, boxGap } from './bodyFade';
import { boxCaster, chaseCamera, clipBoom, PADDED_BOOM_CLIP, type ChaseView } from './chase';
import {
	cityHold,
	cityVolume,
	HOLD_CLEARANCE,
	holdVolume,
	hullCast,
	keepInHull,
	LENS_ASPECT,
	nearestCast,
	type HullVolume
} from './hull';
import { nearCorners } from './hull.checks';
import { holdClearance, lensNear } from './lens';
import { CITY } from '../city/layout';
import { cityLayout } from '../city/simCity';
import { box, rayBox, type Box } from '../collision/proxy';
import { streetView } from '../guardian/view';
import { rotateVector, type Vec3 } from '../math';
import { CAMERA_FOV } from '../sdf1';
import { cityWorld, solidBoxes } from '../world/city';

const level = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

/** Distance from `eye` to the craft's tight bounds in its own heading frame. */
function craftLocalGap(eye: Vec3, pos: Vec3, yaw: number, stand: 0 | 1): number {
	const hx = stand === 1 ? 4.5 : 7.4;
	const zMin = stand === 1 ? -3.8 : -6.5;
	const zMax = stand === 1 ? 4.5 : 7.5;
	const yMin = stand === 1 ? -11.4 : -6.5;
	const yMax = 2.5;
	const dx = eye.x - pos.x;
	const dy = eye.y - pos.y;
	const dz = eye.z - pos.z;
	const c = Math.cos(yaw);
	const s = Math.sin(yaw);
	return boxGap(
		{ x: dx * c - dz * s, y: dy, z: dx * s + dz * c },
		{ min: { x: -hx, y: yMin, z: zMin }, max: { x: hx, y: yMax, z: zMax } }
	);
}

const insideBox = (boxes: readonly Box[], p: Vec3): boolean =>
	boxes.some((b) => rayBox(b, p, { x: 0, y: 1, z: 0 }, 1e-4) === 0);

/** Solves the walker camera exactly as main.ts does: streetView -> clipBoom -> keepInHull. */
function solveWalker(
	pos: Vec3,
	yaw: number,
	stand: 0 | 1,
	solids: readonly Box[],
	volume: HullVolume
): { readonly view: ChaseView; readonly near: number; readonly fade: number } {
	const pose = { position: pos, orientation: level(yaw), speed: 0 };
	const chase = chaseCamera(pose, null, 16, 0.2);
	const seat = streetView(chase, pose, 1, stand, 0);
	const near = lensNear(null, false, true);
	const clearance = holdClearance(false, true);
	const cast = nearestCast(boxCaster(solids, clearance), hullCast(volume, clearance));
	const clipped = clipBoom(seat, pose.position, cast, null, 16, PADDED_BOOM_CLIP);
	const view = keepInHull(clipped.view, volume, clearance);
	const fade = bodyFade(
		craftLocalGap(view.eye, pos, yaw, stand),
		near,
		CAMERA_FOV,
		BODY_FADE.craft
	);
	return { view, near, fade };
}

describe('Guardian and Battloid backed up to a building (#4579)', () => {
	const hold = holdVolume(cityHold());
	// A tall building face 7.05 m behind the pivot (grazeRadius = 7 m).
	const backWall = box({ x: 0, y: 20, z: -7.05 - 10 }, { x: 40, y: 25, z: 10 });

	for (const [name, stand, y] of [
		['Guardian', 0, 6.47],
		['Battloid', 1, 11.37]
	] as const) {
		it(`${name} stays clearly visible with its back against a building and never clips inside`, () => {
			const pos = { x: 0, y, z: 0 };
			const { view, near, fade } = solveWalker(pos, 0, stand, [backWall], hold);
			// Clearly visible (not vanished or barely ghostly).
			expect(fade).toBeGreaterThan(0.7);
			// Keeps its elevated / over-the-shoulder framing rather than collapsing into the pivot.
			expect(view.eye.y - pos.y).toBeGreaterThan(stand === 1 ? 2.5 : 4.0);
			if (stand === 1) expect(view.eye.x - pos.x).toBeGreaterThan(2.5);
			// Near plane never enters the building or the machine.
			const corners = nearCorners(view, near, LENS_ASPECT);
			for (const p of corners) {
				expect(insideBox([backWall], p)).toBe(false);
				expect(craftLocalGap(p, pos, 0, stand)).toBeGreaterThan(0);
			}
		});
	}

	it('Battloid backed against the +z hold wall (city-hullseat pose) stays clearly visible inside the hold', () => {
		const pos = { x: 0, y: 11.37, z: CITY.z1 - 8 };
		const { view, near, fade } = solveWalker(pos, -2, 1, [], hold);
		expect(fade).toBeGreaterThan(0.9);
		expect(hold.depth(view.eye)).toBeGreaterThanOrEqual(HOLD_CLEARANCE.close - 1e-6);
		for (const p of nearCorners(view, near, LENS_ASPECT)) {
			expect(hold.depth(p)).toBeGreaterThan(0);
			expect(craftLocalGap(p, pos, -2, 1)).toBeGreaterThan(0);
		}
	});
});

describe('Guardian and Battloid beside a building wall on either side at any angle (#4579)', () => {
	const hold = holdVolume(cityHold());
	const rightWall = box({ x: 7.05 + 10, y: 20, z: 0 }, { x: 10, y: 25, z: 60 });
	const leftWall = box({ x: -7.05 - 10, y: 20, z: 0 }, { x: 10, y: 25, z: 60 });

	for (const [sideName, wall] of [
		['right', rightWall],
		['left', leftWall]
	] as const) {
		for (const [name, stand, y] of [
			['Guardian', 0, 6.47],
			['Battloid', 1, 11.37]
		] as const) {
			it(`${name} with a wall on its ${sideName}: no wall or machine interior shows at any angle`, () => {
				const pos = { x: 0, y, z: 0 };
				const wallClips: string[] = [];
				const mechClips: string[] = [];
				const hidden: string[] = [];
				for (let deg = 0; deg < 360; deg += 5) {
					const yaw = (deg * Math.PI) / 180;
					const { view, near, fade } = solveWalker(pos, yaw, stand, [wall], hold);
					const corners = nearCorners(view, near, LENS_ASPECT);
					if (insideBox([wall], view.eye) || corners.some((c) => insideBox([wall], c)))
						wallClips.push(`${deg}°`);
					if (fade > 0 && corners.some((c) => craftLocalGap(c, pos, yaw, stand) <= 0))
						mechClips.push(`${deg}°`);
					if (fade === 0) hidden.push(`${deg}°`);
				}
				expect(wallClips, 'near plane entered the wall').toEqual([]);
				expect(mechClips, 'near plane entered the machine while visible').toEqual([]);
				expect(hidden, 'machine vanished completely').toEqual([]);
			});
		}
	}
});

describe('real Macross City building faces sample (#4579)', () => {
	it('keeps Guardian and Battloid visible and out of building and hold interiors around city 5 buildings', () => {
		const layout = cityLayout('', 5);
		const solid = solidBoxes(cityWorld(layout));
		const buildings = solid.slice(0, -6);
		const volume = cityVolume(layout);
		const clearance = holdClearance(false, true);
		const cast = nearestCast(boxCaster(solid, clearance), hullCast(volume, clearance));
		const near = lensNear(null, false, true);

		let checked = 0;
		const faults: string[] = [];
		for (const b of layout.buildings.slice(0, 12)) {
			const p0 = b.parts[0];
			if (!p0 || p0.y1 - p0.y0 < 12) continue;
			const cx = (p0.x0 + p0.x1) / 2;
			const cz = (p0.z0 + p0.z1) / 2;
			for (const [fx, fz] of [
				[p0.x0 - 7.05, cz],
				[p0.x1 + 7.05, cz],
				[cx, p0.z0 - 7.05],
				[cx, p0.z1 + 7.05]
			] as const) {
				if (volume.depth({ x: fx, y: 12, z: fz }) < 7) continue;
				for (const [stand, y] of [
					[0, 6.47],
					[1, 11.37]
				] as const) {
					const pos = { x: fx, y, z: fz };
					const nearBuildings = buildings.filter(
						(bx) =>
							Math.abs(bx.center.x - fx) < bx.half.x + 25 &&
							Math.abs(bx.center.z - fz) < bx.half.z + 25
					);
					const tooClose = nearBuildings.some((bx) => {
						if (bx.center.y + bx.half.y < 3) return false;
						const q = bx.orientation;
						const o = rotateVector(
							{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
							{ x: pos.x - bx.center.x, y: pos.y - bx.center.y, z: pos.z - bx.center.z }
						);
						return (
							Math.hypot(
								Math.max(-bx.half.x - o.x, 0, o.x - bx.half.x),
								Math.max(-bx.half.y - o.y, 0, o.y - bx.half.y),
								Math.max(-bx.half.z - o.z, 0, o.z - bx.half.z)
							) < 6.9
						);
					});
					if (tooClose) continue;
					for (let k = 0; k < 8; k++) {
						const yaw = (k / 8) * Math.PI * 2;
						const pose = { position: pos, orientation: level(yaw), speed: 0 };
						const seat = streetView(chaseCamera(pose, null, 16, 0.2), pose, 1, stand, 0);
						const clipped = clipBoom(seat, pos, cast, null, 16, PADDED_BOOM_CLIP);
						const view = keepInHull(clipped.view, volume, clearance);
						const fade = bodyFade(
							craftLocalGap(view.eye, pos, yaw, stand),
							near,
							CAMERA_FOV,
							BODY_FADE.craft
						);
						const corners = nearCorners(view, near, LENS_ASPECT);
						checked++;
						if (fade === 0) faults.push(`hidden at ${fx | 0},${fz | 0} stand=${stand} k=${k}`);
						if (
							insideBox(nearBuildings, view.eye) ||
							corners.some((c) => insideBox(nearBuildings, c))
						)
							faults.push(`wall clip at ${fx | 0},${fz | 0} stand=${stand} k=${k}`);
						if (corners.some((c) => volume.depth(c) <= 0))
							faults.push(`hold clip at ${fx | 0},${fz | 0} stand=${stand} k=${k}`);
					}
				}
			}
		}
		expect(checked).toBeGreaterThan(50);
		expect(faults.slice(0, 10)).toEqual([]);
	});
});
