/**
 * A driven car's collisions (#1343, David 2026-12-13): "a driven car's
 * collisions do damage, but less than a Veritech's." It breaks what stands
 * light on the street (drive/drive `stepDrive` with the street's props, then
 * the street's breakables at the `ram` cause) and the shop window it runs
 * into, never a tree, a lamp post or a building. And a car it hits gives way:
 * shoved and turned by the impact, mass by kind, momentum shared, both
 * dented a little by a hard one. Not an immovable block.
 *
 * State in core (CLAUDE.md "Loop features", #813): the struck car becomes a
 * moved car (`run.cars`) with a velocity and a turn, skidding to a stop on the
 * fixed step (`slideCars`). Nothing random, nothing on frame time.
 * Engine-free, as the rest of core.
 */
import { pushClear } from '../onfoot/pilot';
import type { FootSurroundings } from '../onfoot/exit';
import type { Box } from '../collision/proxy';
import { floorBelow } from '../collision/floor';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Placement } from '../city/dressing';
import { fireOf, type Fuse } from './fuse';
import { ramBreaks } from '../city/breakables';
import { CAR_CLIP, clipSeverity, extent, overlap, rectOf, sweptClip, type Rect } from './clip';
import {
	carNow,
	carsWorld,
	groundTilt,
	DRIVE,
	SCRAPE_SLIDE,
	takesHarm,
	withMoved,
	type CarCondition,
	type CarShove,
	type Drive,
	type DriveScrape,
	type DriveTuning,
	type MovedCar,
	type ParkedCar,
	type StreetProp
} from './drive';
import { downStep, fallStep, goingOver, lies, LYING } from './wipeout';

export { overlap, rectOf };

/**
 * The street's props a driven car breaks (#1343), by their boxes in the foot
 * world: the posts' and the heaps' (core/world/city `postsOf`, `heapsOf`)
 * that `ramBreaks` holds to: a bin, a sign, a cone, a crate, the barrier; not
 * a lamp post, a signal or a tree. Ids count in the order given, the same on
 * every side that builds the city from the same seed.
 */
export function driveProps(
	boxes: Iterable<readonly [Box, Placement]>
): ReadonlyMap<Box, StreetProp> {
	const out = new Map<Box, StreetProp>();
	for (const [b, p] of boxes) {
		// A barricade (#3270) is a wall to it.
		if (!ramBreaks(p.item) || p.barricade || out.has(b)) continue;
		out.set(b, { id: out.size, item: p.item, x: p.x, y: p.y, z: p.z });
	}
	return out;
}

/**
 * The share of its armour or health a solid body takes from a driven car
 * run into it at `speed` m/s (#1510, `impacts.body`): none up to `from`,
 * `share` at `at`, in a line between and past it. The parked Veritech takes
 * it off its shield, an intruder off its health; the car takes the wall's
 * crash rule (`DRIVE.crash`) in stepDrive.
 */
export function bodyHarm(speed: number, t: DriveTuning = DRIVE): number {
	const k = t.impacts.body;
	return speed <= k.from ? 0 : (k.share * (speed - k.from)) / (k.at - k.from);
}

/** Another car the driven one may meet this step: its id, its shape and where it stands now. */
export interface NearCar {
	readonly car: ParkedCar;
	readonly at: MovedCar;
}

/**
 * A parked car nobody has moved, as a moved car holds it from now on: a dented
 * one dead, and a burning one emptied, on the `fuse` the street lit (#2880).
 */
function firstMoved(
	parked: ParkedCar,
	was: CarCondition,
	t: DriveTuning,
	fuse?: (id: number) => Fuse | undefined
): MovedCar {
	const burning = was === 'burning' ? fuse?.(parked.id) : undefined;
	return {
		id: parked.id,
		x: parked.x,
		y: parked.y,
		z: parked.z,
		heading: parked.heading,
		health: was === 'burning' ? 0 : t.classes[parked.cls].health,
		dead: was === 'dented' || was === 'burning',
		...(burning ? { burning } : {}),
		// Its door as the city left it (#1333): a shove does not shut it.
		...(parked.doorOpen ? { doorOpen: true } : {})
	};
}

