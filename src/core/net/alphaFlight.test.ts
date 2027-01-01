// The Alpha Fighter flown (#4473), as the game does it: through `stepRun`, `stepWorld`
// and a server's rules. Its fighter form only; the other two are #4363's.
import { describe, expect, it } from 'vitest';
import { ALPHA_FLIGHT } from '../earth/alphaFlight';
import {
	besideJet,
	checkTrip,
	end,
	fly,
	flying,
	homeward,
	inAir,
	jetOf,
	ON,
	phaseOf,
	press,
	rolledOut,
	rulesOf,
	toward
} from '../earth/alphaFlight.checks';
import { mendPrice } from '../earth/alphaHangar';
import { CELLS } from '../earth/cells';
import { feltFrom } from '../earth/feel';
import { dataOf } from '../earth/scout.checks';
import { code, hands } from '../players/hands.checks';
import { createWorld, joinWorld, leaveWorld, SOLO, stepWorld } from '../players/world';
import { applyHit, useOffer, type Run } from '../run';
import { buildCityRules } from './cityRules';
import { jsonUnsafe, throughJson } from './json.checks';
import { createLocalServer } from './server';
import { startRun } from './start';
import { viewOf } from './view';

const rules = rulesOf(5);
const flight = rules.alphaHangar!.flight;
const jet = rules.alphaHangar!.at;
const hurt = (run: Run, damage: number) =>
	applyHit(run, { victim: { kind: 'pilot' }, damage, invid: 'scout' }, rules).run;
const alive = (run: Run) => !run.death.mia;
/** Flying, well clear of everything, over the middle of town. */
const aloft = (at = { x: 0, y: 200, z: 0 }, yaw = 0, speed?: number) => {
	const run = flying(rules);
	expect(phaseOf(run), 'it flies').toBe('fly');
	return inAir(run, at, yaw, speed);
};

