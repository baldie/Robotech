/**
 * Buildings that come down in the run (#2425; multiplayer spec section 10,
 * phase 4a item 3): what harms a building is read off the step, on the tick,
 * its fall is the run's own plain record, and the rubble, the floors under
 * every pilot and the protoculture on the pile follow from that record alone.
 */
import { describe, expect, it } from 'vitest';
import * as onFoot from '../onfoot';
import { createProtoculture } from '../onfoot/protoculture';
import { createRadar, RADAR } from '../onfoot/radar';
import { rulesOf, SCRIPTS } from '../golden.checks';
import { STEP_MS } from '../loop';
import { occluders, ray, type Use } from '../world/occlusion';
import type { Vec3 } from '../math';
import { jsonUnsafe, throughJson } from '../net/json.checks';
import { startRun } from '../net/start';
import { pickedUp, type Run, type RunRules, type RunStep } from '../run';
import type { FootWorld } from '../onfoot/world';
import type { Building } from './layout';
import { protocultureCounts, pickupGuess } from './protoculture';
import { cityRelief } from './relief';
import {
	footprintOf,
	ownersOf,
	partBoxes,
	RUIN,
	RUIN_STAGES,
	rubbleShape,
	toughness
} from './ruin';
import type { Ruined, RuinSim, RuinStep } from './ruinSim';
import type { CitySim } from './simCity';

const brawl = SCRIPTS.find((s) => s.name === 'city brawl')!;
const rules = rulesOf(brawl);
const sim = rules.ruins as RuinSim;
const { layout } = sim.sim;
const start: Run = startRun(rules, { from: 'chase', speed: 150, stages: [] });

const HIGH = { x: 0, y: 150, z: 0 };
const flying: Run = { ...start, craft: { ...start.craft, position: HIGH } };

const flat = (b: Building) =>
	b.parts.length === 1 && b.parts[0]!.shape === 'box' && !b.parts[0]!.slope;
const holds = protocultureCounts(layout);
/** Plain blocks: one box, no depot, 12 to 40 m tall, holding protoculture. */
const blocks = layout.buildings.flatMap((b, id) => {
	const p = b.parts[0];
	const tall = p ? p.y1 - p.y0 : 0;
	return !b.depot && !b.prefab && flat(b) && tall > 12 && tall < 40 && holds.get(id) ? [id] : [];
});
const id = blocks[0]!;
const other = blocks.find((k) => {
	const a = footprintOf(layout.buildings[id]!);
	const b = footprintOf(layout.buildings[k]!);
	return Math.hypot(a.x0 - b.x0, a.z0 - b.z0) > 250;
})!;
const part = (k: number) => layout.buildings[k]!.parts[0]!;
/** Just inside building `k`'s wall, a third of the way up. */
const wall = (k: number): Vec3 => {
	const p = part(k);
	return { x: p.x0 + 0.5, y: p.y0 + (p.y1 - p.y0) / 3, z: (p.z0 + p.z1) / 2 };
};
/** On building `k`'s floor `y` m up, in its middle. */
const within = (k: number, y: number): Vec3 => {
	const p = part(k);
	return { x: (p.x0 + p.x1) / 2, y: p.y0 + y, z: (p.z0 + p.z1) / 2 };
};
const max = (k: number) => toughness(layout.buildings[k]!, { mul: RUIN_STAGES.hpMul });

/** One step of the buildings: `said` as the rest of the step would, the clock on. */
function stepped(was: Run, said: Partial<RunStep> = {}, r: RunRules = rules): RunStep {
	const now = { ...was, clock: was.clock + STEP_MS };
	return r.ruins!.step(was, { contact: null, hit: null, ...said, run: now }, r);
}
/** A foe's rounds on building `k`: `n` at full weight. */
const fire = (k: number, n: number, travelMs = 0): Partial<RunStep> => ({
	intruderFire: {
		shots: Array.from({ length: n }, () => ({
			kind: 'pulse',
			from: HIGH,
			to: wall(k),
			travelMs,
			lands: 'world'
		})) as never,
		blasts: []
	}
});
/** `s` more seconds of the clock with nothing said: every step's word, and the run after. */
function on(run: Run, s: number, r: RunRules = rules) {
	const said: RuinStep[] = [];
	for (let t = 0; t < s * 1000; t += STEP_MS) {
		const step = stepped(run, {}, r);
		run = step.run;
		if (step.ruins) said.push(step.ruins);
	}
	return { run, said };
}
const kinds = (said: readonly RuinStep[], k: number) =>
	said
		.flatMap((s) => s.events ?? [])
		.filter((e) => e.building === k && ['rumble', 'fall', 'settle'].includes(e.kind))
		.map((e) => e.kind);
