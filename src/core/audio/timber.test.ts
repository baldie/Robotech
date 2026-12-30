import { describe, expect, it } from 'vitest';
import { footprintOf, RUIN, Ruins, type RuinCause } from '../city/ruin';
import { homeWindows } from '../earth/homeInterior';
import { INVID_HARM } from '../earth/houseHarm';
import { homesOf } from '../earth/homes.checks';
import { at, dataOf, townOf } from '../earth/scout.checks';
import { scoutAt } from '../earth/scout';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun } from '../run';
import { cityLayout } from '../city/layout';
import { CITY_CLASS, CITY_IDLE, CITY_LIMITS, stepCity, type CityEvent } from './city';
import { HOME_FALL, isTimber, ruinSounds, timberHit, timberStrikes } from './timber';

const { sim, world } = townOf(5);
const { layout } = sim;
const homes = homesOf(layout.buildings);
const HOME = homes[0]!;
/** One of the town's plain blocks, no home. */
const BLOCK = layout.buildings.findIndex((b) => !b.prefab);
const inside = (id: number) => {
	const f = footprintOf(layout.buildings[id]!);
	return at((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2, 1.2);
};

describe('which buildings are timber (#3454)', () => {
	it("is the Earth town's homes: not its plain blocks, and nothing in Macross City", () => {
		expect(homes.length).toBeGreaterThan(10);
		for (const { building } of homes) {
			expect(isTimber(layout, building)).toBe(true);
			expect(timberHit(layout, 'round', inside(building))).toEqual({ event: 'timber', force: 1 });
		}
		expect(isTimber(layout, BLOCK)).toBe(false);
		expect(timberHit(layout, 'round', inside(BLOCK))).toBeNull();
		const city = cityLayout(5);
		expect(city.buildings.some((_, id) => isTimber(city, id))).toBe(false);
		const f = footprintOf(city.buildings[0]!);
		expect(timberHit(city, 'missile', at(f.x0, f.z0, 2))).toBeNull();
	});
});

describe('what is heard of a hit on one (#3454)', () => {
	it('a blast or a blow is the big one, a round or a scrape the small one', () => {
		const p = inside(HOME.building);
		for (const cause of ['missile', 'dumbfire', 'slam'] as const)
			expect(timberHit(layout, cause, p)?.event).toBe('timberBurst');
		for (const cause of ['round', 'scrape'] as const)
			expect(timberHit(layout, cause, p)?.event).toBe('timber');
	});

	it('leaves feet and the burner, which harm no house, to what they were', () => {
		for (const cause of ['stomp', 'landing', 'burner'] as const)
			expect(timberHit(layout, cause, inside(HOME.building))).toBeNull();
	});

	it('hears every blast that harms a home, softer from further off, and none that does not', () => {
		const { building } = HOME;
		const f = footprintOf(layout.buildings[building]!);
		let last = Infinity;
		let heard = 0;
		for (let d = 0; d <= RUIN.reach.missile[1] + 6; d += 0.5) {
			const p = at(f.x0 - d, (f.z0 + f.z1) / 2, 1);
			const cause: RuinCause = 'missile';
			const ruins = new Ruins(layout);
			ruins.hit(cause, p, 0);
			const nearest = ruins.near(p, 100)[0]!;
			if (nearest.id !== building) continue;
			const harmed = ruins.state.pending.some((h) => h.building === building);
			const hit = timberHit(layout, cause, p);
			expect(!!hit, `${d} m`).toBe(harmed);
			if (!hit) continue;
			heard++;
			expect(hit.force).toBeLessThanOrEqual(last);
			last = hit.force;
		}
		expect(heard).toBeGreaterThan(5);
		expect(last).toBeLessThan(0.5);
	});
});

describe('the hits nothing else sounded (#3454)', () => {
	it("is a Scout's claws on the wall between it and a pilot inside, each once, on the step core says", () => {
		const rules = buildCityRules(dataOf(5, '&scout=on'), code, { sim });
		const start = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		let clawed = 0;
		for (const { building, b, id } of homes) {
			const w = homeWindows(b, id).find((p) => p.y0 < 3);
			if (!w) continue;
			const mid = { x: (w.a[0] + w.b[0]) / 2, z: (w.a[1] + w.b[1]) / 2 };
			const off = (d: number) => at(mid.x + w.out[0] * d, mid.z + w.out[1] * d, d < 0 ? 0.3 : 0);
			const facing = Math.atan2(-w.out[0], -w.out[1]);
			let run = {
				...placePilot(start, rules, off(-3), facing + Math.PI),
				scouts: [scoutAt(world, off(6), facing)]
			};
			for (let t = 0; t < 8 * 60; t++) {
				const step = stepRun(run, hands(), rules);
				run = { ...step.run, scouts: [...(step.run.scouts ?? [])] };
				const strikes = timberStrikes(step, layout);
				expect(strikes).toHaveLength(step.invidHits?.length ?? 0);
				for (const s of strikes) {
					expect(s.cause).toBe('slam');
					expect(new Ruins(layout).near(s.at, 1)[0]!.id).toBe(building);
				}
				clawed += strikes.length;
			}
			if (clawed > 3) break;
		}
		expect(clawed).toBeGreaterThan(3);
	});

	it('is heard exactly when the claw harms the home: a miss in the yard is silent', () => {
		const { building } = HOME;
		const f = footprintOf(layout.buildings[building]!);
		let harmedAt = 0;
		let missedAt = 0;
		for (let d = 0; d <= 4; d += 0.2) {
			const p = at(f.x0 - d, (f.z0 + f.z1) / 2, 1);
			const ruins = new Ruins(layout);
			if (ruins.near(p, 100)[0]!.id !== building) continue;
			ruins.wear(p, INVID_HARM.claw, INVID_HARM.reach, 0, false);
			const harmed = ruins.state.pending.some((h) => h.building === building);
			const invidHits = [{ who: 'scout' as const, at: p, damage: INVID_HARM.claw }];
			expect(timberStrikes({ invidHits }, layout), `${d} m`).toHaveLength(harmed ? 1 : 0);
			if (harmed) harmedAt++;
			else missedAt++;
		}
		expect(harmedAt).toBeGreaterThan(0);
		expect(missedAt).toBeGreaterThan(5);
	});
});

describe('a home coming down (#3454)', () => {
	const macross = cityLayout(5);
	const events = (l: typeof layout, id: number, stage: Parameters<typeof ruinSounds>[2]) =>
		ruinSounds(l, id, stage).map((s) => s.event);

	it('is timber from its first groan to its fall, on every home', () => {
		for (const { building } of homes) {
			expect(events(layout, building, 'wounded')).toEqual(['timberBurst']);
			expect(events(layout, building, 'tremor')).toEqual(['homeGroan']);
			expect(events(layout, building, 'rumble')).toEqual(['homeGroan']);
			expect(ruinSounds(layout, building, 'fall')).toBe(HOME_FALL);
		}
	});

	it("leaves the town's plain blocks and Macross City the concrete they had", () => {
		const places = [
			[layout, BLOCK] as const,
			...macross.buildings.map((_, i) => [macross, i] as const)
		];
		for (const [l, id] of places) {
			expect(ruinSounds(l, id, 'wounded')).toEqual([{ event: 'heavy', force: 0.7, delayMs: 0 }]);
			expect(ruinSounds(l, id, 'tremor')).toEqual([{ event: 'heavy', force: 0.35, delayMs: 0 }]);
			expect(ruinSounds(l, id, 'rumble')).toEqual([{ event: 'heavy', force: 1, delayMs: 0 }]);
			expect(ruinSounds(l, id, 'fall')).toEqual([{ event: 'collapse', force: 1, delayMs: 0 }]);
		}
	});

	it('cracks first, lands its tiles later, all while it sinks, and no part is lost to the rate limit', () => {
		const order: CityEvent[] = HOME_FALL.map((s) => s.event);
		expect(order[0]).toBe('homeCrack');
		expect(order.indexOf('homeRoof')).toBeGreaterThan(order.indexOf('homeBoards'));
		expect(HOME_FALL.at(-1)!.delayMs).toBeLessThan(RUIN.sinkS * 1000);
		let state = CITY_IDLE;
		const clips: string[] = [];
		for (const { event, force, delayMs } of HOME_FALL) {
			const step = stepCity(state, delayMs, [{ event, force, distance: 20 }], () => 0.5);
			state = step.state;
			clips.push(...step.plays.map((p) => p.clip));
		}
		expect(clips).toHaveLength(HOME_FALL.length);
		// Even a frame late, the next part is clear of the gap.
		for (let i = 1; i < HOME_FALL.length; i++)
			expect(HOME_FALL[i]!.delayMs - HOME_FALL[i - 1]!.delayMs).toBeGreaterThan(
				CITY_LIMITS[CITY_CLASS.homeCrack].gapMs + 17
			);
	});
});
