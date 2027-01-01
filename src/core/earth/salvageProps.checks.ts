// Shared checks for #3444's Earth salvage props, wrecked Alpha, corporate office,
// exterior metal stair, rooftop AC and Invid roof pursuit (used by both the fast
// test and the multi-seed sweep).
import { expect } from 'vitest';
import { breakKindOf } from '../city/breakables';
import { doorwayAt } from '../city/doorways';
import { footprint } from '../city/dressing';
import { createInteriors } from '../city/interior';
import { SIDEWALK } from '../city/layout';
import { furnishOfficeFloor } from '../city/office';
import { clearLine } from '../guide/alert';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import { alphaPart, alphaPlacement, atAlphaWreck, onOpeningApproach } from './alphaWreck';
import { atFlowers } from './flowers';
import { atGarage, toRect } from './garage';
import { atOfficeStair, officeAcPart, officeAcPlacement, officeStairBoxes } from './officeStair';
import { SCOUT, scoutAt } from './scout';
import { apart, hunt, townOf } from './scout.checks';
import { skyOf } from './scoutFly';
import { at, begin, places, play, rulesFor } from './scrap.checks';
import { salvageNow } from './scrapStep';
import { TOWN, townLayout } from './town';
import { atTruck } from './trucks';

/** The wrecked Alpha lies on none of the town's own trees, lamps or cars on `seed` (#3991). */
export function checkAlphaOffProps(seed: number): void {
	const { alpha, props } = townLayout(seed);
	expect(alpha, `seed ${seed}: wrecked Alpha`).toBeDefined();
	const under = props.filter((p) => p.y <= 0 && atAlphaWreck(alpha, p.x, p.z));
	expect(under, `seed ${seed}: ground props under the wrecked Alpha`).toEqual([]);
}

/** No crate stands on the office's outside stair on `seed`, nor so near that the pilot cannot get by to it (#4216). */
export function checkCratesOffStair(seed: number): void {
	const { layout, dressing } = townOf(seed).sim;
	const on = dressing.filter(
		(p) =>
			breakKindOf(p.item) === 'heap' &&
			atOfficeStair(layout.officeStair, p.x, p.z, footprint(p.item, p.scale) + 0.5)
	);
	expect(on, `seed ${seed}: crates at the office stair`).toEqual([]);
}