const hp = (run: Run, k: number) => run.ruins?.buildings.hurt[k]?.hp ?? max(k);
const TO_FALL = RUIN_STAGES.floorS + RUIN.rumbleS;
/** The run with building `k` finished off, `s` seconds after the first round on it. */
const felled = (k: number, s: number, from: Run = flying, r: RunRules = rules) =>
	on(stepped(from, fire(k, max(k) + 1), r).run, s, r);
const top = (k: number) => {
	const b = partBoxes(
		layout,
		sim.sim.world.boxes.map((e) => e.box),
		k
	)[0]!;
	return b.center.y + b.half.y;
};

describe('buildings come down in the step (#2425)', () => {
	it('finished off, a building rumbles, falls and settles on the tick, and no act is sent', () => {
		const hit = stepped(flying, fire(id, max(id) + 1));
		const { said, run } = on(hit.run, TO_FALL + RUIN.sinkS + 1);
		expect(kinds([hit.ruins ?? {}, ...said], id)).toEqual(['rumble', 'fall', 'settle']);
		sim.stand(run.ruins, run.clock);
		expect(sim.fallen(id)).toBe(true);
		expect(sim.fallen(other)).toBe(false);
	});

	it('everything that harms a building is read off the step, at its own share', () => {
		const at = wall(id);
		const shot = (weight: number) => ({ to: at, travelMs: 0, lands: 'world', weight }) as never;
		const causes: Record<string, [Partial<RunStep>, number, Run?]> = {
			'the gun’s round': [{ gun: { from: HIGH, shots: [shot(1)], events: [] } }, 1 / 8],
			'the gun’s missile': [
				{
					missiles: {
						launched: 0,
						salvo: false,
						load: 'swarm' as never,
						bursts: [{ at, onTarget: false } as never],
						events: []
					}
				},
				RUIN.damage.missile / 2
			],
			'the dumbfire': [
				{
					missiles: {
						launched: 0,
						salvo: false,
						load: 'dumbfire' as never,
						bursts: [{ at, onTarget: false, dumb: true } as never],
						events: []
					}
				},
				Math.min(max(id), RUIN.damage.dumbfire)
			],
			'a slam': [{ contact: { point: at, impactSpeed: 200 } as never }, RUIN.damage.slam],
			'a thrown foe': [{ slammed: [{ at, wall: at } as never] }, RUIN.damage.slam],
			'a foe’s round': [fire(id, 1), 1],
			'a foe’s shell': [{ intruderFire: { shots: [], blasts: [at] } }, RUIN.damage.missile],
			'the Destroid’s round': [
				{ beacon: { landed: [at] } as never },
				Math.min(max(id), RUIN.damage.dumbfire)
			],
			'a moved car’s blast': [
				{ carBlasts: [{ id: 0, at: { ...at, y: at.y - 1 } }] },
				RUIN.damage.missile
			],
			'a street car’s blast': [{ street: { blasts: [{ id: 0, at }] } }, RUIN.damage.missile]
		};
		const wrong = Object.entries(causes).flatMap(([name, [said, harm]]) => {
			const took = max(id) - hp(stepped(flying, said).run, id);
			return Math.abs(took - harm) < 1e-6 ? [] : [`${name}: ${took}, not ${harm}`];
		});
		expect(wrong).toEqual([]);
	});

	it('a round in flight lands when it gets there, and the roof the beacon stands on takes none', () => {
		const sent = stepped(flying, fire(id, 5, 200));
		expect(hp(sent.run, id)).toBe(max(id));
		expect(hp(on(sent.run, 0.25).run, id)).toBe(max(id) - 5);
		const planted = {
			...flying,
			beacon: { ...flying.beacon!, planted: { clock: 1, building: id, at: HIGH } }
		} as unknown as Run;
		const barrage = { beacon: { landed: [wall(id)] } as never };
		expect(hp(stepped(planted, barrage).run, id)).toBe(max(id));
		expect(hp(stepped(flying, barrage).run, id)).toBeLessThan(max(id));
	});

	it('the pilot under its roof dies on the step it starts down, the one beside it does not', () => {
		const p = part(id);
		const afoot = (at: Vec3): Run => ({ ...flying, foot: onFoot.createPilot(at, 0) });
		const inside = felled(id, TO_FALL + 0.5, afoot(within(id, 0.1))).run;
		expect(inside.death.mia).toMatchObject({ afoot: true, building: id });
		const beside = felled(id, TO_FALL + 0.5, afoot({ ...within(id, 0.1), x: p.x1 + 6 })).run;
		expect(beside.ruins).toBeDefined();
		expect(beside.death.mia).toBeNull();
	});

	it('its boxes come down with it for every ray and body, and stand again for a run it stands in', () => {
		sim.stand(undefined, 0);
		const was = top(id);
		const sinking = felled(id, TO_FALL + RUIN.sinkS * 0.7).run;
		sim.stand(sinking.ruins, sinking.clock);
		const mid = top(id);
		expect(mid).toBeLessThan(was - 3);
		const down = on(sinking, 2).run;
		sim.stand(down.ruins, down.clock);
		const shape = rubbleShape(layout, id);
		expect(top(id)).toBeCloseTo(shape.ground + shape.height * RUIN.craftShare, 6);
		// Back to where the sinking run left it, and then to a run that never touched it.
		sim.stand(sinking.ruins, sinking.clock);
		expect(top(id)).toBe(mid);
		sim.stand(undefined, 0);
		expect(top(id)).toBe(was);
	});

	it('a round on a shopfront tears it, once, for the run', () => {
		const shops = cityRelief(layout).filter((p) => p.kind === 'shop');
		const shop = shops[0]!;
		const at = { x: shop.placement.x, y: (shop.up[0] + shop.up[1]) / 2, z: shop.placement.z };
		const said = {
			intruderFire: {
				shots: [{ kind: 'pulse', from: HIGH, to: at, travelMs: 0, lands: 'world' } as never],
				blasts: []
			}
		};
		const step = stepped(flying, said);
		expect(step.ruins?.torn).toContain(0);
		expect(step.run.ruins?.tears.torn).toContain(0);
		expect(stepped(step.run, said).ruins?.torn).toBeUndefined();
	});

	it('a foe’s pulse round that missed into open air (lands: none) tears no shopfront (#3637)', () => {
		const shops = cityRelief(layout).filter((p) => p.kind === 'shop');
		const shop = shops[0]!;
		const at = { x: shop.placement.x, y: (shop.up[0] + shop.up[1]) / 2, z: shop.placement.z };
		const step = stepped(flying, {
			intruderFire: {
				shots: [{ kind: 'pulse', from: HIGH, to: at, travelMs: 0, lands: 'none' } as never],
				blasts: []
			}
		});
		expect(step.ruins?.torn).toBeUndefined();
	});
});

