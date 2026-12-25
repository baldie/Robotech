import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createHealth, type Health } from '../combat/damage';
import { STEP_MS } from '../loop';
import { lookRotation } from '../mission/sequencer';
import type { Lead } from '../guide/lead';
import {
	ROAM,
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamShot,
	type RoamStep
} from '../guide/roam';
import { foeEvents } from '../body/report';
import type { BodyEvent } from '../body/events';
import {
	BOSS_MOVES,
	bossGait,
	createBoss,
	pickBossMoves,
	pickGoal,
	stepBoss,
	streetWalk,
	type BossTuning
} from './bossMoves';
import { FOE_LOOKS, podVoice } from './pods';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
const rules = { ...roamRules(world), learned: null };

const I = 3;
// Open sky: the elevated highway runs over the crossing at J 3, where she never lands (#3104).
const J = 4;
const start = { x: world.xs[I]!, y: ROAM.height.hunt, z: world.zs[J]! };

function boss(health: Health = createHealth('leader')): Lead {
	return startRoam(
		{
			travelled: 0,
			position: start,
			before: start,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: false,
			health,
			role: 'boss'
		},
		rules,
		0
	);
}

const hurt = (): Health => {
	const h = createHealth('leader');
	return { ...h, left: h.max * 0.4 };
};

/** A target `d` m down the boss's street (along z), on the street. */
const quarryAt = (d: number, afoot = false): Quarry => ({
	position: { x: start.x, y: afoot ? 0 : 40, z: start.z + d },
	afoot,
	forward: null
});

/** The roam standing still: what the boss does, alone. */
const idle = (foe: Lead): RoamStep => ({
	lead: { ...foe, before: foe.position, moving: false },
	shots: [],
	blasts: []
});

interface Tick {
	readonly lead: Lead;
	readonly shots: readonly RoamShot[];
	readonly events: readonly BodyEvent[];
}

/** `steps` fixed steps of the boss against `quarry`, the roam's own moves by `roam`. */
function run(
	foe: Lead,
	quarry: Quarry,
	steps: number,
	t: BossTuning = BOSS_MOVES,
	roam: (foe: Lead) => RoamStep = idle
): Tick[] {
	const out: Tick[] = [];
	let lead = foe;
	for (let k = 0; k < steps; k++) {
		const step = stepBoss(lead, roam(lead), quarry, world, t, STEP_MS, 0);
		out.push({
			lead: step.lead,
			shots: step.shots.slice(roam === idle ? 0 : 0),
			events: foeEvents(lead, step.lead, 0, null, STEP_MS)
		});
		lead = step.lead;
	}
	return out;
}

const salvoShots = (ticks: readonly Tick[]) =>
	ticks.flatMap((t, k) =>
		t.shots.filter((s) => s.kind === 'cannon' && t.lead.boss?.bay === 'away').map((s) => ({ k, s }))
	);

