/**
 * Battloid grapples and throws a foe, in the run (#2313): the Use grabs the
 * foe in front, the mash overpowers it, it flies and comes down hard. All on
 * the fixed tick through `stepRun`, the foe's side on its own record.
 */
import { describe, expect, it } from 'vitest';
import { allFoes, foeVictim } from '../body/foes';
import { CASSETTE, createCassette, playDisc, takeDisc, transfix } from '../cassette/cassette';
import { shop } from '../cassette/cassette.checks';
import type { CassetteSites } from '../cassette/sites';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { createHealth, isDown, type Tier } from '../combat/damage';
import { armFoe, FOE_SHIELDS, shieldLeft } from '../combat/foeShield';
import { shieldCapacity } from '../collision/shield';
import { boxOccluders } from '../world/occlusion';
import { headingOf } from '../onfoot/shape';
import { createArcadeModel } from '../flight/arcade';
import { length, sub } from '../math';
import { WAVES } from '../waves/waves';
import { defaultTuning } from '../flight/model';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld, startRoam } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import { cityWorld } from '../world/city';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	applyHit,
	createRun,
	grabNow,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import type { Role } from '../waves/waves';
import { defaultGrappleTuning } from './grapple';
import { defaultGuardianTuning, pickGuardian, stepGuardian } from './guardian';

const t = defaultGrappleTuning;
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const passThrough: Graze = (_, after) => ({ state: after, contact: null });

function rules(grapple: boolean): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning, grapple: grapple ? t : null },
			ground: [street],
			step: stepGuardian,
			aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
		},
		foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode }
	};
}

/** The player: G on the listed steps, the stand held once to Battloid, turning at `yaw` from step `turnFrom`. */
function player(script: {
	g?: readonly number[];
	stand?: boolean;
	yaw?: number;
	turnFrom?: number;
}): RunInput {
	let step = -1;
	let held = 0;
	return {
		launch: () => false,
		intent: () => {
			step++;
			const yaw = step >= (script.turnFrom ?? 0) ? (script.yaw ?? 0) : 0;
			return { pitch: 0, yaw, roll: 0, throttle: 0.5, boost: false };
		},
		transform: () => false,
		hold: () => !!script.stand && held++ === 0,
		exit: () => script.g?.includes(step) ?? false,
		fire: () => false,
		foot: () => onFootCode.STAND_STILL
	};
}

function go(run: Run, input: RunInput, n: number, r: RunRules): { run: Run; steps: RunStep[] } {
	const steps: RunStep[] = [];
	for (let i = 0; i < n; i++) {
		const s = stepRun(run, input, r);
		run = s.run;
		steps.push(s);
	}
	return { run, steps };
}

/** A Battloid stood on the street, a foe of `role` 10 m in front of its nose. */
function standoff(role: Role, tier: Tier, grapple = true) {
	const r = rules(grapple);
	const up = go(createRun(r, 'deck'), player({ stand: true }), 60 * 8, r).run;
	expect(up.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	const p = up.craft.position;
	const at = { x: p.x, y: p.y - 2, z: p.z + 10 };
	const foe: Lead = {
		id: 7,
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 1, z: 0, w: 0 },
		moving: false,
		health: createHealth(tier),
		role
	};
	return { run: { ...up, lead: foe, foeSerial: 7 }, r, at };
}

/** Steps 0, 4, 8, …: `n` presses, the first the grab. */
const mash = (n: number) => Array.from({ length: n }, (_, k) => k * 4);