describe('a footbridge goes with either of its buildings (#4221)', () => {
	const b = layout.bridges[0]!;
	const ends = ownersOf(layout).against(b, b.y, 1.5);
	const mid = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
	const uses: Use[] = ['playerRound', 'enemyRound', 'enemySight', 'missile', 'lock'];
	const seen = occluders(sim.sim.world);
	const { collider } = sim.sim as CitySim;
	const { world, tuning } = rules.foot!;
	/** Everything that still meets the bridge as the city stands: by name, none for a bridge that is gone. */
	const meets = (): string[] => {
		const out: string[] = uses.filter((use) =>
			ray(seen, { ...mid, y: b.y + 8 }, { ...mid, y: b.y - 4 }, use)
		);
		// A craft down through the deck's middle, a step at a time.
		let craft = { ...flying.craft, position: { ...mid, y: b.y + 8 } };
		for (let k = 0; k < 24; k++) {
			const next = { ...craft, position: { ...craft.position, y: craft.position.y - 0.5 } };
			const flown = collider.graze(craft, next, STEP_MS);
			if (flown.contact) {
				out.push('craft');
				break;
			}
			craft = flown.state;
		}
		// A pilot dropped onto it: a second later on the deck, or well under it.
		let pilot = onFoot.createPilot({ ...mid, y: b.y + 0.5 }, 0);
		for (let t = 0; t < 1000; t += STEP_MS) {
			const { x, y, z } = pilot.position;
			const near = sim.open(world, pilot.position).near(x, z, 3, y - 3, y + tuning.height + 3);
			pilot = onFoot.stepPilot(pilot, onFoot.STAND_STILL, STEP_MS, tuning, [...near]).pilot;
		}
		if (pilot.position.y > b.y - 2) out.push('pilot');
		return out;
	};
	const ALL = [...uses, 'craft', 'pilot'];
	const at = (run: Run) => {
		sim.stand(run.ruins, run.clock);
		return meets();
	};

	it('joins two buildings, and stands for everything while both do', () => {
		expect(ends).toHaveLength(2);
		sim.stand(undefined, 0);
		expect(meets()).toEqual(ALL);
		// Rumbling, both still stand: so does the bridge.
		expect(at(felled(ends[0]!, TO_FALL - 1).run)).toEqual(ALL);
	});

	it.each([0, 1])(
		'is gone for everything from the moment end %i starts down, and back after',
		(k) => {
			const falling = felled(ends[k]!, TO_FALL + 0.1).run;
			expect(at(falling)).toEqual([]);
			expect(at(on(falling, RUIN.sinkS + 1).run)).toEqual([]);
			sim.stand(undefined, 0);
			expect(meets()).toEqual(ALL);
		}
	);

	it('stays gone until both stand again, whichever comes back first', () => {
		const down = TO_FALL + RUIN.sinkS + 1;
		const [first, second] = [0, 1].map((k) => felled(ends[k]!, down).run) as [Run, Run];
		const both = felled(ends[1]!, down, first).run;
		const boxes = () => JSON.stringify(sim.sim.world.boxes.map((e) => e.box));
		sim.stand(undefined, 0);
		const whole = boxes();
		for (const left of [first, second]) {
			expect(at(both)).toEqual([]);
			expect(at(left)).toEqual([]);
			sim.stand(undefined, 0);
			expect(meets()).toEqual(ALL);
			expect(boxes()).toBe(whole);
		}
	});

	it('takes no other bridge with it', () => {
		const tops = () =>
			sim.sim.world.boxes.flatMap(({ box, bridge }) =>
				bridge === undefined ? [] : [[bridge, box.center.y]]
			);
		sim.stand(undefined, 0);
		const was = tops();
		const run = felled(ends[0]!, TO_FALL + 0.1).run;
		sim.stand(run.ruins, run.clock);
		const moved = new Set(tops().flatMap(([i, y], k) => (y === was[k]![1] ? [] : [i])));
		const mine = layout.bridges.flatMap((o, i) =>
			ownersOf(layout).against(o, o.y, 1.5).includes(ends[0]!) ? [i] : []
		);
		expect([...moved]).toEqual(mine);
		sim.stand(undefined, 0);
	});
});

