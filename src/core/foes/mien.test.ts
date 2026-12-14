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
	legStruck,
	MIEN,
	pickMien,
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
import { asWalker, PODS } from './pods';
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
	it('is an Experimental toggle, off by default (#255)', () => {
		const e = EXPERIMENTS.find((x) => x.param === 'bodytalk');
		expect(e?.issue).toBe(1394);
		expect(e?.options[0]!.value).toBeNull();
		expect(pickMien('')).toBeNull();
		expect(pickMien('?bodytalk=on')).toBe(MIEN);
		expect(pickMien('?bodytalk=off')).toBeNull();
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
