// The ground under the Invid (#3421): an Enforcer's steps and beam shake it; the others only when they
// land hard, and never on sand.
import { describe, expect, it } from 'vitest';
import { calmed, createShake, kick } from '../collision/shake';
import { clearLine } from '../guide/alert';
import type { Vec3 } from '../math';
import { startRun } from '../net/start';
import { CEILING_DUST } from '../onfoot/ceilingDust';
import { worldJolt } from '../onfoot/footShake';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import { stepRun, type Run, type RunStep } from '../run';
import { armoured, play, rulesOf, STILL } from './armourJump.checks';
import { greenAt, landSurface, RINGS, sandAt } from './land';
import { scoutAt, scoutUp, type Scout } from './scout';
import { at, hunt, townOf } from './scout.checks';
import { FLY, skyOf } from './scoutFly';
import { TREMOR, tremorFelt, tremorShake, type InvidKind, type Tremor } from './tremors';

const SEED = 5;
const town = townOf(SEED, '&saddlegun=off');
const { world, ground, sim } = town;
const rules = rulesOf(SEED);
const OTHERS: InvidKind[] = ['scout', 'soldier', 'shockTrooper', 'royalCommand'];

/** Somewhere out in the yards that is grass, and nothing on it. */
const GRASS = (() => {
	for (let z = 12; z < 60; z += 2)
		for (let x = -80; x < 80; x += 2) {
			const clear = Math.hypot(ground.free({ x, z }).x - x, ground.free({ x, z }).z - z) < 1e-6;
			if (clear && landSurface(sim.layout, x, z) === 'grass') return at(x, z);
		}
	throw new Error('no grass');
})();
const HARD: [string, Vec3][] = [
	['the street', at(0, 0)],
	['the grass', GRASS],
	['the ruins', at(0, 200)]
];
const SAND = at(0, RINGS.sand[1] + 20);
const GROUNDS: [string, Vec3][] = [...HARD, ['sand', SAND]];
const beside = (p: Vec3, by = 5): Vec3 => ({ ...p, x: p.x + by });

describe('the rule, by which of the Invid it is (#3421)', () => {
	it('tells the ground apart', () => {
		expect(greenAt(GRASS.x, GRASS.z)).toBeGreaterThan(0.5);
		expect(sandAt(0, 200)).toBe(0);
		expect(sandAt(SAND.x, SAND.z)).toBe(1);
	});

	it.each(GROUNDS)(
		'an Enforcer shakes it by a step, more by a landing, and by its beam: on %s',
		(_, p) => {
			const who = 'enforcer';
			const step = tremorShake(beside(p), { kind: 'step', who, at: p });
			expect(step).toBeGreaterThan(0.5);
			expect(tremorShake(beside(p), { kind: 'land', who, at: p, speed: 4 })).toBeGreaterThan(step);
			expect(tremorShake(beside(p), { kind: 'beam', who, at: p })).toBeGreaterThan(0.5);
		}
	);

	it.each(GROUNDS)('no other does by walking, however near: on %s', (_, p) => {
		for (const who of OTHERS) expect(tremorShake(p, { kind: 'step', who, at: p })).toBe(0);
	});

	it.each(HARD)('any other does when it lands hard, and not when it floats down: on %s', (_, p) => {
		for (const who of OTHERS) {
			expect(tremorShake(beside(p), { kind: 'land', who, at: p, speed: 10 })).toBeGreaterThan(0.5);
			expect(tremorShake(beside(p), { kind: 'land', who, at: p, speed: FLY.sink })).toBe(0);
		}
	});

	it('...and never on sand', () => {
		for (const who of OTHERS)
			expect(tremorShake(SAND, { kind: 'land', who, at: SAND, speed: 30 })).toBe(0);
	});
});