describe('a falling building’s floors, for every pilot (#2425)', () => {
	const world = rules.foot!.world;
	const tuning = rules.foot!.tuning;
	/** A pilot's body over `s` seconds of `run`, `on` already falling: only what `near` finds. */
	const fallWith = (from: Run, at: Vec3, s: number) => {
		let run = from;
		let pilot = onFoot.createPilot(at, 0);
		const ys: number[] = [];
		for (let t = 0; t < s * 1000; t += STEP_MS) {
			run = stepped(run).run;
			sim.stand(run.ruins, run.clock);
			const { x, y, z } = pilot.position;
			const boxes = sim.open(world, pilot.position).near(x, z, 3, y - 3, y + tuning.height + 3);
			pilot = onFoot.stepPilot(pilot, onFoot.STAND_STILL, STEP_MS, tuning, [...boxes]).pilot;
			ys.push(pilot.position.y);
		}
		return { run, pilot, ys };
	};
	const p = part(id);
	const roof = within(id, p.y1 - p.y0);
	const shape = rubbleShape(layout, id);

	it('one inside drops through its floors onto the pile while one on its roof rides it down', () => {
		const falling = felled(id, TO_FALL + 0.1).run;
		// Both of the same fall: neither depends on whose run it is.
		const up = within(id, 8);
		const inside = fallWith(falling, up, 1.3);
		const riding = fallWith(falling, { ...roof }, 1.3);
		expect(inside.pilot.position.y).toBeLessThan(shape.ground + shape.height + 0.3);
		expect(riding.pilot.position.y).toBeGreaterThan(p.y1 - 9);
		expect(riding.pilot.position.y).toBeLessThan(p.y1 - 0.5);
		// And both end up standing on the rubble.
		for (const { pilot } of [
			fallWith(falling, up, RUIN.sinkS + 2),
			fallWith(falling, { ...roof }, RUIN.sinkS + 2)
		]) {
			expect(pilot.position.y).toBeGreaterThan(shape.ground - 0.01);
			expect(pilot.position.y).toBeLessThan(shape.ground + shape.height + 0.3);
		}
	});

	it('to one outside it is a wall till it is rubble, and then there is no wall at all', () => {
		const at = { x: p.x1 + 0.8, y: p.y0, z: (p.z0 + p.z1) / 2 };
		const shell = partBoxes(
			layout,
			sim.sim.world.boxes.map((e) => e.box),
			id
		)[0]!;
		const meets = (run: Run, w: FootWorld | typeof world, feet: Vec3) => {
			sim.stand(run.ruins, run.clock);
			return sim
				.open(w, feet)
				.near(feet.x, feet.z, 3, feet.y - 3, feet.y + 5)
				.includes(shell);
		};
		const falling = felled(id, TO_FALL + 0.2).run;
		expect(meets(falling, world, at)).toBe(true);
		expect(meets(falling, world, within(id, 0.1))).toBe(false);
		const rubble = on(falling, RUIN.sinkS + 0.2).run;
		expect(meets(rubble, world, at)).toBe(false);
	});
});

