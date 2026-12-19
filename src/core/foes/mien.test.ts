import { stepCuriosity } from './curiosity';
import { createShield } from '../collision/shield';
import { describe, expect, it } from 'vitest';
import { createHealth } from '../combat/damage';
import { cityLayout } from '../city/layout';
import { EXPERIMENTS } from '../experiments';
import { createAlert, type Alert } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry } from '../guide/roam';
import { STEP_MS } from '../loop';
import { rotateVector, type Vec3 } from '../math';
import { cityWorld } from '../world/city';
import {
	converse,
	createMien,
	facing,
	gazeTarget,
	gestureOf,
	holding,
	holdStep,
	interruptTalk,
	legStruck,
	MIEN,
	stepMien,
	struckAt,
	talkBegun,
	type Mien,
	type MienSense,
	type MienWorld
} from './mien';
import {
	ankleOf,
	bodyFrame,
	createPodPose,
	legOf,
	podPose,
	POD_WALK,
	REGULT_RIG,
	thighUnder
} from './podGait';
import { asWalker, FOE_LOOKS, FOE_MODELS, foeLook, PODS } from './pods';
import type { Role } from '../waves/waves';
import { foeBody } from './bodies';

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

function pod(at: Vec3, over: Partial<Lead> = {}): Lead {
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: IDENTITY,
		moving: false,
		health: createHealth('grunt'),
		role: 'tactical',
		walker: { stand: 13, grounded: true, stride: 0, hopMs: 0 },
		roam: {
			velocity: { x: 0, y: 0, z: 20 },
			alert: createAlert()
		} as unknown as NonNullable<Lead['roam']>,
		...over
	} as Lead;
}

const heard = (at: Vec3, state: Alert['state'] = 'heard'): Alert => ({
	...createAlert(),
	state,
	at
});

function withAlert(foe: Lead, alert: Alert): Lead {
	return { ...foe, roam: { ...foe.roam!, alert } };
}

const NOWHERE: MienWorld = { lotsNear: () => [] };
const sense = (world: MienWorld = NOWHERE): MienSense => ({ stand: 13, legs: true, world });

/** Steps `foe`'s mien `ms` with nothing new happening, holding as core/run would. */
function hold(foe: Lead, ms: number, others: readonly (Lead | null)[] = []): Lead[] {
	const out: Lead[] = [];
	let f = foe;
	for (let t = 0; t < ms; t += STEP_MS) {
		const was = f;
		const moved = holding(f) ? holdStep(f, facing(f, others), STEP_MS, MIEN) : f;
		f = { ...moved, mien: stepMien(was, moved, sense(), STEP_MS, MIEN, 3) };
		out.push(f);
	}
	return out;
}

