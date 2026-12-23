/**
 * The intruders' bodies on the ground (#953): the pilot on foot and the
 * Veritech's walking forms collide with every foe's body, from any side,
 * whichever way it faces, and a pod stepping onto them shoves them aside.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { createHealth } from '../combat/damage';
import type { FlightState } from '../flight/model';
import {
	createMode,
	defaultBattloidTuning,
	defaultGuardianTuning,
	FOOT_RADIUS,
	level,
	stepGuardian,
	tapForm,
	type GuardianTuning,
	type GuardianWorld,
	type ModeState
} from '../guardian/guardian';
import type { Lead } from '../guide/lead';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { createPilot, PILOT, stepPilot, turnBetween, type Pilot } from '../onfoot/pilot';
import { FOE_BODIES, foeBodiesNear, foeBody } from './bodies';
import { FOE_MUZZLES } from './muzzles';
import { asWalker, FOE_LOOKS, foeModel, PODS } from './pods';

const floor: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });

/** A Regult (or a Glaug) standing on the street at (x, z), facing `psi`. */
function pod(x: number, z: number, psi: number, role: 'tactical' | 'officer' = 'tactical'): Lead {
	const stand = role === 'tactical' ? FOE_LOOKS.regult.stand! : FOE_LOOKS.glaug.stand!;
	const position = { x, y: stand, z };
	return {
		travelled: 0,
		position,
		before: position,
		orientation: level(psi),
		moving: false,
		health: createHealth('grunt'),
		role,
		walker: { stand, grounded: true, stride: 0, hopMs: 0 }
	};
}

