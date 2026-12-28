/**
 * Fire on the cars the player moved (#810): the foes' rounds and shells and
 * the player's own guns hurt a car left where the player parked it, as they
 * hurt one the city parked (core/city/carBlast, #479). The street's breakables
 * still hold the cars nobody moved, at their own spots; a moved car is taken
 * off that street (render/city/driveView), so without this nothing ever hit it.
 *
 * Same reach and the same weights as a parked car: a round on its line from
 * where it was fired, landing when the round does; a shell or a missile
 * bursting near it; the dumbfire's blast finishing it. Its health is the
 * driven car's (a foe's round is one hit, drive/drive `hitCar`), and the hit
 * that empties it kills it: it is the street's dented car from then on, as a
 * car that died under the pilot is.
 *
 * State in core (CLAUDE.md "Loop features", #813): a strike is booked on the
 * run (`run.carStrikes`) when it is fired and lands on the fixed tick at
 * `due`, the run's clock. Engine-free, as the rest of core.
 */
import { CAR_BLAST } from '../city/carBlast';
import { rayBox } from '../collision/proxy';
import type { InvidKind } from '../earth/tremors';
import { rotateVector, type Vec3 } from '../math';
import { carBox, DRIVE, type MovedCar, type ParkedCar } from './drive';

/** A round on its way (#810): from where, to where, how long it flies (ms), and its weight in a foe's rounds. */
export interface CarRound {
	readonly from: Vec3;
	readonly to: Vec3;
	readonly travelMs: number;
	readonly damage: number;
	/** The Invid that fired it (#3571), if any. */
	readonly who?: InvidKind;
}

/** A shell, missile or blast bursting at `at` (#810): it hurts every car within `reach` m by `damage`. */
export interface CarBurst {
	readonly at: Vec3;
	readonly reach: number;
	readonly damage: number;
	/** The Invid that caused it (#3571), if any. */
	readonly who?: InvidKind;
}

/** A hit booked on a moved car (#810), landing at `due` (ms of the run's clock) at `point`. */
export interface CarStrike {
	readonly id: number;
	readonly due: number;
	readonly damage: number;
	readonly point: Vec3;
	/** The Invid whose hit this is (#3571), carried onto the car's fuse if it empties it. */
	readonly who?: InvidKind;
}

/** What a landed hit did (#810): where it struck the car, for the spark and the clang, and whether it killed it. */
export interface CarStruck {
	readonly id: number;
	readonly at: Vec3;
	readonly died?: true;
}

/** The player's rounds and missiles at their share (core/combat/damage VERITECH, #638); a foe's whole. */
export const CAR_FIRE = {
	/** A foe's round or the impact cannon's: one hit. */
	foeRound: 1,
	/** A shell bursting (the foe's) or a missile (the player's, before its share): CAR_BLAST's. */
	burstReach: CAR_BLAST.missileReach,
	burstDamage: CAR_BLAST.missileDamage,
	/** The dumbfire (#445) blows a parked car outright: it kills a moved one outright. */
	dumbReach: CAR_BLAST.dumbfireReach,
	dumbDamage: CAR_BLAST.hp,
	/** A tracer that grazes a car counts (m). */
	pad: CAR_BLAST.pad
} as const;

/** The moved cars fire can reach: every one left standing, not the one the pilot sits in (it takes its own). */
function targets(
	cars: readonly ParkedCar[],
	moved: readonly MovedCar[] | undefined,
	driving: number | null
): { m: MovedCar; car: ParkedCar }[] {
	const out: { m: MovedCar; car: ParkedCar }[] = [];
	for (const m of moved ?? []) {
		const car = cars[m.id];
		// Nor another player's (#2489): their own page takes its fire (multiplayer spec 7.4).
		if (car && m.id !== driving && m.drivenBy === undefined) out.push({ m, car });
	}
	return out;
}