/**
 * The cars at rest `over` picks whose floor has gone from under them (#3969: a
 * building coming down with cars on its decks) start to fall, and `slideCars`
 * brings them down: a moved one, or one nobody had touched, the run's own from
 * then on. None `held` by somebody. `moved` itself when none does.
 */
export function floorsGone(
	moved: readonly MovedCar[] | undefined,
	cars: readonly ParkedCar[],
	condition: (id: number) => CarCondition,
	over: (at: { readonly x: number; readonly z: number }) => boolean,
	worldAt: (at: Vec3) => FootSurroundings,
	held: (id: number) => boolean,
	t: DriveTuning = DRIVE,
	fuse?: (id: number) => Fuse | undefined
): readonly MovedCar[] | undefined {
	let out = moved;
	for (const parked of cars) {
		const m = moved?.find((c) => c.id === parked.id);
		const at = m ?? parked;
		if (!over(at) || held(parked.id)) continue;
		if (m && (m.drivenBy !== undefined || m.loose || moving(m))) continue;
		const boxes = worldAt(at).near(at.x, at.z, 0, at.y - FLOOR_GAP, at.y + t.kerb);
		if (floorBelow(boxes, at.x, at.y + t.kerb, at.z) >= at.y - FLOOR_GAP) continue;
		const was = m ? 'whole' : condition(parked.id);
		if (was === 'gone') continue;
		out = withMoved(out, { ...(m ?? firstMoved(parked, was, t, fuse)), vy: 0 });
	}
	return out;
}

/** A floor no further than this under a car (m) still holds it: it follows it down. */
const FLOOR_GAP = 0.05;

/**
 * The cars within `reach` m of the driven car (#1343), but it: every moved
 * car where it was left, and every parked one still on the street (not blown
 * to rubble or cleared), as a moved car would hold it: a dented one dead, and
 * a burning one emptied, on the `fuse` the street lit (#2880), so a ram never
 * puts it out. None it is up on top of: that one holds it up (`carsWorld`).
 */
export function nearCars(
	cars: readonly ParkedCar[],
	moved: readonly MovedCar[] | undefined,
	condition: (id: number) => CarCondition,
	d: Pick<Drive, 'id' | 'x' | 'y' | 'z'>,
	reach: number,
	t: DriveTuning = DRIVE,
	fuse?: (id: number) => Fuse | undefined
): NearCar[] {
	const out: NearCar[] = [];
	for (const parked of cars) {
		if (parked.id === d.id) continue;
		const now = carNow(parked, moved);
		if (Math.abs(now.x - d.x) > reach || Math.abs(now.z - d.z) > reach) continue;
		if (Math.abs(now.y - d.y) > 2) continue;
		// Up on its roof (#3564), or a kerb under it: a floor to it, and never shoved out from under it.
		if (d.y + t.kerb >= now.y + parked.h) continue;
		const m = moved?.find((c) => c.id === parked.id);
		if (m) {
			// Another player's (#2489) is passed through: they are never moved from here (#1788).
			if (m.drivenBy !== undefined) continue;
			out.push({ car: parked, at: m });
			continue;
		}
		const was = condition(parked.id);
		if (was === 'gone') continue;
		out.push({ car: parked, at: firstMoved(parked, was, t, fuse) });
	}
	return out;
}

/** How far (m) two bodies left touching may already overlap and still count as apart, for `cameInto`. */
const TOUCHING = 0.05;

/**
 * The most (m) a body already in another when the step began is put out of it
 * in that step (#3582): rolled slowly off a car's roof, the bike lands with
 * its back half still in the car, and slides out of it at 2.4 m/s.
 */
const EASE = 0.04;

/**
 * As `overlap`, for a body that came to `a` from `was` this step (#3071):
 * pushed back out of the face it came in by, the last one it crossed, not the
 * nearest. Fast and off the middle the nearest is a side it never came
 * through. The nearest still, when it was in `b` already.
 */