describe('Battloid grapples and throws, in the run (#2313)', () => {
	it('a grunt in front: G grabs it, a few more presses fill the ring and throw it, it lands at half health (#2475)', () => {
		const { run, r, at } = standoff('tactical', 'grunt');
		expect(grabNow(run, r)?.id).toBe(7);
		expect(useOffer(run, r)).toBe('grab');
		const grabbed = go(run, player({ g: [0] }), 2, r);
		expect(grabbed.steps[0]!.grapple).toEqual({ kind: 'grab', at });
		expect(grabbed.run.mode?.grip).toMatchObject({ foe: 7, need: 5 });
		expect(grabbed.run.lead?.grappled).toEqual({ phase: 'held' });
		expect(useOffer(grabbed.run, r)).toBe('wrestle');
		// No getting out on the grab, or on the mash (the ring starts part full, #2418: four presses).
		const out = go(run, player({ g: mash(5) }), 120, r);
		expect(out.steps.some((s) => s.foot?.exited)).toBe(false);
		expect(out.steps.filter((s) => s.grapple?.kind === 'throw')).toHaveLength(1);
		expect(out.steps.filter((s) => s.slammed)).toHaveLength(1);
		expect(out.run.mode?.grip).toBeUndefined();
		// Thrown where the Battloid faces, out in the open the full way, and down.
		const lead = out.run.lead!;
		expect(lead.position.z).toBeCloseTo(at.z + t.range, 3);
		expect(isDown(lead.health)).toBe(false);
		expect(lead.health.left).toBeCloseTo(lead.health.max / 2, 6);
	});

	it('flies an arc over the street on the way', () => {
		const { run, r, at } = standoff('tactical', 'grunt');
		const mid = go(run, player({ g: mash(6) }), 20 + Math.round(t.flightMs / 2 / STEP_MS), r);
		expect(mid.run.lead?.grappled?.phase).toBe('flying');
		expect(mid.run.lead!.position.y).toBeGreaterThan(at.y + t.arc / 2);
	});

	it('the officer comes out hurt, stunned a while, then free', () => {
		const { run, r } = standoff('officer', 'heavy');
		const out = go(run, player({ g: mash(11) }), 60 + Math.round(t.flightMs / STEP_MS), r);
		const lead = out.run.lead!;
		expect(isDown(lead.health)).toBe(false);
		expect(lead.health.left).toBeCloseTo(lead.health.max * (1 - 0.275), 3);
		expect(lead.grappled?.phase).toBe('stunned');
		const after = go(out.run, player({}), Math.round(t.stunMs / STEP_MS) + 5, r);
		expect(after.run.lead?.grappled ?? null).toBeNull();
	});

	it('too few presses in the window: it breaks free and shoves the Battloid back', () => {
		const { run, r } = standoff('officer', 'heavy');
		const z = run.craft.position.z;
		const out = go(run, player({ g: mash(3) }), Math.round(t.windowMs / STEP_MS) + 10, r);
		expect(out.steps.filter((s) => s.grapple?.kind === 'broke')).toHaveLength(1);
		expect(out.run.mode?.grip).toBeUndefined();
		expect(out.run.lead?.grappled ?? null).toBeNull();
		expect(out.run.lead!.health.left).toBe(out.run.lead!.health.max);
		expect(out.run.craft.position.z).toBeLessThan(z - t.shove / 2);
		// Parted past arm's reach (#2418): no grab until the Battloid closes in again.
		const c = out.run.craft.position;
		const f = out.run.lead!.position;
		expect(Math.hypot(f.x - c.x, f.z - c.z)).toBeGreaterThan(t.arm);
		expect(grabNow(out.run, r)).toBeNull();
	});

	it('stopping midway: the ring drains and the foe breaks free well inside the window (#2418)', () => {
		const { run, r } = standoff('armour', 'heavy');
		const out = go(run, player({ g: mash(3) }), Math.round(t.windowMs / 2 / STEP_MS), r);
		expect(out.steps.filter((s) => s.grapple?.kind === 'broke')).toHaveLength(1);
		expect(out.steps.some((s) => s.grapple?.kind === 'throw')).toBe(false);
	});

	it('a held foe is never offered to a second grab: one grip a foe (#2418)', () => {
		const { run, r } = standoff('armour', 'heavy');
		const held = go(run, player({ g: [0] }), 2, r).run;
		expect(held.lead?.grappled).toEqual({ phase: 'held' });
		const mode: { grip?: unknown } = { ...held.mode! };
		delete mode.grip;
		const free = { ...held, mode } as Run;
		expect(grabNow(free, r)).toBeNull();
	});

	it('the boss can’t be held: G shoves the Battloid off, and she is never gripped', () => {
		const { run, r } = standoff('boss', 'leader');
		const z = run.craft.position.z;
		const out = go(run, player({ g: [0] }), 30, r);
		expect(out.steps[0]!.grapple?.kind).toBe('shoved');
		expect(out.run.mode?.grip).toBeUndefined();
		expect(out.run.lead?.grappled ?? null).toBeNull();
		expect(out.run.craft.position.z).toBeLessThan(z - t.shove / 2);
	});

	it('on by default (#2476); `?grapple=off`: the Use gets out as ever, the foe untouched', () => {
		expect(pickGuardian('', 'city')?.grapple).toEqual(t);
		expect(pickGuardian('?grapple=off', 'city')?.grapple).toBeNull();
		const { run, r } = standoff('tactical', 'grunt', false);
		expect(grabNow(run, r)).toBeNull();
		const out = go(run, player({ g: [0] }), 30, r);
		expect(out.steps.some((s) => s.foot?.exited)).toBe(true);
		expect(out.steps.some((s) => s.grapple)).toBe(false);
		expect(out.run.lead?.grappled).toBeUndefined();
	});

	it('the same presses give the same throw, step for step', () => {
		const { run, r } = standoff('tactical', 'grunt');
		const a = go(run, player({ g: mash(6) }), 90, r).run;
		const b = go(run, player({ g: mash(6) }), 90, r).run;
		expect(JSON.stringify(a)).toBe(JSON.stringify(b));
	});
});

