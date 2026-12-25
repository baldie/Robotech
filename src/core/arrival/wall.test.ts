import { describe, expect, it } from 'vitest';
import { AIRSPACE, CITY, cityLayout } from '../city/layout';
import { rotateVector, type Vec3 } from '../math';
import { pointAt } from '../mission/path';
import { createHealth } from '../combat/damage';
import type { Lead } from '../guide/lead';
import { dropFoe, stepDrop, stepWaves, WAVES, type Waves } from '../waves/waves';
import {
	ARRIVAL,
	arrivalRoute,
	createArrival,
	stepArrival,
	vantage,
	type Arrival
} from './arrival';
import { ceilingBreach } from './ceiling';
import { DOORS, doorsWanted, outside, stepDoors } from './doors';
import { looseDebris } from './debris';
import { cityEntry, landing, pickEntry, WALL_BREACH, wallBreach } from './wall';

const layout = cityLayout(7);
const breach = wallBreach(layout);
const STEP = 1000 / 60;
const half = { y: breach.half.y!, z: breach.half.z };

/** Whether `p`, at the wall's face, is inside the opening. */
const inOpening = (p: Vec3) =>
	Math.abs(p.y - breach.hole.y) < half.y && Math.abs(p.z - breach.hole.z) < half.z;

describe('the way in high on the end wall (#594)', () => {
	it('is on the -x end wall, just under the ceiling, clear of the ribs and over the roofs', () => {
		expect(breach.kind).toBe('wall');
		expect(breach.hole.x).toBe(CITY.x0);
		const top = breach.hole.y + half.y;
		// The ribs along the hold hang 9 m; it stands under them with room.
		expect(top).toBeLessThan(CITY.ceiling - CITY.girderDepth * 0.5 - 4);
		expect(top).toBeGreaterThan(CITY.ceiling - 30);
		// Its foot is still far over the tallest roof: the whole city below.
		expect(breach.hole.y - half.y).toBeGreaterThan(
			CITY.ceiling - CITY.girderDepth - AIRSPACE + 100
		);
		expect(breach.hole.z - half.z).toBeGreaterThan(CITY.z0 + WALL_BREACH.margin - 1e-9);
		expect(breach.hole.z + half.z).toBeLessThan(CITY.z1 - WALL_BREACH.margin + 1e-9);
	});

	it('lines up with the boulevard, heading down the hold toward the window wall', () => {
		const boulevard = layout.streets.find((s) => s.median > 0)!;
		expect(breach.hole.z).toBeCloseTo(boulevard.at, 6);
		expect(breach.heading).toEqual({ x: 1, y: 0, z: 0 });
	});

	it('is a doorway the fighter and a pod fit through, with room either side', () => {
		expect(half.y).toBeGreaterThan(15);
		expect(half.z).toBeGreaterThan(30);
	});

	it('is the way in unless ?entry=ceiling, the kill switch back to the ceiling', () => {
		expect(pickEntry('')).toBe('wall');
		expect(pickEntry('?biome=city&at=arrival')).toBe('wall');
		expect(pickEntry('?entry=ceiling')).toBe('ceiling');
		expect(pickEntry('?entry=Ceiling')).toBe('ceiling');
		expect(cityEntry(layout, 'ceiling')).toEqual(ceilingBreach(layout));
		expect(cityEntry(layout, 'wall')).toEqual(breach);
	});

	it('knocks no plates loose: the fighter comes through open doors', () => {
		expect(looseDebris(breach)).toEqual([]);
		expect(looseDebris(ceilingBreach(layout)).length).toBeGreaterThan(0);
	});
});

/** Steps an arrival through the wall until it leaves the rails. */
function arrive(entry: number) {
	let { arrival, craft } = createArrival(breach, entry);
	const crafts = [craft];
	const arrivals: Arrival[] = [arrival];
	while (arrival.phase === 'descent') {
		const next = stepArrival(arrival, craft, STEP);
		arrival = next.arrival;
		craft = next.craft;
		crafts.push(craft);
		arrivals.push(arrival);
	}
	return { crafts, arrivals, craft };
}

