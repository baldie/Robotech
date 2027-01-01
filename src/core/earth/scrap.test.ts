// Scrap (#3438), played as the game plays it: the pilot's hands through `stepRun`.
import { describe, expect, it } from 'vitest';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { calm } from '../players/stepWorld.checks';
import { hands, use } from '../players/hands.checks';
import {
	activeHold,
	driveOffer,
	offersBike,
	repairNow,
	useOffer,
	type Run,
	type RunRules
} from '../run';
import { CELLS } from './cells';
import * as waves from './invidWaves.checks';
import { MINE } from './mines';
import { layScrap, SCRAP, SCRAP_WORTH, shining, type Scrap, type ScrapKind } from './scrap';
import {
	at,
	before,
	begin,
	checkScrap,
	HOLD,
	held,
	houseOf,
	last,
	live,
	OUTDOORS,
	placeOf,
	places,
	play,
	rules,
	rulesFor,
	STAND,
	TAKE_MS,
	TAP,
	worthOut
} from './scrap.checks';
import { pickShotScrap } from './scrapPose';
import { partNow, salvageNow } from './scrapStep';

const have = (run: Run) => run.scrap?.have;
const CAR = placeOf('car');
/** Taken, start to finish: every step. */
const taken = (run: Run, r = rules) => play(run, TAKE_MS, held(Infinity), r);

describe('where scrap is (#3438)', () => {
	it('has every kind of the town in reach on foot, and a few in every house', () => {
		expect(checkScrap(5, 6)).toEqual([]);
		expect(checkScrap(1, 2)).toEqual([]);
	});

	it('is about 20 as a run starts, half of it indoors, none on the pilot', () => {
		for (const seed of [1, 5, 42]) {
			const r = rulesFor('&scout=off', seed);
			const run = begin(r);
			expect(have(run)).toBe(0);
			expect(worthOut(run, r)).toBeGreaterThanOrEqual(SCRAP.start);
			expect(worthOut(run, r)).toBeLessThan(SCRAP.start + 4);
			const indoors = live(run).filter((s) => 'house' in places(r)[s.place]!).length;
			expect(Math.abs(live(run).length - 2 * indoors)).toBeLessThanOrEqual(1);
			// The first is one the pilot meets early.
			const first = places(r)[live(run)[0]!.place]!;
			expect('house' in first || first.part.kind === 'car').toBe(true);
		}
	});

	it('is the same for the same run, and goes over the wire as it is', () => {
		expect(live(begin()).length).toBeGreaterThan(0);
		expect(begin().scrap).toEqual(begin().scrap);
		expect(JSON.parse(JSON.stringify(begin().scrap))).toEqual(begin().scrap);
	});

	it('is Earth’s alone', () => {
		expect(rules.scrap).toBeTruthy();
		expect(calm.scrap ?? null).toBeNull();
	});
});

