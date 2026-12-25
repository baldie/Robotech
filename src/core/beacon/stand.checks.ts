/**
 * The checks behind stand.test.ts (a sample) and stand.sweep.test.ts (many
 * cities) (#3076): the Destroid cutscene's impact shot sees its shells land.
 * Beacons on real roofs, the hatch core/run would pick, one foe on a street
 * crossing 60 to 190 m off, the volley fired by the strike's own step
 * (`strike`), then the shot's eye as main.ts builds it (`cutView`, `shotView`,
 * the hull clip) against the city's boxes, from both ends of each line, so an
 * eye inside a building counts as blocked too.
 */
import { expect } from 'vitest';
import { keepCutInHull } from '../camera/cut';
import { cityVolume, HOLD_CLEARANCE } from '../camera/hull';
import { shotView } from '../cassette/cassette';
import { citySim } from '../city/simCity';
import { roofRooms } from '../city/roofRooms';
import { createHealth } from '../combat/damage';
import { defaultGrazeTuning } from '../collision/graze';
import { pushOut } from '../collision/proxy';
import type { Lead } from '../guide/lead';
import type { Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import type { Run, RunRules, RunStep } from '../run';
import { LAYER } from '../world/layers';
import { boxesNear, clear, type Occluders } from '../world/occlusion';
import { BEACON, createBeacon, plant, type Beacon, type RoofPart } from './beacon';
import { cutTimes, cutView, DESTROID_CUT, withCut } from './cutscene';
import { hatchSites, pickHatch, type HatchSite } from './hatch';
import { roofParts } from './site';
import { strike } from './step';

/** City `seed`'s sim side, with its roofs, its hatch sites and its hull worked out once. */
export function standCity(seed: number) {
	const sim = citySim('', seed, { lowPower: false, graze: defaultGrazeTuning });
	return {
		occ: sim.roam.occluders!,
		roam: sim.roam,
		rooms: roofRooms(sim.layout),
		roofs: roofParts(sim.layout),
		sites: hatchSites(sim.layout),
		volume: cityVolume(sim.layout)
	};
}
type City = ReturnType<typeof standCity>;

/** The strike's impact shot for a beacon planted at `at` on `roof` with one foe at `foe`. */
export function impactShot(city: City, roof: RoofPart, at: Vec3, foe: Vec3, hatch: HatchSite) {
	const occ = city.occ;
	const carried: Beacon = { ...createBeacon(), phase: 'carried' };
	const beacon = withCut(
		plant(carried, at, [roof], 10_000, { from: hatch.at, post: hatch.at }),
		hatch
	);
	const lead: Lead = {
		id: 1,
		travelled: 1,
		position: foe,
		before: foe,
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		moving: false,
		health: createHealth('grunt')
	};
	const run = { clock: beacon.strike!.fireAt, beacon, lead } as unknown as Run;
	const rules = { roofs: [roof], tuning: BEACON, cut: { tuning: DESTROID_CUT } };
	const step = strike(
		{ run } as RunStep,
		rules as unknown as NonNullable<RunRules['beacon']>,
		{} as RunRules,
		occ
	);
	const s = step.run.beacon!.strike!;
	const v = cutView(s, at, cutTimes(s).impact + 1)!;
	const view = keepCutInHull(
		shotView(v.eye, { x: v.target.x, y: v.target.y - 4, z: v.target.z }),
		city.volume,
		HOLD_CLEARANCE.craft
	);
	return {
		eye: view.eye,
		target: view.target,
		rounds: s.rounds.length,
		seen: s.rounds.filter((r) => sees(occ, view.eye, { ...r.to, y: r.to.y + 4 })).length,
		targetSeen: sees(occ, view.eye, view.target)
	};
}

/** Nothing built stands between `eye` and `p`, and `eye` is in the open. */
const sees = (o: Occluders, eye: Vec3, p: Vec3) =>
	clear(o, eye, p, 'lock') && clear(o, p, eye, 'lock');

/** The impact shot with the beacon mid-roof on building `id` and one foe at `foe`, its hatch as core/run picks it. */
export function shotFrom(city: City, id: number, foe: Vec3) {
	const top = city.roofs.filter((r) => r.building === id).at(-1)!;
	// Mid-roof, whatever room stands there: the plant's own rule is roofs.checks.ts's.
	const roof = { ...top, rooms: [] };
	const at = { x: (roof.x0 + roof.x1) / 2, y: roof.y1, z: (roof.z0 + roof.z1) / 2 };
	const hatch = pickHatch(city.sites, at, [foe]);
	return hatch && impactShot(city, roof, at, foe, hatch);
}

/** What a city's impact shots show, over every `every`th roof exit and up to `foes` crossings each. */
export function standCounts(seed: number, every: number, foes: number) {
	const city = standCity(seed);
	const parts = city.roofs;
	const out = { cases: 0, targetHidden: 0, allHidden: [] as string[] };
	const { xs, zs } = city.roam;
	const occ = city.occ;
	// Crossings a foe can stand at: some at the hold's edge are inside its wall's columns.
	const open = (c: { x: number; z: number }) =>
		boxesNear(occ, c.x, c.z, 32, LAYER.STRUCTURE | LAYER.HOLD_DRESS | LAYER.BUILDING, {
			wide: LAYER.STRUCTURE | LAYER.HOLD_DRESS
		}).every((e) => !pushOut([e.box], { x: c.x, y: 4, z: c.z }, 6));
	const near = (p: Vec3) =>
		xs
			.flatMap((x) => zs.map((z) => ({ x, y: 0, z, d: Math.hypot(x - p.x, z - p.z) })))
			.filter((c) => c.d >= 60 && c.d <= BEACON.markRadius && open(c))
			.sort((a, b) => a.d - b.d);
	const seen = new Set<number>();
	city.rooms.forEach((room, i) => {
		if (i % every || seen.has(room.building)) return;
		seen.add(room.building);
		const top = parts.filter((r) => r.building === room.building).at(-1)!;
		const all = near({ x: (top.x0 + top.x1) / 2, y: 0, z: (top.z0 + top.z1) / 2 });
		for (let k = 0; k < Math.min(foes, all.length); k++) {
			const c = all[Math.floor((k * all.length) / Math.min(foes, all.length))]!;
			const shot = shotFrom(city, room.building, { x: c.x, y: 0, z: c.z });
			if (!shot) continue;
			out.cases++;
			if (!shot.targetSeen) out.targetHidden++;
			if (!shot.seen)
				out.allHidden.push(`city ${seed} roof ${room.building} foe ${c.x | 0},${c.z | 0}`);
		}
	});
	return out;
}

/** City `seed`: no impact shot with every landing hidden, and the target itself in sight all but always. */
export function checkStands(seed: number, every: number, foes: number): void {
	const c = standCounts(seed, every, foes);
	expect(c.cases, 'sampled').toBeGreaterThan(20);
	expect(c.allHidden.slice(0, 5), `${c.allHidden.length} of ${c.cases} see no landing`).toEqual([]);
	expect(c.targetHidden / c.cases, 'the target hidden').toBeLessThan(0.02);
}
