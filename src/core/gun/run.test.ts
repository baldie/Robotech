import { describe, expect, it } from 'vitest';
import { boxOccluders } from '../world/occlusion';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { DAMAGE, TIERS, type Tier } from '../combat/damage';
import { FOE_SHIELDS } from '../combat/foeShield';
import { shieldLook } from '../collision/shield';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultBattloidTuning, defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { LOOK, lookLimits } from '../guardian/look';
import { createHealth } from '../combat/damage';
import type { Role } from '../waves/waves';
import type { Vec3 } from '../math';
import { leadAlive, type Lead } from '../guide/lead';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { Glass } from '../city/glass';
import type { Building, CityLayout } from '../city/layout';
import { rotateVector } from '../math';
import { aimLimits, clampAim, screenToAim, type Sight } from './aim';
import { fighterAim, GUN, withAimHelp, type Shot } from './gun';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rules(battloid = false, fighterGun = true): RunRules {
	const tuning = battloid
		? { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } }
		: { ...defaultGuardianTuning };
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		occluders: boxOccluders([street]),
		guardian: {
			tuning,
			ground: [street],
			step: stepGuardian,
			aim: gunAim,
			fighterAim: fighterGun ? fighterAim : null
		}
	};
}

/** The intruder hanging still ahead, up the street: +z is the craft's heading. */
const intruder = (tier: Tier = 'leader', z = 300, y = 40): Lead => {
	const at = { x: 0, y, z };
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: false,
		health: createHealth(tier)
	};
};

/**
 * The intruder hanging still `d` m down the walker's gun line (#1032: no aim
 * help, so a round hits only what its line passes through).
 */
const sighted = (run: Run, tier: Tier = 'leader', d = 300): Lead => {
	const { origin, direction } = gunAim(run.craft, run.mode?.stand ?? 0);
	const lead = intruder(tier);
	const at = {
		x: origin.x + direction.x * d,
		y: origin.y + direction.y * d,
		z: origin.z + direction.z * d
	};
	return { ...lead, position: at, before: at };
};

function pilot(opts: { transform?: number[]; hold?: number[]; fire: (i: number) => boolean }) {
	let i = 0;
	let t = 0;
	let s = 0;
	const input: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		transform: () => (opts.transform ?? []).includes(t++),
		hold: () => (opts.hold ?? []).includes(s++),
		fire: () => opts.fire(i++)
	};
	return input;
}

function play(run: Run, input: RunInput, n: number, r: RunRules) {
	let shots = 0;
	const events: string[] = [];
	for (let k = 0; k < n; k++) {
		const step = stepRun(run, input, r);
		run = step.run;
		shots += step.gun?.shots.length ?? 0;
		events.push(...(step.gun?.events ?? []).map(String));
	}
	return { run, shots, events };
}

