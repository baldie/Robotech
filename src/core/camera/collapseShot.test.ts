/**
 * The collapse shot's camera (#1518): outside every building, inside the
 * hold, the whole collapsing building in its frame, from a low, steady eye.
 */
import { describe, expect, it } from 'vitest';
import { cityLayout, type CityLayout } from '../city/layout';
import { footprintOf } from '../city/ruin';
import { CAMERA_FOV } from '../sdf1';
import { cityVolume, HOLD_CLEARANCE } from './hull';
import { collapseShot, COLLAPSE_CAM } from './collapseShot';
import type { Vec3 } from '../math';

/** Whether `p` is inside any part of any building (a hair's pad). */
function insideABuilding(layout: CityLayout, p: Vec3): number | null {
	for (let i = 0; i < layout.buildings.length; i++)
		for (const part of layout.buildings[i]!.parts)
			if (
				p.x > part.x0 - 0.5 &&
				p.x < part.x1 + 0.5 &&
				p.z > part.z0 - 0.5 &&
				p.z < part.z1 + 0.5 &&
				p.y > part.y0 - 0.5 &&
				p.y < part.y1 + 0.5
			)
				return i;
	return null;
}

/** Where `p` lands on screen from `eye` looking at `target`, as tangents (x right, y up); null behind. */
function onScreen(eye: Vec3, target: Vec3, p: Vec3): { x: number; y: number } | null {
	const f = norm({ x: target.x - eye.x, y: target.y - eye.y, z: target.z - eye.z });
	const r = norm({ x: f.z, y: 0, z: -f.x });
	const u = { x: f.y * r.z - f.z * r.y, y: f.z * r.x - f.x * r.z, z: f.x * r.y - f.y * r.x };
	const d = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z };
	const z = dot(d, f);
	if (z <= 0) return null;
	return { x: dot(d, r) / z, y: dot(d, u) / z };
}
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (v: Vec3) => {
	const n = Math.hypot(v.x, v.y, v.z);
	return { x: v.x / n, y: v.y / n, z: v.z / n };
};

describe('the collapse shot (#1518)', () => {
	for (const seed of [1, 7]) {
		const layout = cityLayout(seed);
		const volume = cityVolume(layout);
		// A spread of buildings: every 9th, shops to towers.
		const ids = layout.buildings.map((_, i) => i).filter((i) => i % 9 === 0);
		it(`stands outside every building with the whole building in frame (city ${seed})`, () => {
			let framed = 0;
			for (const id of ids) {
				const b = layout.buildings[id]!;
				const v = collapseShot(layout, id, volume);
				expect(v, `building ${id}`).not.toBeNull();
				const { eye, target } = v!;
				expect(insideABuilding(layout, eye), `building ${id}'s eye`).toBeNull();
				expect(volume.depth(eye), `building ${id}'s eye in the hold`).toBeGreaterThanOrEqual(
					HOLD_CLEARANCE.craft - 1e-6
				);
				// Slightly low: the eye near the street, looking up at it.
				const ground = Math.min(...b.parts.map((p) => p.y0));
				expect(eye.y - ground).toBeLessThanOrEqual(COLLAPSE_CAM.eyeHeight + 1e-6);
				expect(target.y).toBeGreaterThan(eye.y);
				// The building's middle, its foot and its top, in frame.
				const f = footprintOf(b);
				const top = Math.max(...b.parts.map((p) => p.y1));
				const cx = (f.x0 + f.x1) / 2;
				const cz = (f.z0 + f.z1) / 2;
				// A narrow street's wider lens (`zoom` under 1), never a fisheye.
				const zoom = v!.zoom ?? 1;
				expect(zoom).toBeGreaterThanOrEqual(Math.min(...COLLAPSE_CAM.zooms));
				const half = Math.tan(CAMERA_FOV / zoom / 2);
				for (const y of [ground, (ground + top) / 2, top]) {
					const s = onScreen(eye, target, { x: cx, y, z: cz });
					expect(s, `building ${id} at ${y}`).not.toBeNull();
					expect(Math.abs(s!.x)).toBeLessThanOrEqual(half + 1e-6);
					expect(Math.abs(s!.y)).toBeLessThanOrEqual(half + 1e-6);
				}
				if (v!.whole) framed++;
			}
			// Almost every one fits whole, all its corners in frame, and none is behind a wall.
			expect(framed / ids.length).toBeGreaterThan(0.9);
		});
	}

	it('is steady: the same eye for the same building', () => {
		const layout = cityLayout(7);
		const volume = cityVolume(layout);
		expect(collapseShot(layout, 3, volume)).toEqual(collapseShot(layout, 3, volume));
		expect(collapseShot(layout, layout.buildings.length + 5, volume)).toBeNull();
	});
});
