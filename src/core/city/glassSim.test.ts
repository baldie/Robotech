/**
 * Breaking glass in the run (#2425; multiplayer spec section 10, phase 4a
 * item 3): everything that breaks a window is read off the step, on the tick,
 * the panes are the run's own list, and what the step says is all the page draws.
 */
import { describe, expect, it } from 'vitest';
import type { BodyEvent } from '../body/events';
import { FOE_LOOKS } from '../foes/pods';
import { rulesOf, SCRIPTS } from '../golden.checks';
import { STEP_MS } from '../loop';
import { sub, type Vec3 } from '../math';
import { jsonUnsafe, throughJson } from '../net/json.checks';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunRules, type RunStep } from '../run';
import { CAR_BLAST } from './carBlast';
import { buildingOf, GLASS, Glass, type GlassCause } from './glass';
import { breakKindOf } from './breakables';
import { itemSize } from './kits';
import { ALL_STAND } from './ruin';
import type { RuinSim } from './ruinSim';
import type { StreetSim } from './street';

const brawl = SCRIPTS.find((s) => s.name === 'city brawl')!;
const rules = rulesOf(brawl);
const { layout } = (rules.ruins as RuinSim).sim;
const panes = rules.roam!.world.panes!;
const start: Run = startRun(rules, { from: 'chase', speed: 150, stages: [] });

const HIGH = { x: 0, y: 150, z: 0 };
const flying: Run = {
	...start,
	boost: false,
	craft: { ...start.craft, position: HIGH }
};

/** Tall blocks with plenty of glass, far from each other. */
const glazed = layout.buildings.flatMap((b, id) =>
	!b.prefab && panes.ofBuilding(id).length > 60 ? [id] : []
);
const id = glazed[0]!;
/** A metre out from a pane of building `k`, off the ground: where a hit on its wall lands. */
const out = (k: number): Vec3 => {
	const all = panes.ofBuilding(k);
	const p = all[Math.floor(all.length / 2)]!;
	return { x: p.x + p.out[0], y: p.y, z: p.z + p.out[1] };
};
const at = out(id);
const other = glazed.find((k) => Math.hypot(out(k).x - at.x, out(k).z - at.z) > 250)!;

/** One step of the glass: `said` as the rest of the step would, the clock on. */
function stepped(was: Run, said: Partial<RunStep> = {}, r: RunRules = rules): RunStep {
	const now = { ...was, clock: was.clock + STEP_MS };
	return r.glass!.step(was, { contact: null, hit: null, ...said, run: now }, r);
}
const ids = (step: RunStep) => (step.glass?.broke ?? []).map((b) => b.pane.id);
/** The panes one hit of `cause` breaks in a city no one has touched, by city/glass's own rules. */
const byRule = (cause: GlassCause, where: Vec3, strength = 1) => {
	const glass = new Glass(layout, { lowPower: false, panes });
	glass.hit(cause, where, 0, strength);
	return glass.due(Infinity).map((b) => b.pane.id);
};
const missile = (where: Vec3, dumb = false): Partial<RunStep> => ({
	missiles: {
		launched: 0,
		salvo: false,
		load: (dumb ? 'dumbfire' : 'swarm') as never,
		bursts: [{ at: where, onTarget: false, ...(dumb ? { dumb } : {}) } as never],
		events: []
	}
});
const shell = (where: Vec3): Partial<RunStep> => ({ intruderFire: { shots: [], blasts: [where] } });
const placed = (position: Vec3, over: Partial<Run> = {}): Run => ({
	...flying,
	craft: { ...flying.craft, position },
	...over
});