describe('the gun pod in the run (#220)', () => {
	it('fires nothing in Fighter with the Fighter gun off (?fightergun=off)', () => {
		const r = rules(false, false);
		const out = play(createRun(r, 'deck'), pilot({ fire: () => true }), 120, r);
		expect(out.run.mode?.form).toBe('fighter');
		expect(out.shots).toBe(0);
	});

	it('fires nothing while the legs are still coming down, nor folding back up', () => {
		const r = rules();
		const out = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => true }), 20, r);
		expect(out.run.mode?.progress).toBeGreaterThan(0);
		expect(out.run.mode?.progress).toBeLessThan(1);
		expect(out.shots).toBe(0);
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		const folding = play(landed.run, pilot({ transform: [0], fire: () => true }), 20, r);
		expect(folding.run.mode?.form).toBe('fighter');
		expect(folding.run.mode?.progress).toBeGreaterThan(0);
		expect(folding.shots).toBe(0);
	});

	it('in Guardian, held for a second: twenty rounds', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		expect(landed.run.mode).toMatchObject({ form: 'guardian', progress: 1 });
		const out = play(landed.run, pilot({ fire: () => true }), 60, r);
		expect(out.shots).toBe(20);
	});

	it('wears a grunt down to its kill, through the damage model, in Guardian (48 rounds, #638)', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		const armed = { ...landed.run, lead: sighted(landed.run, 'grunt') };
		const out = play(armed, pilot({ fire: () => true }), 60 * 4, r);
		expect(out.events[0]).toBe('hit');
		expect(out.events).toContain('smoking');
		expect(out.events.filter((e) => e === 'killed')).toHaveLength(1);
		expect(out.events).toHaveLength(TIERS.grunt / DAMAGE.round);
		expect(leadAlive(out.run.lead)).toBe(false);
	});

	it("takes a shielded grunt's shield first, then its hull: still 48 rounds to the kill (#796)", () => {
		const r = { ...rules(), foeShields: FOE_SHIELDS };
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		let run: Run = { ...landed.run, lead: sighted(landed.run, 'grunt') };
		const input = pilot({ fire: () => true });
		let hullSteps = 0;
		let lit = false;
		const events: string[] = [];
		for (let k = 0; k < 60 * 4; k++) {
			const step = stepRun(run, input, r);
			run = step.run;
			events.push(...(step.gun?.events ?? []).map(String));
			if (step.gun?.hull) hullSteps++;
			if (run.lead?.shield && shieldLook(run.lead.shield, run.clock, FOE_SHIELDS.shield).flare > 0)
				lit = true;
		}
		expect(lit).toBe(true);
		// The shield's 16 rounds raise no hull events; the hull's 32 do, the last the kill.
		expect(events).toHaveLength(TIERS.grunt / DAMAGE.round - 16);
		expect(events.at(-1)).toBe('killed');
		expect(hullSteps).toBeGreaterThan(0);
		expect(leadAlive(run.lead)).toBe(false);
	});

	it('leaves the foes bare with ?foeshields=off: no shield, no hull bursts (#796)', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		let run: Run = { ...landed.run, lead: sighted(landed.run, 'grunt') };
		const input = pilot({ fire: () => true });
		for (let k = 0; k < 60; k++) {
			const step = stepRun(run, input, r);
			run = step.run;
			expect(step.gun?.hull).toBeUndefined();
		}
		expect(run.lead?.shield).toBeUndefined();
	});

	it('says what its rounds landed on: the shield, then the hull; bare metal with no shields; a miss nothing (#3128)', () => {
		const heard = (foeShields: boolean, aside = 0) => {
			const r = { ...rules(), ...(foeShields ? { foeShields: FOE_SHIELDS } : {}) };
			const down = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
			const lead = sighted(down.run, 'grunt');
			const at = { ...lead.position, x: lead.position.x + aside };
			let run: Run = { ...down.run, lead: { ...lead, position: at, before: at } };
			const input = pilot({ fire: () => true });
			const on: string[] = [];
			let fired = 0;
			for (let k = 0; k < 60 * 4; k++) {
				const step = stepRun(run, input, r);
				run = step.run;
				fired += step.gun?.shots.length ?? 0;
				for (const l of step.gun?.landed ?? []) {
					expect(l.at).toEqual(at);
					on.push(l.on);
				}
			}
			expect(fired).toBeGreaterThan(48);
			return on;
		};
		const bare = Array<string>(32).fill('hull');
		// 48 rounds to the kill, and none after it: a wreck rings for nobody.
		expect(heard(true)).toEqual([...Array<string>(16).fill('shield'), ...bare]);
		expect(heard(false)).toEqual([...Array<string>(16).fill('hull'), ...bare]);
		expect(heard(true, 60)).toEqual([]);
	});

	it('the same gun in Battloid', () => {
		const r = rules(true);
		const up = play(
			createRun(r, 'deck'),
			pilot({ transform: [0], hold: [240], fire: () => false }),
			240 + 120,
			r
		);
		expect(up.run.mode).toMatchObject({ form: 'battloid', stand: 1 });
		const out = play({ ...up.run, lead: sighted(up.run) }, pilot({ fire: () => true }), 60, r);
		expect(out.shots).toBe(20);
		expect(out.events.length).toBeGreaterThan(15);
	});

	it('in Fighter (#547), held for a second: twenty rounds, down the nose from the pod', () => {
		const r = rules();
		const start = createRun(r, 'deck');
		let run = start;
		const input = pilot({ fire: () => true });
		const shots: Shot[] = [];
		for (let k = 0; k < 60; k++) {
			const step = stepRun(run, input, r);
			run = step.run;
			shots.push(...(step.gun?.shots ?? []));
		}
		expect(run.mode).toMatchObject({ form: 'fighter', progress: 0 });
		expect(shots).toHaveLength(20);
		// Level, heading +z: every round runs on along the nose, beside and below the pivot.
		for (const s of shots) {
			expect(s.lands).toBe('none');
			expect(s.to.x).toBeCloseTo(fighterAim(start.craft).origin.x, 1);
			expect(s.to.z).toBeGreaterThan(start.craft.position.z + GUN.range);
			// Carrying the craft's speed: faster than a walker's round over the same range.
			expect(s.travelMs).toBeLessThan((GUN.range / GUN.roundSpeed) * 1000);
		}
	});

	it('wears the intruder down from Fighter, through the same damage model (#547)', () => {
		const r = rules();
		const start = createRun(r, 'deck');
		const ahead = intruder('leader', start.craft.position.z + 700, start.craft.position.y);
		const out = play({ ...start, lead: ahead }, pilot({ fire: () => true }), 60, r);
		expect(out.run.mode?.form).toBe('fighter');
		expect(out.events[0]).toBe('hit');
		expect(out.events.length).toBeGreaterThan(10);
	});

	it('misses an intruder off to the side: the player turns to aim', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		const aside = { ...intruder(), position: { x: 200, y: 40, z: 300 } };
		const out = play({ ...landed.run, lead: aside }, pilot({ fire: () => true }), 60, r);
		expect(out.shots).toBe(20);
		expect(out.events).toEqual([]);
	});

	it('reaches no further than its range', () => {
		const r = rules();
		const landed = play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r);
		const far = intruder('leader', GUN.range + 200);
		const out = play({ ...landed.run, lead: far }, pilot({ fire: () => true }), 120, r);
		expect(out.events).toEqual([]);
	});
});