describe('intruder body language (#1394)', () => {
	it('is no longer an Experimental toggle: the entry and its URL word are gone (#1485)', () => {
		expect(EXPERIMENTS.find((x) => x.param === 'bodytalk')).toBeUndefined();
	});

	it('holds a beat when something alerts it, facing what it heard, then acts', () => {
		const at = { x: 0, y: 13, z: 0 };
		const was = { ...pod(at), mien: createMien(1) };
		const now = withAlert(was, heard({ x: 60, y: 0, z: 0 }));
		const m = stepMien(was, now, sense(), STEP_MS, MIEN, 1);
		expect(m.hold).toBe('beat');
		expect(m.holdMs).toBeGreaterThanOrEqual(MIEN.beatMs[0]);
		expect(m.holdMs).toBeLessThanOrEqual(MIEN.beatMs[1]);
		expect(m.look).toEqual({ x: 60, y: 0, z: 0 });
		// Near: no look to the sky.
		expect(m.skyMs).toBe(0);
		const steps = hold({ ...now, mien: m }, 1200);
		const held = steps.filter((f) => holding(f));
		expect(held.length * STEP_MS).toBeGreaterThanOrEqual(MIEN.beatMs[0] - STEP_MS);
		// It brakes to a stand while it holds...
		const last = held[held.length - 1]!;
		expect(Math.hypot(last.roam!.velocity.x, last.roam!.velocity.z)).toBeLessThan(1);
		// ...and turns toward it (east, +x), never faster than its face rate: no spin (#691).
		const f = rotateVector(last.orientation, { x: 0, y: 0, z: 1 });
		expect(f.x).toBeGreaterThan(0.3);
		let yaw = 0;
		for (const s of steps) {
			const g = rotateVector(s.orientation, { x: 0, y: 0, z: 1 });
			const y = Math.atan2(g.x, g.z);
			expect(Math.abs(y - yaw)).toBeLessThanOrEqual((MIEN.face * STEP_MS) / 1000 + 1e-9);
			yaw = y;
		}
		// Then it is about its business again.
		expect(holding(steps[steps.length - 1]!)).toBe(false);
	});

	it('looks up toward the sky at a noise that is not nearby', () => {
		const at = { x: 0, y: 13, z: 0 };
		const was = { ...pod(at), mien: createMien(1) };
		const now = withAlert(was, heard({ x: 0, y: 0, z: 600 }));
		const m = stepMien(was, now, sense(), STEP_MS, MIEN, 1);
		expect(m.skyMs).toBe(MIEN.sky.ms);
		const steps = hold({ ...now, mien: m }, 900);
		const top = Math.max(...steps.map((s) => s.mien!.pose.pitch));
		expect(top).toBeGreaterThan(MIEN.sky.pitch * 0.8);
		expect(top).toBeLessThanOrEqual(MIEN.sky.pitch + 1e-9);
		// Its look turns at the far noise's steadier rate.
		expect(gazeTarget(steps[0]!, [], MIEN)?.far).toBe(true);
	});

	it('limps only on a leg actually struck: under its hips, on the side the blow landed', () => {
		const foe = pod({ x: 0, y: 13, z: 0 });
		const hip = REGULT_RIG.leg.hip.y;
		// Facing +z, its +x is its side A.
		expect(legStruck(foe, { x: 2, y: 3, z: 0 }, 13, hip)).toBe(0);
		expect(legStruck(foe, { x: -2, y: 3, z: 0 }, 13, hip)).toBe(1);
		expect(legStruck(foe, { x: 2, y: 12, z: 0 }, 13, hip)).toBeNull();
		// A round from the street at its knees strikes its leg box; one at its egg strikes the hull.
		const body = foeBody(foe, PODS);
		const low = struckAt(body, { x: 2, y: 4, z: -200 }, { x: 0, y: 0, z: 1 }, foe.position);
		expect(legStruck(foe, low, 13, hip)).toBe(0);
		const high = struckAt(body, { x: 0, y: 14, z: -200 }, { x: 0, y: 0, z: 1 }, foe.position);
		expect(legStruck(foe, high, 13, hip)).toBeNull();
	});

	it('limps: the lamed leg drags and the body dips onto it, the sound leg as before', () => {
		const sound = podPose(REGULT_RIG, POD_WALK, true, 3, 20, 9, createPodPose());
		const lamed = podPose(REGULT_RIG, POD_WALK, true, 3, 20, 9, createPodPose(), {
			crouch: 0,
			prod: 0,
			limp: 0
		});
		expect(lamed.turns).not.toEqual(sound.turns);
		let dips = 0;
		for (let s = 0; s < 18; s += 0.25) {
			const a = podPose(REGULT_RIG, POD_WALK, true, s, 20, 9, createPodPose());
			const b = podPose(REGULT_RIG, POD_WALK, true, s, 20, 9, createPodPose(), {
				crouch: 0,
				prod: 0,
				limp: 1
			});
			expect(b.lift).toBeLessThanOrEqual(a.lift + 1e-9);
			if (b.lift < a.lift - 0.1) dips++;
		}
		expect(dips).toBeGreaterThan(4);
	});

	it('talks only with company: a lone intruder keeps its own counsel', () => {
		const a = { ...pod({ x: 0, y: 13, z: 0 }), mien: createMien(1) };
		const calls = new Map([[0, { x: 0, y: 0, z: 300 }]]);
		const lone = converse([a, null], calls, () => 'nod', MIEN);
		expect(lone[0]!.mien!.talk).toBeNull();
		expect(talkBegun(lone[0])).toBe(false);
	});

	it('two talk: they face each other, the officer points where it had you, the grunt nods', () => {
		const officer = {
			...pod({ x: 0, y: 10.5, z: 0 }),
			role: 'officer' as const,
			mien: createMien(1)
		};
		const grunt = { ...pod({ x: 80, y: 13, z: 0 }), mien: createMien(2) };
		const point = { x: 0, y: 0, z: 400 };
		const gesture = (f: Lead) => gestureOf(f.role === 'officer' ? 'glaug' : 'regult');
		const out = converse([officer, grunt], new Map([[0, point]]), gesture, MIEN);
		const [o, g] = out as Lead[];
		expect(talkBegun(o)).toBe(true);
		expect(talkBegun(g)).toBe(true);
		expect(o!.mien!.talk!.gesture).toBe('point');
		expect(g!.mien!.talk!.gesture).toBe('nod');
		// Each faces the other.
		expect(facing(o!, out)).toEqual(g!.position);
		expect(facing(g!, out)).toEqual(o!.position);
		// The officer turns its look to the place of interest while it points, never the player.
		let foes: (Lead | null)[] = out;
		let pointed = false;
		let nodded = false;
		let raised = false;
		for (let t = 0; t < MIEN.talk.ms + 200; t += STEP_MS) {
			foes = foes.map((f) => {
				const moved = holding(f!) ? holdStep(f!, facing(f!, foes), STEP_MS, MIEN) : f!;
				return { ...moved, mien: stepMien(f!, moved, sense(), STEP_MS, MIEN, 1) };
			});
			const at = gazeTarget(foes[0]!, foes, MIEN)?.at;
			if (at === point) pointed = true;
			if (foes[0]!.mien!.pose.pitch > MIEN.talk.pointPitch * 0.5) raised = true;
			if (foes[1]!.mien!.pose.pitch < -MIEN.talk.nodPitch * 0.8) nodded = true;
		}
		expect(pointed).toBe(true);
		expect(raised).toBe(true);
		expect(nodded).toBe(true);
		expect(foes.every((f) => !holding(f!))).toBe(true);
	});

	it('never pulls an already-spotted ally into a talk hold, and cuts talk short on hit (#2105)', () => {
		const officer = {
			...pod({ x: 0, y: 10.5, z: 0 }),
			role: 'officer' as const,
			mien: createMien(1)
		};
		const spottedAlly = withAlert(
			{ ...pod({ x: 60, y: 13, z: 0 }), role: 'boss' as const, mien: createMien(2) },
			heard({ x: 0, y: 0, z: 400 }, 'spotted')
		);
		const point = { x: 0, y: 0, z: 400 };
		const gesture = (f: Lead) => gestureOf(f.role === 'tactical' ? 'regult' : 'glaug');
		// Only partner in range is already spotted: neither enters a talk hold.
		const none = converse([officer, spottedAlly], new Map([[0, point]]), gesture, MIEN);
		expect(none[0]!.mien!.hold).toBeNull();
		expect(none[1]!.mien!.hold).toBeNull();

		// With both a closer spotted ally and a farther unaware grunt, picks the unaware grunt.
		const unawareGrunt = { ...pod({ x: 140, y: 13, z: 0 }), mien: createMien(3) };
		const picked = converse(
			[officer, spottedAlly, unawareGrunt],
			new Map([[0, point]]),
			gesture,
			MIEN
		);
		expect(picked[0]!.mien!.hold).toBe('talk');
		expect(picked[1]!.mien!.hold).toBeNull();
		expect(picked[2]!.mien!.hold).toBe('talk');

		// Taking a hit cuts the talk hold short while leaving non-talk holds alone.
		const woken = interruptTalk(picked[0]!);
		expect(woken.mien!.hold).toBeNull();
		expect(woken.mien!.holdMs).toBe(0);
		expect(woken.mien!.talk).toBeNull();
		const beating = {
			...officer,
			mien: { ...officer.mien!, hold: 'beat' as const, holdMs: 500, holdOf: 500 }
		};
		expect(interruptTalk(beating)).toBe(beating);
	});

	it('searching, it stops to prod a parked car and to squat and peek in at a window', () => {
		const at = { x: 0, y: 13, z: 0 };
		const car: MienWorld = { cars: [{ x: 8, y: 0, z: 0 }], lotsNear: () => [] };
		const lot: MienWorld = { lotsNear: () => [{ x0: 20, x1: 60, z0: -20, z1: 20 }] };
		const due = (m: Mien): Mien => ({ ...m, searchMs: 0 });
		const foe = {
			...pod(at, {
				roam: { velocity: { x: 0, y: 0, z: 0 }, alert: createAlert() } as unknown as NonNullable<
					Lead['roam']
				>
			}),
			mien: due(createMien(4))
		};
		const prod = stepMien(foe, foe, sense(car), STEP_MS, MIEN, 4);
		expect(prod.hold).toBe('prod');
		expect(prod.look).toMatchObject({ x: 8, z: 0 });
		const peek = stepMien(foe, foe, sense(lot), STEP_MS, MIEN, 4);
		expect(peek.hold).toBe('peek');
		expect(peek.look).toMatchObject({ x: 20, z: 0 });
		// It squats as it looks, and stands again before it goes.
		const steps = hold({ ...foe, mien: peek }, MIEN.peek.ms + 400);
		expect(Math.max(...steps.map((s) => s.mien!.pose.crouch))).toBeGreaterThan(
			MIEN.peek.crouch * 0.8
		);
		expect(steps[steps.length - 1]!.mien!.pose.crouch).toBeLessThan(MIEN.peek.crouch * 0.5);
		// The prod's foot goes out and comes back.
		const prods = hold({ ...foe, mien: prod }, MIEN.prod.ms).map((s) => s.mien!.pose.prod);
		expect(Math.max(...prods)).toBeGreaterThan(0.9);
		expect(prods[prods.length - 1]).toBeLessThan(0.05);
		// Not with you in its sights: a foe that has you never stops to look round.
		const hunting = withAlert(foe, { ...heard({ x: 0, y: 0, z: 90 }, 'spotted'), sees: true });
		expect(stepMien(hunting, hunting, sense(car), STEP_MS, MIEN, 4).hold).not.toBe('prod');
	});

	it('is the same from the same salt (sim clock and seeded, never Math.random)', () => {
		const at = { x: 0, y: 13, z: 0 };
		const a = stepMien(
			pod(at),
			withAlert(pod(at), heard({ x: 50, y: 0, z: 0 })),
			sense(),
			STEP_MS,
			MIEN,
			9
		);
		const b = stepMien(
			pod(at),
			withAlert(pod(at), heard({ x: 50, y: 0, z: 0 })),
			sense(),
			STEP_MS,
			MIEN,
			9
		);
		expect(a).toEqual(b);
	});
});

