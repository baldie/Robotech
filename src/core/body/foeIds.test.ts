/**
 * Every saved reference to a foe goes by its stable id (#1540), never by its
 * slot in `allFoes`: a wave's list shifts when a foe goes down (stepWaves
 * drops it, and moves an escort up to lead), and a round, a missile or a lock
 * still in the air must stay with the foe it was fired at. A round whose foe
 * is gone flies on and hits only what it really meets.
 */
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createHealth, type Tier } from '../combat/damage';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { fighterAim } from '../gun/gun';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Lead } from '../guide/lead';
import type { Vec3 } from '../math';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { WAVES } from '../waves/waves';
import { boxOccluders } from '../world/occlusion';
import { createMien, facing, MIEN } from '../foes/mien';
import { allFoes, foeById, slotOf, stampFoes } from './foes';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const breach = ceilingBreach(cityLayout(7));

function rules(): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 60, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		occluders: boxOccluders([street]),
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim,
			fighterAim
		},
		missiles: true,
		arrival: breach,
		waves: WAVES
	};
}

/** A foe hanging still at `at`, with `left` health of its tier's. */
function foeAt(at: Vec3, tier: Tier = 'grunt', left?: number): Lead {
	const health = createHealth(tier);
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: false,
		health: left === undefined ? health : { ...health, left },
		role: 'tactical'
	};
}

function input(opts: {
	transform?: number[];
	fire?: (i: number) => boolean;
	missile?: number[];
}): RunInput {
	let t = 0;
	let f = 0;
	let m = 0;
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.3, boost: false }),
		transform: () => (opts.transform ?? []).includes(t++),
		fire: () => opts.fire?.(f++) ?? false,
		missile: () => (opts.missile ?? []).includes(m++)
	};
}

function play(run: Run, inp: RunInput, n: number, r: RunRules): Run {
	for (let k = 0; k < n; k++) run = stepRun(run, inp, r).run;
	return run;
}

/** The walker landed in Guardian, its gun line's origin and direction. */
function guardian(r: RunRules) {
	const run = play(createRun(r, 'deck'), input({ transform: [0] }), 240, r);
	expect(run.mode).toMatchObject({ form: 'guardian', progress: 1 });
	return { run, ...gunAim(run.craft, run.mode?.stand ?? 0) };
}

const along = (o: Vec3, d: Vec3, k: number, side = 0): Vec3 => ({
	x: o.x + d.x * k + side,
	y: o.y + d.y * k,
	z: o.z + d.z * k
});

/** `foe`'s health now, found where it hangs, whatever its slot. */
const healthOf = (run: Run, foe: Lead) =>
	allFoes(run).find((f) => f && f.position.x === foe.position.x && f.position.z === foe.position.z)
		?.health.left;

describe('a round in the air stays with the foe it was fired at (#1540)', () => {
	/**
	 * Three foes 300 m out: `target` on the gun's line, nearly down, the other
	 * two 400 m either side of it. The trigger is held until it falls, then let
	 * go; the rounds still in the air must hit nobody else.
	 */
	function killWithRoundsInFlight(targetSlot: 0 | 1) {
		const r = rules();
		const { run, origin, direction } = guardian(r);
		const on = foeAt(along(origin, direction, 300), 'grunt', 0.01);
		const left = foeAt(along(origin, direction, 300, -400));
		const right = foeAt(along(origin, direction, 300, 400));
		// The target is the lead (slot 0) or the first escort (slot 1).
		const lineup = targetSlot === 0 ? [on, left, right] : [left, on, right];
		const armed: Run = {
			...run,
			lead: lineup[0]!,
			waves: { index: 1, phase: 'fighting', phaseMs: 0, escorts: lineup.slice(1) }
		};
		let cur = armed;
		let held = true;
		let inFlightAtKill = 0;
		const struck: Vec3[] = [];
		for (let k = 0; k < 120; k++) {
			const step = stepRun(cur, input({ fire: () => held }), r);
			cur = step.run;
			for (const e of step.events ?? [])
				if (e.kind === 'hit' && (e.at.x !== on.position.x || e.at.z !== on.position.z))
					struck.push(e.at);
			if (held && !allFoes(cur).some((f) => f?.position === on.position && f.health.left > 0)) {
				held = false;
				inFlightAtKill = cur.gun!.rounds.length;
			}
		}
		return { r, armed, cur, left, right, on, inFlightAtKill, struck };
	}

	it('kills an escort with rounds in flight: no other foe takes a hit', () => {
		const out = killWithRoundsInFlight(1);
		expect(out.inFlightAtKill).toBeGreaterThan(0);
		expect(healthOf(out.cur, out.left)).toBe(out.left.health.left);
		expect(healthOf(out.cur, out.right)).toBe(out.right.health.left);
		expect(out.struck).toEqual([]);
	});

	it('kills the lead with rounds in flight: the escort moved up to lead takes none of them', () => {
		const out = killWithRoundsInFlight(0);
		expect(out.inFlightAtKill).toBeGreaterThan(0);
		// The escort was moved up: it is the lead now.
		expect(out.cur.lead?.position).toEqual(out.left.position);
		expect(healthOf(out.cur, out.left)).toBe(out.left.health.left);
		expect(healthOf(out.cur, out.right)).toBe(out.right.health.left);
		expect(out.struck).toEqual([]);
	});

	it('gives every foe its own id, kept through a promotion', () => {
		const out = killWithRoundsInFlight(0);
		const ids = allFoes(out.cur).map((f) => f?.id);
		expect(ids.every((id) => typeof id === 'number')).toBe(true);
		expect(new Set(ids).size).toBe(ids.length);
		// The lead now is the old first escort, under the id it had as an escort.
		const first = stepRun(out.armed, input({}), out.r).run;
		expect(out.cur.lead?.id).toBe(first.waves!.escorts[0]!.id);
	});
});