describe('the gun pod in space (#855)', () => {
	/** Space's rules: no Guardian, and the Fighter's gun down the nose unless `?mousefire=off`. */
	function space(on = true): RunRules {
		return { ...rules(), guardian: null, spaceGun: on ? fighterAim : null };
	}
	/**
	 * The space intruder hanging still ahead in the chase, 800 m off: past the
	 * mission's wait distance (it holds there) and inside the gun's range.
	 */
	const chasing = (run: Run, z: number): Run => ({
		...run,
		mission: {
			...run.mission,
			phase: 'chase',
			intruder: {
				position: { x: run.craft.position.x, y: run.craft.position.y, z },
				orientation: { x: 0, y: 0, z: 0, w: 1 },
				visible: true
			}
		}
	});

	it('held for a second in Fighter: twenty rounds, down the nose from the pod', () => {
		const r = space();
		const start = createRun(r, 'deck');
		expect(start.mode).toBeNull();
		const out = play(start, pilot({ fire: () => true }), 60, r);
		expect(out.shots).toBe(20);
	});

	it('fires nothing with ?mousefire=off', () => {
		const r = space(false);
		const out = play(createRun(r, 'deck'), pilot({ fire: () => true }), 60, r);
		expect(out.shots).toBe(0);
	});

	it('wears the space intruder down, never below 1, as the missiles do', () => {
		const r = space();
		const start = createRun(r, 'deck');
		let run = chasing(start, start.craft.position.z + 800);
		let hits = 0;
		const input = pilot({ fire: () => true });
		for (let k = 0; k < 60 * 30; k++) {
			const step = stepRun(chasing(run, run.craft.position.z + 800), input, r);
			run = step.run;
			hits += step.gun?.events.length ?? 0;
		}
		expect(hits).toBeGreaterThan(0);
		expect(run.intruderHealth.left).toBe(1);
	});

	it('misses the space intruder just outside its sphere (#1032): no cone round the nose', () => {
		const r = space();
		const start = createRun(r, 'deck');
		const side = fighterAim(start.craft).origin.x - start.craft.position.x;
		let run = start;
		let hits = 0;
		const input = pilot({ fire: () => true });
		const beside = (at: Run): Run => {
			const c = chasing(at, at.craft.position.z + 800);
			const i = c.mission.intruder!;
			const x = at.craft.position.x + side + GUN.targetRadius + 1;
			return {
				...c,
				mission: { ...c.mission, intruder: { ...i, position: { ...i.position, x } } }
			};
		};
		for (let k = 0; k < 60 * 3; k++) {
			const step = stepRun(beside(run), input, r);
			run = step.run;
			hits += step.gun?.events.length ?? 0;
		}
		expect(hits).toBe(0);
	});
});