describe('new scrap (#3438)', () => {
	const lull = (run: Run): Run => ({
		...run,
		waves: { index: 0, phase: 'quiet', phaseMs: 0, escorts: [] }
	});

	it('never comes from waiting: a minute in the lull brings none', () => {
		const run = lull({ ...begin(), scouts: [] });
		expect(live(run).length).toBeGreaterThan(0);
		expect(last(play(run, 60_000)).scrap!.spots).toEqual(run.scrap!.spots);
	}, 60_000);

	it('comes with a wave beaten, away from the pilot, where none has shone before', () => {
		const run = waves.begin();
		const steps = play(waves.killAll(run), 200, STAND, waves.rules);
		expect(steps.filter((s) => s.waves?.cleared === 0)).toHaveLength(1);
		const [was, now] = [run.scrap!, last(steps).scrap!];
		expect(now.spots.slice(0, was.spots.length)).toEqual(was.spots);
		expect(now.spots.length).toBeGreaterThan(was.spots.length + 3);
		expect(new Set(now.spots.map((s) => s.place)).size).toBe(now.spots.length);
		expect(worthOut(last(steps), waves.rules) - worthOut(run, waves.rules)).toBeGreaterThanOrEqual(
			12
		);
		expect(worthOut(last(steps), waves.rules) - worthOut(run, waves.rules)).toBeLessThan(16);
		const { x, z } = run.drive!;
		for (const { place } of now.spots.slice(was.spots.length)) {
			const p = places(waves.rules)[place]!;
			if ('part' in p)
				expect(Math.hypot(p.part.x - x, p.part.z - z)).toBeGreaterThan(SCRAP.away - 5);
		}
	});

	const town = { places: places(), pilot: { x: 0, y: 0, z: 0 }, fallen: () => false };
	const empty: Scrap = { have: 0, spots: [], laid: 0, seed: 7 };

	it('never shines in more than 16 places at once, two alike never near each other', () => {
		let s = empty;
		for (let n = 0; n < 8; n++) s = layScrap(s, town, SCRAP.wave);
		expect(s.spots.filter(shining)).toHaveLength(SCRAP.most);
		const out = s.spots.flatMap(({ place }) => {
			const p = town.places[place]!;
			return 'part' in p ? [p.part] : [];
		});
		for (const [k, a] of out.entries())
			for (const b of out.slice(k + 1))
				if (a.kind === b.kind)
					expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(SCRAP.alike);
		// ...and no kind takes over.
		const many = (kind: ScrapKind) => out.filter((p) => p.kind === kind).length;
		expect(Math.max(...OUTDOORS.map(many))).toBeLessThanOrEqual(2);
	});

	it('leaves an emptied spot empty until the whole town is, and then fills the oldest', () => {
		const every = town.places.map((_, place) => ({ place, emptiedAt: 1000 + place }));
		expect(every.length).toBeGreaterThan(40);
		const some = layScrap({ ...empty, spots: every.slice(30) }, town, 2);
		expect(some.spots.filter(shining).every((s) => s.place < 30)).toBe(true);
		expect(some.spots.filter(shining).length).toBeGreaterThan(0);
		const all = layScrap({ ...empty, spots: every }, town, 2);
		const lit = all.spots.filter(shining);
		expect(lit.length).toBeGreaterThan(0);
		// Emptied in the order of the list, out of doors and in: the first of each go first.
		const outdoors = town.places.filter((p) => 'part' in p && !p.wreck).length;
		for (const s of lit) expect([s.place < 3, s.place - outdoors < 3]).toContain(true);
		expect(all.spots).toHaveLength(every.length);
	});
});

