// The Invid Enforcer (#3426): walks the streets, counts to three, and fires at where it had you.
import { describe, expect, it } from 'vitest';
import { footprintOf } from '../city/ruin';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { finds, enforcerShapes, enforcerTakes, HURT, outOf } from './enforcerBody';
import { BEAM, beamLine, inBeam, spared, type BeamLine } from './enforcerBeam';
import { ENFORCER, enforcerAt, LIGHTS_MS, lightsOf, FRESH, muzzleOf } from './enforcer';
import { enforcerGround, roadsOf } from './enforcerWay';
import { housed, watch, wrongs } from './enforcer.checks';
import { give, RANK } from './invidOrders';
import type { Scout } from './scout';
import { apart, at, townOf } from './scout.checks';
import { RINGS } from './land';
import { TOWN } from './town';

const { world } = townOf(5);
const { layout } = world;
const WEST = -Math.PI / 2;
/** In the main street, looking down it to the west. */
const stood = (x = 60, heading = WEST): Scout => enforcerAt(world, { x, z: 0 }, heading, 7);
/** `s`, never rested enough to fly (#4163). */
const grounded = (s: Scout): Scout => ({ ...s, flyMs: 1e9 });
const heard = (s: Scout, p: Vec3): Scout => ({
	...s,
	alert: { ...s.alert, state: 'heard', at: p }
});
const never = () => null;
const facing = (s: Scout, p: { x: number; z: number }) =>
	Math.abs(Math.sin((Math.atan2(p.x - s.position.x, p.z - s.position.z) - s.heading) / 2) * 2);
/** A plain one-storey house, and the spots before and behind it on a line across it. */
const HOUSE = layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === 4);
const plan = footprintOf(layout.buildings[HOUSE]!);
const mid = { x: (plan.x0 + plan.x1) / 2, z: (plan.z0 + plan.z1) / 2 };

describe('how it gets about (#3426)', () => {
	it('walks the roads for minutes, down the middle, slowly, and into no house', () => {
		const { s, steps } = watch(grounded(stood()), world, 240, never);
		expect(s.walked).toBeGreaterThan(300);
		expect(wrongs(world, steps)).toEqual([]);
		for (const { scout } of steps) expect(scout.speed).toBeLessThanOrEqual(ENFORCER.walk + 1e-6);
		// The middle of one of them, but where something stands in it.
		const off = steps.map(({ scout: { position: p } }) =>
			Math.min(
				...layout.streets.map((r) => {
					const [along, across] = r.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
					return Math.hypot(Math.max(r.from - along, 0, along - r.to), across - r.at);
				})
			)
		);
		expect(off.filter((d) => d < 1).length / off.length).toBeGreaterThan(0.85);
	});

	it('treads one heavy foot after another, turning on the spot too, no faster than one a second or so', () => {
		const { steps } = watch(stood(), world, 60, never);
		const feet = steps.filter((x) => x.step).map((x) => x.ms);
		expect(feet.length).toBeGreaterThan(25);
		const gaps = feet.slice(1).map((ms, k) => ms - feet[k]!);
		expect(Math.min(...gaps)).toBeGreaterThan(450);
	});

	it('goes in off the sand by the end of a street, and hurries only out there', () => {
		const { s, steps } = watch(
			grounded(enforcerAt(world, { x: RINGS.spine + RINGS.sand[1] + 50, z: 60 }, WEST)),
			world,
			220,
			never
		);
		expect(Math.abs(s.position.x)).toBeLessThan(TOWN.mainReach + 5);
		expect(Math.max(...steps.map((x) => x.scout.speed))).toBeGreaterThan(ENFORCER.walk + 0.5);
		expect(wrongs(world, steps)).toEqual([]);
	});

	it('has a way by the roads between any two of their spots', () => {
		const { spots, route } = roadsOf(layout);
		expect(spots.length).toBeGreaterThan(60);
		const ground = enforcerGround(layout, world.world);
		for (let k = 0; k < spots.length; k += 9) {
			const way = [spots[k]!, ...route(spots[k]!, spots.at(-1 - k)!)];
			expect(apart(way.at(-1)!, spots.at(-1 - k)!)).toBeLessThan(1e-6);
			for (const [i, b] of way.slice(1).entries()) {
				const a = way[i]!;
				// Along one road at a time.
				expect(Math.min(Math.abs(a.x - b.x), Math.abs(a.z - b.z))).toBeLessThan(1e-6);
			}
		}
		expect(ground.standing.length).toBeGreaterThan(20);
		expect(apart(ground.free(mid), mid)).toBeGreaterThan(5);
	});
});