/** A second foe of `role` (an officer by default), `ahead` m past the first along the throw. */
function skittle(
	run: Run,
	at: { x: number; y: number; z: number },
	ahead: number,
	role: Role = 'officer',
	tier: Tier = 'heavy'
): Run {
	const pos = { ...at, z: at.z + ahead };
	const foe: Lead = {
		id: 8,
		travelled: 0,
		position: pos,
		before: pos,
		orientation: { x: 0, y: 1, z: 0, w: 0 },
		moving: false,
		health: createHealth(tier),
		role
	};
	return { ...run, waves: { ...(run.waves ?? ({} as never)), escorts: [foe] }, foeSerial: 8 };
}

describe('Battloid grapple, slice 2 part 2 (#2355)', () => {
	it('into a building: it stops short, and the slam lands on the wall’s face', () => {
		const { run, r, at } = standoff('officer', 'heavy');
		const face = at.z + 25;
		const wall = box({ x: at.x, y: at.y, z: face + 10 }, { x: 40, y: 40, z: 10 });
		const walled: RunRules = { ...r, occluders: boxOccluders([wall]) };
		const out = go(run, player({ g: mash(11) }), 60 + Math.round(t.flightMs / STEP_MS), walled);
		const slams = out.steps.flatMap((s) => s.slammed ?? []);
		expect(slams).toHaveLength(1);
		expect(slams[0]!.wall?.z).toBeCloseTo(face, 1);
		expect(slams[0]!.at.z).toBeCloseTo(face - t.wallStop, 1);
		expect(out.run.lead!.health.left).toBeCloseTo(out.run.lead!.health.max * (1 - t.slam.wall), 3);
	});

	it('the slam is the thrower’s, and so is the foe it bowls over (#2428)', () => {
		const { run, r, at } = standoff('tactical', 'grunt');
		const two = { ...skittle(run, at, 20), you: 'ada' };
		const out = go(two, player({ g: mash(6) }), 120, r);
		expect(out.steps.flatMap((s) => s.slammed ?? []).some((s) => s.bowled)).toBe(true);
		expect(out.run.lead!.hitBy).toBe('ada');
		expect(out.run.waves!.escorts[0]!.hitBy).toBe('ada');
	});

	it('out in the open, the slam is on no building', () => {
		const { run, r } = standoff('tactical', 'grunt');
		const out = go(run, player({ g: mash(6) }), 120, r);
		const slams = out.steps.flatMap((s) => s.slammed ?? []);
		expect(slams).toHaveLength(1);
		expect(slams[0]!.wall).toBeUndefined();
	});

	it('thrown into another foe: both go down, stunned, the other takes its share', () => {
		const { run: one, r, at } = standoff('tactical', 'grunt');
		const run = skittle(one, at, 20);
		const out = go(run, player({ g: mash(6) }), 60, r);
		const slams = out.steps.flatMap((s) => s.slammed ?? []);
		expect(slams).toHaveLength(2);
		expect(slams.filter((s) => s.bowled)).toHaveLength(1);
		// The thrown one stopped there, well short of its full flight.
		const thrown = slams.find((s) => !s.bowled)!;
		expect(thrown.at.z).toBeLessThan(at.z + 20);
		expect(thrown.at.y).toBeCloseTo(at.y, 3);
		const other = out.run.waves!.escorts[0] ?? out.run.lead!;
		expect(other.id).toBe(8);
		expect(other.grappled?.phase).toBe('stunned');
		expect(other.health.left).toBeCloseTo(other.health.max * (1 - t.bowled), 3);
	});

	for (const [role, tier] of [
		['boss', 'leader'],
		['siege', 'siege']
	] as const)
		it(`thrown into the ${role}: it stops there, and the ${role} is never knocked down (#2400)`, () => {
			const { run: one, r, at } = standoff('tactical', 'grunt');
			const run = skittle(one, at, 20, role, tier);
			const out = go(run, player({ g: mash(6) }), 120, r);
			const slams = out.steps.flatMap((s) => s.slammed ?? []);
			expect(slams).toHaveLength(1);
			expect(slams[0]!.bowled).toBeUndefined();
			expect(slams[0]!.at.z).toBeLessThan(at.z + 20);
			const big = out.run.waves!.escorts[0]!;
			expect(big.id).toBe(8);
			expect(big.grappled ?? null).toBeNull();
			expect(big.health.left).toBe(big.health.max);
		});

	it('the slam reaches a shot grunt’s hull through what is left of its shield (#2475)', () => {
		const { run, r } = standoff('tactical', 'grunt');
		const shielded: RunRules = { ...r, foeShields: FOE_SHIELDS };
		// Armed, then shot once: its shield dented, its hull whole (#2400). The
		// hull's health alone (a slam of `max`) leaves it standing.
		const armed = { ...run, lead: armFoe(run.lead!, FOE_SHIELDS) };
		const hurt = applyHit(armed, { victim: foeVictim(armed, 0), damage: 1 }, shielded).run;
		const lead = hurt.lead!;
		expect(lead.shield).toBeTruthy();
		expect(lead.health.left).toBe(lead.health.max);
		expect(shieldLeft(lead.shield!, hurt.clock, FOE_SHIELDS.shield)).toBeGreaterThan(0);
		expect(shieldLeft(lead.shield!, hurt.clock, FOE_SHIELDS.shield)).toBeLessThan(
			shieldCapacity(lead.shield!, FOE_SHIELDS.shield)
		);
		const out = go(hurt, player({ g: mash(6) }), 120, shielded);
		expect(out.steps.filter((s) => s.slammed)).toHaveLength(1);
		expect(out.run.lead!.health.left).toBeLessThan(lead.health.max);
	});

	it('the held foe stays in front as the Battloid turns, so the throw goes ahead', () => {
		const { run, r } = standoff('officer', 'heavy');
		// Grab, turn hard for two seconds pressing enough to keep the ring up (#2418), then mash it out.
		const turn = 120;
		const g = [0, 15, 30, 45, 60, 75, 90, 105];
		const held = go(run, player({ g, yaw: 1, turnFrom: 2 }), turn, r);
		expect(held.run.mode?.grip).toBeDefined();
		const c = held.run.craft;
		const h = headingOf(c);
		const f = held.run.lead!.position;
		const ahead = (f.x - c.position.x) * Math.sin(h) + (f.z - c.position.z) * Math.cos(h);
		expect(Math.abs(h)).toBeGreaterThan(1);
		expect(ahead).toBeGreaterThan(5);
		const out = go(held.run, player({ g: mash(10), yaw: 0 }), 50, r);
		expect(out.steps.some((s) => s.grapple?.kind === 'throw')).toBe(true);
		const thrown = out.run.lead!.grappled;
		expect(thrown?.phase).toBe('flying');
		if (thrown?.phase !== 'flying') return;
		const dx = thrown.to.x - c.position.x;
		const dz = thrown.to.z - c.position.z;
		expect(dx * Math.sin(h) + dz * Math.cos(h)).toBeGreaterThan(t.range);
	});

	it('each press of the mash that has not won yet strains', () => {
		const { run, r } = standoff('officer', 'heavy');
		const out = go(run, player({ g: mash(4) }), 20, r);
		expect(out.steps.filter((s) => s.grapple?.kind === 'strain')).toHaveLength(3);
	});
});