describe('no aim help (#1032): a round hits only what its line passes through', () => {
	type Mode = 'guardian' | 'battloid' | 'fighter';
	/** A run in `mode`, ready to fire, and the gun's line there. */
	function ready(mode: Mode, help = false) {
		const base = rules(mode === 'battloid');
		const r = help ? { ...base, gun: withAimHelp() } : base;
		const deck = createRun(r, 'deck');
		if (mode === 'fighter') {
			const { origin, direction } = fighterAim(deck.craft);
			return { r, run: deck, origin, direction, d: 700 };
		}
		const run = play(
			deck,
			pilot({ transform: [0], hold: mode === 'battloid' ? [240] : [], fire: () => false }),
			mode === 'battloid' ? 360 : 240,
			r
		).run;
		const { origin, direction } = gunAim(run.craft, run.mode?.stand ?? 0);
		return { r, run, origin, direction, d: 300 };
	}
	/** Every kind of foe the gun can be pointed at: the lead in each role, a heavy, an escort. */
	const kinds: readonly { name: string; tier: Tier; role?: Role; escort?: boolean }[] = [
		{ name: 'the city intruder', tier: 'leader' },
		{ name: 'a wave grunt', tier: 'grunt', role: 'tactical' },
		{ name: 'an officer', tier: 'heavy', role: 'officer' },
		{ name: 'the boss', tier: 'leader', role: 'boss' },
		{ name: 'an escort (a Regult beside the lead)', tier: 'grunt', role: 'tactical', escort: true }
	];
	function foeAt(at: Vec3, tier: Tier, role?: Role): Lead {
		return { ...intruder(tier), position: at, before: at, ...(role ? { role } : {}) };
	}
	/** Fires for 0.75 s at a foe `side` m right of the line and `up` m above it: its hits. */
	function hitsOn(
		mode: Mode,
		kind: (typeof kinds)[number],
		side: number,
		up: number,
		help = false
	) {
		const { r, run, origin, direction, d } = ready(mode, help);
		const at = {
			x: origin.x + direction.x * d + side,
			y: origin.y + direction.y * d + up,
			z: origin.z + direction.z * d
		};
		const foe = foeAt(at, kind.tier, kind.role);
		// The escort's lead stands far off to the side, never on the line.
		const armed: Run = kind.escort
			? {
					...run,
					lead: foeAt({ x: at.x + 400, y: at.y, z: at.z }, 'leader'),
					waves: { index: 0, phase: 'fighting', phaseMs: 0, escorts: [foe] }
				}
			: { ...run, lead: foe };
		const out = play(armed, pilot({ fire: () => true }), 45, r);
		expect(out.shots).toBeGreaterThan(10);
		return out.events.filter((e) => e === 'hit').length;
	}
	const modes: readonly Mode[] = ['guardian', 'battloid', 'fighter'];
	for (const mode of modes) {
		for (const kind of kinds) {
			it(`${mode}, ${kind.name}: hits inside the sphere, misses just outside it`, () => {
				expect(hitsOn(mode, kind, GUN.targetRadius - 1, 0)).toBeGreaterThan(0);
				expect(hitsOn(mode, kind, GUN.targetRadius + 1, 0)).toBe(0);
				expect(hitsOn(mode, kind, -(GUN.targetRadius + 1), 0)).toBe(0);
			});
		}
	}
	it('a walker no longer finds a foe above its line (the old 40-degree cone), unless ?aimhelp=on', () => {
		const kind = kinds[0]!;
		for (const mode of ['guardian', 'battloid'] as const) {
			expect(hitsOn(mode, kind, 0, GUN.targetRadius + 1)).toBe(0);
			expect(hitsOn(mode, kind, 0, 60)).toBe(0);
			expect(hitsOn(mode, kind, 0, 60, true)).toBeGreaterThan(0);
		}
	});
	it('Fighter no longer finds a foe 3 degrees off the nose, unless ?aimhelp=on', () => {
		const kind = kinds[0]!;
		const off = 700 * Math.tan((3 * Math.PI) / 180);
		expect(hitsOn('fighter', kind, off, 0)).toBe(0);
		expect(hitsOn('fighter', kind, off, 0, true)).toBeGreaterThan(0);
	});
	it('a round lands on the foe its line passes through, not one nearer the line by angle', () => {
		const { r, run, origin, direction } = ready('guardian');
		const on = (d: number, side: number) => ({
			x: origin.x + direction.x * d + side,
			y: origin.y + direction.y * d,
			z: origin.z + direction.z * d
		});
		// Close by, the line runs through its sphere, though wide of its middle by angle...
		const near = foeAt(on(40, GUN.targetRadius - 1), 'leader', 'tactical');
		// ...and far off, nearer the line by angle, but outside its sphere.
		const far = foeAt(on(400, GUN.targetRadius + 1), 'leader', 'tactical');
		const armed: Run = {
			...run,
			lead: far,
			waves: { index: 0, phase: 'fighting', phaseMs: 0, escorts: [near] }
		};
		const out = play(armed, pilot({ fire: () => true }), 60, r);
		expect(out.events.filter((e) => e === 'hit').length).toBeGreaterThan(0);
		expect(out.run.lead?.health.left).toBe(far.health.left);
		expect(out.run.waves?.escorts[0]?.health.left).toBeLessThan(near.health.left);
	});
});