describe('the wind-up (#3426)', () => {
	it('lights three rounds in turn, and only then fires', () => {
		const { steps } = watch(stood(), world, 12, () => at(20, 0));
		const lit = steps.filter((x) => x.lit);
		expect(lit.slice(0, 3).map((x) => x.lit)).toEqual([1, 2, 3]);
		const [one, two, three] = lit.map((x) => x.ms);
		const fires = steps.find((x) => x.begins)!.ms;
		expect(two! - one!).toBeCloseTo(ENFORCER.beam.lightMs, -2);
		expect(three! - two!).toBeCloseTo(ENFORCER.beam.lightMs, -2);
		expect(fires - one!).toBeGreaterThan(1900);
		const on = steps.filter((x) => x.sweeps && x.ms < fires + 4000);
		expect(on.length * STEP_MS).toBeCloseTo(ENFORCER.beam.beamMs, -2);
	});

	it('shows how far each has come on', () => {
		const at = (ms: number) => lightsOf({ ...FRESH, phase: 'lights', ms });
		expect(at(LIGHTS_MS / 2)[0]).toBe(1);
		expect(at(LIGHTS_MS / 2)[2]).toBe(0);
		expect(at(LIGHTS_MS)).toEqual([1, 1, 1]);
		expect(lightsOf(FRESH)).toEqual([0, 0, 0]);
	});

	it('faces them, and from the second light till it has cooled never turns, wherever they run', () => {
		const start = { x: 15, z: 0 };
		let first: number | null = null;
		const { steps } = watch(stood(), world, 14, (ms, s) => {
			const { phase } = s.enforcer!;
			first ??= phase === 'lights' ? ms : null;
			// Round behind it, as fast as a sprint.
			const a = first === null ? 0 : ((ms - first) / 1000) * (8.5 / 45);
			return at(60 - Math.cos(a) * (60 - start.x), Math.sin(a) * (60 - start.x));
		});
		const held = steps.filter(({ scout: { enforcer: e } }) => {
			const late = e!.phase === 'lights' && e!.ms > ENFORCER.beam.lightMs + STEP_MS;
			return late || e!.phase === 'beam' || (e!.phase === 'cool' && e!.ms > 0);
		});
		expect(held.length * STEP_MS).toBeGreaterThan(4000);
		const [{ scout }] = held as [(typeof held)[number]];
		for (const h of held.slice(0, 280)) expect(h.scout.heading).toBe(scout.heading);
		for (const h of held) expect(h.scout.speed).toBe(0);
		// ...and the line it fires along is the way it faces.
		const { sweeps } = steps.find((x) => x.begins)!;
		const way = Math.atan2(sweeps!.to.x - sweeps!.from.x, sweeps!.to.z - sweeps!.from.z);
		expect(Math.sin(way - scout.heading)).toBeCloseTo(0, 6);
	});

	it.each([
		['a jog across', 5.2, 0],
		['a jog the other way', 5.2, Math.PI],
		['a sprint, half away', 8.5, 0.7],
		['a sprint, half toward it', 8.5, -0.7]
	])('is got clear of by %s, begun at the first light', (_, speed, lean) => {
		for (const x of [40, 20, -5]) {
			let p = at(x, 0);
			let fired = 0;
			let hit = 0;
			let runs = false;
			const { steps } = watch(stood(), world, 9, (_ms, s) => {
				runs ||= s.enforcer!.phase === 'lights';
				if (runs) {
					// Out of the road is across, z; away from it is west.
					const by = (speed * STEP_MS) / 1000;
					p = at(p.x - Math.sin(lean) * by, p.z + Math.cos(lean) * by);
				}
				return p;
			});
			let q = at(x, 0);
			let off = false;
			for (const { sweeps, scout } of steps) {
				off ||= scout.enforcer!.phase !== 'walk';
				const by = off ? (speed * STEP_MS) / 1000 : 0;
				q = at(q.x - Math.sin(lean) * by, q.z + Math.cos(lean) * by);
				if (!sweeps) continue;
				fired++;
				if (inBeam(sweeps, q, 0.35, 1.8)) hit++;
			}
			expect(fired, `from ${x}`).toBeGreaterThan(60);
			expect(hit, `from ${x}`).toBe(0);
		}
	});

	it('...and catches somebody who stands there', () => {
		const { steps } = watch(stood(), world, 9, () => at(20, 0));
		expect(steps.some((x) => x.sweeps && inBeam(x.sweeps, at(20, 0), 0.35, 1.8))).toBe(true);
	});
});

