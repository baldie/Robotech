/**
 * The fighter and the intruder clear the torn hole's edges (#343): the hole
 * was halved, so every route through it is checked against the metal around
 * it, not only against the portal window.
 *
 * The metal: the outline's teeth and the plates torn loose at the lip
 * (core/breach/tear). It stands from the lip, on the hull just behind the
 * portal plane (#391), to HOLE_DEPTH behind it, flaring outward as it goes
 * deeper, so the nearest it ever comes to the
 * middle is `CLEAR`, the outline's nearest edge or plate. A body passing
 * within that depth must keep all of itself inside `CLEAR`.
 */
import { describe, expect, it } from 'vitest';
import { shards, tornOutline, HOLE_DEPTH } from '../breach/tear';
import type { FlightState } from '../flight/model';
import { STEP_MS } from '../loop';
import { add, cross, dot, length, scale, sub, type Quat, type Vec3 } from '../math';
import { SPAWN_POSITION, shipLength } from '../sdf1';
import {
	defaultAutopilotTuning,
	engageAutopilot,
	engageMachine,
	inBreachCone,
	machineComing,
	stepAutopilot
} from './autopilot';
import { NEW_SDF1_LAYOUT } from './breach';
import {
	createMission,
	defaultMissionTuning,
	lookRotation,
	stepMission,
	type MissionState,
	type PlayerPose
} from './sequencer';
import { defaultIntruderAi, type IntruderAi } from './tactics';

const { breach: SDF1_BREACH } = NEW_SDF1_LAYOUT;

const { center: C, normal: N, up: U } = SDF1_BREACH;
const SIDE = cross(N, U);
const at = (out: number, across = 0, high = 0): Vec3 =>
	add(add(add(C, scale(N, out)), scale(SIDE, across)), scale(U, high));

/** Half the VF-1's 14.8 m wingspan (Canon.md), and a metre to spare. */
const FIGHTER = 8.5;
/** The Queadluun-Rau stands about 17 m: half that, and a metre to spare. */
const INTRUDER = 9.5;

const outline = tornOutline();
const plates = shards(outline);
/** How far in front of the plane the outward plates reach. */
const PROUD = -Math.min(0, ...plates.positions.filter((_, i) => i % 3 === 2));
/** Distance from the origin to the segment a-b, in the breach's (u, v) plane. */
function toSegment(a: { u: number; v: number }, b: { u: number; v: number }): number {
	const du = b.u - a.u,
		dv = b.v - a.v;
	const t = Math.max(0, Math.min(1, -(a.u * du + a.v * dv) / (du * du + dv * dv)));
	return Math.hypot(a.u + du * t, a.v + dv * t);
}
const CLEAR = Math.min(
	...outline.map((p, i) => toSegment(p, outline[(i + 1) % outline.length]!)),
	...Array.from({ length: plates.positions.length / 3 }, (_, i) =>
		Math.hypot(plates.positions[i * 3]!, plates.positions[i * 3 + 1]!)
	)
);

/**
 * How far a body at `p` reaches past the clear middle; negative is room to
 * spare. Only near the hole: the torn metal ends well inside `NEAR` of its
 * middle, and the way in crosses the hole's depth far off to the side before it
 * turns onto the normal (#391), which is the hull proxies' business, not this.
 */
const NEAR = shipLength(30);
function overlap(p: Vec3, radius: number): number {
	const off = sub(p, C);
	const depth = -dot(off, N);
	if (depth < -PROUD - radius || depth > HOLE_DEPTH + radius) return -Infinity;
	const across = length(sub(off, scale(N, -depth)));
	if (across > NEAR) return -Infinity;
	return across + radius - CLEAR;
}

describe('the halved hole (#343)', () => {
	it('is still three wingspans across at its narrowest', () => {
		expect(2 * CLEAR).toBeGreaterThan(3 * 14.8);
		expect(CLEAR).toBeLessThan(40);
	});
});