function cameInto(was: Rect, a: Rect, b: Rect): ReturnType<typeof overlap> {
	const nearest = overlap(a, b);
	if (!nearest) return null;
	let best = nearest;
	let last = -Infinity;
	for (const ax of [a.r, a.f, b.r, b.f]) {
		const from = (was.x - b.x) * ax.x + (was.z - b.z) * ax.z;
		const sign = from >= 0 ? 1 : -1;
		const other = extent(b, ax.x, ax.z);
		const gap = Math.abs(from) - extent(was, ax.x, ax.z) - other;
		if (gap < -TOUCHING) continue;
		const to = ((a.x - b.x) * ax.x + (a.z - b.z) * ax.z) * sign;
		const depth = extent(a, ax.x, ax.z) + other - to;
		// When in the step it crossed this face, 0 to 1; one it only slides along, never.
		const when = depth + gap > 1e-9 ? gap / (depth + gap) : -Infinity;
		if (when > last) {
			last = when;
			best = { nx: ax.x * sign, nz: ax.z * sign, depth };
		}
	}
	return best;
}

function corners(a: Rect): { x: number; z: number }[] {
	const out: { x: number; z: number }[] = [];
	for (const [i, j] of [
		[1, 1],
		[1, -1],
		[-1, 1],
		[-1, -1]
	] as const)
		out.push({
			x: a.x + a.r.x * a.hw * i + a.f.x * a.hd * j,
			z: a.z + a.r.z * a.hw * i + a.f.z * a.hd * j
		});
	return out;
}

function inside(a: Rect, p: { x: number; z: number }): boolean {
	const dx = p.x - a.x,
		dz = p.z - a.z;
	return (
		Math.abs(dx * a.r.x + dz * a.r.z) <= a.hw + 1e-6 &&
		Math.abs(dx * a.f.x + dz * a.f.z) <= a.hd + 1e-6
	);
}