/** How far into `b` a disc of `radius` at (x, z) reaches on plan, m; 0 clear. */
function depth(b: Box, x: number, z: number, radius: number): number {
	const q = b.orientation;
	const l = rotateVector(
		{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
		{ x: x - b.center.x, y: 0, z: z - b.center.z }
	);
	const dx = Math.max(0, Math.abs(l.x) - b.half.x);
	const dz = Math.max(0, Math.abs(l.z) - b.half.z);
	return Math.max(0, radius - Math.hypot(dx, dz));
}

/** The deepest a disc over [lo, hi] reaches into any of `boxes`. */
function deepest(boxes: readonly Box[], x: number, z: number, lo: number, hi: number, r: number) {
	let most = 0;
	for (const b of boxes) {
		if (b.center.y + b.half.y <= lo || b.center.y - b.half.y >= hi) continue;
		most = Math.max(most, depth(b, x, z, r));
	}
	return most;
}

describe("a foe's body (#953)", () => {
	it('is its model’s boxes, stood on its soles and turned to its heading', () => {
		const [hull, legs] = foeBody(pod(10, 20, Math.PI / 2), PODS);
		const [h, l] = FOE_BODIES.regult;
		expect(hull!.center.y).toBeCloseTo(h!.center.y, 6);
		expect(legs!.center.y).toBeCloseTo(l!.center.y, 6);
		// Turned to face +x: its legs' small forward offset goes +x.
		expect(legs!.center.x).toBeCloseTo(10 + l!.center.z, 6);
		expect(legs!.center.z).toBeCloseTo(20, 6);
	});

	it.each([
		['Regult', 'tactical', undefined],
		['Glaug', 'officer', undefined],
		['Torrak', 'siege', undefined],
		['battle suit', 'tactical', 'battlesuit']
	] as const)(
		'hangs under a %s flying in, before it has legs to walk on (#2692)',
		(_, role, look) => {
			const standing = pod(10, 20, 0.7);
			const foe: Lead = {
				...standing,
				walker: null,
				role,
				...(look ? { look } : {}),
				drop: { delayMs: 0, to: { x: 0, y: 40, z: 0 }, speed: 30 }
			};
			const afoot = asWalker(foe, PODS);
			expect(afoot.walker?.grounded).toBe(false);
			expect(foeBody(foe, PODS)).toEqual(foeBody(afoot, PODS));
			// As it is drawn (render/mission): its soles `stand` under its position.
			const soles = Math.min(...foeBody(foe, PODS).map((b) => b.center.y - b.half.y));
			expect(soles).toBeCloseTo(foe.position.y - FOE_LOOKS[foeModel(foe, PODS)].stand!, 6);
		}
	);

	it('has none once it is down: a downed foe is gone from the city', () => {
		const foe = pod(0, 0, 0);
		const down = { ...foe, health: { ...foe.health, left: 0 } };
		expect(foeBody(down, PODS)).toEqual([]);
	});

	it('only the foes within reach are stepped against', () => {
		const foes = [pod(0, 0, 0), pod(200, 0, 0), null];
		expect(foeBodiesNear(foes, PODS, 5, 0, 2.5)).toHaveLength(2);
	});

	it('covers the Male Power Armor gun arm on +x as loaded (#2047)', () => {
		const suit: Lead = { ...pod(0, 0, 0), look: 'battlesuit' };
		const [upper] = foeBody(suit, PODS);
		const gun = FOE_MUZZLES.battlesuit![0]!;
		expect(upper!.center.x).toBeGreaterThan(0);
		expect(Math.abs(gun.x - upper!.center.x)).toBeLessThanOrEqual(upper!.half.x);
	});
});

describe('the pilot on foot against an intruder (#953)', () => {
	const r = PILOT.radius;
	const sweep = (foe: Lead) => {
		const bodies = foeBody(foe, PODS);
		let worst = 0;
		for (let k = 0; k < 16; k++) {
			const a = (k / 16) * Math.PI * 2;
			let pilot: Pilot = createPilot(
				{ x: Math.sin(a) * 16, y: 0, z: Math.cos(a) * 16 },
				a + Math.PI
			);
			for (let t = 0; t < 8000; t += STEP_MS) {
				const p = pilot.position;
				const turn = turnBetween(pilot.yaw, Math.atan2(-p.x, -p.z));
				pilot = stepPilot(
					pilot,
					{ forward: 1, right: 0, turn, tilt: 0, sprint: k % 2 === 0 },
					STEP_MS,
					PILOT,
					[floor, ...bodies]
				).pilot;
				const q = pilot.position;
				worst = Math.max(
					worst,
					deepest(bodies, q.x, q.z, q.y + PILOT.stepUp, q.y + PILOT.height, r)
				);
			}
			// It ends against the body, not through it.
			const q = pilot.position;
			expect(Math.hypot(q.x, q.z)).toBeGreaterThan(2);
		}
		return worst;
	};

	it('never ends a step inside a standing Regult, from any side, whichever way it faces', () => {
		for (const psi of [0, 0.7, 2.3]) expect(sweep(pod(0, 0, psi))).toBeLessThan(1e-6);
	});

	it('nor inside a Glaug', () => {
		expect(sweep(pod(0, 0, 1.1, 'officer'))).toBeLessThan(1e-6);
	});

	it('is shoved aside by a pod that steps onto them', () => {
		const pilot = createPilot({ x: 0.5, y: 0, z: 0.3 }, 0);
		const bodies = foeBody(pod(0, 0, 0.4), PODS);
		const after = stepPilot(
			pilot,
			{ forward: 0, right: 0, turn: 0, tilt: 0, sprint: false },
			STEP_MS,
			PILOT,
			[floor, ...bodies]
		).pilot.position;
		expect(deepest(bodies, after.x, after.z, PILOT.stepUp, PILOT.height, r)).toBeLessThan(1e-6);
	});
});

describe('the Battloid walking into an intruder (#953)', () => {
	const tuning: GuardianTuning = {
		...defaultGuardianTuning,
		battloid: { ...defaultBattloidTuning }
	};
	const passThrough: Graze = (_, after) => ({ state: after, contact: null });
	const foot = defaultBattloidTuning.footHeight;
	const battloid = (): ModeState => ({
		...tapForm(createMode()),
		progress: 1,
		grounded: true,
		form: 'battloid',
		stand: 1
	});

	it('stops against a Regult from any side, its legs never in it', () => {
		const bodies = foeBody(pod(0, 0, 0.3), PODS);
		const world: GuardianWorld = {
			graze: passThrough,
			grazeRadius: defaultGrazeTuning.radius,
			ground: [floor],
			minSpeed: 40,
			bodies
		};
		for (let k = 0; k < 12; k++) {
			const a = (k / 12) * Math.PI * 2;
			let mode = battloid();
			let craft: FlightState = {
				position: { x: Math.sin(a) * 40, y: foot, z: Math.cos(a) * 40 },
				orientation: level(a + Math.PI),
				speed: 0
			};
			let worst = 0;
			for (let t = 0; t < 10_000; t += STEP_MS) {
				const step = stepGuardian(
					mode,
					craft,
					{ pitch: -1, yaw: 0, roll: 0, throttle: 0, boost: false },
					STEP_MS,
					tuning,
					world
				);
				({ mode, craft } = step);
				const p = craft.position;
				const sole = p.y - foot;
				worst = Math.max(
					worst,
					deepest(
						bodies,
						p.x,
						p.z,
						sole + defaultBattloidTuning.stepUp,
						sole + foot * 2,
						FOOT_RADIUS
					)
				);
			}
			expect(worst).toBeLessThan(1e-6);
			// Held off by its body's sphere, as by a building.
			expect(Math.hypot(craft.position.x, craft.position.z)).toBeGreaterThan(5);
		}
	});

	it('walks as before with no intruder near', () => {
		const world: GuardianWorld = {
			graze: passThrough,
			grazeRadius: defaultGrazeTuning.radius,
			ground: [floor],
			minSpeed: 40,
			bodies: foeBodiesNear([pod(300, 300, 0)], PODS, 0, 0, 12)
		};
		expect(world.bodies).toEqual([]);
	});
});