describe('what it knows (#3426)', () => {
	it('fires at where it last saw them, never at where they went', () => {
		const seen = at(20, 0);
		const gone = at(10, 45);
		let lost = false;
		const { steps, s } = watch(stood(), world, 40, (_, one) => {
			lost ||= one.alert.state === 'spotted';
			// Out of its sight, wherever that is: it is told of nobody.
			return lost ? null : seen;
		});
		const beams = steps.filter((x) => x.begins);
		expect(beams).toHaveLength(ENFORCER.tries);
		for (const { sweeps } of beams) {
			expect(inBeam(sweeps!, seen, 0.35, 1.8)).toBe(true);
			expect(inBeam(sweeps!, gone, 4, 1.8)).toBe(false);
		}
		// Nothing more of them there: it goes back to its rounds.
		expect(s.alert.state).toBe('unaware');
	});

	it('does the same whether the one it cannot see is here or there', () => {
		// Behind it, in the street: no eye there, and nothing to feel.
		const run = (p: Vec3) => {
			let lost = false;
			return watch(stood(), world, 14, (_, one) => {
				lost ||= one.alert.state === 'spotted';
				return lost ? p : at(20, 0);
			}).steps;
		};
		const [a, b] = [run(at(100, 0)), run(at(130, 3))];
		expect(a.some((x) => x.begins)).toBe(true);
		expect(a.map((x) => x.scout.position)).toEqual(b.map((x) => x.scout.position));
		expect(a.map((x) => x.scout.heading)).toEqual(b.map((x) => x.scout.heading));
		expect(a.find((x) => x.begins)!.sweeps).toEqual(b.find((x) => x.begins)!.sweeps);
	});

	it('feels an engine from across the town, goes to where it can reach it and fires at that', () => {
		const engine = at(-120, 0);
		const pulse = { at: engine, reach: 260, runs: true as const };
		const { steps } = watch(
			stood(100),
			world,
			100,
			never,
			() => ({ pulses: [pulse] }),
			(x) => !!x.begins
		);
		const { sweeps, scout } = steps.at(-1)!;
		expect(scout.alert.at).toEqual(engine);
		expect(sweeps && inBeam(sweeps, engine, 0.6, 1.8)).toBe(true);
		expect(apart(scout.position, engine)).toBeLessThanOrEqual(ENFORCER.beam.far + 1);
		expect(wrongs(world, steps)).toEqual([]);
		// One of its own plants torn, or an engine out of reach, is nothing to it.
		for (const p of [
			{ at: engine, reach: 260, rooted: true as const },
			{ at: engine, reach: 100, runs: true as const }
		]) {
			const { s } = watch(stood(100), world, 2, never, () => ({ pulses: [p] }));
			expect(s.alert.state).toBe('unaware');
		}
	});

	it('goes by where a Soldier points, and fires there', () => {
		const spot = at(0, 0);
		const by = { id: 1, rank: RANK.soldier, position: at(80, 0) };
		const order = { by: 1, rank: RANK.soldier, at: spot, leave: [] };
		const [sent] = give([stood()], by, order);
		const { steps } = watch(sent!, world, 15, never);
		const beam = steps.find((x) => x.begins);
		expect(beam?.sweeps && inBeam(beam.sweeps, spot, 0.35, 1.8)).toBe(true);
	});

	it('told to leave a decoy alone, still feels an engine running beside it', () => {
		const spot = at(0, 0);
		const by = { id: 1, rank: RANK.soldier, position: at(80, 0) };
		const order = { by: 1, rank: RANK.soldier, at: at(-20, 0), leave: [spot] };
		const [sent] = give([stood()], by, order);
		const feels = (pulse: object) =>
			watch(sent!, world, 0.1, never, () => ({ pulses: [{ at: at(3, 0), reach: 260, ...pulse }] }))
				.s.alert.at;
		expect(feels({ loose: true })).toEqual(order.at);
		expect(feels({ runs: true })).toEqual(at(3, 0));
	});

	it('fires through the house they were seen to go behind', () => {
		// The house between its spot on a road and where it has them.
		const road = layout.streets.find((r) => r.axis === 'x' && mid.x > r.from && mid.x < r.to)!;
		const side = Math.sign(mid.z - road.at);
		const behind = at(mid.x, side > 0 ? plan.z1 + 4 : plan.z0 - 4);
		const one = heard(enforcerAt(world, { x: mid.x, z: road.at }, side > 0 ? 0 : Math.PI), behind);
		const { steps } = watch(one, world, 60, never, undefined, (x) => !!x.begins);
		const { sweeps } = steps.at(-1)!;
		expect(sweeps?.through.map((t) => t.building)).toContain(HOUSE);
		expect(inBeam(sweeps!, behind, 0.35, 1.8)).toBe(true);
	});
});