describe('the arrival through the wall (#594)', () => {
	it('starts behind the wall, hidden, flying level, the way it flew in from outside', () => {
		const { crafts } = arrive(150);
		const first = crafts[0]!;
		expect(first.position.x).toBeLessThan(CITY.x0 - 80);
		expect(first.position.y).toBeCloseTo(breach.hole.y, 6);
		const nose = rotateVector(first.orientation, { x: 0, y: 0, z: 1 });
		expect(nose.x).toBeGreaterThan(0.999);
	});

	it('comes out of the middle of the opening level, not falling from above', () => {
		const route = arrivalRoute(breach);
		for (let s = 0; s <= ARRIVAL.lead + ARRIVAL.wall.glide; s += 2) {
			const p = pointAt(route, s);
			expect(p.y).toBeCloseTo(breach.hole.y, 6);
			expect(p.z).toBeCloseTo(breach.hole.z, 6);
		}
		const through = pointAt(route, ARRIVAL.lead);
		expect(through.x).toBeCloseTo(CITY.x0, 3);
		expect(inOpening(through)).toBe(true);
	});

	it('is still behind the wall as the black starts to lift, and through it as it has lifted', () => {
		const { crafts, arrivals } = arrive(150);
		const i = arrivals.findIndex((a) => a.ms >= ARRIVAL.coverMs);
		expect(crafts[i]!.position.x).toBeLessThan(CITY.x0);
		const j = arrivals.findIndex((a) => a.ms >= ARRIVAL.coverMs + ARRIVAL.fadeMs + 150);
		expect(crafts[j]!.position.x).toBeGreaterThan(CITY.x0);
	});

	it('then falls, and levels off over the roofs inside the hold, wings level', () => {
		const { crafts, craft } = arrive(150);
		const ys = crafts.map((c) => c.position.y);
		for (let k = 1; k < ys.length; k++) expect(ys[k]!).toBeLessThanOrEqual(ys[k - 1]! + 1e-6);
		expect(craft.position.y).toBeLessThan(breach.hole.y - 60);
		expect(craft.position.y).toBeGreaterThan(CITY.ceiling - CITY.girderDepth - AIRSPACE + 60);
		expect(craft.position.x).toBeGreaterThan(CITY.x0 + 200);
		expect(craft.position.x).toBeLessThan(CITY.x1 - 600);
		const nose = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
		const up = rotateVector(craft.orientation, { x: 0, y: 1, z: 0 });
		expect(nose.y).toBeCloseTo(0, 2);
		expect(up.y).toBeGreaterThan(0.99);
	});

	it('is watched from inside the hold, below the opening and ahead of it', () => {
		const eye = vantage(breach);
		expect(eye.x).toBeGreaterThan(CITY.x0 + 50);
		expect(eye.y).toBeLessThan(breach.hole.y - 40);
		expect(eye.y).toBeGreaterThan(CITY.ceiling - CITY.girderDepth - AIRSPACE + 50);
	});
});

const foe = (over: Partial<Lead> = {}): Lead => ({
	travelled: 0,
	position: { x: CITY.x0 - 30, y: breach.hole.y, z: breach.hole.z },
	before: { x: CITY.x0 - 30, y: breach.hole.y, z: breach.hole.z },
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	moving: false,
	health: createHealth('grunt'),
	...over
});

describe('the doors (#594)', () => {
	it('are open for the fighter on its way in, and shut behind it', () => {
		const { crafts, arrivals } = arrive(150);
		const want = arrivals.map((a, i) => doorsWanted(breach, a, crafts[i]!.position, []));
		expect(want[0]).toBe(true);
		const shut = want.indexOf(false);
		expect(shut).toBeGreaterThan(0);
		expect(crafts[shut]!.position.x).toBeGreaterThan(CITY.x0 + DOORS.clear - 5);
		expect(want.slice(shut).every((w) => !w)).toBe(true);
	});

	it('are shut with no one coming through, and never for the ceiling', () => {
		expect(doorsWanted(breach, null, { x: 0, y: 100, z: 0 }, [null])).toBe(false);
		expect(doorsWanted(ceilingBreach(layout), null, { x: 0, y: 100, z: 0 }, [])).toBe(false);
		const waiting = foe({ drop: { delayMs: 500, to: { x: 0, y: 200, z: 0 }, speed: 0 } });
		expect(doorsWanted(ceilingBreach(layout), null, { x: 0, y: 100, z: 0 }, [waiting])).toBe(false);
		expect(doorsWanted(breach, null, { x: 0, y: 100, z: 0 }, [waiting])).toBe(true);
	});

	it('open for another player still behind the wall, and for nobody flying about inside it (#3030)', () => {
		const at = (x: number) => ({ x: CITY.x0 + x, y: breach.hole.y, z: breach.hole.z });
		const want = (...crafts: Vec3[]) =>
			doorsWanted(breach, null, at(300), [], outside(breach, crafts));
		expect(want(at(20), at(-80))).toBe(true);
		expect(want(at(20))).toBe(false);
	});

	it('open and shut over their times', () => {
		expect(stepDoors(0, true, DOORS.openMs / 2)).toBeCloseTo(0.5, 6);
		expect(stepDoors(0.9, true, DOORS.openMs)).toBe(1);
		expect(stepDoors(1, false, DOORS.closeMs / 4)).toBeCloseTo(0.75, 6);
		expect(stepDoors(0.1, false, DOORS.closeMs)).toBe(0);
	});
});