describe('the Alpha Fighter flown (#4473)', () => {
	it('is the switch’s, and the repaired jet’s', () => {
		const ready = besideJet(rules);
		expect(useOffer(ready, rules)).toBe('in');
		const half = besideJet(rules, { ...ready.alphaHangar!, stage: 2 });
		expect(useOffer(half, rules)).not.toBe('in');
		const off = rulesOf(5, '');
		const run = startRun(off, { from: 'deck', speed: 0, stages: [] });
		expect(end(run, fly(run, off, 200, press()))).not.toHaveProperty('alphaFlight');
	});

	it('goes out, up and home again, fills up and lets its pilot back to the Cyclone', () => {
		expect(checkTrip(5)).toEqual([]);
	}, 30_000);

	it('starts with a full tank, rolls out by itself and waits for the throttle', () => {
		const out = rolledOut(rules);
		expect(phaseOf(out)).toBe('wheels');
		expect(jetOf(out)!.fuel).toBe(ALPHA_FLIGHT.tank);
		const waits = end(out, fly(out, rules, 2000));
		expect(waits.craft.position).toEqual(out.craft.position);
		const up = end(
			out,
			fly(out, rules, 2500, () => ({ stick: { throttle: 0.6 } }))
		);
		expect(up.craft.position.y).toBeGreaterThan(out.craft.position.y + 15);
		// Straight up.
		expect(
			Math.hypot(
				up.craft.position.x - out.craft.position.x,
				up.craft.position.z - out.craft.position.z
			)
		).toBeLessThan(0.5);
	});

	it('does nothing for the button that changes form', () => {
		const run = aloft();
		const on = end(
			run,
			fly(run, rules, 1500, (_, t) => ({
				transform: () => t === 5,
				hold: () => t === 20,
				battloid: () => t === 40
			}))
		);
		expect(on.mode).toMatchObject({ form: 'fighter', progress: 0 });
	});

	it('is the pilot’s again the moment they let go, or push the stick', () => {
		const from = aloft({ x: jet.x + 60, y: 80, z: jet.z }, -Math.PI / 2, 60);
		expect(useOffer(from, rules)).toBe('landAlpha');
		const held = () => ({ exitHeld: () => true });
		const down = end(from, fly(from, rules, 1500, held));
		expect(phaseOf(down)).toBe('land');
		expect(phaseOf(end(down, fly(down, rules, 100)))).not.toBe('land');
		const pushed = fly(down, rules, 100, () => ({ ...held(), stick: { pitch: 1 } }));
		expect(phaseOf(end(down, pushed))).not.toBe('land');
		// Too high, too fast, or too far off, it is not offered.
		for (const [at, speed] of [
			[{ x: jet.x, y: 300, z: jet.z }, 60],
			[{ x: jet.x + 30, y: 60, z: jet.z }, 190],
			[{ x: jet.x + 400, y: 60, z: jet.z }, 60]
		] as const)
			expect(useOffer(inAir(from, at, 0, speed), rules)).not.toBe('landAlpha');
	});

	it('lands on open sand, lets its pilot out and in there, and takes off again', () => {
		// Out on the sand, coming in low and slow.
		const from = aloft({ x: -60, y: 12, z: -690 }, Math.PI / 2, 45);
		const glide = (r: Run) => ({
			stick: toward(r, {
				x: r.craft.position.x + 60,
				y: r.craft.position.y - 8,
				z: r.craft.position.z
			})
		});
		const steps = fly(
			from,
			rules,
			20_000,
			glide,
			(r) => phaseOf(r) === 'wheels' && r.craft.speed < 0.5
		);
		const stood = end(from, steps);
		expect(steps.some((s) => s.landing?.touchdown)).toBe(true);
		expect(phaseOf(stood)).toBe('wheels');
		expect(jetOf(stood)!.harm).toBe(0);
		expect(useOffer(stood, rules)).toBe('out');
		const out = end(stood, fly(stood, rules, 300, press()));
		expect(out.foot).toBeTruthy();
		expect(out.noMachine).toBe(true);
		const later = end(out, fly(out, rules, 3000));
		expect(jetOf(later)).toMatchObject({ position: jetOf(out)!.position });
		expect(jetOf(later)!.by).toBeUndefined();
		// Facing it, where they were set down.
		const p = out.foot!.position;
		const yaw = Math.atan2(out.craft.position.x - p.x, out.craft.position.z - p.z);
		const faces = { ...later, foot: { ...later.foot!, yaw, facing: yaw } };
		expect(useOffer(faces, rules)).toBe('in');
		const back = end(faces, fly(faces, rules, 200, press()));
		expect(phaseOf(back)).toBe('wheels');
		const again = fly(
			back,
			rules,
			20_000,
			() => ({ stick: { throttle: 0.8 } }),
			(r) => phaseOf(r) === 'fly'
		);
		expect(phaseOf(end(back, again))).toBe('fly');
		// With all that room it rolled.
		expect(again.some((s) => s.run.craft.speed > 40 && phaseOf(s.run) === 'wheels')).toBe(true);
	}, 30_000);

	it('lifts straight up where there is no room to roll', () => {
		const out = rolledOut(rules);
		// In the middle of town, in the main street, nose on to the houses beside it.
		const shut = {
			...out,
			craft: {
				...out.craft,
				position: { ...out.craft.position, x: 0, z: 0 },
				orientation: { x: 0, y: 0, z: 0, w: 1 }
			}
		};
		const up = fly(
			shut,
			rules,
			40_000,
			() => ({ stick: { throttle: 1 } }),
			(r) => phaseOf(r) === 'fly'
		);
		expect(phaseOf(end(shut, up))).toBe('fly');
		expect(jetOf(end(shut, up))!.harm).toBe(0);
	});

	it('climbs slower and slower as it gets high, and meets no wall', () => {
		const run = aloft({ x: 0, y: 300, z: 0 }, 0, 150);
		const climbs = (r: Run) => ({
			stick: {
				...toward(r, {
					x: r.craft.position.x * 0.5,
					y: r.craft.position.y + 300,
					z: r.craft.position.z * 0.5
				}),
				throttle: 1,
				boost: true
			}
		});
		const steps = fly(run, rules, 45_000, climbs);
		const ys = steps.map((s) => s.run.craft.position.y);
		const top = Math.max(...ys);
		expect(top).toBeGreaterThan(ALPHA_FLIGHT.climb[0]);
		expect(top).toBeLessThan(ALPHA_FLIGHT.climb[1]);
		// No step of it stops dead: how fast it rises never changes by more than a pull on the stick does.
		const ups = ys.slice(1).map((y, k) => y - ys[k]!);
		const jolts = ups.slice(1).map((u, k) => Math.abs(u - ups[k]!));
		expect(Math.max(...jolts)).toBeLessThan(0.5);
		expect(steps.every((s) => !s.contact)).toBe(true);
	});

	it('warns whoever goes too far, and they are MIA ten seconds later', () => {
		const run = aloft({ x: 0, y: 200, z: ALPHA_FLIGHT.far - 30 }, 0, 120);
		expect(flight.backIn(run)).toBeNull();
		const out = end(run, fly(run, rules, 2000));
		expect(flight.backIn(out)).toBeGreaterThan(8);
		const nearly = end(run, fly(run, rules, 9500));
		expect(alive(nearly)).toBe(true);
		const lost = fly(run, rules, 12_000, undefined, (r) => !alive(r));
		expect(alive(end(run, lost))).toBe(false);
		expect(lost.at(-1)!.death).toMatchObject({ mia: true });
		// Turned back in time, they have all of it again.
		const turned = inAir(out, { x: 0, y: 200, z: 2000 }, Math.PI, 120);
		const back = end(turned, fly(turned, rules, 100));
		expect(flight.backIn(back)).toBeNull();
		expect(alive(end(back, fly(back, rules, 11_000)))).toBe(true);
	});

	it('shot down, leaves its pilot on foot and alive, and stands in its hangar a stage down', () => {
		const run = aloft({ x: 30, y: 200, z: 40 });
		expect(jetOf(hurt(run, 1))!.harm).toBe(1);
		const shot = hurt(run, ALPHA_FLIGHT.hull);
		const steps = fly(shot, rules, 12_000);
		const down = end(shot, steps);
		expect(alive(down)).toBe(true);
		expect(down.foot!.grounded).toBe(true);
		expect(down.noMachine).toBe(true);
		expect(down).not.toHaveProperty('alphaFlight');
		expect(down.alphaHangar).toMatchObject({ stage: 2 });
		expect(down.alphaHangar!.jet).toBeUndefined();
		expect(mendPrice(down.alphaHangar!)).toBe(ALPHA_FLIGHT.downPrice);
		expect([...steps].some((s) => s.alphaFlight?.lost)).toBe(true);
	});

	it('gets home on an empty tank, its guns quiet', () => {
		const full = aloft({ x: 200, y: 150, z: -200 });
		const dry: Run = {
			...full,
			alphaHangar: { ...full.alphaHangar!, jet: { ...jetOf(full)!, fuel: 0 } }
		};
		const fires = fly(dry, rules, 1500, () => ({
			fire: () => true,
			missile: () => true,
			stick: { throttle: 1, boost: true }
		}));
		expect(fires.every((s) => !s.gun?.shots.length && !s.missiles?.launched)).toBe(true);
		expect(end(dry, fires).craft.speed).toBeLessThan(45);
		const home = end(
			dry,
			fly(dry, rules, 120_000, homeward(rules), (r) => !!jetOf(r)?.home)
		);
		expect(jetOf(home)).toMatchObject({ home: true, harm: 0 });
	}, 30_000);

	it('burns its tank in about a wave, the burner sooner', () => {
		const run = aloft();
		const drank = (stick: object) =>
			ALPHA_FLIGHT.tank -
			jetOf(
				end(
					run,
					fly(run, rules, 2000, () => ({ stick }))
				)
			)!.fuel;
		const base = ALPHA_FLIGHT.tank - jetOf(run)!.fuel;
		expect(drank({ throttle: 0.5 }) - base).toBeCloseTo(2, 1);
		expect(drank({ boost: true }) - base).toBeCloseTo(2 * ALPHA_FLIGHT.burner, 1);
	});

	it('is felt by every Invid on the map from the moment it starts', () => {
		const start = besideJet(rules);
		const on = end(start, fly(start, rules, 200, press()));
		const pulses = flight.pulses(on);
		expect(feltFrom({ x: -jet.x * 2, y: 0, z: -jet.z * 2 }, pulses)).toMatchObject({ runs: true });
		expect(flight.pulses(start)).toEqual([]);
		const scouts = startRun(rules, { from: 'deck', speed: 0, stages: [] }).scouts!.filter(
			(s) => !s.hive
		);
		expect(scouts.length).toBeGreaterThan(0);
		const hunted = end(on, fly({ ...on, scouts }, rules, 1500));
		expect(hunted.scouts!.every((s) => s.alert.state !== 'unaware')).toBe(true);
	});

	it('clears a bunch of Scouts with a salvo, and its gun hits what its nose is on', () => {
		const one = startRun(rules, { from: 'deck', speed: 0, stages: [] }).scouts!.find(
			(s) => !s.kind && !s.hive
		)!;
		// Five of them together out on the sand.
		const spot = { x: 0, z: -600 };
		const scouts = [0, 1, 2, 3, 4].map((k) => {
			const position = { x: spot.x + ((k % 3) - 1) * 6, y: 0, z: spot.z + Math.floor(k / 3) * 6 };
			return { ...one, id: 900 + k, position, before: { position, heading: 0 } };
		});
		const dive = { ...aloft({ x: 0, y: 90, z: spot.z + 260 }, Math.PI, 60), scouts };
		const at = (r: Run) => ({ stick: toward(r, { x: spot.x, y: 2, z: spot.z }) });
		const salvo = end(
			dive,
			fly(dive, rules, 2600, (r, t) => ({ ...at(r), missile: () => t === 20 }))
		);
		expect(salvo.scouts!.filter((s) => s.health.left > 0).length).toBeLessThan(2);
		const guns = end(
			dive,
			fly(dive, rules, 2200, (r) => ({ ...at(r), fire: () => true }))
		);
		const left = (r: Run) => r.scouts!.reduce((n, s) => n + s.health.left, 0);
		expect(left(guns)).toBeLessThan(left(dive) - 3);
	});

	it('drinks the Protoculture it comes near', () => {
		const out = rolledOut(rules);
		const { x, z } = out.craft.position;
		const low: Run = {
			...out,
			alphaHangar: { ...out.alphaHangar!, jet: { ...jetOf(out)!, fuel: 20 } },
			hand: {
				...out.hand!,
				dropped: [{ id: 99, item: { kind: 'cell' }, at: { x: x + 5, y: 0, z }, yaw: 0, downAt: 0 }]
			}
		};
		const after = end(low, fly(low, rules, 1500));
		expect(jetOf(after)!.fuel).toBeCloseTo(20 + ALPHA_FLIGHT.cell, 0);
		expect(after.hand!.dropped.some((d) => d.id === 99)).toBe(false);
		expect(after.tank).toEqual(low.tank);
		expect(CELLS.cell).toBeGreaterThan(0);
	});

	it('is one for everybody: who is in it keeps others out, and leaving the world leaves it behind', () => {
		const ada = besideJet(rules);
		let world = joinWorld(createWorld(ada, 'ada'), 'ben', besideJet(rules));
		const go = (ms: number, inputs: Parameters<typeof stepWorld>[1]) => {
			for (let t = 0; t < ms / 16; t++) world = stepWorld(world, inputs, rules).world;
		};
		world = stepWorld(
			world,
			{ ada: hands({ exit: () => true }), ben: hands({ exit: () => true }) },
			rules
		).world;
		expect(world.alphaHangar!.jet).toMatchObject({ by: 'ada' });
		expect(world.players['ben']!.foot).toBeTruthy();
		expect(world.players['ada']!.foot).toBeNull();
		go(8000, { ada: hands(), ben: hands() });
		expect(world.alphaHangar!.jet!.position).not.toEqual(ada.craft.position);
		expect(world.players['ben']!.foot).toBeTruthy();
		const left = leaveWorld(world, 'ada', rules);
		expect(left.alphaHangar!.jet?.by).toBeUndefined();
	});

	it('goes the same on a server, as plain data', () => {
		const built = createLocalServer({ guardian: code, city: buildCityRules });
		built.receive({ kind: 'world', world: dataOf(5, ON) });
		expect(built.rules!.alphaHangar?.at).toEqual(jet);
		const run = end(
			aloft(),
			fly(aloft(), rules, 300, () => ({ missile: () => true, fire: () => true }))
		);
		expect(jsonUnsafe(run.alphaFlight)).toEqual([]);
		expect(jsonUnsafe(run.alphaHangar)).toEqual([]);
		const view = throughJson(viewOf(createWorld(run), SOLO, rules));
		expect(view.alphaFlight).toEqual(run.alphaFlight);
		expect(view.alphaHangar).toEqual(run.alphaHangar);
	});
});
