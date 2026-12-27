/**
 * The shoulder camera in the houses of the Earth town (#3288), over every room
 * of a town's houses: shared by the sample (roomClip.test) and the sweep over
 * many towns (roomClip.sweep.test).
 *
 * David: turning the camera beside a partition, near its doorway, part of the
 * wall went and the next room showed. The eye never touched a wall: it swung
 * out through the doorway, and drew the wall from its other side. So the
 * check is on the walls themselves, as they are drawn (their lines, floor to
 * ceiling, doorways and all) and not on the boxes the camera is given: with
 * the pilot in a room, the line from the head to the eye crosses none of them.
 * Only a pilot standing in a doorway, in neither room, may have the eye in either.
 */
import { insideConvex } from '../city/stairFrame';
import type { Partition, XZ } from '../city/interior';
import type { CityLayout } from '../city/layout';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import { doorLeaves, footCamera, SHOULDER } from '../onfoot/camera';
import { createPilot, PILOT } from '../onfoot/pilot';
import { createFootWorld } from '../onfoot/world';
import { cityWorld, footBoxes, groundBoxes } from '../world/city';

export interface RoomSample {
	/** Every `houses`th house. */
	readonly houses: number;
	/** Metres between the spots stood on. */
	readonly step: number;
	readonly yaws: number;
	readonly pitches: readonly number[];
}

/** (x, z) in the wall's own frame: metres along it from `a`, and off its middle. */
function onWall(w: { a: XZ; b: XZ }, x: number, z: number) {
	const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
	const ux = (w.b[0] - w.a[0]) / l,
		uz = (w.b[1] - w.a[1]) / l;
	const dx = x - w.a[0],
		dz = z - w.a[1];
	return { along: dx * ux + dz * uz, off: dz * ux - dx * uz, l };
}

/** Whether the line from `p` to `q` passes through `w`'s plane between its ends: wall or doorway. */
function crosses(w: Partition, p: Vec3, q: Vec3): boolean {
	const a = onWall(w, p.x, p.z),
		b = onWall(w, q.x, q.z);
	if (a.off * b.off >= 0) return false;
	const k = a.off / (a.off - b.off);
	const along = a.along + (b.along - a.along) * k;
	const y = p.y + (q.y - p.y) * k;
	return along > 0 && along < a.l && y > w.y0 && y < w.y1;
}

/** The pilot stands in one of `w`'s doorways, the head within the camera's clearance of its plane. */
function inDoorway(w: Partition, x: number, z: number): boolean {
	const p = onWall(w, x, z);
	return (
		Math.abs(p.off) <= w.thickness / 2 + SHOULDER.clear + 1e-6 &&
		w.gaps.some((g) => p.along > g.from && p.along < g.to)
	);
}

/** The body does not fit at (x, z): a box above a step and under the head is within its radius. */
function blocked(boxes: readonly Box[], x: number, y: number, z: number): boolean {
	return boxes.some((b) => {
		if (b.center.y + b.half.y < y + PILOT.stepUp || b.center.y - b.half.y > y + PILOT.headroom)
			return false;
		const c = b.orientation.w ** 2 - b.orientation.y ** 2,
			s = 2 * b.orientation.w * b.orientation.y;
		const dx = x - b.center.x,
			dz = z - b.center.z;
		return (
			Math.hypot(
				Math.max(0, Math.abs(dx * c - dz * s) - b.half.x),
				Math.max(0, Math.abs(dx * s + dz * c) - b.half.z)
			) < PILOT.radius
		);
	});
}

/** Every pose in `layout`'s houses whose eye is through a wall's line from the pilot, and how many were tried. */
export function throughWalls(layout: CityLayout, s: RoomSample): { poses: number; bad: string[] } {
	const city = cityWorld(layout);
	const foot = createFootWorld(layout, footBoxes(city), {
		ground: groundBoxes(city),
		offices: true
	});
	const bad: string[] = [];
	let poses = 0;
	for (let id = 0; id < layout.buildings.length; id += s.houses) {
		foot.interior(id).floors.forEach((f, k) => {
			const xs = f.outline.map((p) => p[0]),
				zs = f.outline.map((p) => p[1]);
			for (let x = Math.min(...xs) + 0.4; x < Math.max(...xs); x += s.step)
				for (let z = Math.min(...zs) + 0.4; z < Math.max(...zs); z += s.step) {
					if (!insideConvex(f.outline, [x, z])) continue;
					// Copied: `near` hands out one array over again.
					const near = [...foot.near(x, z, 4, f.y - 2, f.y + 5)];
					if (blocked(near, x, f.y, z) || f.walls.some((w) => inDoorway(w, x, z))) continue;
					// The walls and the street doors, as render/city/footStage gathers them.
					const boxes = [
						...near,
						...foot.at(x, z, 4).flatMap((i) => doorLeaves(foot.interior(i).doors))
					];
					const doorways = foot.doorways(x, z);
					for (let i = 0; i < s.yaws; i++)
						for (const pitch of s.pitches) {
							poses++;
							const yaw = (i / s.yaws) * Math.PI * 2;
							const pilot = { ...createPilot({ x, y: f.y, z }, yaw), yaw, pitch };
							const { eye, pivot } = footCamera(pilot, null, 16, PILOT, boxes, doorways);
							const wall = f.walls.find((w) => w.kind !== 'lift' && crosses(w, pivot, eye));
							if (wall)
								bad.push(
									`seed ${layout.seed} house ${id} floor ${k} at ${x.toFixed(2)}, ${z.toFixed(2)} yaw ${yaw.toFixed(2)} pitch ${pitch}: eye ${eye.x.toFixed(2)}, ${eye.y.toFixed(2)}, ${eye.z.toFixed(2)} through a ${wall.kind}`
								);
						}
				}
		});
	}
	return { poses, bad };
}