describe('the autopilot keeps the fighter clear of the edges (#343)', () => {
	const tuning = defaultAutopilotTuning;
	const tan = Math.tan((tuning.halfAngle * Math.PI) / 180);
	it('from anywhere it takes the craft, out to the cone’s 600 m', () => {
		let flown = 0;
		for (const out of [600, 450, 300, 150, 80, 40, 20]) {
			const radius = tuning.apex + out * tan;
			for (const share of [0, 0.5, 0.95]) {
				for (const turn of [0, 1, 2, 3, 4, 5, 6, 7]) {
					const a = (turn * Math.PI) / 4;
					const p = at(out, share * radius * Math.cos(a), share * radius * Math.sin(a));
					// Nose straight in, and nose on the centre.
					for (const nose of [scale(N, -1), scale(sub(C, p), 1 / length(sub(C, p)))]) {
						const start: FlightState = {
							position: p,
							orientation: lookRotation(nose),
							speed: 200
						};
						if (!inBreachCone(start, SDF1_BREACH, tuning)) continue;
						flown++;
						let pilot = engageAutopilot(start, SDF1_BREACH, tuning);
						let craft = start;
						let worst = -Infinity;
						for (let i = 0; i < 60 * 8; i++) {
							({ autopilot: pilot, craft } = stepAutopilot(pilot, craft, STEP_MS, tuning));
							worst = Math.max(worst, overlap(craft.position, FIGHTER));
						}
						expect(worst, `from ${out} m out, ${share} of the cone`).toBeLessThan(0);
					}
				}
			}
		}
		expect(flown).toBeGreaterThan(100);
	});

	it('and a Guardian or Battloid, from anywhere it takes one (#2877)', () => {
		// The Battloid's half height, near enough, and a metre to spare.
		const MACHINE = 8.5;
		let flown = 0;
		for (const out of [600, 300, 150, 80, 40, 20, 5]) {
			const radius = tuning.apex + out * tan;
			for (const share of [0, 0.5, 0.95]) {
				for (const turn of [0, 1, 2, 3, 4, 5, 6, 7]) {
					const a = (turn * Math.PI) / 4;
					const p = at(out, share * radius * Math.cos(a), share * radius * Math.sin(a));
					// Its side to the opening, sidling in at a walk.
					const start: FlightState = { position: p, orientation: lookRotation(SIDE), speed: 0 };
					const coming = machineComing(start, scale(N, -20), SDF1_BREACH, tuning);
					if (!coming) continue;
					flown++;
					let pilot = engageMachine(start, coming, SDF1_BREACH, tuning);
					let craft = start;
					let worst = -Infinity;
					for (let i = 0; i < 60 * 10; i++) {
						const folding = i < 60 * 2.6;
						({ autopilot: pilot, craft } = stepAutopilot(pilot, craft, STEP_MS, tuning, folding));
						worst = Math.max(worst, overlap(craft.position, MACHINE));
					}
					expect(worst, `from ${out} m out, ${share} of the cone`).toBeLessThan(0);
				}
			}
		}
		expect(flown).toBeGreaterThan(100);
	});

	it('takes the craft at 600 m out, nose on the hole', () => {
		const start: FlightState = {
			position: at(599),
			orientation: lookRotation(scale(N, -1)),
			speed: 120
		};
		expect(inBreachCone(start, SDF1_BREACH, tuning)).toBe(true);
	});
});

describe('the intruder goes in clear of the edges (#343)', () => {
	const level: Quat = { x: 0, y: 0, z: 0, w: 1 };
	const tuning = { ...defaultMissionTuning, freeFlightSeconds: 2 };
	/** Chases at 150 m behind until it is in, as the sequencer's own tests do. */
	function worstOverlap(ai: IntruderAi | null): number {
		let state: MissionState = createMission();
		let pose: PlayerPose = { position: SPAWN_POSITION, orientation: level };
		let worst = -Infinity;
		let entered = 0;
		for (let i = 0; i < 60 * 600 && entered < 60 * 4; i++) {
			if (state.phase === 'entry') entered++;
			if (state.intruder && state.phase !== 'entry') {
				const p = state.intruder.position;
				const toward = sub(pose.position, p);
				const d = length(toward) || 1;
				const keep = Math.min(d, 150);
				pose = {
					position: add(p, scale(toward, keep / d)),
					orientation: lookRotation(scale(toward, -1 / d))
				};
			}
			state = stepMission(state, pose, STEP_MS, tuning, ai, 1);
			if (state.intruder) worst = Math.max(worst, overlap(state.intruder.position, INTRUDER));
		}
		expect(entered).toBeGreaterThan(0);
		return worst;
	}

	it('on its route', () => {
		expect(worstOverlap(null)).toBeLessThan(0);
	});

	it('as the tactical intruder', () => {
		expect(worstOverlap(defaultIntruderAi)).toBeLessThan(0);
	});
});
