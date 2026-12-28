// What the Soldier's indoor tests share (#3424): the town's houses open to it, and one walked round a house.
import { createInteriors } from '../city/interior';
import { furnitureBoxes } from '../onfoot/furniture';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { houseIndoors, type HouseWays, type Lookout } from './indoors';
import type { Scout, ScoutWorld } from './scout';
import { apart, townOf } from './scout.checks';
import { SOLDIER, soldierAt, soldierGround, stepSoldier, type SoldierStep } from './soldier';

const opened = new Map<number, ScoutWorld>();
/** `seed`'s town with the insides of its houses in it. */
export function openTown(seed: number): ScoutWorld {
	let world = opened.get(seed);
	if (!world) {
		const { world: shut } = townOf(seed);
		const insides = createInteriors(shut.layout, shut.layout.buildings.length);
		const indoors = houseIndoors(
			shut.layout,
			shut.world,
			(id) => insides.interiorFor(id),
			furnitureBoxes
		);
		opened.set(seed, (world = { ...shut, indoors }));
	}
	return world;
}
export const waysOf = (w: ScoutWorld, house: number, wrecked = false): HouseWays =>
	w.indoors!.house(house, wrecked, soldierGround(w.layout, w.world));

/** A Soldier out in front of `house`, its quarry last seen at `at` in there. */
export function sentIn(w: ScoutWorld, house: number, at: Vec3): Scout {
	const { gate, out } = waysOf(w, house).doors[0]!;
	const spot = { x: gate.x + out.x * 3, z: gate.z + out.z * 3 };
	const s = soldierAt(w, spot, Math.atan2(-out.x, -out.z), 7);
	return { ...s, alert: { ...s.alert, state: 'heard', at } };
}

/**
 * What is wrong with the way a Soldier goes over `house`, nobody in it, from outside
 * and out again; its furniture `thrown` about after so long (s), if it is.
 */
export function searchOf(w: ScoutWorld, house: number, thrown = Infinity): string[] {
	const [whole, wreck] = [waysOf(w, house), waysOf(w, house, true)];
	let ways = whole;
	const bad: string[] = [];
	const [first] = ways.lookouts;
	if (!first) return [`house ${house}: nowhere to look from`];
	let s = sentIn(w, house, first);
	const left = new Set<Lookout>(ways.lookouts);
	const walk = (SOLDIER.walk * STEP_MS) / 1000 + 1e-6;
	let [inside, still, over] = [false, 0, false];
	const say = (what: string) => {
		const { x, y, z } = s.position;
		if (bad.length < 5)
			bad.push(`house ${house}: ${what} at ${[x, y, z].map((v) => v.toFixed(1)).join()}`);
	};
	for (let t = 0; t < (400 * 1000) / STEP_MS && !over; t++) {
		const wrecked = t * STEP_MS > thrown * 1000;
		ways = wrecked ? wreck : whole;
		s = stepSoldier(s, null, w, STEP_MS, { wrecked: () => wrecked }).scout;
		const { position: p, before } = s;
		const moved = Math.hypot(p.x - before.position.x, p.z - before.position.z);
		if (moved > walk) say(`${((moved / STEP_MS) * 1000).toFixed(2)} m/s`);
		still = moved < 0.002 ? still + STEP_MS : 0;
		if (still > 6000) {
			say('stuck');
			break;
		}
		const within = w.indoors!.at(p) === house;
		inside ||= within;
		over = inside && !s.soldier?.search;
		for (const l of left)
			if (Math.abs(l.y - p.y) < 0.2 && apart(l, p) < 0.5 && moved < 0.002) left.delete(l);
		// Where the furniture comes down on it, it may be in it a moment.
		if (within && !wrecked) {
			// Its middle and the slimmest it goes: in no wall, and no cupboard.
			const hit = ways.solids.some((b) => {
				if (b.center.y + b.half.y < p.y + 0.6 || b.center.y - b.half.y > p.y + 1.7) return false;
				const { w: c, y: q } = b.orientation;
				const [cos, sin] = [c * c - q * q, 2 * c * q];
				const [dx, dz] = [p.x - b.center.x, p.z - b.center.z];
				const u = Math.max(0, Math.abs(dx * cos - dz * sin) - b.half.x);
				const v = Math.max(0, Math.abs(dx * sin + dz * cos) - b.half.z);
				return Math.hypot(u, v) < 0.27;
			});
			if (hit) say('in a wall');
		}
	}
	if (!inside) say('never went in');
	else if (!over) say('never came out');
	else if (w.indoors!.at(s.position) !== undefined) say('gave up inside');
	if (left.size && thrown === Infinity)
		say(`${left.size} of ${whole.lookouts.length} never looked round from`);
	return bad;
}