describe('taking it (#3438)', () => {
	it.each(OUTDOORS)('a %s: the hold fills, the pieces fly in, and it is empty for good', (kind) => {
		const place = placeOf(kind);
		const run = at(place);
		expect(useOffer(run, rules)).toBe('salvage');
		const steps = taken(run);
		const worth = SCRAP_WORTH[kind];
		const outs = steps.flatMap((s) => (s.scrap?.out ? [s.scrap.out] : []));
		expect(outs).toHaveLength(1);
		expect(outs[0]!.pieces).toBe(worth);
		const end = last(steps);
		expect(have(end)).toBe(worth);
		expect(steps.reduce((n, s) => n + (s.scrap?.got ?? 0), 0)).toBe(worth);
		expect(end.scrap!.loose ?? []).toEqual([]);
		expect(live(end)).toEqual([]);
		expect(salvageNow(end, rules)).toBeNull();
		expect(useOffer(end, rules)).not.toBe('salvage');
	});

	it('works in a house, at whatever is there', () => {
		const houses = [...new Set(places().flatMap((p) => ('house' in p ? [p.house] : [])))];
		expect(houses.length).toBeGreaterThan(15);
		for (const house of [houses[0]!, houses[9]!, houses[14]!]) {
			const run = at(houseOf(house));
			expect(useOffer(run, rules), `house ${house}`).toBe('salvage');
			expect(have(last(taken(run))), `house ${house}`).toBe(2);
		}
	});

	it('takes two and a half seconds, and the ring says how far', () => {
		const run = last(play(at(CAR), 1250, held(Infinity)));
		const hold = activeHold(run, rules);
		expect(hold?.action).toBe('salvage');
		expect(hold!.heldMs).toBeGreaterThan(1150);
		expect(hold!.heldMs).toBeLessThan(1350);
		const out = play(at(CAR), 3000, held(Infinity)).findIndex((s) => s.scrap?.out);
		expect(Math.abs((out * 1000) / 60 - HOLDS.salvage)).toBeLessThan(60);
	});

	/** When the pieces come out (ms), from the Use pressed at the first step; null: never. */
	const outAfter = (run: Run, ms = 4000, r = rules): number | null => {
		const n = play(run, ms, held(Infinity), r).findIndex((s) => s.scrap?.out);
		return n < 0 ? null : n * STEP_MS;
	};
	/** Half done, the Use still down. */
	const half = () => last(play(at(CAR), 1500, held(Infinity)));
	const whole = (ms: number | null) => {
		expect(ms).not.toBeNull();
		expect(Math.abs(ms! - HOLDS.salvage)).toBeLessThan(60);
	};
	/** Nothing of it is done, on the record or the ring, and nothing was got. */
	const undone = (run: Run) => {
		expect(run.scrap!.spots).toEqual([{ place: CAR }]);
		expect(run.scrap!.at).toBeUndefined();
		expect(activeHold(run, rules)?.heldMs ?? 0).toBe(0);
		expect(have(run)).toBe(0);
	};

	it('starts again from nothing once let go (#4332)', () => {
		expect(activeHold(half(), rules)!.heldMs).toBeGreaterThan(1300);
		const [let_] = play(half(), 10);
		undone(let_!.run);
		whole(outAfter(let_!.run));
	});

	it('starts again from nothing once out of reach, whether the Use was let go or not (#4332)', () => {
		const run = half();
		const p = partNow(run, rules, CAR)!;
		const away = (r: Run) => placePilot(r, rules, before(p, SCRAP.reach + 1), p.yaw + Math.PI);
		const back = (r: Run) => placePilot(r, rules, before(p), p.yaw + Math.PI);
		const [gone] = play(away(run), 10, HOLD);
		undone(gone!.run);
		// Back with the Use never let go, that hold is over: it wants a press of its own.
		const still = last(play(back(gone!.run), 4000, HOLD));
		undone(still);
		whole(outAfter(last(play(still, 50))));
		// Let go first, then away and back.
		whole(outAfter(back(last(play(away(last(play(run, 50))), 500)))));
	});

	it('stays at the one it began, whatever else they look round at (#4332)', () => {
		const run = at(CAR);
		const p = partNow(run, rules, CAR)!;
		const { x, z } = run.foot!.position;
		// Another at their back, nearer than the first.
		const other = {
			part: { ...p, kind: 'rubble' as const, x: 2 * x - p.x, z: 2 * z - p.z }
		};
		other.part.x = x + (other.part.x - x) * 0.7;
		other.part.z = z + (other.part.z - z) * 0.7;
		const kit = rules.scrap!;
		const r: RunRules = { ...rules, scrap: { ...kit, places: [...kit.places, other] } };
		const place = kit.places.length;
		const two = { ...run, scrap: { ...run.scrap!, spots: [{ place: CAR }, { place }] } };
		const facing = placePilot(two, r, run.foot!.position, p.yaw);
		expect(salvageNow(two, r)).toBe(CAR);
		expect(salvageNow(facing, r)).toBe(place);
		const turning = hands({
			exitHeld: () => true,
			foot: () => ({ ...onFoot.STAND_STILL, turn: 0.04 })
		});
		const steps = play(two, HOLDS.salvage + 100, held(Infinity, turning), r);
		whole(steps.findIndex((s) => s.scrap?.out) * STEP_MS);
		expect(live(last(steps)).map((s) => s.place)).toEqual([place]);
	});

	it('leaves the look free and the feet still', () => {
		const looking = hands({
			exitHeld: () => true,
			foot: () => ({ ...onFoot.STAND_STILL, forward: 1, right: 1, sprint: true, turn: 0.02 })
		});
		const run = at(CAR);
		const start = last(play(run, 500, held(Infinity)));
		const on = last(play(start, 1500, looking));
		expect(on.foot!.position.x).toBeCloseTo(start.foot!.position.x, 1);
		expect(on.foot!.position.z).toBeCloseTo(start.foot!.position.z, 1);
		expect(Math.abs(on.foot!.yaw - start.foot!.yaw)).toBeGreaterThan(1);
		expect(live(on)[0]!.heldMs).toBeGreaterThan(1800);
	});

	it('wants the pilot on their feet, near it and facing it', () => {
		const run = at(CAR);
		expect(useOffer(run, rules)).toBe('salvage');
		expect(useOffer(at(CAR, begin(), rules, Math.PI), rules)).not.toBe('salvage');
		const p = partNow(run, rules, CAR)!;
		const far = placePilot(run, rules, before(p, SCRAP.reach + 0.6), p.yaw + Math.PI);
		expect(useOffer(far, rules)).not.toBe('salvage');
		expect(
			salvageNow({ ...run, drive: { ...run.cars![0]!, dead: false } as never }, rules)
		).toBeNull();
	});

	it('begins no second one, nor pours nor throws, till the Use is let go', () => {
		const steps = play(
			{ ...at(CAR), cells: { ...at(CAR).cells!, belt: 9, whole: 9 } },
			6000,
			held(9000)
		);
		expect(steps.filter((s) => s.scrap?.out)).toHaveLength(1);
		expect(steps.some((s) => s.cells?.thrown)).toBe(false);
		expect(last(steps).cells!.belt).toBe(9);
	});

	it('is not in the way of a tap: what lies there is picked up', () => {
		const run = at(CAR);
		const hand = run.hand!;
		const { x, y, z } = run.foot!.position;
		const lying = {
			...run,
			hand: {
				...hand,
				dropped: [{ id: hand.next, item: { kind: 'mine' as const }, at: { x, y, z }, yaw: 0 }],
				next: hand.next + 1
			}
		};
		expect(useOffer(lying, rules)).toBe('pickSalvage');
		const [pressed] = play(lying, 10, held(0));
		const tap = last(play(pressed!.run, 10, TAP));
		expect(tap.mines!.held).toBe(true);
		expect(live(tap)).toHaveLength(1);
	});
});