/** Metres from `p` to a car's box where it stands (0 inside), height counting. */
export function distanceToCar(car: ParkedCar, at: MovedCar, p: Vec3): number {
	const b = carBox(car, at);
	const q = b.orientation;
	const o = rotateVector(
		{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
		{
			x: p.x - b.center.x,
			y: p.y - b.center.y,
			z: p.z - b.center.z
		}
	);
	const dx = Math.max(0, Math.abs(o.x) - b.half.x);
	const dy = Math.max(0, Math.abs(o.y) - b.half.y);
	const dz = Math.max(0, Math.abs(o.z) - b.half.z);
	return Math.hypot(dx, dy, dz);
}

/** What a hit takes off `car`: a Cyclone takes three of anything (#2902), so none counts for more than one. */
const worn = (car: ParkedCar, damage: number): number =>
	DRIVE.classes[car.cls].bike ? Math.min(1, damage) : damage;

/**
 * This step's fire, booked on the moved cars it reaches: each round on the
 * first car on its line (as a parked car's `carOnLine`), landing that share of
 * its flight on; each burst on every car in its reach, at once.
 */
export function aimAtCars(
	cars: readonly ParkedCar[],
	moved: readonly MovedCar[] | undefined,
	driving: number | null,
	rounds: readonly CarRound[],
	bursts: readonly CarBurst[],
	clock: number
): CarStrike[] {
	const reach = targets(cars, moved, driving);
	if (!reach.length) return [];
	const out: CarStrike[] = [];
	const padded = reach.map(({ m, car }) => ({
		m,
		car,
		box: carBox(
			{ hw: car.hw + CAR_FIRE.pad, hd: car.hd + CAR_FIRE.pad, h: car.h + CAR_FIRE.pad },
			m
		)
	}));
	for (const r of rounds) {
		const dx = r.to.x - r.from.x,
			dy = r.to.y - r.from.y,
			dz = r.to.z - r.from.z;
		const len = Math.hypot(dx, dy, dz);
		if (!(len > 1e-6) || !(r.damage > 0)) continue;
		const dir = { x: dx / len, y: dy / len, z: dz / len };
		let best: { id: number; car: ParkedCar; d: number } | null = null;
		for (const { m, car, box } of padded) {
			const d = rayBox(box, r.from, dir, best ? best.d : len);
			if (d !== null && (!best || d < best.d)) best = { id: m.id, car, d };
		}
		if (!best) continue;
		const t = best.d / len;
		out.push({
			id: best.id,
			due: clock + r.travelMs * t,
			damage: worn(best.car, r.damage),
			point: { x: r.from.x + dx * t, y: r.from.y + dy * t, z: r.from.z + dz * t },
			...(r.who ? { who: r.who } : {})
		});
	}
	for (const b of bursts) {
		if (!(b.damage > 0)) continue;
		for (const { m, car } of reach)
			if (distanceToCar(car, m, b.at) <= b.reach)
				out.push({
					id: m.id,
					due: clock,
					damage: worn(car, b.damage),
					point: b.at,
					...(b.who ? { who: b.who } : {})
				});
	}
	return out;
}

/**
 * At `clock`: the strikes that have landed, in the order they did, worn off
 * their cars. The one that empties a car kills it (`dead`, the street's dented
 * car); a dead car still rings and sparks, and takes nothing more. A strike on
 * a car no longer standing where it was hit (driven off, or gone) lands on nothing.
 */
export function landStrikes(
	moved: readonly MovedCar[] | undefined,
	strikes: readonly CarStrike[],
	clock: number,
	driving: number | null
): { cars: readonly MovedCar[] | undefined; pending: readonly CarStrike[]; struck: CarStruck[] } {
	if (!strikes.length) return { cars: moved, pending: strikes, struck: [] };
	const due: CarStrike[] = [];
	const pending: CarStrike[] = [];
	for (const s of strikes) (s.due <= clock ? due : pending).push(s);
	if (!due.length) return { cars: moved, pending: strikes, struck: [] };
	due.sort((a, b) => a.due - b.due);
	const byId = new Map<number, MovedCar>();
	for (const m of moved ?? []) byId.set(m.id, m);
	const struck: CarStruck[] = [];
	for (const s of due) {
		const m = byId.get(s.id);
		if (!m || s.id === driving || m.drivenBy !== undefined) continue;
		const health = Math.max(0, m.health - s.damage);
		const died = !m.dead && health <= 0;
		const emptied = !m.burning && !m.blown && m.health > 0 && health <= 0;
		byId.set(s.id, {
			...m,
			health,
			dead: m.dead || died,
			...(emptied && s.who ? { litBy: s.who } : {})
		});
		struck.push(died ? { id: s.id, at: s.point, died: true } : { id: s.id, at: s.point });
	}
	const cars = (moved ?? []).map((m) => byId.get(m.id)!);
	return { cars, pending, struck };
}
