// The pink Royal Command Battloid (#3432): it finds you, and waits; and once you fire, it warns before everything it does.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { clearLine } from '../guide/alert';
import { FEEL } from './feel';
import { call, give, keepOn, RANK, toldOn, type Caller, type Order } from './invidOrders';
import { ROYAL, royalAt, type RoyalMind } from './royal';
import { attacks, watch, type Watched } from './royal.checks';
import { takes } from './royalStep';
import { SWARM } from './royalSwarm';
import { SCOUT, scoutAt, scoutShapes, stepScout, type Scout } from './scout';
import { apart, at, townOf } from './scout.checks';
import { SOLDIER, soldierAt, stepSoldier } from './soldier';

const { world } = townOf(5, '&saddlegun=off');
const EAST = Math.PI / 2;
/** Up the main street, looking down it at whoever stands at `HERE`. */
const HERE = at(0, 0);
const over = (x = -40, more: Partial<RoyalMind> = {}): Scout => {
	const s = royalAt(world, { x, z: 0 }, EAST, 7, 5);
	return { ...s, royal: { ...s.royal!, ...more } };
};
const stays = () => HERE;
/** Shots at `ms`, and every second after that till `to`. */
const shooting =
	(from: number, to = from) =>
	(ms: number) => {
		const k = ms - from;
		return k >= 0 && ms <= to + STEP_MS && k % 1000 < STEP_MS - 1e-6 ? { shots: [HERE] } : {};
	};
const first = (steps: readonly Watched[], what: (s: Watched) => boolean) =>
	steps.find(what)?.ms ?? null;
const CLOSE = 3;

describe('the pink one waits (#3432)', () => {
	it('never fires at somebody who has not fired, for as long as they like: it hangs there and looks', () => {
		// Walking about in the open, stopping, off round a corner and back.
		const { steps } = watch(over(), world, 240, (ms) =>
			at(30 * Math.sin(ms / 9000), ms % 60_000 < 45_000 ? 0 : 40)
		);
		const seen = steps.filter((s) => s.scout.alert.state === 'spotted' && s.scout.alert.sees);
		expect(seen.length).toBeGreaterThan(60 * 60);
		expect(steps.some(attacks)).toBe(false);
		// Its eye on them, near and in the open before them.
		const last = seen.at(-1)!;
		expect(apart(last.scout.position, last.quarry!)).toBeLessThan(45);
	});

	it('doubts first, every time: never a shot inside a second of theirs, and one soon after', () => {
		const { steps } = watch(over(), world, 45, stays, (ms) => ({
			...shooting(6000)(ms),
			...shooting(32_000)(ms)
		}));
		const began = first(steps, (s) => !!s.scout.royal?.act);
		expect(began).not.toBeNull();
		for (const shot of [6000, 32_000]) {
			const after = steps.filter((s) => s.ms > shot - STEP_MS && (s.fires || s.launches));
			expect(after[0]!.ms - shot).toBeGreaterThanOrEqual(1000);
			// On its way down to land, it is down first.
			expect(after[0]!.ms - shot).toBeLessThan(8000);
		}
	});

	it('goes back to waiting ten seconds after the last, hurt or not, and keeps the harm', () => {
		const { steps, s } = watch(
			{ ...over(), health: { max: ROYAL.health, left: ROYAL.health * 0.7 } },
			world,
			60,
			stays,
			shooting(3000, 9000)
		);
		const fought = steps.filter(attacks);
		expect(fought.length).toBeGreaterThan(0);
		expect(fought.at(-1)!.ms).toBeLessThan(9000 + ROYAL.calmMs + 200);
		expect(s.royal!.roused).toBeNull();
		expect(s.health.left).toBeCloseTo(ROYAL.health * 0.7);
	});

	it('notices a shot from far off that it cannot see, and none from further than that', () => {
		const rouse = (off: number) =>
			watch(
				over(),
				world,
				1,
				() => null,
				() => ({ shots: [at(-40 + off, 0)] })
			).s.royal!.roused;
		expect(rouse(200)).not.toBeNull();
		expect(rouse(400)).toBeNull();
	});
});