describe('the boss lands and walks with purpose (#1395)', () => {
	it('is on by default, off with ?bossmoves=off', () => {
		expect(pickBossMoves('')).toBe(BOSS_MOVES);
		expect(pickBossMoves('?bossmoves=off')).toBeNull();
	});

	it('picks a goal on the streets short of its target, or off its side', () => {
		const target = quarryAt(600).position;
		const close = pickGoal(world, start, target, false, 1)!;
		expect(close.why).toBe('close');
		// Nearer the target than it stands, and reachable by the streets.
		const d = (p: { x: number; z: number }) => Math.hypot(p.x - target.x, p.z - target.z);
		expect(d(close.goal)).toBeLessThan(d(start));
		expect(streetWalk(world, start, nearestIJ(close.goal), BOSS_MOVES.kerb)).not.toBeNull();
		// Off its side: a target near, and the goal on another street, beside it.
		const near = quarryAt(150).position;
		const flank = pickGoal(world, start, near, true, 1)!;
		expect(flank.why).toBe('flank');
		expect(Math.abs(flank.goal.x - start.x)).toBeGreaterThan(40);
		expect(flank.goal).not.toEqual(pickGoal(world, start, near, false, 1)!.goal);
		// Nothing to fight within its sense: nowhere worth walking.
		expect(pickGoal(world, start, quarryAt(5000).position, false, 1)).toBeNull();
	});

	it('her flight loop is silent while she walks, full while she flies (#1865)', () => {
		const t: BossTuning = { ...BOSS_MOVES, airMs: [500, 500], flankShare: 0 };
		const ticks = run(boss(), quarryAt(600), 60 * 30, t);
		const heard = { gain: 0.5, pan: 0 };
		const engine = FOE_LOOKS.miriya.voice.engine;
		const afoot = ticks.filter((k) => k.lead.boss!.feet === 'afoot');
		const aloft = ticks.filter((k) => k.lead.boss!.feet !== 'afoot');
		expect(afoot.length).toBeGreaterThan(0);
		expect(aloft.length).toBeGreaterThan(0);
		for (const k of afoot) {
			expect(k.lead.walker).toBeFalsy();
			expect(podVoice(heard, k.lead, 'miriya').gain).toBe(0);
		}
		for (const k of aloft)
			expect(podVoice(heard, k.lead, 'miriya').gain).toBeCloseTo(0.5 * engine, 9);
	});

	it('comes down, walks the streets toward its goal, holds, then takes off', () => {
		const t: BossTuning = { ...BOSS_MOVES, airMs: [500, 500], flankShare: 0 };
		const ticks = run(boss(), quarryAt(600), 60 * 30, t);
		const feet = ticks.map((k) => k.lead.boss!.feet);
		const order = feet.filter((f, k) => k === 0 || feet[k - 1] !== f);
		expect(order.slice(0, 5)).toEqual(['air', 'landing', 'afoot', 'lifting', 'air']);
		// Its first walk: from its first step on its feet to its take-off.
		const first = ticks.findIndex((k) => k.lead.boss!.feet === 'afoot');
		const off = ticks.findIndex((k, n) => n > first && k.lead.boss!.feet !== 'afoot');
		const afoot = ticks.slice(first, off);
		expect(afoot.length).toBeGreaterThan(60);
		const goal = afoot[0]!.lead.boss!.goal!;
		expect(afoot[0]!.lead.boss!.why).toBe('close');
		// On its feet on the street, every step nearer its goal by the streets or holding there.
		let last = Infinity;
		for (const k of afoot) {
			const p = k.lead.position;
			expect(p.y).toBeCloseTo(BOSS_MOVES.stand, 6);
			const left = Math.abs(goal.x - p.x) + Math.abs(goal.z - p.z);
			expect(left).toBeLessThanOrEqual(last + 1e-6);
			last = left;
			expect(onStreet(p)).toBe(true);
		}
		// It got there, and walked at its pace.
		expect(last).toBeLessThan(0.5);
		const walked = afoot.at(-1)!.lead.boss!.stride;
		expect(walked).toBeGreaterThan(BOSS_MOVES.minWalk - 1e-6);
		// Taking off, it climbs back to the roam's height before the roam has it.
		const air = ticks.findIndex(
			(k, n) => n > 0 && k.lead.boss!.feet === 'air' && feet[n - 1] === 'lifting'
		);
		expect(ticks[air]!.lead.position.y).toBeGreaterThanOrEqual(BOSS_MOVES.liftTo);
	});

	it('is heard on her feet: one landing at each touchdown, a step each 7 m stride (#2690)', () => {
		const t: BossTuning = { ...BOSS_MOVES, airMs: [500, 500], flankShare: 0 };
		const foe: Lead = { ...boss(), boss: createBoss(world.seed, 0, t) };
		const ticks = run(foe, quarryAt(600), 60 * 30, t);
		let was = foe.boss!;
		let landings = 0;
		let strides = 0;
		for (const { lead, events } of ticks) {
			const now = lead.boss!;
			const touched = was.feet !== 'afoot' && now.feet === 'afoot';
			const strode = Math.floor(now.stride / 7) > Math.floor(was.stride / 7);
			const falls = events.filter((e) => e.kind === 'land' || e.kind === 'step');
			expect(falls.map((e) => e.kind)).toEqual(touched ? ['land'] : strode ? ['step'] : []);
			for (const e of falls) {
				expect(e.at).toEqual(lead.position);
				if (e.kind === 'land') expect(e.speed).toBeCloseTo(BOSS_MOVES.descend, 6);
			}
			if (touched) landings++;
			else if (strode) strides++;
			was = now;
		}
		expect(landings).toBeGreaterThan(0);
		expect(was.stride).toBeGreaterThan(7);
		expect(strides).toBe(Math.floor(was.stride / 7));
	});

	it('draws a gait: it stands up as it lands, dips and sways on its stride', () => {
		const t: BossTuning = { ...BOSS_MOVES, airMs: [500, 500], flankShare: 0 };
		const ticks = run(boss(), quarryAt(600), 60 * 8, t);
		expect(bossGait(ticks[0]!.lead.boss)).toBeNull();
		const walking = ticks.filter((k) => k.lead.boss!.feet === 'afoot' && k.lead.moving);
		const gaits = walking.map((k) => bossGait(k.lead.boss)!);
		expect(gaits.at(-1)!.upright).toBe(1);
		expect(Math.min(...gaits.map((g) => g.lift))).toBeLessThan(-BOSS_MOVES.bob / 2);
		expect(Math.max(...gaits.map((g) => Math.abs(g.roll)))).toBeGreaterThan(0);
	});

	it('lands and walks while it roams, its guns still the roam’s', () => {
		const t: BossTuning = { ...BOSS_MOVES, airMs: [500, 500] };
		const roam = (foe: Lead) => stepRoam(foe, rules, quarryAt(500), STEP_MS);
		const ticks = run(boss(), quarryAt(500), 60 * 20, t, roam);
		expect(ticks.some((k) => k.lead.boss!.feet === 'afoot' && k.lead.moving)).toBe(true);
		expect(ticks.some((k) => k.lead.boss!.feet === 'air' && k.lead.boss!.stride > 0)).toBe(true);
	});
});