const BIKE = rules.drive!.standing![0]!.id;
const healthOf = (run: Run) => run.cars!.find((c) => c.id === BIKE)!.health;
/** `run` with the Cyclone standing in reach at the pilot's right. */
function bikeBy(run: Run, r = rules): Run {
	const { position, yaw } = run.foot!;
	// Alongside, not across their feet.
	const side = {
		...{ x: position.x + Math.cos(yaw) * 0.95, z: position.z - Math.sin(yaw) * 0.95 },
		heading: yaw
	};
	const bike = r.drive!.standing![0]!.id;
	return { ...run, cars: run.cars!.map((c) => (c.id === bike ? { ...c, ...side } : c)) };
}
/** `run` with a repair kit in hand, `heldMs` of it used, and the Cyclone, hurt, at the pilot's right. */
function besideHurt(run: Run, heldMs = 0): Run {
	const by = bikeBy(run);
	return {
		...by,
		cars: by.cars!.map((c) => (c.id === BIKE ? { ...c, health: 1 } : c)),
		repair: { ...run.repair!, toolkit: true, heldMs }
	};
}

describe('beside a spot, whatever is in hand (#3438)', () => {
	it('a hold never throws a canister', () => {
		const run = at(CAR);
		const loaded = { ...run, cells: { ...run.cells!, belt: CELLS.cell, whole: CELLS.cell } };
		expect(useOffer(loaded, rules)).toBe('salvage');
		const steps = taken(loaded);
		expect(have(last(steps))).toBe(4);
		expect(last(steps).cells!.belt).toBe(CELLS.cell);
		expect(last(steps).cells!.thrown ?? []).toEqual([]);
	});

	it('nor plants a mine', () => {
		const run = at(CAR);
		const steps = taken({ ...run, mines: { ...run.mines!, held: true } });
		expect(have(last(steps))).toBe(4);
		expect(last(steps).mines!.held).toBe(true);
		expect(last(steps).mines!.set).toEqual([]);
		expect(MINE.ahead).toBeGreaterThan(0);
	});

	it('nor pours into the Cyclone standing there', () => {
		const run = at(CAR);
		// At their right hand, clear of the part.
		const { x, z } = run.foot!.position;
		const side = { x: x + Math.cos(run.foot!.yaw) * 0.95, z: z - Math.sin(run.foot!.yaw) * 0.95 };
		const bike = rules.drive!.standing![0]!.id;
		const by = {
			...run,
			cars: run.cars!.map((c) => (c.id === bike ? { ...c, ...side } : c)),
			tank: { ...run.tank!, level: 1 },
			cells: { ...run.cells!, belt: 9, whole: 9 }
		};
		const end = last(taken(by));
		expect(have(end)).toBe(4);
		expect(end.tank!.level).toBe(1);
	});

	it('nor mends the hurt Cyclone standing there, nor spends the kit, however long it is held (#3435)', () => {
		const by = besideHurt(at(CAR));
		expect(useOffer(by, rules)).toBe('salvage');
		expect(activeHold(by, rules)).toEqual({ action: 'salvage', heldMs: 0 });
		// Nothing says or sounds a repair either: the page asks this one.
		expect(repairNow(by, rules)).toBeNull();
		const steps = play(by, HOLDS.salvage + HOLDS.repair + 2000, held(Infinity));
		// The ring is the salvage's own all the way.
		const going = steps.filter((s) => s.scrap?.working).slice(0, -1);
		expect(going.length).toBeGreaterThan(60);
		for (const { run } of going) expect(activeHold(run, rules)?.action).toBe('salvage');
		const end = last(steps);
		expect(have(end)).toBe(4);
		expect(steps.some((s) => s.repair?.repaired)).toBe(false);
		expect(end.repair).toEqual(by.repair);
		expect(healthOf(end)).toBe(1);
		// Let go and held again, with nothing left to salvage, it mends.
		const let_ = last(play(end, 100));
		expect(useOffer(let_, rules)).toBe('repair');
		const mended = play(let_, HOLDS.repair + 500, held(Infinity));
		expect(mended.filter((s) => s.repair?.repaired)).toHaveLength(1);
		expect(healthOf(last(mended))).toBeGreaterThan(1);
		// And a tap, all the while, gets on it.
		const [pressed] = play(by, 10, held(0));
		expect(pressed!.run.drive ?? null).toBeNull();
		expect(last(play(pressed!.run, 10, TAP)).drive).toBeTruthy();
	});

	it('nor finishes a repair begun before (#3435)', () => {
		const by = besideHurt(at(CAR), HOLDS.repair - 500);
		const steps = taken(by);
		expect(have(last(steps))).toBe(4);
		expect(steps.some((s) => s.repair?.repaired)).toBe(false);
		expect(last(steps).repair).toEqual(by.repair);
		expect(healthOf(last(steps))).toBe(1);
	});

	it('says a tap gets on the Cyclone beside a part, or into a wrecked car, just when one does (#3942)', () => {
		const offers = (run: Run, r = rules) => [useOffer(run, r), driveOffer(run, r)];
		const pump = at(placeOf('pump'));
		const by = bikeBy(pump);
		expect(offers(pump)).toEqual(['salvage', null]);
		expect(offers(by)).toEqual(['salvage', 'in']);
		expect(offersBike(by, rules)).toBe(true);
		// Still said as the salvage's ring fills.
		expect(offers(last(play(by, 1000, held(Infinity))))).toEqual(['salvage', 'in']);
		// Tapping gets on the Cyclone.
		const [down] = play(by, 10, held(0));
		expect(down!.run.drive ?? null).toBeNull();
		expect(last(play(down!.run, 10, TAP)).drive?.id).toBe(BIKE);
		// With an empty tank too (#4095).
		const dry = { ...by, tank: { ...by.tank!, level: 0 } };
		expect(offers(dry)).toEqual(['salvage', 'in']);
		const [dryDown] = play(dry, 10, held(0));
		const [dryTap] = play(dryDown!.run, 10, TAP);
		expect(dryTap!.run.drive?.id).toBe(BIKE);
		expect(dryTap!.drive?.in?.dry).toBe(true);
		// Something lying at the pilot's feet takes the tap instead of the Cyclone.
		const { x, y, z } = by.foot!.position;
		const hand = by.hand!;
		const lying: Run = {
			...by,
			hand: {
				...hand,
				dropped: [{ id: hand.next, item: { kind: 'mine' as const }, at: { x, y, z }, yaw: 0 }],
				next: hand.next + 1
			}
		};
		expect(offers(lying)).toEqual(['pickSalvage', null]);
		const [lieDown] = play(lying, 10, held(0));
		const lieTap = last(play(lieDown!.run, 10, TAP));
		expect(lieTap.mines!.held).toBe(true);
		expect(lieTap.drive ?? null).toBeNull();
		// At a shining wrecked car with no bike near, a tap gets in and the offer says so.
		const wreck = at(CAR);
		expect(offers(wreck)).toEqual(['salvage', 'dead']);
		expect(offersBike(wreck, rules)).toBe(false);
		const [wreckDown] = play(wreck, 10, held(0));
		expect(last(play(wreckDown!.run, 10, TAP)).drive).toBeTruthy();
		// `?usekey=old` never taps, so the key put down and let go boards nothing and nothing is offered.
		const old = rulesFor('&scout=off&usekey=old');
		const oldBy = bikeBy(at(placeOf('pump'), begin(old), old), old);
		const keyUp = hands({ exitDown: () => false, exitUp: () => true });
		const keyed = (run: Run, r: RunRules) =>
			last(play(last(play(run, STEP_MS, { ...use, exitDown: () => true }, r)), STEP_MS, keyUp, r));
		expect(keyed(by, rules).drive?.id).toBe(BIKE);
		expect(offers(oldBy, old)).toEqual(['salvage', null]);
		expect(keyed(oldBy, old).drive ?? null).toBeNull();
	});
});