/** Verifies every #3444 invariant on `seed`'s Earth town. */
export function checkSalvageTown(seed: number): void {
	const { sim, world, ground } = townOf(seed);
	const { layout } = sim;

	// 1. Exactly one corporate office (2-storey flat-roofed, between homes & ruins) with an exterior stair.
	const offices = layout.buildings.flatMap((b, id) => (b.office ? [{ b, id }] : []));
	expect(offices, `seed ${seed}: one corporate office`).toHaveLength(1);
	const office = offices[0]!;
	expect(office.b.prefab).toBeUndefined();
	expect(office.b.parts[0]!.y1).toBe(8);
	expect(office.b.parts[0]!.shape).toBe('box');
	const stair = layout.officeStair!;
	expect(stair, `seed ${seed}: office stair`).toBeDefined();
	expect(stair.building).toBe(office.id);
	expect(stair.top).toBe(8);

	// The exterior stair keeps clear of every street, door, other building, garage, truck and Flower of Life.
	const { rect } = stair;
	const mid = { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 };
	expect(atGarage(layout.garages, mid.x, mid.z, 1), `seed ${seed}: stair clear of garages`).toBe(
		false
	);
	expect(atTruck(layout.trucks, mid.x, mid.z, 1), `seed ${seed}: stair clear of trucks`).toBe(
		false
	);
	expect(atFlowers(layout.flowers, mid.x, mid.z, 1), `seed ${seed}: stair clear of flowers`).toBe(
		false
	);
	expect(
		doorwayAt(layout, stair.foot.x, stair.foot.z, 0.5),
		`seed ${seed}: stair foot clear of doors`
	).toBeNull();
	for (const s of layout.streets) {
		const [along, across] = s.axis === 'x' ? [mid.x, mid.z] : [mid.z, mid.x];
		const half = s.width / 2 + SIDEWALK;
		const overlaps = along >= s.from && along <= s.to && Math.abs(across - s.at) < half;
		expect(overlaps, `seed ${seed}: stair off street`).toBe(false);
	}
	for (const [id, b] of layout.buildings.entries()) {
		if (id === office.id) continue;
		expect(
			rect.x0 < b.lot.x1 && rect.x1 > b.lot.x0 && rect.z0 < b.lot.z1 && rect.z1 > b.lot.z0,
			`seed ${seed}: stair clear of building ${id}`
		).toBe(false);
	}
	expect(officeStairBoxes(stair).walk.length).toBeGreaterThan(30);

	// 2. Corporate office has a server rack and a copier indoors, and a reachable `server` salvage spot.
	const interiors = createInteriors(layout, TOWN.houses);
	const inside = interiors.interiorFor(office.id);
	expect(inside.home).toBeUndefined();
	const officeItems = inside.floors.flatMap((_, k) => furnishOfficeFloor(inside, k));
	expect(
		officeItems.some((p) => p.item === 'salvage/server-rack'),
		`seed ${seed}: office has server rack`
	).toBe(true);
	expect(
		officeItems.some((p) => p.item === 'office/copier'),
		`seed ${seed}: office has copier`
	).toBe(true);

	const r = rulesFor('&scout=off', seed);
	const officeParts = r.scrap!.houses.of(office.id);
	expect(
		officeParts.some((p) => p.kind === 'server'),
		`seed ${seed}: office has reachable server salvage spot`
	).toBe(true);
	expect(
		officeParts.some((p) => p.kind === 'copier'),
		`seed ${seed}: office has reachable copier salvage spot`
	).toBe(true);

	// 3. Exactly one wrecked grey Alpha Fighter out in the ruins, never on the opening ride's path.
	const alpha = layout.alpha!;
	expect(alpha, `seed ${seed}: wrecked Alpha`).toBeDefined();
	expect(onOpeningApproach(alpha.x, alpha.z), `seed ${seed}: Alpha off opening ride`).toBe(false);
	expect(
		atGarage(layout.garages, alpha.x, alpha.z, 3),
		`seed ${seed}: Alpha clear of garages`
	).toBe(false);
	expect(atTruck(layout.trucks, alpha.x, alpha.z, 3), `seed ${seed}: Alpha clear of trucks`).toBe(
		false
	);
	expect(
		atFlowers(layout.flowers, alpha.x, alpha.z, 3),
		`seed ${seed}: Alpha clear of flowers`
	).toBe(false);
	for (const b of layout.buildings)
		expect(
			toRect(b.lot, alpha.x, alpha.z),
			`seed ${seed}: Alpha clear of buildings`
		).toBeGreaterThan(3);
	expect(alphaPlacement(alpha)?.item).toBe('salvage/alpha-wreck');
	expect(alphaPart(alpha)?.kind).toBe('alpha');

	// 4. Rooftop AC cluster sits on the office roof and its `ac` spot is salvageable.
	const acPlace = officeAcPlacement(layout)!;
	expect(acPlace.item).toBe('salvage/ac-group');
	expect(acPlace.y).toBe(8);
	expect(officeAcPart(layout)?.part.kind).toBe('ac');

	// 5. All new outdoor salvage kinds + separate gas station pumps are placed & reachable.
	const all = places(r);
	const run = begin(r);
	for (const kind of [
		'alpha',
		'ac',
		'pump',
		'dumpster',
		'mower',
		'radio',
		'forklift',
		'airstation',
		'scooter'
	] as const) {
		const idx = all.findIndex((p) => 'part' in p && p.part.kind === kind);
		expect(idx, `seed ${seed}: has ${kind}`).toBeGreaterThanOrEqual(0);
		expect(salvageNow(at(idx, run, r), r), `seed ${seed}: ${kind} salvageable`).toBe(idx);
	}
	expect(
		sim.dressing.some((p) => p.item === 'salvage/fuel-pump'),
		`seed ${seed}: intact separate fuel pump at gas station`
	).toBe(true);
	expect(
		sim.dressing.some((p) => p.item === 'salvage/fuel-pump-open'),
		`seed ${seed}: open-panel fuel pump at gas station`
	).toBe(true);

	// 6. An Invid Scout on the ground that sees the pilot up on the corporate office roof flies up after them.
	const sky = skyOf(layout, sim.world);
	const officeRoof = sky.roof(office.id);
	expect(officeRoof, `seed ${seed}: Scout sky recognizes office roof`).not.toBeNull();
	const pilotOnRoof = {
		x: stair.landing.x,
		y: officeRoof!.surface(stair.landing.x, stair.landing.z),
		z: stair.landing.z
	};
	let scout = null;
	for (const dist of [24, 30, 36]) {
		for (let k = 0; k < 16 && !scout; k++) {
			const a = (k / 16) * Math.PI * 2;
			const spot = { x: pilotOnRoof.x + Math.sin(a) * dist, z: pilotOnRoof.z + Math.cos(a) * dist };
			if (apart(ground.free(spot), spot) > 0.05) continue;
			const cand = scoutAt(world, spot, a + Math.PI);
			if (
				clearLine(
					world.sight,
					{ x: cand.position.x, y: cand.position.y + SCOUT.eye, z: cand.position.z },
					{ x: pilotOnRoof.x, y: pilotOnRoof.y + 1.4, z: pilotOnRoof.z }
				)
			)
				scout = cand;
		}
	}
	expect(scout, `seed ${seed}: Scout can see pilot on office roof`).not.toBeNull();
	const { steps } = hunt(
		scout!,
		world,
		35,
		pilotOnRoof,
		(s) => s.scout.roof === office.id && !s.scout.flight
	);
	expect(
		steps.some((s) => s.scout.roof === office.id),
		`seed ${seed}: Invid Scout flew up onto the corporate office roof`
	).toBe(true);
}