describe('a wave through the wall (#594)', () => {
	const quietEnd: Waves = { index: 0, phase: 'rumble', phaseMs: WAVES.rumbleMs, escorts: [] };

	it('waits behind the shut doors until they have opened, then comes through one after another', () => {
		const out = stepWaves(quietEnd, null, breach, STEP, WAVES);
		expect(out.events.breach).toBe(1);
		const foes = [out.lead!, ...out.waves.escorts];
		expect(foes.length).toBe(WAVES.lineup[1]!.length);
		foes.forEach((f, k) => {
			expect(f.position.x).toBeLessThan(CITY.x0 - 10);
			expect(inOpening({ ...f.position, x: CITY.x0 })).toBe(true);
			expect(f.drop!.delayMs).toBe(DOORS.openMs + k * WAVES.staggerMs);
		});
		expect(doorsWanted(breach, null, { x: 0, y: 0, z: 0 }, foes)).toBe(true);
	});

	it('flies each foe level through the opening, then down to the roofs and out into the hold', () => {
		for (let k = 0; k < 3; k++) {
			let f = dropFoe(WAVES.lineup[1]![k]!, k, breach, 0, WAVES);
			let crossed = false;
			for (let i = 0; i < 60 * 20 && f.drop; i++) {
				const before = f.position;
				f = stepDrop(f, STEP, WAVES);
				if (before.x < CITY.x0 && f.position.x >= CITY.x0) {
					crossed = true;
					const t = (CITY.x0 - before.x) / (f.position.x - before.x);
					const at = {
						x: CITY.x0,
						y: before.y + (f.position.y - before.y) * t,
						z: before.z + (f.position.z - before.z) * t
					};
					expect(inOpening(at)).toBe(true);
				}
				// Never through the wall itself: behind it, only inside the opening's outline.
				if (f.position.x < CITY.x0) expect(inOpening({ ...f.position, x: CITY.x0 })).toBe(true);
			}
			expect(crossed).toBe(true);
			expect(f.drop ?? null).toBeNull();
			expect(f.position.y).toBeCloseTo(WAVES.settle, 6);
			expect(f.position.x).toBeGreaterThan(CITY.x0 + 150);
		}
	});

	it('shuts the doors behind the last of the wave', () => {
		const out = stepWaves(quietEnd, null, breach, STEP, WAVES);
		let foes = [out.lead!, ...out.waves.escorts];
		let opened = false;
		let shutAt = -1;
		for (let i = 0; i < 60 * 20; i++) {
			foes = foes.map((f) => stepDrop(f, STEP, WAVES));
			const want = doorsWanted(breach, null, { x: 0, y: 0, z: 0 }, foes);
			opened ||= want;
			if (!want && shutAt < 0) shutAt = i;
		}
		expect(opened).toBe(true);
		expect(shutAt).toBeGreaterThan(0);
		// By then every foe is out past the doors.
		expect(foes.every((f) => !f.drop)).toBe(true);
	});

	it('comes down to the streets out along the boulevard: a likely fight there', () => {
		const at = landing(breach);
		expect(at.x).toBeCloseTo(CITY.x0 + WAVES.wall.reach, 6);
		expect(at.z).toBeCloseTo(breach.hole.z, 6);
		const ceiling = ceilingBreach(layout);
		expect(landing(ceiling)).toEqual({ x: ceiling.hole.x, z: ceiling.hole.z });
	});
});