describe('the boss’s swarm, once hurt (#1395)', () => {
	// Kept in the air, so only its swarm moves it.
	const air: BossTuning = { ...BOSS_MOVES, airMs: [1e9, 1e9] };

	it('above its threshold it never locks nor fires a missile', () => {
		const ticks = run(boss(), quarryAt(400), 60 * 40, air);
		expect(ticks.at(-1)!.lead.boss!.locks).toBe(0);
		expect(salvoShots(ticks)).toEqual([]);
		expect(
			ticks.flatMap((k) => k.events).filter((e) => e.kind === 'lock' || e.kind === 'salvo')
		).toEqual([]);
	});

	it('under it, one salvo, then nothing until the bay has reloaded', () => {
		const t = air;
		const steps =
			Math.ceil((t.lockMs + t.retreatMs + t.reloadMs + t.lockMs + t.retreatMs) / STEP_MS) + 60;
		const ticks = run(boss(hurt()), quarryAt(400), steps, t);
		const shots = salvoShots(ticks);
		expect(shots.length).toBe(2 * t.salvo);
		const first = shots.slice(0, t.salvo);
		const second = shots.slice(t.salvo);
		// One bay: the whole first salvo leaves within its ripple...
		expect(first.at(-1)!.k - first[0]!.k).toBeLessThanOrEqual(
			Math.ceil((t.salvo * t.rippleMs) / STEP_MS)
		);
		// ...and the next not before the reload and a new lock are done.
		const gapMs = (second[0]!.k - first.at(-1)!.k) * STEP_MS;
		expect(gapMs).toBeGreaterThanOrEqual(t.reloadMs + t.lockMs);
		// Its missiles land as shells do: each a shell that bursts where it lands.
		const hits = ticks.findIndex((k) => k.lead.boss!.bay === 'away');
		expect(ticks[hits]!.lead.roam!.shells.length).toBeGreaterThan(0);
	});

	it('every launch is made backing away from its target and climbing', () => {
		const quarry = quarryAt(400);
		const ticks = run(boss(hurt()), quarry, 60 * 25, air);
		const shots = salvoShots(ticks);
		expect(shots.length).toBeGreaterThan(0);
		for (const { k } of shots) {
			const lead = ticks[k]!.lead;
			const v = lead.roam!.velocity;
			const toTarget = {
				x: quarry.position.x - lead.position.x,
				z: quarry.position.z - lead.position.z
			};
			expect(v.x * toTarget.x + v.z * toTarget.z).toBeLessThan(0);
			expect(v.y).toBeGreaterThan(0);
			// It has moved: up and further off than a step before.
			const before = ticks[k - 1]!.lead.position;
			expect(lead.position.y).toBeGreaterThan(before.y);
			const off = (p: { x: number; z: number }) =>
				Math.hypot(p.x - quarry.position.x, p.z - quarry.position.z);
			expect(off(lead.position)).toBeGreaterThan(off(before));
		}
	});

	it('a lock precedes every salvo, by the lock’s length', () => {
		const t = air;
		const steps = Math.ceil((2 * (t.lockMs + t.retreatMs) + t.reloadMs) / STEP_MS) + 60;
		const ticks = run(boss(hurt()), quarryAt(400), steps, t);
		const said = ticks.flatMap((k, n) =>
			k.events
				.filter((e) => e.kind === 'lock' || e.kind === 'salvo')
				.map((e) => ({ n, kind: e.kind }))
		);
		expect(said.map((e) => e.kind)).toEqual(['lock', 'salvo', 'lock', 'salvo']);
		for (let k = 0; k < said.length; k += 2)
			expect((said[k + 1]!.n - said[k]!.n) * STEP_MS).toBeGreaterThanOrEqual(t.lockMs);
		// Each salvo event is the step its first missile leaves.
		const firstShots = salvoShots(ticks)
			.filter((_, i) => i % t.salvo === 0)
			.map((s) => s.k);
		expect(said.filter((e) => e.kind === 'salvo').map((e) => e.n)).toEqual(firstShots);
	});

	it('the endless boss’s bigger bay (#1953): its salvos ripple out after one lock of the same length', () => {
		const t = air;
		const big = { ...boss(hurt()), bay: 3 };
		const steps = Math.ceil((t.lockMs + 3 * t.salvo * t.rippleMs + t.retreatMs) / STEP_MS) + 30;
		const ticks = run(big, quarryAt(400), steps, t);
		expect(salvoShots(ticks)).toHaveLength(3 * t.salvo);
		const said = ticks.flatMap((k, n) =>
			k.events
				.filter((e) => e.kind === 'lock' || e.kind === 'salvo')
				.map((e) => ({ n, kind: e.kind }))
		);
		expect(said.map((e) => e.kind)).toEqual(['lock', 'salvo']);
		expect((said[1]!.n - said[0]!.n) * STEP_MS).toBeGreaterThanOrEqual(t.lockMs);
		expect((said[1]!.n - said[0]!.n) * STEP_MS).toBeLessThan(t.lockMs + 2 * STEP_MS);
	});

	it('on its feet when it fires, the salvo takes it up off them', () => {
		const t: BossTuning = { ...BOSS_MOVES, airMs: [500, 500], flankShare: 0, threshold: 0.5 };
		let lead = boss(hurt());
		// Hold its lock until it stands on the street.
		lead = { ...lead, boss: { ...createBoss(world.seed, 0, t), feetMs: 500 } };
		const quarry = quarryAt(600);
		const ticks = run(lead, quarry, 60 * 30, t);
		const away = ticks.findIndex((k) => k.lead.boss!.bay === 'away');
		expect(away).toBeGreaterThan(0);
		expect(ticks[away]!.lead.boss!.feet).toBe('air');
	});

	it('is the same run for the same seed', () => {
		const a = run(boss(hurt()), quarryAt(400), 600, air).map((k) => k.lead.position);
		const b = run(boss(hurt()), quarryAt(400), 600, air).map((k) => k.lead.position);
		expect(a).toEqual(b);
	});
});

function nearestIJ(p: { x: number; z: number }) {
	const near = (list: readonly number[], v: number) =>
		list.reduce((best, x, k) => (Math.abs(x - v) < Math.abs(list[best]! - v) ? k : best), 0);
	return { i: near(world.xs, p.x), j: near(world.zs, p.z) };
}

function onStreet(p: { x: number; z: number }): boolean {
	const inBand = (list: readonly number[], widths: readonly number[], v: number) =>
		list.some((c, k) => Math.abs(v - c) <= widths[k]! / 2);
	return inBand(world.xs, world.xw, p.x) || inBand(world.zs, world.zw, p.z);
}