describe('a missile or a lock stays with the foe it was fired at (#1540)', () => {
	/**
	 * In Fighter: `on` dead ahead, nearly down, `off` 15 degrees off the nose,
	 * well inside the lock's hold cone, and a third far out to the side.
	 */
	function setup() {
		const r = rules();
		const run = createRun(r, 'deck');
		const on = foeAt({ x: 0, y: 60, z: 700 }, 'grunt', 0.01);
		const off = foeAt({ x: 190, y: 60, z: 700 }, 'heavy');
		const far = foeAt({ x: -1500, y: 60, z: 700 });
		const armed: Run = {
			...run,
			lead: far,
			waves: { index: 1, phase: 'fighting', phaseMs: 0, escorts: [on, off] }
		};
		return { r, armed, on, off, far };
	}

	it('kills the locked foe with the salvo in flight: the rest fly on and hit nobody else', () => {
		const { r, armed, on, off, far } = setup();
		const locked = play(armed, input({}), 60, r);
		expect(locked.missiles?.lock.locked).toBe(true);
		let cur = locked;
		let killedWithLive = 0;
		for (let k = 0; k < 60 * 6; k++) {
			const step = stepRun(cur, input({ missile: [0] }), r);
			cur = step.run;
			if (!killedWithLive && (healthOf(cur, on) ?? 0) <= 0)
				killedWithLive = cur.missiles!.slots.filter((m) => m.live).length;
		}
		expect(healthOf(cur, on) ?? 0).toBeLessThanOrEqual(0);
		expect(killedWithLive).toBeGreaterThan(0);
		expect(healthOf(cur, off)).toBe(off.health.left);
		expect(healthOf(cur, far)).toBe(far.health.left);
	});

	it('a lock on a foe that goes down is gone: it builds again on the next, from nothing', () => {
		const { r, armed, on } = setup();
		const locked = play(armed, input({}), 60, r);
		expect(locked.missiles?.lock.locked).toBe(true);
		// The locked foe goes down (any weapon): the next step's lock is not on the other.
		const escorts = locked.waves!.escorts.map((f) =>
			f.position === on.position ? { ...f, health: { ...f.health, left: 0 } } : f
		);
		const killed: Run = { ...locked, waves: { ...locked.waves!, escorts } };
		const after = stepRun(killed, input({}), r).run;
		expect(after.missiles?.lock.locked).toBe(false);
		expect(after.missiles?.lock.progress).toBeLessThan(0.1);
	});
});

describe('foe ids (#1540)', () => {
	const a = foeAt({ x: 0, y: 0, z: 100 });
	const b = foeAt({ x: 50, y: 0, z: 100 });
	const c = foeAt({ x: -50, y: 0, z: 100 });
	const holder: { lead: Lead; waves: { escorts: Lead[] }; foeSerial?: number } = {
		lead: a,
		waves: { escorts: [b, c] }
	};

	it('stamps each foe once, in slot order, and re-ids a copy of another', () => {
		const once = stampFoes(holder);
		expect(allFoes(once).map((f) => f!.id)).toEqual([1, 2, 3]);
		expect(once.foeSerial).toBe(3);
		expect(stampFoes(once)).toBe(once);
		// A record copied from another (same id) takes the next, never the other's.
		const copied = stampFoes({ ...once, waves: { escorts: [once.waves.escorts[0]!, once.lead!] } });
		expect(allFoes(copied).map((f) => f!.id)).toEqual([1, 2, 4]);
		// A foe that left never gives its id to a new one.
		const later = stampFoes({
			...once,
			lead: null,
			waves: { escorts: [foeAt({ x: 9, y: 0, z: 9 })] }
		});
		expect(later.waves.escorts[0]!.id).toBe(4);
	});

	it('finds a foe by id after its slot shifts', () => {
		const once = stampFoes(holder);
		const shifted = {
			...once,
			lead: once.waves.escorts[0]!,
			waves: { escorts: [once.waves.escorts[1]!] }
		};
		expect(foeById(shifted, 2)).toBe(once.waves.escorts[0]);
		expect(slotOf(allFoes(shifted), 3)).toBe(1);
		expect(foeById(shifted, 1)).toBeNull();
	});

	it('a talk faces the foe it is with, by id, after the slots shift', () => {
		const once = stampFoes(holder);
		const talking: Lead = {
			...once.waves.escorts[1]!,
			mien: {
				...createMien(0, MIEN),
				hold: 'talk',
				holdMs: 1000,
				talk: { with: 2, point: { x: 0, y: 0, z: 0 }, ms: 0, gesture: 'nod' }
			}
		};
		// The lead (id 1) went down; id 2 moved up to lead, at slot 0.
		const foes = [once.waves.escorts[0]!, talking];
		expect(facing(talking, foes)).toEqual(b.position);
	});
});
