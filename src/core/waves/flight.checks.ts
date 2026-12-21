/**
 * A raid's flight in (#1471), flown as core/run flies it: wave `wave`'s hole
 * and landing spots picked for a city and a run's seed, its foes made by
 * `dropFoe` with the raid's entry, then each stepped by `stepDrop` on the
 * fixed tick, the cutscene holding them, until it stands on the street.
 * Shared by flight.test.ts (a sample) and flight.sweep.test.ts (every city).
 */
import { raidHall, wallBreach } from '../arrival/wall';
import { cityVolume } from '../camera/hull';
import { cityLayout, CITY } from '../city/layout';
import { standOf } from '../foes/bodies';
import { foeModel, PODS } from '../foes/pods';
import type { Lead } from '../guide/lead';
import { roamWorld } from '../guide/roam';
import { STEP_MS } from '../loop';
import type { Quat, Vec3 } from '../math';
import { cityWorld } from '../world/city';
import { bossMoment, FLIGHT, flightSeed } from './flight';
import { landingGround, pickHole, pickLanding, RAID } from './raid';
import { dropFoe, stepDrop, WAVES, type RaidEntry, type Slot } from './waves';

/** One foe's flight, a sample a step: where it was, its facing, its speed, its stage. */
export interface Trace {
	readonly role: Lead['role'];
	readonly to: Vec3;
	readonly land: number | null;
	readonly delayMs: number;
	/** Inside the hole, where its way bends off toward its spot. */
	readonly via: Vec3;
	readonly at: Vec3[];
	readonly facing: Quat[];
	readonly speed: number[];
	readonly stage: (string | undefined)[];
	/** The boss's moment (#1471), 0 to 1, as the camera reads it; null outside it. */
	readonly moment: (number | null)[];
	/** The step it reached the street on, or -1. */
	readonly landedAt: number;
	readonly end: Lead;
}

export interface FlyIn {
	readonly hole: ReturnType<typeof pickHole>;
	readonly foes: Trace[];
}

const LAYOUTS = new Map<number, ReturnType<typeof setup>>();
function setup(city: number) {
	const layout = cityLayout(city);
	const doors = wallBreach(layout);
	const world = roamWorld(layout, cityWorld(layout));
	return { layout, doors, world, volume: cityVolume(layout), hall: raidHall(layout) };
}
export function cityOf(city: number) {
	let s = LAYOUTS.get(city);
	if (!s) LAYOUTS.set(city, (s = setup(city)));
	return s;
}

const PLAYER = { x: (CITY.x0 + CITY.x1) / 2, y: 40, z: (CITY.z0 + CITY.z1) / 2 };

/**
 * Wave `wave` (1 or 2) of run `seed` in city `city` flown in, smooth (#1471)
 * or `rigid`; without `landing` (`?landing=off`), each levels out over its
 * spot and is loose (its `landedAt` the step it got there). `slots` flies
 * other foes in that wave's place (a boss-led wave, #2252).
 */
export function flyIn(
	city: number,
	seed: number,
	wave: number,
	rigid = false,
	landing = true,
	slots: readonly Slot[] = WAVES.lineup[wave]!
): FlyIn {
	const { doors, world, hall } = cityOf(city);
	const occ = world.occluders;
	const hole = pickHole(hall, doors, [], seed, wave);
	const top = WAVES.settle + RAID.headroom;
	const street = (x: number, z: number) => landingGround(occ, x, z, top);
	const to = pickLanding(
		world,
		hole.hole,
		PLAYER,
		[],
		seed,
		wave,
		slots.length,
		WAVES.settle,
		RAID,
		(x, z) => street(x, z) !== null
	);
	const land = to.map((p, k) => {
		if (!landing) return null;
		const ground = street(p.x, p.z);
		return ground === null ? null : ground + standOf(foeModel(slots[k]!, PODS));
	});
	const entry: RaidEntry = {
		hole: 0,
		to,
		pace: RAID.pace,
		land,
		...(rigid ? {} : { flight: flightSeed(seed, wave) })
	};
	const foes = slots.map((slot, k) => {
		let foe = dropFoe(slot, k, hole, RAID.blastMs, WAVES, entry);
		// Its delay as the wave staggers it (core/waves stepWaves).
		foe = { ...foe, drop: { ...foe.drop!, delayMs: foe.drop!.delayMs + k * WAVES.staggerMs } };
		const delayMs = foe.drop!.delayMs;
		const t: Omit<Trace, 'landedAt' | 'end'> = {
			role: foe.role,
			to: to[k]!,
			land: land[k] ?? null,
			delayMs,
			via: foe.drop!.via!,
			at: [],
			facing: [],
			speed: [],
			stage: [],
			moment: []
		};
		let landedAt = -1;
		for (let i = 0; i < RAID.maxMs / STEP_MS + 600 && landedAt < 0; i++) {
			foe = stepDrop(foe, STEP_MS, WAVES, true);
			t.at.push(foe.position);
			t.facing.push(foe.orientation);
			t.speed.push(foe.drop?.speed ?? 0);
			t.stage.push(foe.drop?.stage);
			t.moment.push(bossMoment(foe));
			if (foe.drop?.stage === 'landed' || !foe.drop) landedAt = i;
		}
		return { ...t, landedAt, end: foe };
	});
	return { hole, foes };
}