describe('glass breaks in the step (#2425)', () => {
	it('everything that breaks glass is read off the step, by its own cause and strength', () => {
		const face = { x: at.x, y: at.y - 1, z: at.z };
		const round = { to: at, travelMs: 0, lands: 'world' } as never;
		const land = {
			kind: 'land',
			at: { ...face, y: face.y + (FOE_LOOKS.regult.stand ?? 0) },
			speed: 30,
			weight: 1,
			who: { foe: 1, model: 'regult' }
		} as unknown as BodyEvent;
		const knock = CAR_BLAST.knockStrength;
		type Told = [Partial<RunStep>, GlassCause, number?, Run?];
		const causes: Record<string, Told> = {
			'a slam': [{ contact: { point: at, impactSpeed: 400 } as never }, 'slam'],
			'the burner': [{}, 'burner', 1, placed(at, { boost: true })],
			'a thrown foe': [{ slammed: [{ at, wall: at } as never] }, 'slam'],
			'the gun’s round': [{ gun: { from: HIGH, shots: [round], events: [] } }, 'round'],
			'the gun’s missile': [missile(at), 'missile'],
			'the dumbfire': [missile(at, true), 'dumbfire'],
			'the boost wake': [{ boostWake: [at] }, 'wake'],
			'a punch at a window doll': [{ punched: { pane: 'x', at } }, 'ram', 0],
			'a driven car': [{ drive: { step: { ram: { at, speed: 9, strength: 1 } } as never } }, 'ram'],
			'a moved car’s blast': [{ carBlasts: [{ id: 0, at: face }] }, 'missile', knock],
			'a street car’s blast': [{ street: { blasts: [{ id: 0, at }] } }, 'missile', knock],
			'a foe’s round': [
				{
					intruderFire: {
						shots: [{ kind: 'pulse', from: HIGH, to: at, travelMs: 0, lands: 'world' }],
						blasts: []
					}
				},
				'round'
			],
			'a foe’s shell': [shell(at), 'missile'],
			'the Destroid’s round': [{ beacon: { landed: [at] } as never }, 'dumbfire']
		};
		// Each lands a metre off a pane: a round needs to land on one.
		const pane = panes.near(at, 2)[0]!.pane;
		const on = { x: pane.x, y: pane.y, z: pane.z };
		const wrong = Object.entries(causes).flatMap(([name, [said, cause, strength = 1, was]]) => {
			const spot = cause === 'round' ? on : at;
			const told = JSON.parse(
				JSON.stringify(said).replaceAll(JSON.stringify(at), JSON.stringify(spot))
			);
			const got = ids(stepped(was ?? flying, told));
			const want = byRule(cause, spot, strength);
			return want.length && got.join() === want.join()
				? []
				: [`${name}: ${got.length} panes, not ${want.length}`];
		});
		expect(wrong).toEqual([]);
		// Feet: a foe's landing, the machine's footfall and its landing.
		const soles = placed(
			{ ...at, y: at.y + 4 },
			{ mode: { ...start.mode!, form: 'guardian', progress: 1 } }
		);
		expect(ids(stepped(flying, { events: [land] })).length).toBeGreaterThan(0);
		const foot = ids(stepped(soles, { guardian: { footfall: true, landed: null } }));
		const landed = ids(stepped(soles, { guardian: { footfall: false, landed: 40 } }));
		expect(foot.length).toBeGreaterThan(0);
		expect(landed.length).toBeGreaterThanOrEqual(foot.length);
	});

	it('a foe’s pulse round that missed into open air (lands: none) breaks no glass (#3637)', () => {
		const pane = panes.near(at, 2)[0]!.pane;
		const on = { x: pane.x, y: pane.y, z: pane.z };
		const missed = stepped(flying, {
			intruderFire: {
				shots: [{ kind: 'pulse', from: HIGH, to: on, travelMs: 0, lands: 'none' }],
				blasts: []
			}
		});
		expect(ids(missed)).toEqual([]);
	});

	it('the pilot out of the machine breaks none with it, but the wake it left still does', () => {
		const afoot = placed(at, { boost: true, foot: onFoot.createPilot(HIGH, 0) });
		const said = { ...missile(at), contact: { point: at, impactSpeed: 400 } as never };
		expect(ids(stepped(afoot, { ...said, boostWake: [at] }))).toEqual(byRule('wake', at));
		expect(ids(stepped(afoot, said))).toEqual([]);
	});

	it('a pane is the run’s on the step it is hit, and says when it bursts: the ripple, on the run’s clock', () => {
		const was = { ...flying, clock: 5000 };
		const step = stepped(was, missile(at));
		const broke = step.glass?.broke ?? [];
		expect(broke.length).toBeGreaterThan(8);
		expect(step.run.broken).toEqual(broke.map((b) => b.pane.id));
		expect(broke[0]!.at).toBeGreaterThanOrEqual(5000);
		expect(broke.at(-1)!.at).toBeGreaterThan(broke[0]!.at + 30);
		expect(broke.at(-1)!.at).toBeLessThan(5000 + 1000);
		// Broken stays broken: the same hit again finds nothing, a wider one only what is whole.
		expect(stepped(step.run, missile(at)).glass).toBeUndefined();
		const wider = ids(stepped(step.run, missile(at, true)));
		expect(wider.length).toBeGreaterThan(0);
		expect(wider.filter((k) => step.run.broken!.includes(k))).toEqual([]);
	});

	it('a building badly hurt loses its glass at once, and a fallen one has none left to break', () => {
		const wounded = stepped(flying, { ruins: { events: [{ kind: 'wounded', building: id }] } });
		const lost = wounded.glass?.broke ?? [];
		expect(lost.length).toBeGreaterThan(50);
		expect(lost.length).toBeLessThanOrEqual(GLASS.shatter.desktop);
		expect(lost.every((b) => buildingOf(b.pane) === id)).toBe(true);
		const fell = stepped(flying, {
			...missile(at),
			ruins: { events: [{ kind: 'fall', building: id }] }
		});
		expect(ids(fell).filter((k) => k.startsWith(`${id}.`))).toEqual([]);
		const hurt = { [id]: { fallAt: 0 } } as never;
		const down = { ...flying, ruins: { buildings: { ...ALL_STAND, hurt } } as never };
		expect(ids(stepped(down, missile(at))).filter((k) => k.startsWith(`${id}.`))).toEqual([]);
	});

	it('MIA’s freeze is the screen’s alone: glass breaks on under it', () => {
		const { position } = flying.craft;
		const mia = { atMs: 0, afoot: false, at: position, from: null };
		const dead: Run = { ...flying, clock: 60_000, death: { ...flying.death, mia } };
		expect(ids(stepped(dead, shell(at)))).toEqual(byRule('missile', at));
	});

	it('`stepRun` breaks it last: the lit burner by a wall, played, takes the windows it passes', () => {
		// Every pane the run holds broken was said once, whatever broke it.
		let run = startRun(rules, { from: 'chase', speed: 150, stages: [] });
		run = { ...run, craft: { ...run.craft, position: at } };
		const said: string[] = [];
		const input = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: true })
		};
		for (let t = 0; t < 60; t++) {
			const step = stepRun(run, input, rules);
			said.push(...ids(step));
			run = step.run;
		}
		expect(said.length).toBeGreaterThan(5);
		expect(run.broken).toEqual(expect.arrayContaining(said));
		expect(new Set(run.broken)).toEqual(new Set(said));
		expect(new Set(said).size).toBe(said.length);
	});
});