describe('keeping it (#3438)', () => {
	const rich = (run: Run): Run => ({ ...run, scrap: { ...run.scrap!, have: 40 } });

	it('is the pilot’s: the Cyclone blown up takes none of it', () => {
		const run = last(taken(at(CAR)));
		expect(have(run)).toBe(4);
		const bike = rules.drive!.standing![0]!.id;
		const gone = { health: 0, dead: true, burning: { until: run.clock } };
		const lost = { ...run, cars: run.cars!.map((c) => (c.id === bike ? { ...c, ...gone } : c)) };
		const end = last(play(lost, 1500));
		expect(end.cars!.find((c) => c.id === bike)?.blown).toBeTruthy();
		expect(have(end)).toBe(4);
	});

	it('goes with the run', () => {
		expect(have(rich(begin()))).toBe(40);
		expect(have(begin())).toBe(0);
	});
});

describe('its poses for a capture (#3438)', () => {
	it('stand the pilot before a part of the kind asked for, as it is asked for', () => {
		const posed = (word: string) => {
			const stage = pickShotScrap(`?shotscrap=${word}`);
			expect(stage, word).not.toBeNull();
			return startRun(rules, { from: 'deck', speed: 0, stages: [stage!] });
		};
		expect(useOffer(posed('pump'), rules)).toBe('salvage');
		expect(useOffer(posed('fridge'), rules)).toBe('salvage');
		expect(activeHold(posed('car:held'), rules)?.heldMs).toBeGreaterThan(1000);
		expect(live(posed('car:empty')).length).toBe(live(posed('car')).length - 1);
		expect(useOffer(posed('car:far'), rules)).not.toBe('salvage');
		expect(pickShotScrap('?shotscrap=teapot')).toBeNull();
	});
});