describe('up close (#3426)', () => {
	it('pulses its chin guns at somebody it sees close in front of it, and not its beam', () => {
		const { steps } = watch(stood(), world, 6, () => at(51, 0));
		const fires = steps.flatMap((x) => (x.fires ? [x.fires] : []));
		expect(fires.length).toBeGreaterThanOrEqual(4);
		expect(new Set(fires.map((f) => f.shot)).size).toBe(fires.length);
		expect(fires[0]!.barrels).toHaveLength(2);
		expect(fires[0]!.barrels[0]!.y).toBeGreaterThan(6);
		expect(steps.some((x) => x.lit)).toBe(false);
	});

	it('is outrun round its back: a sprint round it is quicker than it turns', () => {
		let a = 0;
		const { steps } = watch(stood(), world, 12, () => {
			a += ((8.5 / 11) * STEP_MS) / 1000;
			return at(60 - Math.cos(a) * 11, Math.sin(a) * 11);
		});
		const quarry = (k: number) => {
			const b = ((8.5 / 11) * STEP_MS * (k + 1)) / 1000;
			return { x: 60 - Math.cos(b) * 11, z: Math.sin(b) * 11 };
		};
		expect(steps.some(({ scout }) => scout.heading !== WEST)).toBe(true);
		const behind = steps.filter(({ scout }, k) => facing(scout, quarry(k)) > 1.6);
		expect(behind.length * STEP_MS).toBeGreaterThan(2000);
	});

	it('goes down for good, its beam with it', () => {
		const { s } = watch(
			stood(),
			world,
			12,
			() => at(20, 0),
			undefined,
			(x) => !!x.begins
		);
		expect(s.enforcer!.phase).toBe('beam');
		const dead = { ...s, health: { ...s.health, left: 0 } };
		const { steps } = watch(dead, world, 1, () => at(20, 0));
		expect(steps.filter((x) => x.down)).toHaveLength(1);
		expect(steps.some((x) => x.sweeps)).toBe(false);
	});
});

