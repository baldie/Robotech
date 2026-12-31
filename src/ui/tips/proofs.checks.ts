// The rule behind each loading tip (#4108), played on the rules the game ships, under
// the tip's own id. When one goes red the game no longer does what that tip says: fix
// its words in ./tips, or drop it. proofs.test.ts runs them, and fails a tip with none.
import { expect } from 'vitest';
import { RUIN_STAGES } from '../../core/city/ruin';
import type { RuinSim } from '../../core/city/ruinSim';
import { cityLayout } from '../../core/city/simCity';
import { shieldFraction } from '../../core/collision/shield';
import { depotMast, pickDepotMast } from '../../core/depot/mast';
import { depotsOf } from '../../core/depot/depots';
import { createRepair, repairOffer, takeToolkit } from '../../core/depot/repair';
import { ARMOUR, standsArmoured } from '../../core/drive/armour';
import { asksSlide } from '../../core/drive/brakeSlide';
import { armoured, go, play as playArmour, STILL } from '../../core/earth/armourJump.checks';
import { riding, rulesOf, speedOf } from '../../core/earth/armourSkid.checks';
import { bailRules, bikeOf, EAST, jumped, street } from '../../core/earth/bail.checks';
import { FEEL } from '../../core/earth/feel';
import {
	begin as beginBy,
	patchOf,
	rulesFor as flowerRules
} from '../../core/earth/flowers.checks';
import { ALERT, noises, type Racket } from '../../core/guide/alert';
import { scoutAt, scoutUp, type Scout } from '../../core/earth/scout';
import { soldierAt } from '../../core/earth/soldier';
import { apart, at, townOf } from '../../core/earth/scout.checks';
import {
	at as atScrap,
	held,
	last,
	live,
	places,
	play,
	rules as scrapRules,
	TAKE_MS
} from '../../core/earth/scrap.checks';
import { howOf, play as playGrab, press, taken } from '../../core/earth/trooperGrab.checks';
import { truckNow, truckRefusal } from '../../core/earth/truckStep';
import { TRUCK } from '../../core/earth/trucks';
import { dollWorth } from '../../core/economy/dolls';
import { STORE_ITEMS, UPGRADES } from '../../core/economy/economy';
import { soaks } from '../../core/guardian/carry';
import { createMode, type ModeState } from '../../core/guardian/mode';
import { kneelWanted, stepCover } from '../../core/guardian/cover';
import { HOLDS } from '../../core/hold/hold';
import { STEP_MS } from '../../core/loop';
import { stepLock } from '../../core/missile/missile';
import { buildCityRules } from '../../core/net/cityRules';
import { hostedRules } from '../../core/net/mp/hostedWorld';
import { buildSpaceRules, spaceRulesData } from '../../core/net/rules';
import { handoffStart, startRun } from '../../core/net/start';
import * as onFoot from '../../core/onfoot';
import { SPARE_LOOK } from '../../core/onfoot/loot';
import { placePilot } from '../../core/onfoot/placePilot';
import { code, dataOf as cityData, hands } from '../../core/players/hands.checks';
import {
	applyHit,
	createRun,
	spareUp,
	stepRun,
	storeNow,
	useOffer,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../../core/run';
import { placeMarker } from '../hud/targetMarker';
import { createRadar, pickSpareRadar, RADAR } from '../../core/onfoot/radar';

/** Built once, the first time one is asked for. */
function once<T>(make: () => T): () => T {
	let made: { value: T } | null = null;
	return () => (made ??= { value: make() }).value;
}
const seconds = (s: number) => Math.round((s * 1000) / STEP_MS);
function on(run: Run, s: number, input: RunInput, r: RunRules): Run {
	for (let t = 0; t < seconds(s); t++) run = stepRun(run, input, r).run;
	return run;
}

const space = once(() => buildSpaceRules(spaceRulesData('?intro=0'), code));
const solo = once(() => buildCityRules(cityData(true), code));
/** A friend's world, where the same tips show. */
const coop = once(() => hostedRules(5, code, true));
const cities = () => [solo(), coop()];

/** A Battloid stood on the street. */
const battloid = (): ModeState => ({
	...createMode(),
	form: 'battloid',
	progress: 1,
	stand: 1,
	grounded: true
});
const quiet: Racket = {
	position: { x: 0, y: 0, z: 0 },
	afoot: true,
	legs: false,
	boost: false,
	stride: false,
	landed: null,
	footLanded: null,
	rounds: [],
	launched: 0,
	bursts: []
};
const lit = (run: Run): Run => ({
	...run,
	waves: { ...run.waves!, phase: 'quiet', phaseMs: 0, escorts: [] }
});
/** A Scout with its back to everything, that knows nothing. */
const scout = (x: number, z: number, heading = EAST): Scout =>
	scoutAt(townOf(5).world, { x, z }, heading, 1);

export const PROOFS: Readonly<Record<string, () => void>> = {
	S1: () => {
		const { craft } = createRun(space(), 'deck');
		const nose = {
			...craft,
			position: { x: 0, y: 0, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		const lockOn = (deg: number) => {
			const a = (deg * Math.PI) / 180;
			const foe = { x: Math.sin(a) * 500, y: 0, z: Math.cos(a) * 500 };
			let lock = { progress: 0, locked: false };
			for (let t = 0; t < seconds(3); t++) lock = stepLock(lock, nose, foe, true, STEP_MS);
			return lock.locked;
		};
		expect(space().missiles).toBeTruthy();
		expect([0, 10, 45].map(lockOn)).toEqual([true, true, false]);
	},
	S2: () => {
		const missile = hands({ missile: () => true });
		let run = createRun(space(), 'deck');
		const full = run.meters!.missiles.level;
		for (let t = 0; t < seconds(5) && run.meters!.missiles.level === full; t++)
			run = stepRun(run, missile, space()).run;
		const left = run.meters!.missiles.level;
		expect(left).toBe(full - 1);
		run = on(run, 20, hands(), space());
		expect(run.meters!.missiles.level, 'none come back').toBe(left);
		expect(startRun(solo(), handoffStart(run)).meters!.missiles.level, 'and they carry over').toBe(
			left
		);
	},
	S3: () => {
		let first = true;
		const change = hands({ transform: () => first && !(first = false) });
		const from = createRun(space(), 'deck');
		const fast: Run = { ...from, craft: { ...from.craft, speed: 150 } };
		const pace = (run: Run) => {
			const next = stepRun(run, hands(), space()).run.craft.position;
			const p = run.craft.position;
			return Math.hypot(next.x - p.x, next.y - p.y, next.z - p.z) / (STEP_MS / 1000);
		};
		const flown = pace(on(fast, 4, hands(), space()));
		const run = on(fast, 4, change, space());
		expect(run.mode?.form).toBe('guardian');
		expect(pace(run)).toBeLessThan(flown / 4);
	},
	S4: () => {
		expect(placeMarker({ x: 0.2, y: 0, behind: false }).kind).toBe('box');
		const right = placeMarker({ x: 3, y: 0, behind: false });
		expect(right.kind).toBe('arrow');
		expect(right.x, 'at the edge').toBeGreaterThan(0.9);
		expect(right.angle, 'pointing its way').toBeCloseTo(0);
		expect(placeMarker({ x: 0.1, y: 0, behind: true }).kind).toBe('arrow');
	},
	S5: () => {
		const r = space();
		const flare = { strength: 1, direction: { x: 0, y: 0, z: 1 } };
		const hit = { victim: { kind: 'machine' as const }, damage: 2, flare, source: null };
		const start = on(createRun(r, 'deck'), 0.5, hands(), r);
		const run = applyHit(start, hit, r).run;
		const left = (now: Run) => shieldFraction(now.shield!, now.clock, r.shield!);
		expect(left(run)).toBeLessThan(0.9);
		expect(left(on(run, 1, hands(), r)), 'not at once').toBeLessThan(0.9);
		expect(r.shield!.regenDelayMs, 'a few seconds').toBeLessThanOrEqual(5000);
		expect(left(on(run, (r.shield!.regenDelayMs + r.shield!.regenMs) / 1000 + 1, hands(), r))).toBe(
			1
		);
	},

	C1: () => {
		expect(noises(quiet), 'footsteps').toEqual([]);
		const machine = { ...quiet, afoot: false };
		for (const engine of [machine, { ...machine, legs: true }, { ...machine, boost: true }])
			expect(noises(engine)[0]!.reach).toBeGreaterThan(100);
		expect(noises({ ...quiet, car: { speed: 10, runs: true } })[0]!.reach).toBeGreaterThan(50);
		// It sees somebody on foot from less far, too.
		expect(ALERT.sight.foot).toBeLessThan(ALERT.sight.machine);
		for (const r of cities()) expect(r.roam!.alert, 'they are listening').toBeTruthy();
	},
	C2: () => {
		expect(pickDepotMast('')).toBe(true);
		for (const r of cities()) {
			expect(r.consoles!.length).toBeGreaterThan(0);
			const desk = r.consoles!.find((c) => c.room === 'depot') ?? r.consoles![0]!;
			const yaw = desk.at.yaw;
			const by = {
				x: desk.at.x + Math.sin(yaw) * 1.2,
				y: desk.at.y,
				z: desk.at.z + Math.cos(yaw) * 1.2
			};
			const run = lit(placePilot(startRun(r, { from: 'chase', speed: 150, stages: [] }), r, by, 0));
			expect(storeNow(run, r), 'open between waves').toBe(desk.building);
			const fighting: Run = { ...run, waves: { ...run.waves!, phase: 'fighting' } };
			expect(storeNow(fighting, r), 'and shut in one').toBeNull();
		}
		for (const line of UPGRADES) expect(STORE_ITEMS).toContain(line);
		// The mast stands on the depot, its light far over the street.
		const layout = cityLayout('?biome=city&cityseed=5', 5);
		const depots = depotsOf(layout);
		expect(depots.length).toBeGreaterThan(0);
		for (const d of depots) expect(depotMast(d, 4).light.y).toBeGreaterThan(40);
	},
	C3: () => {
		for (const r of cities()) {
			const { racks, tuning } = r.repair!;
			const rack = racks[0]!;
			const craft = { x: rack.at.x + 200, y: rack.at.y, z: rack.at.z };
			const beside = { ...craft, x: craft.x + 3 };
			const empty = createRepair();
			expect(
				r.consoles!.map((c) => c.building),
				'at a depot'
			).toContain(rack.building);
			expect(repairOffer(empty, racks, beside, craft, 1, tuning), 'none without a kit').toBeNull();
			expect(repairOffer(empty, racks, rack.at, craft, 1, tuning)).toBe('kit');
			expect(repairOffer(takeToolkit(empty), racks, beside, craft, 1, tuning)).toBe('repair');
		}
	},
	C4: () => {
		for (const { dolls } of cities()) {
			const roof = dolls!.spots[0]!.id;
			expect(dollWorth(roof)).toBe(2 * dollWorth(`${dolls!.indoor[0]!.building}.0`));
		}
	},
	C5: () => {
		for (const r of cities()) {
			const { carry, grapple } = r.guardian!.tuning;
			expect(grapple).toBeTruthy();
			const here = { x: 0, y: 0, z: 0 };
			expect(soaks(here, 0, { x: 0, y: 0, z: 200 }, carry!), 'fire from ahead').toBe(true);
			expect(soaks(here, 0, { x: 0, y: 0, z: -200 }, carry!), 'not from behind').toBe(false);
		}
	},
	C6: () => {
		for (const r of cities()) {
			const cover = r.guardian!.tuning.cover!;
			const { intent } = hands();
			const step = (mode: ModeState, firing: boolean) =>
				stepCover(mode, { crouch: true, firing, intent: intent() }, STEP_MS, cover);
			let mode = step(battloid(), false);
			expect(kneelWanted(mode), 'down').toBe(true);
			mode = step(mode, true);
			expect(kneelWanted(mode), 'up to shoot').toBe(false);
			for (let t = 0; t < seconds(cover.peekMs / 1000) + 1; t++) mode = step(mode, false);
			expect(kneelWanted(mode), 'and down again').toBe(true);
		}
	},
	C7: () => {
		// All of it goes as the building is wounded, which is near the end, with time to get out.
		expect(RUIN_STAGES.wounded).toBeLessThanOrEqual(0.25);
		expect(RUIN_STAGES.floorS).toBeGreaterThanOrEqual(5);
		for (const r of cities()) {
			const { ruins } = r.ruins as RuinSim;
			ruins.reset();
			const id = 0;
			const { x0, x1, y0, y1, z0 } = cityLayout('?biome=city&cityseed=5', 5).buildings[id]!
				.parts[0]!;
			const wall = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: z0 - 0.5 };
			let hurt = false;
			for (let k = 0; k < 500 && !hurt; k++) {
				ruins.hit('missile', wall, k);
				hurt = ruins.step(k).some((e) => e.kind === 'wounded' && e.building === id);
			}
			expect(hurt).toBe(true);
			const { hp, max } = ruins.health(id);
			expect(hp / max, 'nearly down').toBeLessThanOrEqual(RUIN_STAGES.wounded);
			ruins.reset();
			// ...and the glass goes in that step, all at once.
			const run = startRun(r, { from: 'chase', speed: 150, stages: [] });
			const step = { run, ruins: { events: [{ kind: 'wounded', building: id }] } };
			const broke = r.glass!.step(run, step as unknown as RunStep, r).glass?.broke ?? [];
			expect(broke.length).toBeGreaterThan(4);
		}
	},
	C8: () => {
		expect(pickSpareRadar('')).toBe(true);
		expect(SPARE_LOOK.colour).toBeTruthy();
		for (const r of cities()) {
			const run = startRun(r, { from: 'chase', speed: 150, stages: [] });
			expect(run.hangar!.spares, 'one').toBe(1);
			const lost = placePilot(run, r, { ...run.craft.position, y: 0 }, 0);
			const up = spareUp(lost, run.craft.position, r)!;
			expect(up.hangar!.spares).toBe(0);
			expect(up.hangar!.untouched, 'waiting for them').toBe(true);
		}
	},

	E1: () => {
		const r = flowerRules();
		const { k, x, z } = patchOf('street');
		const inIt = at(x, z);
		/** Whether an Invid of `kind` round the plant that has seen the pilot in it ever shoots or claws. */
		const attacked = (kind: 'scout' | 'soldier', torn: boolean) =>
			[0.5, 2, 3.6, 5.2].some((a) => {
				const from = at(x + Math.sin(a) * 9, z + Math.cos(a) * 9);
				const make = kind === 'scout' ? scoutAt : soldierAt;
				const one = make(townOf(5).world, from, a + Math.PI, 50);
				const seen: Scout = {
					...one,
					alert: { ...one.alert, state: 'spotted', sees: true, at: inIt, seeMs: 900 }
				};
				const begun = { ...beginBy(r), clock: 400_000 };
				let run: Run = { ...placePilot(begun, r, inIt, 0), scouts: [seen] };
				const bare = run.flowers!.torn.map((_, i) => (i === k && torn ? run.clock : null));
				run = { ...run, flowers: { torn: bare } };
				for (let t = 0; t < seconds(4); t++) {
					run = stepRun(run, hands(), r).run;
					const s = run.scouts![0]!;
					if ((s.claw && s.claw.phase !== 'rest') || s.soldier?.laser?.phase === 'aim') return true;
				}
				return false;
			});
		for (const kind of ['scout', 'soldier'] as const) {
			expect(attacked(kind, false), `${kind}: hidden`).toBe(false);
			expect(attacked(kind, true), `${kind}: with the plant bare`).toBe(true);
		}
		// Too long in it, and the plant goes to work on them (#3713).
		const lingering = { ...placePilot(beginBy(r), r, inIt, 0), scouts: [] };
		expect(on(lingering, 6, hands(), r).hallucination?.phase).toBe('trapped');
	},
	E2: () => {
		const run = beginBy(scrapRules);
		expect(live(run).length, 'some shine from the start').toBeGreaterThan(3);
		// On the radar, too (#4098): one in reach of somebody on foot is a mark on it.
		const { salvageOnRadar } = scrapRules.scrap!.code;
		const there = atScrap(places().findIndex((p) => 'part' in p));
		expect(useOffer(there, scrapRules)).toBe('salvage');
		const { position, yaw } = there.foot!;
		const marks = createRadar(
			{ known: () => [], collected: new Set<string>() },
			{ at: () => [] } as never,
			() => []
		).foot(position, yaw, STEP_MS, [], null, RADAR.range, salvageOnRadar(there, scrapRules));
		expect(marks.contacts.map((c) => c.kind)).toContain('salvage');
		expect(last(play(there, TAKE_MS, held(Infinity))).scrap!.have).toBeGreaterThan(
			there.scrap!.have
		);
	},
	E3: () => {
		const r: RunRules = { ...scrapRules, waves: solo().waves! };
		let run = lit(startRun(r, { from: 'deck', speed: 0, stages: [{ kind: 'truck', truck: 0 }] }));
		run = { ...run, scouts: [], scrap: { ...run.scrap!, have: 100 } };
		run = on(run, TRUCK.gateMs / 1000 + 0.2, hands(), r);
		expect(truckNow(run, r)).toBe(0);
		expect(truckRefusal(run, r, 'blaster'), 'sold for scrap').toBeNull();
		const poor = { ...run, scrap: { ...run.scrap!, have: 0 } };
		expect(truckRefusal(poor, r, 'blaster')).toBe('short');
		const fighting: Run = { ...run, waves: { ...run.waves!, phase: 'fighting' } };
		expect(truckRefusal(fighting, r, 'blaster'), 'shut in a wave').toBe('closed');
	},
	E4: () => {
		const r = scrapRules;
		const start = beginBy(r);
		const id = r.drive!.standing![0]!.id;
		const bike = start.cars!.find((c) => c.id === id)!;
		const run: Run = {
			...placePilot(start, r, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0),
			cars: start.cars!.map((c) => (c.id === id ? { ...c, health: 1 } : c)),
			scouts: [],
			tank: { level: 1, max: 10 },
			cells: { ...start.cells!, belt: 3, whole: 3 }
		};
		const health = (now: Run) => now.cars!.find((c) => c.id === id)!.health;
		const hold = hands({ exitHeld: () => true });
		const poured = on(run, 1, hold, r);
		expect(poured.tank!.level).toBeGreaterThan(2);
		expect(health(poured), 'a full tank mends nothing').toBe(1);
		const kit = { ...run, repair: takeToolkit(run.repair!) };
		expect(health(on(kit, HOLDS.repair / 1000 + 0.2, hold, r)), 'a kit does').toBeGreaterThan(1);
		const garages = townOf(5).sim.layout.garages!;
		expect(r.repair!.racks).toHaveLength(garages.length);
		for (const { at: rack } of r.repair!.racks)
			expect(Math.min(...garages.map((g) => apart(g, rack))), 'beside a garage').toBeLessThan(6);
	},
	E5: () => {
		const r = rulesOf(5, '&saddlegun=off');
		let run = armoured(r, -40, 0, EAST);
		let salvos = 0;
		for (let t = 0; t < seconds(ARMOUR.missiles.reloadMs / 1000 + 1) * 3; t++) {
			const step = stepRun(run, hands({ missile: () => true }), r);
			if (step.armour?.salvo) salvos++;
			run = { ...step.run, tank: { level: 10, max: 10 } };
		}
		expect(salvos).toBeGreaterThanOrEqual(3);
	},
	E6: () => {
		const r = rulesOf(5, '&saddlegun=off');
		const jump = go({ jump: true, up: true });
		let up = playArmour(r, armoured(r, 270, 0, EAST), 40, jump).at(-1)!.run;
		while (up.drive!.vy > 0) up = stepRun(up, STILL, r).run;
		expect(up.drive!.y, 'high').toBeGreaterThan(8);
		// One under its boots as it comes down.
		const run = { ...up, scouts: [scout(up.drive!.x, up.drive!.z)] };
		const down = playArmour(r, run, seconds(2), STILL).at(-1)!.run;
		expect(standsArmoured(down.drive)).toBe(true);
		expect(scoutUp(down.scouts![0]!), 'crushed').toBe(false);
	},
	E7: () => {
		const r = rulesOf(5);
		const steer = (gas: boolean) =>
			hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: -1, right: 1, gas }) });
		const turned = (gas: boolean) => {
			const from = riding(r, -40, 0, EAST, 25);
			expect(speedOf(from)).toBeCloseTo(25);
			return Math.abs(on(from, 1, steer(gas), r).drive!.heading - EAST);
		};
		expect(asksSlide({ forward: -1, right: 1, gas: true })).toBe(false);
		expect(turned(false), 'right round').toBeGreaterThan(Math.PI - 0.3);
		expect(turned(true), 'not on Accelerate').toBeLessThan(Math.PI / 2);
	},
	E8: () => {
		const r = flowerRules();
		const start = beginBy(r);
		const bike = start.cars!.find((c) => c.id === r.drive!.standing![0]!.id)!;
		const beside = placePilot(start, r, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0);
		// Its back to them, most of the way across town.
		const spot = townOf(5).ground.free({ x: bike.x + 160, z: bike.z });
		const run = { ...beside, scouts: [scout(spot.x, spot.z)] };
		const heard = (now: Run) => now.scouts![0]!.alert.state;
		const walked = on(run, 2, hands(), r);
		expect(heard(walked), 'on foot').toBe('unaware');
		const got = stepRun(walked, hands({ exit: () => true }), r).run;
		expect(got.drive).toBeTruthy();
		expect(heard(on(got, 1, hands(), r)), 'the engine running').toBe('heard');
		expect(FEEL.engine).toBeGreaterThan(200);
	},
	E9: () => {
		const r = flowerRules();
		const start = placePilot(beginBy(r), r, at(-60, 0), EAST);
		let run: Run = {
			...start,
			scouts: [scout(60, 0)],
			cells: { ...start.cells!, belt: 3, whole: 3 }
		};
		expect(useOffer(run, r)).toBe('throw');
		run = stepRun(run, hands({ exit: () => true }), r).run;
		run = on(run, HOLDS.press / 1000, hands({ exitHeld: () => true }), r);
		const { thrown } = run.cells!;
		expect(thrown).toHaveLength(1);
		let near = Infinity;
		for (let t = 0; t < seconds(20); t++) {
			run = stepRun(run, hands(), r).run;
			const cell = run.cells!.thrown?.[0];
			if (cell?.crackedAt !== undefined)
				near = Math.min(near, apart(run.scouts![0]!.position, cell.at));
		}
		expect(near, 'it goes to the canister').toBeLessThan(6);
	},
	E10: () => {
		const r = bailRules();
		const from = street(r, 40);
		const x = from.drive!.x + 45;
		const seen = scout(x, 6, -EAST);
		const hunter: Scout = {
			...seen,
			alert: { ...seen.alert, state: 'spotted', sees: true, at: from.foot!.position }
		};
		const mid = jumped({ ...from, scouts: [hunter] }, r, 180).at(-1)!.run;
		const chaser = mid.scouts![0]!;
		const bike = bikeOf(mid, r)!;
		expect(bike.loose, 'rolling on by itself').toBe('running');
		expect(apart(chaser.mind.felt!.at, bike)).toBeLessThan(2);
		expect(chaser.position.x, 'after it, away from the rider').toBeGreaterThan(x);
	},
	E11: () => {
		const caught = taken();
		const mashed = playGrab(
			caught,
			4,
			(t) => (t % 10 === 0 ? press : hands()),
			(now) => !howOf(now)
		);
		expect(
			mashed.steps.some((s) => howOf(s.run) === 'thrown'),
			'broke free'
		).toBe(false);
		expect(howOf(mashed.run)).toBeUndefined();
		const waited = playGrab(caught, 4);
		expect(
			waited.steps.some((s) => howOf(s.run) === 'thrown'),
			'thrown'
		).toBe(true);
	}
};