describe('its body tilted and turned on planted feet (#1394, #805)', () => {
	const pivot = { y: 8.2, z: 0 };

	it('tilts nose up for a positive pitch', () => {
		const f = bodyFrame(0, 0.3, pivot);
		expect(rotateVector(f.turn, { x: 0, y: 0, z: 1 }).y).toBeGreaterThan(0.25);
	});

	it('leaves each thigh where it was and turning as it would, whatever the turn', () => {
		for (const [gaze, pitch] of [
			[0, 0],
			[0.6, 0],
			[0, 0.3],
			[-0.5, -0.16]
		] as const) {
			const f = bodyFrame(gaze, pitch, pivot);
			const hip = legOf(REGULT_RIG, 0).hip;
			const th = thighUnder(f, hip, 0.4);
			// In the model's space: the body's turn applied to where the thigh sits, plus the body's place.
			const p = rotateVector(f.turn, th.at);
			expect(p.x + f.at.x).toBeCloseTo(0, 9);
			expect(p.y + f.at.y).toBeCloseTo(hip.y, 9);
			expect(p.z + f.at.z).toBeCloseTo(hip.z, 9);
			// Its rotation in the model's space is its own turn about x.
			const t = f.turn;
			const q = th.turn;
			const w = t.w * q.w - t.x * q.x - t.y * q.y - t.z * q.z;
			const x = t.w * q.x + t.x * q.w + t.y * q.z - t.z * q.y;
			expect(Math.abs(w)).toBeCloseTo(Math.cos(0.2), 9);
			expect(Math.abs(x)).toBeCloseTo(Math.sin(0.2), 9);
		}
	});

	it('squats on bent legs with its feet still on the street', () => {
		const stand = podPose(REGULT_RIG, POD_WALK, true, 0, 0, 9, createPodPose());
		const squat = podPose(REGULT_RIG, POD_WALK, true, 0, 0, 9, createPodPose(), {
			crouch: 3,
			prod: 0,
			limp: null
		});
		expect(squat.lift).toBeCloseTo(stand.lift - 3, 9);
		const leg = legOf(REGULT_RIG, 0);
		const a = ankleOf(leg, squat.turns[0]!, squat.turns[1]!);
		// The ankle, in the hung model, rides `lift` lower: on the street it is where it was.
		expect(a.y + squat.lift).toBeCloseTo(leg.ankle.y, 6);
	});
});