describe('the quiet after a throw: the mash never gets the pilot out (#2475)', () => {
	const quiet = Math.round(t.exitQuietMs / STEP_MS);
	const exits = (steps: readonly RunStep[]) => steps.filter((s) => s.foot?.exited).length;
	/** Mashed until the throw: the run just after it. */
	function justThrown() {
		const { run, r } = standoff('tactical', 'grunt');
		const out = go(run, player({ g: mash(5) }), 17, r);
		expect(out.steps.at(-1)!.grapple?.kind).toBe('throw');
		return { run: out.run, r };
	}

	it('presses through the release and on are dropped, and none gets out later; a fresh one does', () => {
		const { run, r } = justThrown();
		const tapping = Array.from({ length: Math.floor((quiet - 2) / 4) }, (_, k) => 2 + k * 4);
		const out = go(run, player({ g: tapping }), quiet + 120, r);
		expect(exits(out.steps)).toBe(0);
		expect(out.run.foot).toBeNull();
		const fresh = go(out.run, player({ g: [0] }), 2, r);
		expect(fresh.steps[0]!.foot?.exited).toBe(true);
	});

	it('ends on the clock: a press just before does nothing, the first one after gets out', () => {
		const { run, r } = justThrown();
		expect(exits(go(run, player({ g: [quiet - 3] }), quiet + 30, r).steps)).toBe(0);
		expect(exits(go(run, player({ g: [quiet + 1] }), quiet + 3, r).steps)).toBe(1);
	});

	it('the Use does not offer Get out while it would do nothing', () => {
		const { run, r } = justThrown();
		expect(useOffer(run, r)).toBeNull();
		expect(useOffer(go(run, player({}), quiet + 1, r).run, r)).toBe('out');
	});

	it('only a grapple starts it: with nothing grabbed the press gets out at once', () => {
		const { run, r } = standoff('tactical', 'grunt');
		const alone = { ...run, lead: null };
		expect(useOffer(alone, r)).toBe('out');
		expect(go(alone, player({ g: [0] }), 1, r).steps[0]!.foot?.exited).toBe(true);
	});
});