describe('the rubble’s protoculture (#531), decided in the step (#2425)', () => {
	const thrownBy = (from: Run = flying) =>
		felled(id, TO_FALL + RUIN.sinkS + 0.5, from).run.ruins?.thrown ?? [];

	it('some of its own lie on the pile, whether or not anyone placed them before', () => {
		const first = thrownBy();
		expect(first.length).toBeGreaterThan(0);
		const f = footprintOf(layout.buildings[id]!);
		for (const p of first) {
			expect(p.building).toBe(id);
			expect(p.x > f.x0 && p.x < f.x1 && p.z > f.z0 && p.z < f.z1).toBe(true);
		}
		// Walked into by one player and not by another: the same rubble.
		rules.pickups!.source.in(id);
		expect(thrownBy()).toEqual(first);
	});

	it('one taken before the fall is not thrown out again', () => {
		const first = thrownBy();
		expect(first.length).toBeGreaterThan(0);
		const taken = first[0]!.id;
		expect(thrownBy({ ...flying, collected: [taken] }).map((p) => p.id)).not.toContain(taken);
	});

	it('the pilot walking over the pile picks it up, once', () => {
		const down = felled(id, TO_FALL + RUIN.sinkS + 0.5).run;
		const doll = down.ruins?.thrown[0];
		expect(doll).toBeDefined();
		const open: Run = { ...down, dolls: null, foot: onFoot.createPilot(doll!, 0) };
		sim.stand(open.ruins, open.clock);
		const step = pickedUp({ run: open, contact: null, hit: null }, rules);
		expect(step.collected?.map((c) => c.id)).toEqual([doll!.id]);
		expect(pickedUp({ ...step, collected: [] }, rules).collected).toEqual([]);
	});

	/** The page's radar (render/city/biome footKit) over the world and dolls as `run` left them. */
	const radarOf = (run: Run) => {
		sim.stand(run.ruins, run.clock);
		const world = rules.foot!.world as FootWorld;
		const protoculture = createProtoculture(world);
		protoculture.mirror(run.collected ?? [], run.ruins?.thrown);
		return createRadar(protoculture, world, (k) => pickupGuess(layout, k));
	};

	it('is on the pilot’s radar where it lies on the pile, till it is taken (#3328)', () => {
		const down = felled(id, TO_FALL + RUIN.sinkS + 0.5).run;
		const thrown = down.ruins!.thrown;
		const doll = thrown[0]!;
		const marked = (run: Run) => {
			const radar = radarOf(run);
			const at = { x: doll.x, y: doll.y, z: doll.z - 6 };
			let ids: string[] = [];
			for (let t = 0; t < RADAR.period; t += STEP_MS)
				ids = radar.foot(at, 0, STEP_MS).contacts.map((c) => c.id);
			return ids.filter((c) => c.startsWith(`${id}.`)).sort();
		};
		expect(marked(down)).toEqual(thrown.map((p) => p.id).sort());
		const rest = thrown.slice(1).map((p) => p.id);
		expect(marked({ ...down, collected: [doll.id] })).toEqual(rest.sort());
	});

	it('blips in the Veritech near the pile, till it is all taken (#3328)', () => {
		const down = felled(id, TO_FALL + RUIN.sinkS + 0.5).run;
		const thrown = down.ruins!.thrown;
		// Every other building's taken: only the pile can sound.
		const others = layout.buildings.flatMap((_, k) =>
			k === id ? [] : pickupGuess(layout, k).map((f) => `${k}.${f.floor}`)
		);
		const l = layout.buildings[id]!.lot;
		const at = { x: l.x1 + 20, y: thrown[0]!.y, z: (l.z0 + l.z1) / 2 };
		const blips = (run: Run) => {
			const radar = radarOf(run);
			let n = 0;
			for (let t = 0; t < 2 * RADAR.quiet; t += STEP_MS) if (radar.craft(at, STEP_MS)) n++;
			return n;
		};
		expect(blips({ ...down, collected: others })).toBe(1);
		expect(blips({ ...down, collected: [...others, ...thrown.map((p) => p.id)] })).toBe(0);
	});

	it('a Battloid is offered it on the pile, and nothing in the fallen building', () => {
		const down = felled(id, TO_FALL + RUIN.sinkS + 0.5).run;
		const doll = down.ruins?.thrown[0];
		expect(doll).toBeDefined();
		sim.stand(down.ruins, down.clock);
		const at = { x: doll!.x + 4, y: doll!.y + 11, z: doll!.z };
		const offered = rules.reach!.targets(at, 12, () => true, down.ruins!.thrown);
		const own = offered.filter((t) => t.building === id);
		expect(own.map((t) => t.through)).toEqual(down.ruins!.thrown.map(() => 'rubble'));
		sim.stand(undefined, 0);
		const whole = rules.reach!.targets(at, 12, () => true);
		expect(whole.some((t) => t.through === 'rubble')).toBe(false);
	});
});

