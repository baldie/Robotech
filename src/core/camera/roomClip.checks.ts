/**
 * The shoulder camera in the houses of the Earth town (#3288), over every room
 * of a town's houses: shared by the sample (roomClip.test) and the sweep over
 * many towns (roomClip.*.sweep.test).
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
import { rotateVector, type Vec3 } from '../math';
import { doorLeaves, footCamera, SHOULDER } from '../onfoot/camera';
import { createPilot, lookFrom, PILOT } from '../onfoot/pilot';
import { createFootWorld } from '../onfoot/world';
import { STEP_MS } from '../loop';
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

/** The boom's length at its longest (m): from the head to the eye it wants. */
const BOOM = SHOULDER.back + Math.hypot(SHOULDER.right, SHOULDER.up);

/**
 * Those of `boxes` a boom from a head over (x, z) could meet, whichever way it is swung.
 * The rest are further off than it is long, so `footCamera` gives the same view without
 * them, and need not be told of a whole house's again at every pose (#4032).
 */
export function inReach(boxes: readonly Box[], x: number, y: number, z: number): Box[] {
	const head = lookFrom({ ...createPilot({ x, y, z }, 0), pitch: 0 }, PILOT).head;
	return boxes.filter((b) => {
		const q = b.orientation;
		const o = rotateVector(
			{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
			{ x: head.x - b.center.x, y: head.y - b.center.y, z: head.z - b.center.z }
		);
		const off = (at: number, half: number) => Math.max(0, Math.abs(at) - half - SHOULDER.clear);
		return Math.hypot(off(o.x, b.half.x), off(o.y, b.half.y), off(o.z, b.half.z)) < BOOM + 0.01;
	});
}

/** Every pose in `layout`'s houses whose eye is through a wall's line from the pilot, and how many were tried. */
export function throughWalls(
	layout: CityLayout,
	s: RoomSample,
	/** Told each eye, and all there is round the pilot, whether the boom reaches it or not. */
	each?: (
		pilot: ReturnType<typeof createPilot>,
		eye: Vec3,
		all: readonly Box[],
		doorways: readonly Box[]
	) => void
): { poses: number; bad: string[] } {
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
					const all = [
						...near,
						...foot.at(x, z, 4).flatMap((i) => doorLeaves(foot.interior(i).doors))
					];
					const boxes = inReach(all, x, f.y, z);
					const openings = foot.doorways(x, z);
					const doorways = inReach(openings, x, f.y, z);
					for (let i = 0; i < s.yaws; i++)
						for (const pitch of s.pitches) {
							poses++;
							const yaw = (i / s.yaws) * Math.PI * 2;
							const pilot = { ...createPilot({ x, y: f.y, z }, yaw), yaw, pitch };
							const { eye, pivot } = footCamera(pilot, null, 16, PILOT, boxes, doorways);
							each?.(pilot, eye, all, openings);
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

/** How far off square to a doorway the pilot faces, walking through it (radians). */
const TURNS = [-0.4, 0, 0.4];

/**
 * Every doorway between two rooms in every `houses`th house, walked straight
 * through at a jog both ways, facing the way walked or (`backwards`) away from
 * it, square on and turned to each side: how many passes, and those whose eye
 * moved over `limit` metres in a step (#3305). Two steps are a wall's and not
 * the doorway's, and do not count: one that brings the eye in, which a wall does
 * at once or the pilot would be behind it; and one that lets it go with the
 * pilot not in the doorway, some other wall near. The houses are empty, as
 * furniture is such a wall.
 */
export function doorwayPasses(
	layout: CityLayout,
	houses: number,
	backwards: boolean,
	limit: number
): { passes: number; worst: number; bad: string[] } {
	const city = cityWorld(layout);
	const foot = createFootWorld(layout, footBoxes(city), { ground: groundBoxes(city) });
	const bad: string[] = [];
	let passes = 0,
		worst = 0;
	const pace = (PILOT.jog * STEP_MS) / 1000;
	for (let id = 0; id < layout.buildings.length; id += houses)
		foot.interior(id).floors.forEach((f, k) => {
			for (const w of f.walls) {
				if (w.kind === 'lift') continue;
				const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
				const ux = (w.b[0] - w.a[0]) / l,
					uz = (w.b[1] - w.a[1]) / l;
				for (const g of w.gaps)
					for (const way of [1, -1]) {
						const m = (g.from + g.to) / 2;
						const go = { x: uz * way, z: -ux * way };
						// The spots walked over, and what is round each: the same however the pilot is turned.
						const spots: {
							d: number;
							x: number;
							z: number;
							boxes: readonly Box[];
							doorways: readonly Box[];
						}[] = [];
						for (let d = -1.2; d < 1.2; d += pace) {
							const x = w.a[0] + ux * m + go.x * d,
								z = w.a[1] + uz * m + go.z * d;
							const boxes = [
								...foot.near(x, z, 4, f.y - 2, f.y + 5),
								...foot.at(x, z, 4).flatMap((i) => doorLeaves(foot.interior(i).doors))
							];
							spots.push({
								d,
								x,
								z,
								boxes: inReach(boxes, x, f.y, z),
								doorways: inReach(foot.doorways(x, z), x, f.y, z)
							});
						}
						for (const turn of TURNS) {
							const yaw = Math.atan2(go.x, go.z) + (backwards ? Math.PI : 0) + turn;
							let view: ReturnType<typeof footCamera> | null = null;
							let most = 0;
							let heldByWall = false;
							for (const { d, x, z, boxes, doorways } of spots) {
								const pilot = { ...createPilot({ x, y: f.y, z }, yaw), yaw, pitch: 0 };
								const next = footCamera(pilot, view, STEP_MS, PILOT, boxes, doorways);
								// How far the walls alone let the boom out.
								const wall = footCamera(pilot, null, STEP_MS, PILOT, boxes).reach!;
								const byWall = wall <= next.reach! + 1e-9;
								const through = Math.abs(d) <= w.thickness / 2 + SHOULDER.clear;
								const walls = view && (next.reach! < view.reach! ? byWall : heldByWall && !through);
								heldByWall = byWall;
								if (view && !walls)
									most = Math.max(
										most,
										Math.hypot(
											next.eye.x - view.eye.x,
											next.eye.y - view.eye.y,
											next.eye.z - view.eye.z
										)
									);
								view = next;
							}
							passes++;
							worst = Math.max(worst, most);
							if (most > limit)
								bad.push(
									`seed ${layout.seed} house ${id} floor ${k} ${w.kind} at ${(w.a[0] + ux * m).toFixed(2)}, ${(w.a[1] + uz * m).toFixed(2)} way ${way} turned ${turn}: ${most.toFixed(2)} m`
								);
						}
					}
			}
		});
	return { passes, worst, bad };
}