describe('hops only for a reason (#1394)', () => {
	const layout = cityLayout(7);
	const world = roamWorld(layout, cityWorld(layout));
	const far: Quarry = { position: { x: 5000, y: 4, z: 5000 }, afoot: true, forward: null };

	function jumps(rules: ReturnType<typeof roamRules>): number {
		const at = { x: world.xs[3]!, y: 52, z: world.zs[3]! };
		let l = asWalker(startRoam(pod(at, { walker: null, roam: null }), rules), PODS);
		let n = 0;
		for (let k = 0; k < Math.round(60000 / STEP_MS); k++) {
			const out = stepRoam(l, rules, far, STEP_MS);
			// Its first drop to the street is no hop.
			if (out.jumped && k > 300) n++;
			l = out.lead;
		}
		return n;
	}

	it('walking about its business with nothing in its way, it never hops on a timer', () => {
		const open = { ...world };
		delete (open as { lows?: unknown }).lows;
		const bare = roamRules(open);
		expect(jumps(bare)).toBeGreaterThan(1);
		expect(jumps({ ...bare, reasonedHops: true })).toBe(0);
	});
});

describe('a squat is one move: down, then all the way up, before it goes (#1514)', () => {
	// David, 2026-12-14: "make sure the intruders return from squatting down
	// before they attempt to run anywhere. the squat -> stand back up should
	// essentially be 1 animation. otherwise they end up floating around in mid air"
	const lot: MienWorld = { lotsNear: () => [{ x0: 20, x1: 60, z0: -20, z1: 20 }] };
	/** Every intruder kind that squats: a walker whose legs bend (its model has a rig). */
	const SQUATTERS = (Object.keys(FOE_MODELS) as Role[])
		.map((role) => ({ role, model: FOE_MODELS[role] }))
		.filter(({ model }) => FOE_LOOKS[model].stand !== null && !!FOE_LOOKS[model].rig);
	/** Stood (m of squat left): found by this, then checked step by step for any squat at all. */
	const STOOD = 1e-3;
	/** What alerts it: a sound behind it, off to its left, so going there is a turn and a run. */
	const behind = { x: -300, y: 0, z: -200 };

	function squatter(role: Role): Lead {
		const stand = FOE_LOOKS[FOE_MODELS[role]].stand!;
		return {
			...pod(
				{ x: 0, y: stand, z: 0 },
				{
					role,
					walker: { stand, grounded: true, stride: 0, hopMs: 0 },
					roam: { velocity: { x: 0, y: 0, z: 0 }, alert: createAlert() } as unknown as NonNullable<
						Lead['roam']
					>
				}
			),
			mien: { ...createMien(4), searchMs: 0 }
		};
	}

	const yaw = (f: Lead) => {
		const g = rotateVector(f.orientation, { x: 0, y: 0, z: 1 });
		return Math.atan2(g.x, g.z);
	};

	/**
	 * Its roam as core/run steps it when it is not held: off at a run toward
	 * what alerted it, turned to face it at once (a chase), else on ahead at a
	 * walk; its stride counting the ground.
	 */
	function roamOn(f: Lead): Lead {
		const at = f.roam!.alert?.at;
		const g = rotateVector(f.orientation, { x: 0, y: 0, z: 1 });
		const dx = at ? at.x - f.position.x : g.x;
		const dz = at ? at.z - f.position.z : g.z;
		const n = Math.hypot(dx, dz);
		const speed = at ? 25 : 8;
		const v = { x: (dx / n) * speed, y: 0, z: (dz / n) * speed };
		const dt = STEP_MS / 1000;
		const turn = Math.atan2(dx, dz);
		return {
			...f,
			before: f.position,
			position: { x: f.position.x + v.x * dt, y: f.position.y, z: f.position.z + v.z * dt },
			orientation: { x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) },
			moving: true,
			roam: { ...f.roam!, velocity: v },
			walker: { ...f.walker!, stride: f.walker!.stride + speed * dt }
		};
	}

	/**
	 * `steps` fixed steps as core/run takes them: held, or roaming; its mien
	 * after. `alertAt`: before that step, it is shot from `behind` (#1486,
	 * core/run shotAt: its alert set on its record between steps).
	 */
	function play(role: Role, steps: number, alertAt = -1): Lead[] {
		let f = squatter(role);
		const out: Lead[] = [f];
		for (let k = 0; k < steps; k++) {
			if (k === alertAt) f = withAlert(f, { ...heard(behind), shot: true });
			const was = f;
			const moved = holding(f) ? holdStep(f, facing(f, []), STEP_MS, MIEN) : roamOn(f);
			const legs = !!FOE_LOOKS[FOE_MODELS[role]].rig;
			f = {
				...moved,
				mien: stepMien(was, moved, { stand: f.walker!.stand, legs, world: lot }, STEP_MS, MIEN, 4)
			};
			out.push(f);
		}
		return out;
	}

	/** The steps of an unstartled squat: from its first step down to the step it stands again. */
	function squatSteps(role: Role): { first: number; last: number } {
		const run = play(role, 400);
		const first = run.findIndex((f) => f.mien!.pose.crouch > 0);
		const last = run.findIndex((f, k) => k > first && f.mien!.pose.crouch < STOOD);
		return { first, last };
	}

	it('squats on every intruder kind with legs that bend', () => {
		expect(SQUATTERS.map((s) => s.model)).toEqual(expect.arrayContaining(['regult', 'glaug']));
	});

	it.each(SQUATTERS)(
		'squats all the way down and stands all the way up, still, before it walks on ($role)',
		({ role }) => {
			const run = play(role, 400);
			const { first, last } = squatSteps(role);
			expect(first).toBeGreaterThan(0);
			expect(last).toBeGreaterThan(first);
			const down = run.slice(first, last).map((f) => f.mien!.pose.crouch);
			expect(Math.max(...down)).toBeCloseTo(MIEN.peek.crouch, 6);
			// Down, held, then up: never down again on the way up.
			const deepest = down.indexOf(Math.max(...down));
			for (let k = deepest + 1; k < down.length; k++)
				expect(down[k]).toBeLessThanOrEqual(down[k - 1]! + 1e-9);
			// Then it is about its business again.
			expect(run[last + 2]!.moving).toBe(true);
		}
	);

	it.each(SQUATTERS)(
		'alerted at any step of its squat, it neither moves nor turns until it stands ($role)',
		({ role }) => {
			const { first, last } = squatSteps(role);
			for (let at = first; at <= last; at++) {
				const run = play(role, last + 120, at);
				const up = run.findIndex((f, k) => k > at && f.mien!.pose.crouch < STOOD);
				expect(up, `alerted at step ${at}`).toBeGreaterThan(at);
				// Startled, it rises at once and quicker than at its leisure.
				expect(up, `alerted at step ${at}`).toBeLessThanOrEqual(last + 1);
				for (let k = at; k <= up; k++) {
					const [a, b] = [run[k]!, run[k + 1]!];
					if (a.mien!.pose.crouch <= 0) continue;
					expect(b.position, `step ${k}, alerted at ${at}`).toEqual(a.position);
					expect(yaw(b), `step ${k}, alerted at ${at}`).toBeCloseTo(yaw(a), 9);
					expect(b.walker!.grounded).toBe(true);
					// Rising, never sinking again.
					if (k > at) expect(b.mien!.pose.crouch).toBeLessThanOrEqual(a.mien!.pose.crouch + 1e-9);
				}
				// Stood, it turns and goes after what it heard.
				const later = run[run.length - 1]!;
				expect(Math.hypot(later.position.x, later.position.z)).toBeGreaterThan(20);
			}
		}
	);

	it.each(SQUATTERS)(
		'keeps its lowest foot on the street at every step of the squat, as drawn between steps ($role)',
		({ role }) => {
			const model = FOE_MODELS[role];
			const { rig, walk } = FOE_LOOKS[model];
			const { first, last } = squatSteps(role);
			for (const at of [-1, first, first + 3, Math.floor((first + last) / 2), last - 2]) {
				const run = play(role, last + 60, at);
				for (let k = first; k < run.length; k++) {
					const f = run[k]!;
					const m = f.mien!;
					// The squat move: any step drawn with its legs bent.
					if (m.pose.crouch <= 0 && m.was.crouch <= 0) continue;
					for (const alpha of [0, 0.25, 0.5, 0.75, 1]) {
						const look = foeLook(f, PODS, walk ?? POD_WALK, alpha);
						const legs = look.legs!;
						const low = Math.min(
							...([0, 1] as const).map((s) => {
								const leg = legOf(rig!, s);
								const a = ankleOf(leg, legs.turns[s * 3]!, legs.turns[s * 3 + 1]!);
								return a.y + legs.lift - leg.ankle.y;
							})
						);
						expect(Math.abs(low), `step ${k} at ${alpha}, alerted at ${at}`).toBeLessThan(0.03);
					}
				}
			}
		}
	);
});