describe('aiming with the mouse (#397)', () => {
	// A 16:9 landscape screen at the game's fov (render/scene).
	const lens = { fov: 0.83, aspect: 16 / 9, vertical: true };
	const limits = aimLimits(lens);
	const sightAt = (x: number, y: number): Sight => ({
		point: clampAim(screenToAim({ x, y }, lens), limits),
		limits
	});
	const aiming = (sight: Sight | null, fire = true, yaw = 0): RunInput => ({
		launch: () => false,
		intent: () => ({ pitch: 0, yaw, roll: 0, throttle: 0.5, boost: false }),
		fire: () => fire,
		aim: () => sight
	});
	function shotsOf(run: Run, input: RunInput, n: number, r: RunRules): Shot[] {
		const out: Shot[] = [];
		for (let k = 0; k < n; k++) {
			const step = stepRun(run, input, r);
			run = step.run;
			out.push(...(step.gun?.shots ?? []));
		}
		return out;
	}
	const landed = () => {
		const r = rules();
		return {
			r,
			run: play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r).run
		};
	};

	it('without a sight (?mouseaim=off, touch, a pad) it is exactly today', () => {
		const { r, run } = landed();
		const today = play(run, pilot({ fire: () => true }), 120, r).run;
		const off = play(run, aiming(null), 120, r).run;
		expect(off).toEqual(today);
	});

	it('Fighter ignores the mouse, wherever it is', () => {
		const r = rules();
		const start = createRun(r, 'deck');
		const plain = play(start, aiming(null, false), 120, r).run;
		const wide = play(start, aiming(sightAt(1, -1), false), 120, r).run;
		expect(wide.mode?.form).toBe('fighter');
		expect(wide.craft).toEqual(plain.craft);
	});

	it('at the middle of the screen the machine holds its heading', () => {
		const { r, run } = landed();
		const held = play(run, aiming(sightAt(0.2, 0), false), 120, r).run;
		expect(held.craft.orientation).toEqual(run.craft.orientation);
	});

	it('at the side edge the machine turns after it at its full rate; the arrows still turn', () => {
		const { r, run } = landed();
		const heading = (q: Run['craft']['orientation']) => {
			const f = rotateVector(q, { x: 0, y: 0, z: 1 });
			return Math.atan2(f.x, f.z);
		};
		const after = play(run, aiming(sightAt(1, 0), false), 60, r).run;
		const turned = heading(after.craft.orientation) - heading(run.craft.orientation);
		// Right, at its own full turn rate at most (#768: was under half).
		const full = (defaultGuardianTuning.turnRate * Math.PI) / 180;
		expect(turned).toBeGreaterThan(full / 2);
		expect(turned).toBeLessThanOrEqual(full * 1.001);
		const arrows = play(run, aiming(sightAt(0, 0), false, -1), 60, r).run;
		expect(heading(arrows.craft.orientation)).toBeLessThan(heading(run.craft.orientation) - 0.5);
	});

	it('a round aimed up breaks a pane well above the old level line', () => {
		const { r: base, run } = landed();
		// A curtain-walled tower across the street ahead, its near wall 100 m on.
		const z0 = Math.round(run.craft.position.z) + 100;
		const tower: Building = {
			lot: { x0: -30, x1: 30, z0, z1: z0 + 30 },
			archetype: 'block',
			roof: 'bare',
			parapet: false,
			parts: [
				{
					x0: -30,
					x1: 30,
					z0,
					z1: z0 + 30,
					y0: 0,
					y1: 120,
					shape: 'box',
					facade: 'curtain',
					color: 0,
					shops: false
				}
			]
		} as Building;
		const wall = box({ x: 0, y: 60, z: z0 + 15 }, { x: 30, y: 60, z: 15 });
		const r: RunRules = {
			...base,
			occluders: boxOccluders([street, wall]),
			guardian: { ...base.guardian!, ground: [street, wall] }
		};
		const level = shotsOf(run, aiming(null), 3, r)[0]!;
		const up = shotsOf(run, aiming(sightAt(0, -0.8)), 3, r)[0]!;
		expect(level.lands).toBe('world');
		expect(up.lands).toBe('world');
		expect(up.to.z).toBeCloseTo(z0, 3);
		expect(up.to.y).toBeGreaterThan(level.to.y + 20);
		const glass = new Glass({ buildings: [tower] } as unknown as CityLayout, { lowPower: false });
		expect(glass.hit('round', up.to, 0)).toBeGreaterThan(0);
		const broken = glass.due(Infinity);
		expect(broken.length).toBeGreaterThan(0);
		for (const b of broken) expect(b.pane.y).toBeGreaterThan(level.to.y + 15);
	});

	it('and one aimed down lands short of where the level line would', () => {
		const { r, run } = landed();
		const down = shotsOf(run, aiming(sightAt(0, 0.6)), 3, r)[0]!;
		expect(down.lands).toBe('world');
		expect(down.to.y).toBeCloseTo(0, 3);
	});
});