describe('the quiet after a grapple that is not won: the mash never gets the pilot out (#2680)', () => {
	const quiet = Math.round(t.exitQuietMs / STEP_MS);
	const exits = (steps: readonly RunStep[]) => steps.filter((s) => s.foot?.exited).length;
	/** Presses every `every` steps from `from`, up to `to`. */
	const tapping = (from: number, to: number, every: number) =>
		Array.from({ length: Math.ceil((to - from) / every) }, (_, k) => from + k * every);
	/** Mashed on through `end` to the last of the quiet, then nothing: no exit, and a fresh press gets out. */
	function staysAboard(run: Run, r: RunRules, every: number, end: number) {
		const last = end + quiet;
		const out = go(run, player({ g: tapping(0, last, every) }), last + 60, r);
		expect(tapping(0, last, every).some((s) => s > end)).toBe(true);
		expect(exits(out.steps)).toBe(0);
		expect(out.run.foot).toBeNull();
		expect(useOffer(out.run, r)).toBe('out');
		expect(exits(go(out.run, player({ g: [0] }), 2, r).steps)).toBe(1);
	}

	for (const role of ['officer', 'armour'] as const)
		for (const every of [20, 24, 30])
			it(`the ${role} breaks free of a press every ${every} steps: the rest of the mash is dropped`, () => {
				const { run, r } = standoff(role, 'heavy');
				const { steps } = go(run, player({ g: tapping(0, 600, every) }), 600, r);
				const end = steps.findIndex((s) => s.grapple?.kind === 'broke');
				expect(end).toBeGreaterThan(0);
				staysAboard(run, r, every, end);
			});

	for (const [role, tier] of [
		['boss', 'leader'],
		['siege', 'siege']
	] as const)
		it(`shoved off the ${role} past its reach: the next press is dropped`, () => {
			const { run, r } = standoff(role, tier);
			const { steps } = go(run, player({ g: [0, 20] }), 30, r);
			expect(steps.filter((s) => s.grapple?.kind === 'shoved')).toHaveLength(2);
			staysAboard(run, r, 20, 20);
		});

	it('the held foe is shot down by another mid-mash: the next press is dropped', () => {
		const { run, r } = standoff('officer', 'heavy');
		const held = go(run, player({ g: [0] }), 10, r).run;
		expect(held.mode?.grip).toBeDefined();
		const downed = applyHit(held, { victim: foeVictim(held, 0), damage: 1e6 }, r).run;
		expect(isDown(downed.lead!.health)).toBe(true);
		staysAboard(downed, r, 20, 0);
	});
});