describe('the buildings are the run’s own record (#2425)', () => {
	/** A fight round building `k`: it goes down in it, others nearby take harm. */
	const script = (k: number) => (t: number) =>
		t < 200 ? fire(k, Math.ceil(max(k) / 150), t % 40) : {};
	const play = (run: Run, k: number, from: number, to: number) => {
		for (let t = from; t < to; t++) run = stepped(run, script(k)(t)).run;
		return run;
	};
	const END = Math.ceil(((TO_FALL + RUIN.sinkS + 4) * 1000) / STEP_MS);

	it('two runs on one city, stepped in turn, each come down as they do alone', () => {
		const alone = [id, other].map((k) => play(flying, k, 0, END).ruins);
		let [a, b] = [flying, flying];
		for (let t = 0; t < END; t++) {
			a = stepped(a, script(id)(t)).run;
			b = stepped(b, script(other)(t)).run;
		}
		expect(a.ruins?.thrown.length ?? 0).toBeGreaterThan(0);
		expect(a.ruins).toEqual(alone[0]);
		expect(b.ruins).toEqual(alone[1]);
		expect(a.ruins).not.toEqual(b.ruins);
	});

	it('crosses the wire as JSON, and a run read back from it comes down the same', () => {
		for (const cut of [100, Math.ceil(((RUIN_STAGES.floorS + 2) * 1000) / STEP_MS)]) {
			const half = play(flying, id, 0, cut);
			expect(half.ruins).toBeDefined();
			expect(jsonUnsafe(half.ruins, 'ruins')).toEqual([]);
			const copy: Ruined = throughJson(half.ruins!);
			expect(copy).toEqual(half.ruins);
			const back = play({ ...half, ruins: copy }, id, cut, END);
			expect(back.ruins).toEqual(play(half, id, cut, END).ruins);
		}
	});

	it('a run nothing has touched carries no record, and steps back the same run', () => {
		const still = stepped(flying);
		expect(still.run.ruins).toBeUndefined();
		// Harm is what starts one.
		expect(stepped(flying, fire(id, 1)).run.ruins?.buildings.hurt[id]?.hp).toBe(max(id) - 1);
	});
});