/** The angle between two orientations, radians. */
export function turnBetween(a: Quat, b: Quat): number {
	const d = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
	return 2 * Math.acos(Math.min(1, d));
}

/**
 * Everything wrong with city `city`'s raids over `runs`, smooth: a turn past
 * the cap, a jump in speed, a foe off its spot, or a path out of the hold.
 * None, to pass.
 */
export function roughFlights(city: number, runs: readonly number[]): string[] {
	const bad: string[] = [];
	const { volume } = cityOf(city);
	const turnCap = FLIGHT.turnRate * (STEP_MS / 1000) + 1e-6;
	const speedCap = FLIGHT.accel * (STEP_MS / 1000) + 1e-6;
	for (const seed of runs)
		for (const wave of [1, 2]) {
			const { hole, foes } = flyIn(city, seed, wave);
			const rigid = flyIn(city, seed, wave, true).foes;
			const into = (q: Vec3) =>
				(q.x - hole.hole.x) * hole.heading.x + (q.z - hole.hole.z) * hole.heading.z;
			const closest = (f: Trace) => {
				let most = Infinity;
				for (let i = 0; i < f.at.length && f.stage[i] === undefined; i++)
					if (into(f.at[i]!) >= RAID.clear) most = Math.min(most, volume.depth(f.at[i]!));
				return most;
			};
			foes.forEach((f, k) => {
				const tag = `city ${city} run ${seed} wave ${wave} foe ${k}`;
				if (f.landedAt < 0) {
					bad.push(`${tag}: never landed`);
					return;
				}
				const p = f.end.position;
				if (Math.hypot(p.x - f.to.x, p.z - f.to.z) > 0.01 || Math.abs(p.y - (f.land ?? NaN)) > 0.01)
					bad.push(`${tag}: landed at ${p.x | 0},${p.y | 0},${p.z | 0}, not its spot`);
				for (let i = 1; i <= f.landedAt; i++) {
					const turn = turnBetween(f.facing[i - 1]!, f.facing[i]!);
					if (turn > turnCap) {
						bad.push(`${tag}: turned ${((turn * 180) / Math.PI).toFixed(2)} deg in step ${i}`);
						break;
					}
					if (Math.abs(f.speed[i]! - f.speed[i - 1]!) > speedCap) {
						bad.push(`${tag}: speed jumped ${f.speed[i - 1]} to ${f.speed[i]} in step ${i}`);
						break;
					}
				}
				// Inside the hold once through the hole: clear of the hull, and never nearer it
				// (the girders over it) than the hole's own mouth or the straight legs it
				// replaces came (a spot by a wall); no higher than it came in. Its fall onto
				// the street is straight down over its spot, as before.
				const clear = Math.min(FLIGHT.hullClear, volume.depth(f.via), closest(rigid[k]!)) - 1e-6;
				for (let i = 0; i < f.at.length; i++) {
					const q = f.at[i]!;
					if (f.stage[i] !== undefined) break;
					if (into(q) < RAID.clear) continue;
					if (volume.depth(q) < clear || q.y > f.via.y + 1e-6) {
						bad.push(`${tag}: out of the hold at ${q.x | 0},${q.y | 0},${q.z | 0}`);
						break;
					}
				}
			});
		}
	return bad;
}