describe('what comes down round it (#3438)', () => {
	it('a house that falls leaves its scrap at the edge of the rubble, in reach', () => {
		const n = places().findIndex((p) => 'house' in p);
		expect(n).toBeGreaterThanOrEqual(0);
		const p = places()[n]!;
		if (!('house' in p)) throw new Error('no house has any');
		const fell = rulesFor(`&scout=off&shotruin=${p.house}:rubble`);
		const lit = at(n, begin(fell), fell);
		const steps = play(lit, 12_000, STAND, fell);
		const down = last(steps);
		expect(fell.ruins!.fallen(p.house)).toBe(true);
		const part = partNow(down, fell, n)!;
		const out = Math.max(
			p.lot.x0 - part.x,
			part.x - p.lot.x1,
			p.lot.z0 - part.z,
			part.z - p.lot.z1
		);
		expect(Math.abs(out)).toBeLessThan(4);
		const back = placePilot(
			{ ...down, death: begin(fell).death },
			fell,
			before(part),
			part.yaw + Math.PI
		);
		expect(have(last(play(back, TAKE_MS, held(Infinity), fell)))).toBe(2);
	}, 60_000);

	it('a ruined shop that falls leaves its printer’s scrap at the edge of the rubble', () => {
		const n = placeOf('copier');
		const { building } = places()[n] as { building?: number };
		expect(building).toBeDefined();
		const fell = { ...rules, ruins: { ...rules.ruins!, fallen: (id: number) => id === building } };
		expect(partNow(at(n), fell, n)).toEqual(rules.scrap!.houses.edge(building!));
	});

	it('a wreck shoved along takes its scrap with it', () => {
		expect(CAR).toBeGreaterThanOrEqual(0);
		const place = places()[CAR]!;
		if (!('part' in place) || !place.car) throw new Error('no car');
		const run = at(CAR);
		const car = rules.drive!.cars.find((c) => c.id === place.car!.id)!;
		const moved = {
			id: car.id,
			x: car.x + 3,
			y: car.y,
			z: car.z,
			heading: car.heading,
			health: 0,
			dead: true
		};
		const was = partNow(run, rules, CAR)!;
		const now = partNow({ ...run, cars: [...run.cars!, moved] }, rules, CAR)!;
		expect(now.x).toBeCloseTo(was.x + 3);
		expect(now.z).toBeCloseTo(was.z);
		// Blown up where it stands, it can still be salvaged, for as much.
		const gone = { ...rules, drive: { ...rules.drive!, condition: () => 'gone' as const } };
		expect(partNow(run, gone, CAR)!.y).toBeLessThan(was.y);
		expect(have(last(taken(run, gone)))).toBe(4);
	});

	it('is worked at in core alone: a held Use with nothing there does nothing', () => {
		const run = placePilot(begin(), rules, { x: 0, y: 0, z: 0 }, 0);
		const steps = play({ ...run, scrap: { ...run.scrap!, spots: [] } }, 3000, () => HOLD);
		expect(have(last(steps))).toBe(0);
		expect(steps.some((s) => s.scrap)).toBe(false);
	});
});