describe('how it finds you (#3432)', () => {
	it('feels an engine from right across town, further than a Scout does, and comes', () => {
		const engine = at(180, 0);
		const pulses = [{ at: engine, reach: FEEL.engine, runs: true as const }];
		const from = royalAt(world, { x: -170, z: 0 }, -EAST, 7);
		const { s, steps } = watch(
			from,
			world,
			14,
			() => null,
			() => ({ pulses })
		);
		expect(apart(from.position, engine)).toBeGreaterThan(FEEL.engine);
		expect(steps[30]!.scout.alert.state).toBe('heard');
		expect(apart(s.position, engine)).toBeLessThan(120);
	});

	it('never aims, points or sends anybody at where somebody it cannot see really is', () => {
		// Seen for a while, then somewhere else altogether, behind it all.
		let said = 0;
		for (const gone of [at(90, 70), at(-100, -60), at(60, -80)]) {
			let last: Vec3 = HERE;
			const { steps } = watch(
				over(),
				world,
				30,
				(ms) => (ms < 7000 ? HERE : gone),
				shooting(2000, 28_000)
			);
			for (const { scout: s, order, fires, launches, quarry } of steps) {
				if (s.alert.sees) last = quarry!;
				for (const p of [order?.at, fires?.at, launches?.at, s.royal!.point?.at]) {
					if (!p) continue;
					said++;
					expect(apart(p, last), `${s.position.x}`).toBeLessThan(CLOSE);
				}
			}
		}
		expect(said).toBeGreaterThan(100);
	});

	it.each(['a running engine', 'their own shots'])(
		'sends its missiles to where it last saw them, though %s tells it where they are',
		(by) => {
			const gone = at(60, -80);
			let hidden = false;
			let last: Vec3 = HERE;
			const { steps } = watch(
				over(-30, {
					roused: { ms: 5000, quietMs: 0 },
					rest: { point: 0, gun: 60_000, pods: 0 }
				}),
				world,
				6,
				(_, s) => {
					// Off behind it all as its pods open.
					hidden ||= s.royal!.act?.kind === 'pods' && s.royal!.act.ms > 300;
					return hidden ? gone : HERE;
				},
				() =>
					!hidden
						? { shots: [HERE] }
						: by === 'their own shots'
							? { shots: [gone] }
							: { pulses: [{ at: gone, reach: FEEL.engine, runs: true }] }
			);
			const away = steps.filter((s) => s.launches);
			expect(away.length).toBe(SWARM.count);
			for (const s of steps) if (s.scout.alert.sees) last = s.quarry!;
			// It does know: it goes to look there.
			expect(apart(steps.at(-1)!.scout.alert.at!, gone)).toBeLessThan(1);
			for (const { launches } of away) expect(apart(launches!.at, last)).toBeLessThan(1);
		}
	);

	it.each(['gun', 'pods'] as const)(
		'keeps its body on where it last saw them as its %s go off, not turned to where it hears them',
		(what) => {
			const gone = at(-60, -70);
			let hidden = false;
			const { steps } = watch(
				over(-30, {
					roused: { ms: 5000, quietMs: 0 },
					rest: { point: 0, gun: what === 'gun' ? 0 : 60_000, pods: what === 'pods' ? 0 : 60_000 }
				}),
				world,
				5,
				(_, s) => {
					hidden ||= s.royal!.act?.kind === what && s.royal!.act.ms > 300;
					return hidden ? gone : HERE;
				},
				() => ({ shots: [hidden ? gone : HERE] })
			);
			const at_it = steps.filter(
				({ scout: s }) => s.royal!.act?.kind === what && !s.alert.sees && s.royal!.act.ms > 400
			);
			expect(at_it.length).toBeGreaterThan(20);
			for (const { scout: s } of at_it) {
				const off = Math.atan2(-s.position.x, -s.position.z) - s.heading;
				expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeLessThan(0.3);
			}
		}
	);

	it('looks about where it lost them, in other places too, then gives up', () => {
		const start: Scout = { ...over(-30), alert: { ...over().alert, state: 'heard', at: HERE } };
		const { steps, s } = watch(start, world, 90, () => null);
		const looked = Math.max(...steps.map((x) => x.scout.royal!.looked.length));
		expect(looked).toBeGreaterThan(2);
		expect(s.alert.state).toBe('unaware');
	});

	it('is fooled by a cracked cell once: it goes to look, and leaves the next alone', () => {
		const cell = (x: number) => [
			{ at: at(x, 0), reach: FEEL.engine, runs: true as const, loose: true as const }
		];
		const { s, steps } = watch(
			over(-90),
			world,
			15,
			() => null,
			() => ({ pulses: cell(0) })
		);
		expect(Math.min(...steps.map((x) => apart(x.scout.position, HERE)))).toBeLessThan(35);
		expect(s.royal!.wise).toBe(true);
		const again = watch(
			s,
			world,
			6,
			() => null,
			() => ({ pulses: cell(100) })
		);
		expect(again.steps.some((x) => x.scout.alert.state !== 'unaware')).toBe(false);
	});
});