describe('how far off it is felt (#3421)', () => {
	const from = (kind: 'step' | 'beam', d: number) =>
		tremorShake(at(0, 0), { kind, who: 'enforcer', at: at(d, 0) });

	it("a beam's hit is felt more the nearer it is, and not at all far off", () => {
		const felt = [0, 10, 20, 30, 40].map((d) => from('beam', d));
		felt.slice(1).forEach((v, k) => expect(v).toBeLessThan(felt[k]!));
		expect(felt.at(-1)).toBeGreaterThan(0);
		expect(from('beam', 60)).toBe(0);
	});

	it("an Enforcer's step grows as it nears, and sifts dust indoors from streets away", () => {
		const felt = [300, 220, 150, 100, 60, 30, 10].map((d) => from('step', d));
		felt.slice(1).forEach((v, k) => expect(v).toBeGreaterThan(felt[k]!));
		expect(from('step', 150)).toBeGreaterThan(CEILING_DUST.least);
		expect(from('step', 150), 'faint').toBeLessThan(TREMOR.step.heavy / 2);
	});

	it('...and is felt in the main street before it shows over or between the houses', () => {
		let hidden = 0;
		for (const x of [-60, 0, 60]) {
			const eye = at(x, 0, 1.7);
			for (let k = 0; k < 16; k++) {
				const a = (k / 16) * 2 * Math.PI;
				/** Any of it in sight, `d` off that way: it is 9.7 m high. */
				const shows = (d: number) => {
					const p = { x: x + Math.sin(a) * d, z: Math.cos(a) * d };
					const y = ground.height(p.x, p.z);
					return [2, 5, 8, 9.5].some((up) => clearLine(world.sight, eye, { ...p, y: y + up }));
				};
				// Straight out along a street, or a gap, it is in sight from the sand on: nothing to feel first.
				if (shows(TREMOR.step.range)) continue;
				let d: number = TREMOR.step.range;
				while (d > 10 && !shows(d)) d -= 8;
				hidden++;
				expect(from('step', d), `${Math.round(d)} m off, way ${k} from ${x}`).toBeGreaterThan(0.05);
			}
		}
		expect(hidden).toBeGreaterThan(24);
	});
});

const enforcer: Tremor[] = [
	{ kind: 'step', who: 'enforcer', at: at(0, 0) },
	{ kind: 'land', who: 'enforcer', at: at(0, 0), speed: 9 }
];
const thump: Tremor = { kind: 'land', who: 'scout', at: at(0, 0), speed: 10 };
const beam: Tremor = { kind: 'beam', who: 'enforcer', at: at(0, 0) };

describe('who feels it (#3421)', () => {
	const ear = at(6, 0);
	const inIt = armoured(rules, 6, 0, 0);
	const { armour, ...bike } = inIt.drive!;

	it('all of it on foot, all of it fainter in armour, and only a beam near by on the Cyclone', () => {
		expect(armour).toBeDefined();
		for (const t of [...enforcer, thump, beam]) {
			const foot = tremorFelt({}, ear, [t]);
			expect(foot).toBeGreaterThan(0.5);
			expect(tremorFelt(inIt, ear, [t])).toBeCloseTo(foot * TREMOR.armour);
			expect(tremorFelt({ drive: bike }, ear, [t])).toBe(t.kind === 'beam' ? foot : 0);
		}
		expect(tremorFelt({ drive: bike }, at(60, 0), [beam])).toBe(0);
	});

	it('the strongest of them, never their sum', () => {
		const one = tremorFelt({}, ear, [thump]);
		expect(tremorFelt({}, ear, [thump, thump, thump])).toBe(one);
		expect(tremorFelt({}, ear, undefined)).toBe(0);
	});

	it('a quarter of it with reduced motion on', () => {
		for (const t of [...enforcer, thump, beam]) {
			const shake = kick(createShake(), tremorFelt({}, ear, [t]));
			expect(calmed(shake, true).amplitude).toBeCloseTo(shake.amplitude / 4);
		}
	});
});

/** Stood on foot at `p`, nobody else about. */
function stood(p: Vec3): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	return { ...placePilot(run, rules, p, 0), scouts: [] };
}
const felt = (s: RunStep) => tremorFelt(s.run, s.run.foot!.position, s.tremors);

/** One in the air `up` over `spot`, coming down there, its eyes on somebody at `quarry`. */
function comingDown(spot: Vec3, quarry: Vec3, up = 7): Scout {
	const s = scoutAt(world, spot, Math.atan2(quarry.x - spot.x, quarry.z - spot.z));
	return {
		...s,
		position: { ...s.position, y: s.position.y + up },
		alert: { ...s.alert, state: 'spotted', at: quarry, sees: true, unseenMs: 0 },
		flight: { phase: 'air', ms: 2000, to: spot, vy: 0, legs: 1 }
	};
}