describe('a blow does the same whether or not its foe was hit before (#2712)', () => {
	/** All the foe has left: its hull and, once it has one, its shield. */
	const vigour = (run: Run, id: number) => {
		const foe = allFoes(run).find((f) => f?.id === id)!;
		return (
			foe.health.left + (foe.shield ? shieldLeft(foe.shield, run.clock, FOE_SHIELDS.shield) : 0)
		);
	};
	/** What foe `id` loses on the step the thrown foe comes down, `shot` with one round first or not. */
	function blow(run: Run, r: RunRules, id: number, shot: boolean): number {
		const slot = allFoes(run).findIndex((f) => f?.id === id);
		let now = shot ? applyHit(run, { victim: foeVictim(run, slot), damage: 0.125 }, r).run : run;
		const input = player({ g: mash(11) });
		for (let i = 0; i < 180; i++) {
			const before = vigour(now, id);
			const s = stepRun(now, input, r);
			now = s.run;
			if (s.slammed) return before - vigour(now, id);
		}
		throw new Error('nothing came down');
	}
	const shields = (r: RunRules): RunRules => ({ ...r, foeShields: FOE_SHIELDS });

	for (const role of ['officer', 'armour'] as const) {
		it(`the ${role} thrown in the open and into a wall`, () => {
			const { run, r, at } = standoff(role, 'heavy');
			const wall = box({ x: at.x, y: at.y, z: at.z + 35 }, { x: 40, y: 40, z: 10 });
			for (const rr of [shields(r), { ...shields(r), occluders: boxOccluders([wall]) }]) {
				const hit = blow(run, rr, 7, true);
				expect(hit).toBeGreaterThan(0);
				expect(blow(run, rr, 7, false)).toBeCloseTo(hit, 6);
			}
		});
	}

	for (const [role, tier] of [
		['officer', 'heavy'],
		['tactical', 'grunt']
	] as const)
		it(`the ${role} knocked down by a thrown one`, () => {
			const { run: one, r, at } = standoff('tactical', 'grunt');
			const run = skittle(one, at, 20, role, tier);
			const hit = blow(run, shields(r), 8, true);
			expect(hit).toBeGreaterThan(0);
			expect(blow(run, shields(r), 8, false)).toBeCloseTo(hit, 6);
		});
});