describe('the glass is the run’s own list (#2425)', () => {
	const script = (k: number) => (t: number) =>
		t % 5 ? {} : missile({ ...out(k), y: out(k).y + (t % 20) - 10 });
	const fight = (run: Run, k: number, from: number, to: number) => {
		for (let t = from; t < to; t++) run = stepped(run, script(k)(t)).run;
		return run;
	};

	it('two runs on one city, stepped in turn, each break as they do alone', () => {
		const alone = [id, other].map((k) => fight(flying, k, 0, 40).broken);
		let [a, b] = [flying, flying];
		for (let t = 0; t < 40; t++) {
			a = stepped(a, script(id)(t)).run;
			b = stepped(b, script(other)(t)).run;
		}
		expect(a.broken?.length ?? 0).toBeGreaterThan(20);
		expect(a.broken).toEqual(alone[0]);
		expect(b.broken).toEqual(alone[1]);
		// And the same step again, from the same run, breaks the same.
		expect(stepped(flying, missile(at))).toEqual(stepped(flying, missile(at)));
	});

	it('crosses the wire as JSON, and a run read back from it breaks on the same', () => {
		const half = fight(flying, id, 0, 18);
		expect(half.broken?.length ?? 0).toBeGreaterThan(0);
		const step = stepped(half, missile(at, true));
		expect(jsonUnsafe(step.glass, 'glass')).toEqual([]);
		const back = { ...half, broken: throughJson(half.broken!) };
		expect(throughJson(stepped(back, missile(at, true)).glass)).toEqual(throughJson(step.glass));
	});

	it('holds the run’s cap, and a step that breaks nothing is the same step', () => {
		let run = flying;
		for (let k = 0; k < glazed.length && k < 60; k++)
			run = stepped(run, missile(out(glazed[k]!), true)).run;
		const n = run.broken?.length ?? 0;
		expect(n).toBeGreaterThan(GLASS.maxBroken.desktop / 2);
		expect(n).toBeLessThanOrEqual(GLASS.maxBroken.desktop);
		const step: RunStep = { run, contact: null, hit: null };
		expect(rules.glass!.step(run, step, rules)).toBe(step);
	});
});