/** Where two overlapping footprints touch: the corners of one inside the other, averaged. */
function contact(a: Rect, b: Rect): { x: number; z: number } {
	for (const [p, q] of [
		[a, b],
		[b, a]
	] as const) {
		const ins = corners(p).filter((c) => inside(q, c));
		if (ins.length)
			return {
				x: ins.reduce((s, c) => s + c.x, 0) / ins.length,
				z: ins.reduce((s, c) => s + c.z, 0) / ins.length
			};
	}
	return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * The driven car against the cars round it, after its own step (#1343): each
 * it overlaps is pushed apart from it by their masses, and a closing speed is
 * shared as momentum (a little bounce, `restitution`). The struck car takes a
 * velocity and a turn from where it was hit (a little), and skids
 * (`slideCars`); pushed slower than `budge` it stays put, and the driven car
 * stops against it as against a wall. Past the crash speed both are dented,
 * the lighter more. The Cyclone, fast and narrow, is pushed back the way it
 * came in from `was`, where it stood before the step (#3071). Returns the
 * driven car, the struck cars as moved cars, and what happened, for the ear
 * and the eye.
 */
export function shoveCars(
	d: Drive,
	car: Pick<ParkedCar, 'hw' | 'hd' | 'h'>,
	others: readonly NearCar[],
	t: DriveTuning = DRIVE,
	was: Pick<Drive, 'x' | 'z' | 'heading'> | null = null
): {
	drive: Drive;
	struck: MovedCar[];
	shoved: CarShove[];
	bump?: number;
	scrape?: DriveScrape;
	died?: true;
} {
	const k = t.impacts;
	let { x, z, vx, vz, health } = d;
	const struck: MovedCar[] = [];
	const shoved: CarShove[] = [];
	let bump: number | undefined;
	let scrape: DriveScrape | undefined;
	const m1 = t.classes[d.cls].mass;
	const bike = !!t.classes[d.cls].bike;
	const dt = STEP_MS / 1000;
	const useClip = !bike && t.carClip;
	const prev = was ?? (useClip ? { x: x - vx * dt, z: z - vz * dt, heading: d.heading } : null);
	const from = was && bike ? rectOf(was.x, was.z, was.heading, car.hw, car.hd) : null;
	for (const { car: other, at } of others) {
		const a = rectOf(x, z, d.heading, car.hw, car.hd);
		const b = rectOf(at.x, at.z, at.heading, other.hw, other.hd);
		const m2 = t.classes[other.cls].mass;
		const ov = { x: at.vx ?? 0, z: at.vz ?? 0 };
		if (useClip && prev) {
			const a0 = rectOf(prev.x, prev.z, prev.heading, car.hw, car.hd);
			const rvx = vx - ov.x,
				rvz = vz - ov.z;
			const hit = sweptClip(a0, a, b, rvx, rvz);
			if (hit) {
				const vEntry = -(rvx * hit.nEntry.x + rvz * hit.nEntry.z);
				const vSide = -(rvx * hit.nSide.x + rvz * hit.nSide.z);
				if (vEntry <= 0) continue;
				const isClip = hit.u < 1 && vSide < vEntry;
				const s = isClip ? clipSeverity(hit.u) : 1;
				const c = Math.sqrt(Math.max(0, 1 - s * s));
				const rawX = isClip ? c * hit.nSide.x + s * hit.nEntry.x : hit.nEntry.x;
				const rawZ = isClip ? c * hit.nSide.z + s * hit.nEntry.z : hit.nEntry.z;
				const rawLen = Math.hypot(rawX, rawZ) || 1;
				const nx = rawX / rawLen;
				const nz = rawZ / rawLen;
				const into = -(rvx * nx + rvz * nz);
				if (d.air && into < 0) continue;
				let bx = at.x,
					bz = at.z,
					bvx = ov.x,
					bvz = ov.z,
					spin = at.spin ?? 0;
				let moves: boolean;
				if (into > 0) {
					const j = ((1 + k.restitution) * into) / (1 / m1 + 1 / m2);
					const nbx = bvx - (nx * j) / m2,
						nbz = bvz - (nz * j) / m2;
					moves = Math.hypot(nbx, nbz) >= k.budge || Math.hypot(ov.x, ov.z) > 0;
					if (moves) {
						vx += (nx * j) / m1;
						vz += (nz * j) / m1;
						bvx = nbx;
						bvz = nbz;
						const rx = hit.p.x - at.x,
							rz = hit.p.z - at.z;
						const inertia = (m2 * (4 * other.hw * other.hw + 4 * other.hd * other.hd)) / 12;
						const moment = rz * (-nx * j) - rx * (-nz * j);
						spin = clamp(spin + (k.turn * moment) / inertia, -k.spinMax, k.spinMax);
					} else {
						vx += nx * into * (1 + k.restitution);
						vz += nz * into * (1 + k.restitution);
					}
					if (isClip) {
						const drag =
							1 - Math.min(CAR_CLIP.scrapeDragMax, CAR_CLIP.scrapeDrag * s * (1 - s * 0.5));
						vx *= drag;
						vz *= drag;
					}
				} else moves = Math.hypot(ov.x, ov.z) > 0;
				const rem = (1 - hit.tau) * dt;
				x = hit.hitX + vx * rem;
				z = hit.hitZ + vz * rem;
				if (moves) {
					bx = at.x + bvx * rem;
					bz = at.z + bvz * rem;
				}
				const share = moves ? m2 / (m1 + m2) : 1;
				const postA = rectOf(x, z, d.heading, car.hw, car.hd);
				const postB = rectOf(bx, bz, at.heading, other.hw, other.hd);
				if (overlap(postA, postB)) {
					const tx = hit.nSide.x,
						tz = hit.nSide.z;
					const sideDepth =
						extent(postA, tx, tz) + extent(postB, tx, tz) - Math.abs((x - bx) * tx + (z - bz) * tz);
					const entryDepth =
						extent(postA, hit.nEntry.x, hit.nEntry.z) +
						extent(postB, hit.nEntry.x, hit.nEntry.z) -
						Math.abs((x - bx) * hit.nEntry.x + (z - bz) * hit.nEntry.z);
					const sepSide = isClip && (vx - bvx) * hit.nEntry.x + (vz - bvz) * hit.nEntry.z < 0;
					const snx = sepSide ? hit.nSide.x : hit.nEntry.x;
					const snz = sepSide ? hit.nSide.z : hit.nEntry.z;
					const sd = sepSide ? sideDepth : entryDepth;
					if (sd > 0) {
						x += snx * sd * share;
						z += snz * sd * share;
						if (moves) {
							bx -= snx * sd * (1 - share);
							bz -= snz * sd * (1 - share);
						}
					}
				}
				let hurt = at.health;
				let died = false;
				if (into > 0) {
					bump = Math.max(bump ?? 0, into);
					if (vEntry > t.crash) {
						const harm = ((vEntry - t.crash) / CAR_CLIP.crashSpan) * s;
						if (takesHarm(d.cls, t)) health -= (harm * 2 * m2) / (m1 + m2);
						if (takesHarm(other.cls, t)) hurt = Math.max(0, hurt - (harm * 2 * m1) / (m1 + m2));
						died = !at.dead && hurt <= 0;
					}
					if (into >= k.smash || (isClip && moves && vEntry >= k.smash))
						shoved.push({
							id: at.id,
							at: { x: hit.p.x, y: d.y + car.h * 0.5, z: hit.p.z },
							speed: into,
							...(died ? { died: true as const } : {})
						});
					const into2 = (vx - bvx) * nx + (vz - bvz) * nz;
					const sx = vx - bvx - nx * into2,
						sz = vz - bvz - nz * into2;
					const slide = Math.hypot(sx, sz);
					if (slide >= SCRAPE_SLIDE)
						scrape = {
							at: { x: hit.p.x, y: d.y + car.h * 0.35, z: hit.p.z },
							nx,
							nz,
							ax: sx / slide,
							az: sz / slide,
							speed: slide
						};
				}
				if (!moves && hurt === at.health) continue;
				struck.push(
					atRest(
						{
							id: at.id,
							x: bx,
							y: at.y,
							z: bz,
							heading: at.heading,
							health: hurt,
							dead: at.dead || died,
							...(at.doorOpen !== undefined ? { doorOpen: at.doorOpen } : {}),
							...(at.loadedAt !== undefined ? { loadedAt: at.loadedAt } : {}),
							...(at.tilt && (at.downs || lies(at.tilt)) ? { tilt: at.tilt } : {}),
							...(at.downs ? { downs: true as const } : {}),
							...fireOf(at)
						},
						moves ? bvx : 0,
						moves ? bvz : 0,
						moves ? spin : 0,
						at.vy
					)
				);
				continue;
			}
		}
		const o = from ? cameInto(from, a, b) : overlap(a, b);
		if (!o) continue;
		const { nx, nz } = o;
		const p = contact(a, b);
		const into = -((vx - ov.x) * nx + (vz - ov.z) * nz);
		// Coming down off its roof (#3564), already on its way out past the edge: its own speed takes it clear.
		if (d.air && into < 0) continue;
		// In it before this step: out a little at a time (#3582). What this step ran into, all at once.
		const inIt = (was && overlap(rectOf(was.x, was.z, was.heading, car.hw, car.hd), b)?.depth) ?? 0;
		const depth = inIt > TOUCHING ? Math.min(o.depth, Math.max(0, o.depth - inIt) + EASE) : o.depth;
		let bx = at.x,
			bz = at.z,
			bvx = ov.x,
			bvz = ov.z,
			spin = at.spin ?? 0;
		let moves: boolean;
		if (into > 0) {
			const j = ((1 + k.restitution) * into) / (1 / m1 + 1 / m2);
			const nbx = bvx - (nx * j) / m2,
				nbz = bvz - (nz * j) / m2;
			// A parking bump: the struck car does not budge, and stops the driven one as a wall.
			moves = Math.hypot(nbx, nbz) >= k.budge || Math.hypot(ov.x, ov.z) > 0;
			if (moves) {
				vx += (nx * j) / m1;
				vz += (nz * j) / m1;
				bvx = nbx;
				bvz = nbz;
				// Turned a little, by where it was struck: the moment of the impulse (-n j) about its middle.
				const rx = p.x - at.x,
					rz = p.z - at.z;
				const inertia = (m2 * (4 * other.hw * other.hw + 4 * other.hd * other.hd)) / 12;
				const moment = rz * (-nx * j) - rx * (-nz * j);
				spin = clamp(spin + (k.turn * moment) / inertia, -k.spinMax, k.spinMax);
			} else {
				vx += nx * into * (1 + k.restitution);
				vz += nz * into * (1 + k.restitution);
			}
		} else moves = Math.hypot(ov.x, ov.z) > 0;
		// Apart by their masses; a car that does not budge, all on the driven one.
		const share = moves ? m2 / (m1 + m2) : 1;
		x += nx * depth * share;
		z += nz * depth * share;
		if (moves) {
			bx -= nx * depth * (1 - share);
			bz -= nz * depth * (1 - share);
		}
		let hurt = at.health;
		let died = false;
		if (into > 0) {
			bump = Math.max(bump ?? 0, into);
			if (into > t.crash) {
				const span = useClip ? CAR_CLIP.crashSpan : t.crash;
				const harm = (into - t.crash) / span;
				if (takesHarm(d.cls, t)) health -= (harm * 2 * m2) / (m1 + m2);
				if (takesHarm(other.cls, t)) hurt = Math.max(0, hurt - (harm * 2 * m1) / (m1 + m2));
				died = !at.dead && hurt <= 0;
			}
			if (into >= k.smash)
				shoved.push({
					id: at.id,
					at: { x: p.x, y: d.y + car.h * 0.5, z: p.z },
					speed: into,
					...(died ? { died: true as const } : {})
				});
		}
		if (!moves && hurt === at.health) continue;
		struck.push(
			atRest(
				{
					id: at.id,
					x: bx,
					y: at.y,
					z: bz,
					heading: at.heading,
					health: hurt,
					dead: at.dead || died,
					...(at.doorOpen !== undefined ? { doorOpen: at.doorOpen } : {}),
					...(at.loadedAt !== undefined ? { loadedAt: at.loadedAt } : {}),
					// A Cyclone on its side, or on its way there (#4093), is not stood up by a shove.
					...(at.tilt && (at.downs || lies(at.tilt)) ? { tilt: at.tilt } : {}),
					...(at.downs ? { downs: true as const } : {}),
					...fireOf(at)
				},
				moves ? bvx : 0,
				moves ? bvz : 0,
				moves ? spin : 0,
				at.vy
			)
		);
	}
	const diedNow = !d.dead && health <= 0;
	return {
		drive: { ...d, x, z, vx, vz, health: Math.max(0, health), dead: d.dead || diedNow },
		struck,
		shoved,
		...(bump !== undefined ? { bump } : {}),
		...(scrape ? { scrape } : {}),
		...(diedNow ? { died: true as const } : {})
	};
}

/** A moved car with its skid and its fall (`vy`, undefined on the ground), or without them when it has stopped. */
function atRest(m: MovedCar, vx: number, vz: number, spin: number, vy?: number): MovedCar {
	const base: MovedCar = {
		id: m.id,
		x: m.x,
		y: m.y,
		z: m.z,
		heading: m.heading,
		health: m.health,
		dead: m.dead,
		...(m.doorOpen !== undefined ? { doorOpen: m.doorOpen } : {}),
		...(m.tilt ? { tilt: m.tilt } : {}),
		...(m.downs ? { downs: true as const } : {}),
		...(m.loadedAt !== undefined ? { loadedAt: m.loadedAt } : {}),
		...fireOf(m)
	};
	const fall = vy !== undefined ? { vy } : {};
	if (Math.hypot(vx, vz) < 0.05 && Math.abs(spin) < 0.02) return { ...base, ...fall };
	return { ...base, vx, vz, spin, ...fall };
}

/** Whether `m` is still skidding, or falling (#2881), or going over (#3378, ./wipeout). */
const moving = (m: MovedCar) =>
	m.drivenBy === undefined &&
	// One rolling on by itself (#3816) goes by the ride's own step (./bail).
	!m.loose &&
	(m.vx !== undefined ||
		m.vz !== undefined ||
		m.spin !== undefined ||
		m.vy !== undefined ||
		m.downs === true ||
		goingOver(m.tilt));

/** Whether any moved car is still skidding or falling. */
export function sliding(moved: readonly MovedCar[] | undefined): boolean {
	return !!moved?.some(moving);
}

/**
 * One fixed step of the shoved cars' skid (#1343): each slides on, slowing at
 * `friction` and its turn dying at `spinDrag`, pushed out of the walls, posts
 * and other cars as the driven car is (`world`, the foot world as the player
 * left the cars), and keeping to the ground as it does (#2881): up and down a
 * ramp, and down off a ledge under gravity. A car that has stopped, on the
 * ground, is at rest again. `open` is the world as one body meets it: no shell
 * of a sinking building round a car inside it (city/ruinSim `open`).
 */
export function slideCars(
	moved: readonly MovedCar[] | undefined,
	cars: readonly ParkedCar[],
	world: FootSurroundings,
	driving: number | null,
	dtMs: number,
	t: DriveTuning = DRIVE,
	open: (world: FootSurroundings, at: Vec3) => FootSurroundings = (w) => w
): readonly MovedCar[] | undefined {
	if (!moved || !sliding(moved)) return moved;
	const dt = dtMs / 1000;
	const k = t.impacts;
	let out = moved;
	for (const m of moved) {
		if (!moving(m)) continue;
		const car = cars[m.id];
		if (!car) continue;
		let vx = m.vx ?? 0,
			vz = m.vz ?? 0,
			spin = m.spin ?? 0;
		const speed = Math.hypot(vx, vz);
		const slowed = Math.max(0, speed - k.friction * dt);
		if (speed > 0) {
			vx *= slowed / speed;
			vz *= slowed / speed;
		}
		spin = spin > 0 ? Math.max(0, spin - k.spinDrag * dt) : Math.min(0, spin + k.spinDrag * dt);
		const heading = m.heading + spin * dt;
		let x = m.x + vx * dt,
			z = m.z + vz * dt;
		// Out of whatever stands in its way: its own spot and body left out, as the driven car's.
		const solid = carsWorld(open(world, m), cars, out, driving === null ? [m.id] : [m.id, driving]);
		// Read down past where a fall takes it this step, so it never steps over a floor.
		const drop = Math.max(0, -(m.vy ?? 0) * dt);
		const rise = Math.max(0, (m.vy ?? 0) * dt);
		const boxes = solid.near(x, z, car.hd + 2, m.y - 1 - drop, m.y + car.h + 1 + rise);
		const off = Math.max(car.hd - car.hw, 0);
		let px = 0,
			pz = 0;
		for (const sign of [1, -1]) {
			const c = {
				x: x + Math.sin(heading) * off * sign,
				z: z + Math.cos(heading) * off * sign
			};
			const was = { x: c.x, z: c.z };
			// A kerb over each end's own floor (#2410, as stepDrive): a slope ahead is no wall.
			const own = floorBelow(boxes, c.x, m.y + t.kerb, c.z);
			pushClear(boxes, c, Math.max(m.y, own) + t.kerb, m.y + car.h, car.hw);
			const ox = c.x - was.x,
				oz = c.z - was.z;
			if (ox * ox + oz * oz > px * px + pz * pz) {
				px = ox;
				pz = oz;
			}
		}
		const push = Math.hypot(px, pz);
		if (push > 1e-6) {
			x += px;
			z += pz;
			// Stopped along the wall's face: what ran into it is gone.
			const into = -(vx * px + vz * pz) / push;
			if (into > 0) {
				vx += (px / push) * into;
				vz += (pz / push) * into;
			}
		}
		// The ground under its middle, as stepDrive: up a kerb or a ramp, down off one under gravity (#2881).
		const ground = floorBelow(boxes, x, m.y + t.kerb, z);
		let y = m.y;
		let vy: number | undefined;
		if (ground >= y - FLOOR_GAP && (m.vy ?? 0) <= 0) y = ground;
		else {
			vy = (m.vy ?? 0) - t.gravity * dt;
			y += vy * dt;
			if (y <= ground) {
				y = ground;
				vy = undefined;
			}
		}
		// Shoved onto a kerb or down a slope, it sits on the ground there (#2331).
		// A Cyclone on its side stays on it (#3378).
		const bike = t.classes[car.cls].bike;
		const tilt =
			bike && m.tilt && m.downs
				? downStep(m.tilt, dt)
				: bike && m.tilt && lies(m.tilt)
					? fallStep(m.tilt, dt)
					: vy !== undefined
						? m.tilt
						: groundTilt(
								(wx, wy, wz) => floorBelow(boxes, wx, wy, wz),
								{ x, y, z, heading },
								bike ? { hw: 0, hd: car.hd } : car,
								t.kerb
							);
		const { downs, ...on } = m;
		const down = downs && tilt && tilt.roll < LYING.roll ? { downs } : {};
		const next = atRest(
			{ ...on, ...down, x, y, z, heading, ...(tilt ? { tilt } : {}) },
			vx,
			vz,
			spin,
			vy
		);
		out = out.map((c) => (c.id === m.id ? next : c));
	}
	return out;
}