describe('a Scout, as the game plays it (#3421)', () => {
	it('a crowd of them walking and running round the player never shakes the view', () => {
		let run = stood(at(0, 0));
		const { mia } = run.death;
		run = {
			...run,
			scouts: Array.from({ length: 10 }, (_, k) => {
				const a = (k / 10) * 2 * Math.PI;
				return scoutAt(world, { x: Math.sin(a) * 25, z: Math.cos(a) * 9 }, a + Math.PI, k + 1);
			})
		};
		let feet = 0;
		for (let t = 0; t < 60 * 8; t++) {
			const step = stepRun(run, hands(), rules);
			feet += step.scouts?.steps?.length ?? 0;
			expect(felt(step)).toBe(0);
			// Clawed, they stand there still.
			run = { ...step.run, death: { ...step.run.death, mia } };
		}
		expect(feet).toBeGreaterThan(30);
	});

	it.each([
		['on the road is felt', at(0, 0), true],
		['on sand is not', SAND, false]
	])('one that drops beside the player %s', (_, p, shakes) => {
		const run = { ...stood(p), scouts: [comingDown(beside(p, 7), p)] };
		const steps = play(rules, run, 60 * 4, STILL);
		const lands = steps.flatMap((s) => s.tremors ?? []);
		expect(lands).toHaveLength(1);
		expect(lands[0]).toMatchObject({ kind: 'land', who: 'scout' });
		expect((lands[0] as { speed: number }).speed).toBeGreaterThan(TREMOR.hard);
		const thumps = steps.filter((s) => felt(s) > 0.5);
		expect(thumps).toHaveLength(shakes ? 1 : 0);
	});

	it('floats down as ever where it sees nobody', () => {
		const s = comingDown(at(7, 0), at(0, 0));
		const { steps } = hunt(s, world, 8, null, (x) => !!x.landed);
		expect(steps.at(-1)!.landed!.speed).toBeLessThan(1);
	});

	it('comes down off a roof at somebody in the yard hard, clear of the walls', () => {
		const sky = skyOf(sim.layout, sim.world);
		let came = 0;
		sim.layout.buildings.forEach((b, id) => {
			if (came >= 4) return;
			const yard = world.places.hiding.find((h) => h.building === id);
			const roof = sky.roof(id);
			if (!yard || !roof) return;
			const q = at(yard.x, yard.z);
			const spot = roof.free({ x: (b.lot.x0 + b.lot.x1) / 2, z: (b.lot.z0 + b.lot.z1) / 2 });
			const s = scoutAt(world, spot, 0);
			const knows: Scout = {
				...s,
				position: { ...spot, y: roof.height(spot.x, spot.z) },
				roof: id,
				alert: { ...s.alert, state: 'spotted', at: q, sees: true, unseenMs: 0 }
			};
			const { steps, scout } = hunt(knows, world, 20, q, (x) => !!x.landed);
			const { landed } = steps.at(-1)!;
			if (!landed || scout.roof !== undefined || landed.speed < TREMOR.hard) return;
			came++;
			const { x, z } = scout.position;
			const out = ground.free({ x, z });
			expect(Math.hypot(out.x - x, out.z - z), `house ${id}`).toBeLessThan(0.05);
			// No faster than the drop makes it.
			expect(landed.speed).toBeLessThan(12);
		});
		expect(came).toBeGreaterThan(2);
	});

	it('one shot out of the air hits the road hard', () => {
		const s = comingDown(at(7, 0), at(0, 0));
		const run = {
			...stood(at(0, 0)),
			scouts: [{ ...s, health: { ...s.health, left: 0 } }]
		};
		const steps = play(rules, run, 120, STILL);
		expect(steps.filter((x) => felt(x) > 0.5)).toHaveLength(1);
	});

	it('a salvo into a crowd does not keep the view shaking: in armour a kill never did', () => {
		const run = {
			...armoured(rules, -40, 0, Math.PI / 2),
			scouts: [-4, 0, 4].flatMap((z, k) => [
				scoutAt(world, { x: -2, z }, -Math.PI / 2, 2 * k + 1),
				scoutAt(world, { x: 2, z }, -Math.PI / 2, 2 * k + 2)
			])
		};
		const first = stepRun(run, hands({ missile: () => true }), rules);
		const steps = [first, ...play(rules, first.run, 110, STILL)];
		expect(steps.at(-1)!.run.scouts!.filter((s) => !scoutUp(s)).length).toBeGreaterThan(3);
		for (const s of steps) {
			expect(worldJolt(s.run, 'down', 2.4)).toBe(0);
			expect(felt(s)).toBe(0);
		}
	});
});