describe('a round a tree stops breaks no window behind it (#2581)', () => {
	/** The fighter `far` metres out from a window, level, its nose square on it, a standing tree between. */
	function behindTrees(far: number) {
		const trees = (rules.street as StreetSim).placements.filter(
			(p) => breakKindOf(p.item) === 'tree' && !p.tip
		);
		return trees.flatMap((tree) => {
			const top = tree.y + itemSize(tree.item)[1] * tree.scale;
			const hit = panes.near({ x: tree.x, y: top - 1, z: tree.z }, 12).find(({ pane: p }) => {
				const off = (tree.x - p.x) * p.along[0] + (tree.z - p.z) * p.along[1];
				const out = (tree.x - p.x) * p.out[0] + (tree.z - p.z) * p.out[1];
				return Math.abs(off) < 0.2 && out > 3 && p.y < top - 0.5 && p.y > tree.y + 4;
			});
			if (!hit) return [];
			const p = hit.pane;
			const half = Math.atan2(-p.out[0], -p.out[1]) / 2;
			const run: Run = {
				...flying,
				craft: {
					...flying.craft,
					speed: 0,
					position: { x: p.x + p.out[0] * far, y: p.y, z: p.z + p.out[1] * far },
					orientation: { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }
				}
			};
			// The gun hangs off to one side: over by as much, so its line is the one through the tree.
			const { position } = run.craft;
			const gun = rules.guardian!.fighterAim!(run.craft).origin;
			const by = sub(position, gun);
			const over = by.x * p.along[0] + by.z * p.along[1];
			const at = {
				x: position.x + p.along[0] * over,
				y: position.y + by.y,
				z: position.z + p.along[1] * over
			};
			return [{ pane: p, run: { ...run, craft: { ...run.craft, position: at } } }];
		});
	}
	const hands = (boost: boolean, missile: (t: number) => boolean, t: number) => ({
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost }),
		fire: () => true,
		missile: () => missile(t)
	});
	/** The first step with the trigger held on which a round leaves the gun. */
	function shoot(run: Run, r: RunRules): RunStep {
		for (let t = 0; t < 30; t++) {
			const step = stepRun(
				run,
				hands(false, () => false, t),
				r
			);
			if (step.gun?.shots.length) return step;
			run = step.run;
		}
		throw new Error('the gun never fired');
	}
	const bare: RunRules = { ...rules, street: null };
	/** Those whose round breaks the window with no trees in the city, and meets the tree with them. */
	const lined = behindTrees(30).filter(
		({ pane, run }) =>
			shoot(run, bare).run.broken?.includes(pane.id) && shoot(run, rules).gun!.shots[0]!.tree
	);

	it('fired through a standing tree at a window, the pane is not the run’s', () => {
		expect(lined.length).toBeGreaterThan(0);
		for (const { pane, run } of lined) {
			const step = shoot(run, rules);
			expect(step.run.broken ?? []).not.toContain(pane.id);
			expect(step.run.broken ?? []).toEqual(ids(step));
		}
	});

	it('a fight: every pane the run holds broken was named by the steps, exactly once', () => {
		let run = lined[0]!.run;
		const said: string[] = [];
		let stopped = 0;
		for (let t = 0; t < 600; t++) {
			const step = stepRun(
				run,
				hands(t > 200, (k) => k % 120 === 60, t),
				rules
			);
			said.push(...ids(step));
			stopped += step.gun?.shots.filter((s) => s.tree).length ?? 0;
			run = step.run;
		}
		expect(stopped).toBeGreaterThan(0);
		expect(said.length).toBeGreaterThan(10);
		expect(new Set(said).size).toBe(said.length);
		expect([...run.broken!].sort()).toEqual([...said].sort());
	});
});