describe('curiosity tilt (#2116)', () => {
	const at = { x: 0, y: 13, z: 0 };
	const idle = pod(at);
	const still = { ...idle.roam!, velocity: { x: 0, y: 0, z: 0 } };
	const curious = pod(at, {
		roam: {
			...still,
			trial: {
				choice: 'investigate',
				target: at,
				elapsed: 0,
				listening: true,
				familiar: false,
				mask: 8
			}
		}
	});
	const tilt = (foe: Lead, alpha = 1) => foeLook(foe, PODS, POD_WALK, alpha).tilt ?? 0;
	function advance(foe: Lead, n: number) {
		for (let i = 0; i < n; i++) foe = stepCuriosity(foe, STEP_MS);
		return foe;
	}

	it('eases once into a listening tilt, holds and settles without turning the feet or aim', () => {
		const a = advance(curious, 9);
		const b = advance(a, 16);
		const c = advance(b, 25);
		expect(tilt(a)).toBeGreaterThan(0);
		expect(tilt(a, 0)).toBeLessThan(tilt(a));
		expect(tilt(b)).toBeGreaterThan(tilt(a));
		expect(tilt(c)).toBe(tilt(b));
		expect(tilt(advance(c, 80))).toBe(0);
		expect(tilt(advance(c, 200))).toBe(0);
		expect(c.orientation).toBe(curious.orientation);
		expect(c.roam).toBe(curious.roam);
		expect(foeLook(c, PODS, POD_WALK).legs).toEqual(foeLook(curious, PODS, POD_WALK).legs);
		expect(tilt({ ...c, role: 'officer' })).toBe(0);
	});
	it('reads a calm inspection, not plain idle, a blocked walk or a known threat', () => {
		const peek = {
			...idle,
			roam: still,
			mien: { ...createMien(1), hold: 'peek' as const, holdMs: 1000 }
		};
		expect(tilt(advance(peek, 25))).toBeGreaterThan(0);
		expect(tilt(advance({ ...idle, roam: still }, 25))).toBe(0);
		expect(
			tilt(advance({ ...curious, roam: { ...curious.roam!, velocity: idle.roam!.velocity } }, 25))
		).toBe(0);
		expect(tilt(advance(withAlert(peek, heard(at)), 25))).toBe(0);
	});
	it('waits for the turn to the boombox before listening, then yields to the run', () => {
		const listening = {
			...idle,
			transfix: {
				state: 'held' as const,
				ms: 1100,
				forMs: 6000,
				hold: at,
				cruise: 100,
				from: IDENTITY
			}
		};
		expect(stepCuriosity(listening, STEP_MS, 1200)).toBe(listening);
		const start = stepCuriosity(
			{ ...listening, transfix: { ...listening.transfix, ms: 1200 } },
			STEP_MS,
			1200
		);
		const posed = advance(start, 20);
		expect(tilt(posed)).toBeGreaterThan(0);
		expect(tilt(advance({ ...posed, moving: true }, 10))).toBe(0);
	});
	it('blends out immediately on motion, contact, a hull or shield hit and cannot restart mid-inspection', () => {
		const b = advance(curious, 25);
		for (const changed of [
			{ ...b, moving: true },
			withAlert(b, heard(at, 'spotted')),
			{ ...b, health: { ...b.health, left: b.health.left - 1 } },
			{ ...b, shield: { ...createShield(), hitAt: 300 } }
		]) {
			const next = advance(changed, 1);
			expect(tilt(next)).toBeGreaterThan(0);
			expect(tilt(next)).toBeLessThan(tilt(b));
			expect(tilt(advance({ ...b, curiosity: next.curiosity! }, 20))).toBe(0);
		}
	});
});