/**
 * What is wrong with the way a Soldier on `house`'s porch goes when it hears something:
 * past each other door, or back inside; and again, 2 m further off, `moves` steps later while it is
 * still out there. `out`: on its way out, not in.
 */
export function porchOf(w: ScoutWorld, house: number, out: boolean, moves = 0): string[] {
	const ways = waysOf(w, house);
	const { doors, lookouts, solids } = ways;
	const bad: string[] = [];
	const leads: Vec3[] = [
		...doors.map(({ gate, out: o }) => ({ x: gate.x + o.x * 6, y: 0, z: gate.z + o.z * 6 })),
		...lookouts.slice(-1)
	];
	doors.forEach((door, k) => {
		for (const lead of leads)
			for (const along of [0.15, 0.3, 0.5, 0.85]) {
				const { gate, at } = door;
				const position = {
					x: gate.x + (at.x - gate.x) * along,
					y: at.y * along,
					z: gate.z + (at.z - gate.z) * along
				};
				const from = sentIn(w, house, lookouts[0]!);
				const search = {
					house,
					phase: out ? ('out' as const) : ('in' as const),
					door: k,
					at: lookouts[0]!,
					fresh: !out,
					looked: [],
					next: null,
					way: out ? [{ ...gate, y: 0 }] : [at, door.inside],
					bound: out ? ('out' as const) : ('door' as const),
					dwellMs: 0,
					wrecked: false
				};
				let s: Scout = {
					...from,
					position,
					before: { position, heading: from.heading },
					alert: { ...from.alert, state: 'heard', at: lead },
					soldier: { ...from.soldier!, search }
				};
				for (let t = 0; t < 25 * 60 && s.soldier!.search; t++) {
					// Once, a moment after the first.
					if (moves && t === moves) {
						const off = { x: lead.x - position.x, z: lead.z - position.z };
						const far = Math.hypot(off.x, off.z) || 1;
						const now = { ...lead, x: lead.x + (2 * off.x) / far, z: lead.z + (2 * off.z) / far };
						s = { ...s, alert: { ...s.alert, state: 'heard', at: now } };
					}
					s = stepSoldier(s, null, w, STEP_MS).scout;
					const p = s.position;
					// Its middle in anything solid at its waist.
					const hit = solids.some((b) => {
						if (b.center.y + b.half.y < p.y + 0.6 || b.center.y - b.half.y > p.y + 1.7)
							return false;
						const { w: c, y: q } = b.orientation;
						const [cos, sin] = [c * c - q * q, 2 * c * q];
						const [dx, dz] = [p.x - b.center.x, p.z - b.center.z];
						return (
							Math.abs(dx * cos - dz * sin) < b.half.x + 0.2 &&
							Math.abs(dx * sin + dz * cos) < b.half.z + 0.2
						);
					});
					if (!hit) continue;
					bad.push(
						`house ${house}, door ${k}, ${along}: in a wall at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`
					);
					break;
				}
			}
	});
	return bad;
}

/** `s` for `seconds`, `each` told of every step. */
export function goOn(
	s: Scout,
	w: ScoutWorld,
	seconds: number,
	quarry: Vec3 | null,
	each: (step: SoldierStep) => boolean | void = () => {},
	senses: Parameters<typeof stepSoldier>[4] = {}
): { s: Scout; steps: SoldierStep[] } {
	const steps: SoldierStep[] = [];
	for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
		const q = quarry && { position: quarry, afoot: true };
		const step = stepSoldier(s, q, w, STEP_MS, senses);
		steps.push(step);
		s = step.scout;
		if (each(step)) break;
	}
	return { s, steps };
}