describe('its beam (#3426)', () => {
	const open: BeamLine = beamLine(world, at(60, 7.5, 7.5), at(20, 0, 1.1));
	it('goes on past what it is aimed at, down to the ground', () => {
		const line = beamLine(world, { x: 60, y: 7.5, z: 0 }, { x: 20, y: 1.1, z: 0 });
		expect(line.to.x).toBeLessThan(18);
		expect(line.to.y).toBeLessThan(0.6);
		expect(line.through).toEqual([]);
		expect(inBeam(line, at(20, 0), 0.35, 1.8)).toBe(true);
		expect(inBeam(line, at(20, 2), 0.35, 1.8)).toBe(false);
		expect(open.from.y).toBe(7.5);
	});

	it('goes through two houses, and no more', () => {
		// Along a row of them, low.
		const row = Array.from({ length: 40 }, (_, k) => k * 0.16).map((a) => {
			const from = { x: mid.x - Math.sin(a) * 40, y: 2, z: mid.z - Math.cos(a) * 40 };
			return beamLine(world, from, {
				x: mid.x + Math.sin(a) * 60,
				y: 1.6,
				z: mid.z + Math.cos(a) * 60
			});
		});
		const most = Math.max(...row.map((l) => l.through.length));
		expect(most).toBe(BEAM.houses);
		for (const l of row)
			for (const { building, in: a, out: b } of l.through) {
				const r = footprintOf(layout.buildings[building]!);
				for (const p of [a, b]) {
					expect(p.x).toBeGreaterThan(r.x0 - 0.6);
					expect(p.x).toBeLessThan(r.x1 + 0.6);
				}
			}
		// One that has come down is nothing to it.
		const hits = row.find((l) => l.through.some((t) => t.building === HOUSE))!;
		const [k] = [row.indexOf(hits)];
		const a = k * 0.16;
		const again = beamLine(
			world,
			hits.from,
			{ x: mid.x + Math.sin(a) * 60, y: 1.6, z: mid.z + Math.cos(a) * 60 },
			(id) => id === HOUSE
		);
		expect(again.through.map((t) => t.building)).not.toContain(HOUSE);
	});

	it('brings no more than two down at once, whoever felled the others', () => {
		const hurt = (hp: number, more = {}) => ({ hp, level: 4, hits: [], ...more });
		const doomed = { 1: hurt(0), 2: hurt(0, { rumbleAt: 3 }) };
		expect(spared([4, 5], { hurt: doomed, pending: [] })).toEqual([4, 5]);
		expect(spared([4, 5], { hurt: { 1: hurt(0) }, pending: [] })).toEqual([5]);
		// One it is already bringing down is not another.
		expect(spared([1, 5], { hurt: { 1: hurt(0) }, pending: [] })).toEqual([]);
		expect(spared([1, 5], { hurt: doomed, pending: [] })).toEqual([5]);
		// Down and settled, or badly hurt and standing, it counts for nothing.
		const past = { 1: hurt(0, { rumbleAt: 1, fallAt: 5, settled: true }), 2: hurt(6) };
		expect(spared([4, 5], { hurt: past, pending: [] })).toEqual([]);
	});
});

describe('what hurts it (#3426)', () => {
	const s = { position: at(0, 0), heading: 0 };
	const back = outOf(s, { x: 0.4, y: 7.3, z: -3.4 });
	const eye = outOf(s, { x: 0, y: 7.5, z: 2.3 });
	it('a shot between its engines or in its eye is worth far more than one on its shell', () => {
		const shot = 0.1;
		const on = (p: Vec3) => enforcerTakes(s, { damage: shot, at: p, shooter: at(0, -12) });
		expect(on(back)).toBe(HURT.weak.least);
		expect(on(eye)).toBe(HURT.weak.least);
		const shell = [
			outOf(s, { x: 3, y: 7.3, z: -3.4 }),
			outOf(s, { x: 0, y: 7.3, z: 0 }),
			outOf(s, { x: 1.7, y: 2, z: -2.2 })
		];
		for (const p of shell) expect(on(p)).toBeCloseTo(shot * HURT.shell);
	});

	it('missiles in its back are worth four times what they are in its face; a mine takes what it takes', () => {
		const missile = (shooter: Vec3) => enforcerTakes(s, { damage: 6, shooter });
		expect(missile(at(2, -20))).toBe(12);
		expect(missile(at(2, 20))).toBe(3);
		expect(finds(s, { damage: 6, shooter: at(20, 0) })).toBe(false);
		expect(enforcerTakes(s, { damage: 12 })).toBe(12);
		// One mine does not do it.
		expect(ENFORCER.health).toBeGreaterThan(24);
	});

	it('takes as long as a charge or five of the hand blaster in the back', () => {
		const shots =
			ENFORCER.health / enforcerTakes(s, { damage: 0.1, at: back, shooter: at(0, -12) });
		expect(shots).toBeGreaterThan(20);
		expect(shots).toBeLessThan(50);
	});

	it('is as big as it is drawn, with room to run between its legs', () => {
		const [shell, ...legs] = enforcerShapes(s);
		expect(legs).toHaveLength(4);
		expect(shell!.center.y + shell!.half.y).toBeCloseTo(9.7);
		// Its muzzle is ahead of all of it, and over its feet by most of its height.
		expect(muzzleOf(s).z).toBeGreaterThan(2.8);
		expect(housed(world, at(mid.x, mid.z))).toBe(HOUSE);
		expect(enforcerTakes(s, { damage: 1, at: back })).toBe(1 * HURT.weak.times);
	});
});