describe('who gives the orders (#3432)', () => {
	const chief: Caller = { id: 90, rank: RANK.soldier, position: at(-60, 0) };
	const boss: Caller = { id: 7, rank: RANK.royalCommand, position: at(-60, 0, 5) };
	const order = (by: Caller, place: Vec3): Order => ({
		by: by.id,
		rank: by.rank,
		at: place,
		leave: []
	});
	const crowd = () =>
		[-45, -41, -37, -33].map((x, k) => scoutAt(world, { x, z: k % 2 ? 4 : -4 }, EAST, k + 1));

	it('calls, then points for as long as it sees them, and stops the moment it does not', () => {
		const { steps } = watch(over(), world, 14, (ms) => (ms < 9000 ? HERE : null));
		const calls = first(steps, (s) => !!s.calls);
		const said = steps.filter((s) => s.order);
		expect(calls).not.toBeNull();
		expect(said[0]!.ms - calls!).toBeGreaterThanOrEqual(ROYAL.point.raiseMs - STEP_MS);
		expect(said.length).toBeGreaterThan(8);
		expect(said.at(-1)!.ms).toBeLessThan(9100);
		expect(said.every((s) => s.order!.rank === RANK.royalCommand && s.order!.by === 7)).toBe(true);
		expect(steps.at(-1)!.scout.royal!.point).toBeNull();
	});

	it('keeps them on somebody who moves, each round its own side only the once', () => {
		const place = at(60, 0);
		let all: readonly Scout[] = give(call(crowd(), boss), boss, order(boss, at(20, 0)));
		const near = all.map(() => Infinity);
		for (let t = 0; t < 60 * 32; t++) {
			if (t % 30 === 0) all = keepOn(all, boss, order(boss, place));
			all = all.map((s) => stepScout(toldOn(s, STEP_MS), null, world, STEP_MS).scout);
			all.forEach((s, k) => (near[k] = Math.min(near[k]!, apart(s.position, place))));
		}
		for (const s of all) expect(s.told?.at).toEqual(place);
		expect(Math.max(...near)).toBeLessThan(8);
	});

	it('does not keep them from making out somebody in front of them, by saying it over again', () => {
		const quarry = { position: at(-20, 0), afoot: true };
		/** How long one that is told so every `every` steps takes to be sure of them (ms). */
		const takes = (every: number) => {
			let all: readonly Scout[] = [scoutAt(world, { x: -45, z: 0 }, EAST, 1)];
			for (let t = 0; t < 180; t++) {
				if (t % every === 0) all = keepOn(all, boss, order(boss, quarry.position));
				all = all.map((s) => stepScout(toldOn(s, STEP_MS), quarry, world, STEP_MS).scout);
				if (all[0]!.alert.state === 'spotted') return t * STEP_MS;
			}
			return Infinity;
		};
		expect(takes(1000)).toBeLessThan(800);
		// Said again just before it was sure, and over and over.
		expect(takes(20)).toBe(takes(1000));
	});

	it('has one who comes later go too', () => {
		const place = at(60, 0);
		const some = give(crowd().slice(0, 2), boss, order(boss, place));
		const all = keepOn([...some, ...crowd().slice(2)], boss, order(boss, place));
		expect(all.map((s) => s.told?.by)).toEqual([7, 7, 7, 7]);
		expect(all.map((s) => s.id)).toEqual([1, 2, 3, 4]);
	});

	it('takes none from a Soldier; a Soldier takes its, and Scouts mind it over a Soldier', () => {
		const soldier = soldierAt(world, { x: -50, z: 0 }, EAST, 30);
		const all = [...crowd(), soldier, over()];
		const place = at(60, 0);
		const mine = give(all, boss, order(boss, place));
		const theirs = keepOn(
			give(call(mine, chief), chief, order(chief, at(-90, 40))),
			boss,
			order(boss, at(66, 0))
		);
		const [, , , , sol, one] = theirs;
		expect(one!.told).toBeUndefined();
		for (const s of theirs.slice(0, 5)) expect(s.told).toMatchObject({ by: 7, at: at(66, 0) });
		let s = sol!;
		for (let t = 0; t < 60 * 12; t++)
			s = stepSoldier(toldOn(s, STEP_MS), null, world, STEP_MS).scout;
		expect(s.position.x).toBeGreaterThan(-50 + 10 * SOLDIER.walk);
		// Its own mind steps it as if a Soldier had said nothing.
		const told = give([over()], chief, order(chief, at(-90, 40)));
		expect(told[0]!.told).toBeUndefined();
	});

	it('gives a crowd spaced-apart posts round a house so none double up (#3619)', () => {
		const house = world.layout.buildings.findIndex((b) => !b.prefab);
		const b = world.layout.buildings[house]!;
		const { lot } = b;
		const roofY = Math.max(...b.parts.map((p) => p.y1));
		// On the house's roof: in clear view from above, and inside `b.lot` so the Battloid posts its crowd round it.
		const onHouse = at((lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2, roofY);
		const scouts = Array.from({ length: 8 }, (_, k) =>
			scoutAt(
				world,
				{ x: lot.x0 - 10 - (k % 4) * 5, z: lot.z0 + Math.floor(k / 4) * 5 },
				EAST,
				k + 1
			)
		);
		const base = royalAt(world, { x: lot.x0 - 25, z: onHouse.z }, EAST, 7, roofY + 12);
		const bossOver: Scout = {
			...base,
			royal: { ...base.royal!, rest: { point: 0, gun: 60_000, pods: 60_000 } }
		};
		const { steps } = watch(
			bossOver,
			world,
			4,
			() => onHouse,
			() => ({ others: scouts })
		);
		const posted = steps.find((s) => s.order?.posts?.length)?.order?.posts ?? [];
		expect(posted.length).toBeGreaterThanOrEqual(scouts.length);
		for (let i = 0; i < posted.length; i++)
			for (let j = i + 1; j < posted.length; j++)
				expect(apart(posted[i]!, posted[j]!)).toBeGreaterThanOrEqual(SCOUT.apart.least);
	});
});

describe('how it fights (#3432)', () => {
	const roused = { roused: { ms: 5000, quietMs: 0 } } as const;
	const fight = (seconds: number, more: Partial<RoyalMind> = {}, where = stays) =>
		watch(over(-30, { ...roused, ...more }), world, seconds, where, () => ({ shots: [HERE] }));

	it('opens its pods for most of a second before a missile leaves, then lets a whole swarm go and loads', () => {
		const { steps } = fight(12, { rest: { point: 0, gun: 60_000, pods: 0 } });
		const opened = first(steps, (s) => s.scout.royal!.act?.kind === 'pods');
		const gone = steps.filter((s) => s.launches);
		expect(gone.length).toBe(SWARM.count);
		expect(gone[0]!.ms - opened!).toBeGreaterThanOrEqual(ROYAL.missiles.openMs - 2 * STEP_MS);
		// Heard as they open, since it may be behind them.
		expect(steps.find((s) => s.warns)!.ms).toBe(opened);
		expect(new Set(gone.map((s) => s.launches!.nth)).size).toBe(SWARM.count);
	});

	it('grows a ball for a second before its big gun fires one disc, at where it saw them just before', () => {
		const run = (ms: number) => at(0, (ms / 1000) * 5 - 20);
		const { steps } = watch(
			over(-30, { ...roused, rest: { point: 0, gun: 0, pods: 60_000 } }),
			world,
			8,
			run,
			() => ({ shots: [HERE] })
		);
		const lit = first(steps, (s) => s.scout.royal!.act?.kind === 'gun');
		const shot = steps.find((s) => s.fires);
		expect(shot).toBeDefined();
		expect(shot!.ms - lit!).toBeGreaterThanOrEqual(1000);
		expect(shot!.fires!.barrels).toHaveLength(1);
		const late = apart(shot!.fires!.at, shot!.quarry!);
		expect(late).toBeGreaterThan(0.8);
		expect(late).toBeLessThan(2);
	});

	it('puts its shields up at missiles from in front, after a moment, and fires nothing from behind them', () => {
		const from = 3000;
		const { steps } = watch(
			over(-30, { ...roused, rest: { point: 0, gun: 60_000, pods: 60_000 } }),
			world,
			7,
			stays,
			(ms) => ({
				shots: [HERE],
				...(ms > from && ms < from + 1200 ? { inbound: [at(-8, 0, 3)] } : {})
			})
		);
		const up = steps.filter((s) => s.scout.royal!.act?.kind === 'guard');
		expect(up.length).toBeGreaterThan(30);
		expect(up[0]!.ms).toBeGreaterThanOrEqual(from);
		expect(up.at(-1)!.ms).toBeLessThan(from + 1200 + 1000);
		expect(up.some((s) => s.fires || s.launches)).toBe(false);
	});

	it('stops a blow from in front on them, and none from behind, or with its pods open', () => {
		const mind = (act: RoyalMind['act']) => ({ ...over(), royal: { ...over().royal!, act } });
		const [ahead, behind] = [{ shooter: at(0, 0) }, { shooter: at(-90, 0) }];
		const guarding = mind({ kind: 'guard', ms: 900, idleMs: 0 });
		expect(takes(guarding, ahead)).toBe(0);
		expect(takes(guarding, behind)).toBeGreaterThan(1);
		expect(takes(mind(null), ahead)).toBe(1);
		expect(takes(mind({ kind: 'pods', ms: 1200, gone: 2 }), ahead)).toBeGreaterThan(1.5);
		// Its arms are not up yet.
		expect(takes(mind({ kind: 'guard', ms: 50, idleMs: 0 }), ahead)).toBe(1);
	});

	it('is soft on the plate over its chest, and as it lands', () => {
		const s = over();
		const { x, y } = s.position;
		const plate = { at: at(x + 1.7, 0, y + 6), shooter: at(0, 0) };
		expect(takes(s, plate)).toBe(ROYAL.soft.plate);
		expect(takes(s, { ...plate, at: at(x + 1.7, 0, y + 2) })).toBe(1);
		const lands = { ...s, royal: { ...s.royal!, phase: 'lands' as const } };
		expect(takes(lands, { shooter: at(0, 0) })).toBe(ROYAL.soft.lands);
	});

	it('hurt badly, breaks off out of reach, comes back, and does it once for each', () => {
		const start = over(-30, roused);
		const hurt = { ...start, health: { max: ROYAL.health, left: ROYAL.health * 0.55 } };
		const { steps, s } = watch(hurt, world, 25, stays, () => ({ shots: [HERE] }));
		const off = steps.map((x) => apart(x.scout.position, HERE));
		expect(Math.max(...off.slice(0, 60 * 8))).toBeGreaterThan(50);
		expect(steps.slice(0, 60 * 4).some((x) => x.fires || x.launches)).toBe(false);
		expect(Math.min(...off.slice(60 * 10))).toBeLessThan(45);
		expect(s.royal!.broke).toBe(1);
	});

	it('goes round them to get there, never over their head', () => {
		const { steps } = watch(over(-45, roused), world, 20, stays, () => ({ shots: [HERE] }));
		const off = steps.map((x) => apart(x.scout.position, HERE));
		expect(steps.some((x) => x.scout.position.x > 5 || x.scout.position.z < -10)).toBe(true);
		expect(Math.min(...off)).toBeGreaterThan(8);
	});

	it('in a fight would be behind them, and out of one before them', () => {
		// On the open stretch of main street so the Royal has room both before (+z) and behind (-z) them.
		const spot = at(240, 0);
		const atSpot = () => spot;
		const ends = (more: Partial<RoyalMind>, shots: Vec3[]) => {
			const s = royalAt(world, { x: spot.x - 30, z: 0 }, EAST, 7, 5);
			const start: Scout = { ...s, royal: { ...s.royal!, ...more } };
			const { steps } = watch(start, world, 25, atSpot, () => ({ shots }));
			return steps.slice(60 * 8).filter((x) => x.scout.position.z < spot.z).length;
		};
		// `watch` has them face +z: behind them is -z.
		const [fights, waits] = [ends(roused, [spot]), ends({}, [])];
		expect(fights).toBeGreaterThan(waits);
	});
});

describe('up and down (#3432)', () => {
	it('lands now and then, near them and never on them, stands a while, and is off again', () => {
		const { steps } = watch(over(), world, 80, stays);
		const down = steps.filter((s) => s.touched);
		expect(down.length).toBeGreaterThan(1);
		for (const { touched } of down) {
			expect(apart(touched!, HERE)).toBeGreaterThan(ROYAL.land.near - 1);
			expect(touched!.y).toBeLessThan(2.5);
		}
		expect(down[0]!.landed!.speed).toBeGreaterThan(6);
		const ground = steps.filter((s) => s.scout.royal!.phase === 'ground').length * STEP_MS;
		expect(ground / down.length).toBeGreaterThan(3000);
		// On its feet it is in the air no more: a house falling, or a fence, has it.
		for (const { scout } of steps)
			expect(scout.flight?.phase === 'air').toBe(
				scout.royal!.phase !== 'ground' && scout.royal!.phase !== 'lifts'
			);
	});

	it('lands from a low hover without hanging over its spot (#3772)', () => {
		for (const hue of ['pink', 'green'] as const) {
			for (const up of [ROYAL.high.fights, ROYAL.high.watches]) {
				const s = royalAt(world, { x: -40, z: 0 }, EAST, 7, up, hue);
				const { steps } = watch(
					{ ...s, royal: { ...s.royal!, upMs: ROYAL.land.everyMs } },
					world,
					20,
					() => null,
					() => ({}),
					(x) => !!x.touched
				);
				const hit = steps.at(-1);
				expect(hit?.touched, `${hue} at ${up}m`).toBeDefined();
				expect(steps.length * STEP_MS, `${hue} at ${up}m`).toBeLessThan(3500);
				expect(hit!.landed!.speed, `${hue} at ${up}m`).toBeGreaterThan(6);
			}
		}
		// Spot 0..3 m off on plan from low fight height: never hangs at 4.5 m, and fights promptly once down.
		for (const dx of [0, 2, 3]) {
			const s = royalAt(world, { x: -40, z: 0 }, EAST, 7, ROYAL.high.fights);
			const { steps } = watch(
				{
					...s,
					royal: {
						...s.royal!,
						phase: 'lands',
						goal: { x: -40 + dx, z: 0, up: 0 },
						roused: { ms: 5000, quietMs: 0 }
					}
				},
				world,
				20,
				() => at(-10, 0),
				() => ({ shots: [at(-10, 0)] }),
				(x) => !!x.fires || !!x.launches
			);
			const landMs = steps.filter((x) => x.scout.royal?.phase === 'lands').length * STEP_MS;
			expect(landMs, `spot ${dx}m away`).toBeLessThan(3500);
			expect(steps.at(-1)!.ms, `first attack, spot ${dx}m away`).toBeLessThan(5000);
		}
	});

	it('is off the ground before a house comes down on it', () => {
		const { lot } = world.layout.buildings[0]!;
		const s = royalAt(world, { x: lot.x0 - 4, z: (lot.z0 + lot.z1) / 2 }, 0, 7, 0);
		const stood: Scout = { ...s, royal: { ...s.royal!, phase: 'ground' } };
		const { s: after } = watch(
			stood,
			world,
			3,
			() => null,
			(ms) => ({
				rumbles: [{ building: 0, plan: lot, ms }]
			})
		);
		expect(after.royal!.phase).toBe('air');
		expect(after.position.y).toBeGreaterThan(2);
	});

	it('killed in the air, falls, is counted down once, and lies on the ground', () => {
		const dead = { ...over(-40), health: { max: ROYAL.health, left: 0 } };
		const high = { ...dead, position: { ...dead.position, y: 18 } };
		const { steps, s } = watch(high, world, 5, stays);
		expect(steps.filter((x) => x.down)).toHaveLength(1);
		expect(steps.filter((x) => x.landed)).toHaveLength(1);
		expect(s.fell).toBe(true);
		expect(s.position.y).toBeLessThan(1);
	});

	it('dead on a house roof, drops onto the rubble when that house falls (#3548)', () => {
		const house = world.layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 >= 4);
		const { lot } = world.layout.buildings[house]!;
		const mid = { x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 };
		const overHouse = royalAt(world, mid, 0, 7, 18);
		const dead = { ...overHouse, health: { max: ROYAL.health, left: 0 } };
		const onRoof = watch(dead, world, 3, () => null).s;
		expect(onRoof.fell).toBe(true);
		expect(onRoof.flight).toBeUndefined();
		expect(onRoof.position.y).toBeGreaterThan(4);
		const after = watch(
			onRoof,
			world,
			2,
			() => null,
			() => ({ fallen: (id) => id === house })
		);
		expect(after.s.position.y).toBeLessThan(onRoof.position.y - 1.5);
		expect(after.s.before.position.y).toBeCloseTo(after.s.position.y, 5);
		expect(after.steps.filter((x) => x.down)).toHaveLength(0);
	});

	it('is a body 8.75 m tall to hit, over its feet', () => {
		const [body, ...rest] = scoutShapes(over());
		expect(rest).toEqual([]);
		expect(body!.half.y * 2).toBeCloseTo(8.75);
		expect(body!.center.y).toBeCloseTo(over().position.y + 8.75 / 2, 0);
	});

	it('hums as it goes, for somebody to hear before they see it', () => {
		const { steps } = watch(over(), world, 5, () => null);
		expect(steps.filter((s) => s.hums).length).toBeGreaterThan(8);
	});
});

it('hangs where it can see whoever it watches', () => {
	const { steps } = watch(over(-60), world, 20, stays);
	const late = steps.slice(60 * 6);
	const clear = late.filter(({ scout: { position: p } }) =>
		clearLine(world.sight, { ...p, y: p.y + ROYAL.eye }, at(0, 0, 1.4))
	);
	expect(clear.length / late.length).toBeGreaterThan(0.9);
	expect(late.at(-1)!.scout.royal!.v).not.toEqual(steps[0]!.scout.royal!.v);
});