describe('looking up and down (#546)', () => {
	const lens = { fov: 0.83, aspect: 16 / 9, vertical: true };
	const limits = aimLimits(lens);
	const sightAt = (x: number, y: number): Sight => ({
		point: clampAim(screenToAim({ x, y }, lens), limits),
		limits
	});
	const looking = (stick: number, sight: Sight | null = null, fire = false): RunInput => ({
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		fire: () => fire,
		aim: () => sight,
		look: () => stick
	});
	const withLook = (on = true): RunRules => {
		const r = rules();
		return { ...r, guardian: { ...r.guardian!, look: on ? LOOK : null } };
	};
	const landed = (r: RunRules) =>
		play(createRun(r, 'deck'), pilot({ transform: [0], fire: () => false }), 240, r).run;

	it('the stick held up tilts the view to its limit and no further; down, to the other', () => {
		const r = withLook();
		const run = landed(r);
		expect(run.look ?? 0).toBe(0);
		const { min, max } = lookLimits();
		expect(play(run, looking(1), 300, r).run.look).toBe(max);
		expect(play(run, looking(-1), 300, r).run.look).toBe(min);
	});

	it('the reticle at the top of its cone tilts it up; in the middle, not at all', () => {
		const r = withLook();
		const run = landed(r);
		expect(play(run, looking(0, sightAt(0, -1)), 30, r).run.look).toBeGreaterThan(0.1);
		expect(play(run, looking(0, sightAt(0, 1)), 30, r).run.look).toBeLessThan(-0.1);
		expect(play(run, looking(0, sightAt(0, -0.3)), 30, r).run.look ?? 0).toBe(0);
	});

	it('the gun’s line tilts with the view: a round goes up at the roofs', () => {
		const r = withLook();
		const run = landed(r);
		const up = play(run, looking(1), 60, r).run;
		// The pitch of a round's flight, from the seat's eye to where it went.
		const pitchOf = (from: Run) => {
			const step = stepRun(from, looking(0, null, true), r);
			const shot = step.gun!.shots[0]!;
			const o = gunAim(step.run.craft, step.run.mode!.stand).origin;
			return Math.atan2(shot.to.y - o.y, Math.hypot(shot.to.x - o.x, shot.to.z - o.z));
		};
		expect(pitchOf(run)).toBeCloseTo(0, 6);
		expect(up.look).toBeGreaterThan(0.5);
		expect(pitchOf(up)).toBeCloseTo(up.look!, 6);
	});

	it('the fighter never tilts, and eases level again once it is one', () => {
		const r = withLook();
		const start = createRun(r, 'deck');
		expect(play(start, looking(1), 60, r).run.look ?? 0).toBe(0);
		const up = play(landed(r), looking(1), 60, r).run;
		expect(up.look).toBeGreaterThan(0.5);
		const back = play(up, { ...looking(1), transform: () => true }, 1, r).run;
		expect(back.mode?.form).toBe('fighter');
		expect(play(back, looking(1), 120, r).run.look ?? 0).toBe(0);
	});

	it('?looktilt=off: the stick and the reticle leave it level', () => {
		const r = withLook(false);
		const run = landed(r);
		expect(play(run, looking(1, sightAt(0, -1)), 120, r).run.look ?? 0).toBe(0);
	});
});