describe('a pod grabbed while the song has it (#3203)', () => {
	const sites: CassetteSites = {
		stores: [shop(3, { x: -400, y: 0, z: 0 })],
		stereos: [shop(9, { x: 200, y: 0, z: 0 })]
	};

	const layout = cityLayout(7);
	const breach = ceilingBreach(layout);
	const route = leadRoute(breach, boulevardZ(layout, breach));
	const roam = roamRules(roamWorld(layout, cityWorld(layout)));

	/** A Battloid with a pod in front, as the lead or as a wave's escort beside a far lead, and the song's rules. */
	function underSong(slot: 'lead' | 'escort') {
		const { run, r, at } = standoff('tactical', 'grunt');
		const sung: RunRules = {
			...r,
			lead: route,
			roam,
			waves: WAVES,
			cassette: { sites, tops: () => 0, tuning: { ...CASSETTE, leadMs: 0, insertMs: 0 } }
		};
		const pod: Lead = {
			...startRoam({ ...run.lead!, travelled: route.total }, roam),
			walker: { stand: at.y, grounded: true, stride: 0, hopMs: 9000 }
		};
		const place = (foe: Lead): Run => {
			if (slot === 'lead') return { ...run, lead: foe };
			const far = { x: at.x, y: at.y, z: at.z - 900 };
			return {
				...run,
				lead: { ...pod, id: 6, position: far, before: far },
				waves: { ...(run.waves ?? ({} as never)), escorts: [foe] }
			};
		};
		/** Partway along its run to the shop, past the turn and the look. */
		const hold = { x: at.x + 200, y: at.y, z: at.z };
		const way = [{ x: at.x + 60, y: at.y, z: at.z }, hold];
		const caught = transfix(pod, hold, () => 0, CASSETTE, way);
		const running: Lead = {
			...caught,
			transfix: { ...caught.transfix!, ms: CASSETTE.turnMs + CASSETTE.lookMs }
		};
		return { r: sung, pod, running, place };
	}
	const podOf = (run: Run): Lead => allFoes(run).find((f) => f?.id === 7)!;
	/** The furthest (m) the pod is drawn moving in one step, and the furthest it goes between steps. */
	function strides(from: Run, steps: readonly RunStep[]) {
		let at = podOf(from).position;
		return steps.map((s) => {
			const foe = podOf(s.run);
			const gone = length(sub(foe.position, at));
			at = foe.position;
			return { drawn: length(sub(foe.position, foe.before)), gone, step: s };
		});
	}
	const window = Math.round(t.windowMs / STEP_MS) + 60;

	for (const slot of ['lead', 'escort'] as const) {
		for (const presses of [1, 2])
			it(`the ${slot} stays in the hands, and never snaps back to its run once free (${presses} pressed)`, () => {
				const { r, running, place } = underSong(slot);
				const start = place(running);
				const { run, steps } = go(start, player({ g: mash(presses) }), window, r);
				const all = strides(start, steps);
				const broke = all.findIndex((s) => s.step.grapple?.kind === 'broke');
				expect(steps[0]!.grapple?.kind).toBe('grab');
				expect(broke).toBeGreaterThan(0);
				for (const s of all.slice(0, broke)) {
					expect(s.drawn).toBeLessThan(1);
					expect(s.gone).toBeLessThan(1);
				}
				// The tick it breaks free, only the parting; after it, no jump back to the route.
				const parting = t.arm + t.clear;
				expect(all[broke]!.gone).toBeLessThan(parting);
				for (const s of all.slice(broke + 1)) expect(s.gone).toBeLessThan(1);
				expect(podOf(run).grappled ?? null).toBeNull();
			});

		it(`the ${slot} thrown flies and lands with no jump`, () => {
			const { r, running, place } = underSong(slot);
			const start = place(running);
			const { steps } = go(start, player({ g: mash(6) }), 240, r);
			expect(steps.filter((s) => s.grapple?.kind === 'throw')).toHaveLength(1);
			for (const s of strides(start, steps)) {
				expect(s.drawn).toBeLessThan(3);
				expect(s.gone).toBeLessThan(3);
			}
		});

		it(`the song does not take the ${slot} out of a Battloid’s hands`, () => {
			const { r, pod, place } = underSong(slot);
			const grabbed = go(place(pod), player({ g: [0] }), 2, r).run;
			expect(podOf(grabbed).grappled?.phase).toBe('held');
			const playing = playDisc(takeDisc(createCassette(sites), 0), 0, grabbed.clock);
			const heard = go({ ...grabbed, cassette: playing }, player({}), 5, r).run;
			expect(podOf(heard).grappled?.phase).toBe('held');
			expect(podOf(heard).transfix ?? null).toBeNull();
			// Free again, it hears the song as any other.
			const free = go(heard, player({}), window, r).run;
			expect(podOf(free).grappled ?? null).toBeNull();
			expect(podOf(free).transfix?.state).toBe('held');
		});
	}
});