/** Walks a pilot on foot from the ground up the corporate office's exterior stair onto the flat roof (y = 8). */
export function walkUpOfficeStair(seed: number): void {
	const r = rulesFor('&scout=off', seed);
	const stair = townOf(seed).sim.layout.officeStair!;
	const run0 = begin(r);
	// Start at the foot of the exterior stair facing straight up Flight 1.
	let run = placePilot(
		{ ...run0, scouts: [] },
		r,
		{ x: stair.foot.x, y: 0, z: stair.foot.z },
		stair.foot.yaw
	);
	const walk = () => hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });
	// Walk up Flight 1 to the mid landing (y ≈ 4).
	run = play(run, 1600, walk(), r).at(-1)!.run;
	expect(run.foot!.position.y, `seed ${seed}: climbed Flight 1 to mid landing`).toBeGreaterThan(
		3.8
	);
	// Sidestep outward onto the outer lane of the mid landing and turn 180° to face Flight 2.
	const sideStep = (dx: number, dz: number, yaw: number) =>
		placePilot(
			run,
			r,
			{ x: run.foot!.position.x + dx, y: run.foot!.position.y, z: run.foot!.position.z + dz },
			yaw
		);
	const outN =
		stair.side === 'x1'
			? [1, 0]
			: stair.side === 'x0'
				? [-1, 0]
				: stair.side === 'z1'
					? [0, 1]
					: [0, -1];
	run = sideStep(outN[0]! * 1.25, outN[1]! * 1.25, stair.foot.yaw + Math.PI);
	// Walk up Flight 2 onto the top landing (y = 8).
	run = play(run, 1700, walk(), r).at(-1)!.run;
	expect(run.foot!.position.y, `seed ${seed}: climbed Flight 2 to roof height`).toBeCloseTo(8, 1);
	// Turn inward toward the roof and step off the top landing onto the flat roof (y = 8 + LIFT = 8.05)!
	run = placePilot(run, r, run.foot!.position, stair.landing.yaw);
	run = play(run, 800, walk(), r).at(-1)!.run;
	expect(run.foot!.position.y, `seed ${seed}: stands on the flat office roof`).toBeCloseTo(8.05, 1);
	expect(run.foot!.grounded).toBe(true);
}
