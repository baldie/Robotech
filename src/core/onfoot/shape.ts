/**
 * The parked Veritech as the pilot on foot meets it (#523): a few boxes fitted
 * to the model, legs, body, nose and wings, rather than one box round the
 * lot. Guardian's body stands more than five metres up on its legs, so the
 * pilot walks under the nose and the fuselage, and between the legs where the
 * model leaves room; the legs, and the body at its own height, stay solid.
 *
 * The parts were measured off the committed `vermillion/battloid` asset in its
 * parked poses (the Guardian clip's end with the #398 stance, and Battloid),
 * and tools/assets/parked-shape.test.ts holds them to it.
 */
import type { Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import { tuningAt, type GuardianTuning, type ModeState } from '../guardian/mode';
import { rotateVector, type Vec3 } from '../math';
import { wheelHeight } from '../spare/takeoff';

/**
 * The VF-1 Fighter as the pilot meets it on its wheels (#674): its fuselage,
 * 14.2 m long; the top over the pivot. A guess off the model's size.
 */
export const WHEELED_BODY = { halfWidth: 1.8, halfLength: 7.1, top: 1.6 } as const;

/** The heading of a level craft (radians: 0 faces +z, turning toward +x). */
export function headingOf(craft: FlightState): number {
	const f = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
	return Math.atan2(f.x, f.z);
}

/** Whether `mode` is fully in Fighter form (no legs out, not mid-transform): the pose that rests on wheels. */
export function wheeledFighter(mode: Pick<ModeState, 'form' | 'progress' | 'stand'>): boolean {
	return mode.form === 'fighter' && mode.progress === 0 && mode.stand === 0;
}

/** What a machine's outline is worked out from: where it is, and its form. */
export interface Standing {
	readonly craft: FlightState;
	readonly mode: Pick<ModeState, 'form' | 'progress' | 'stand' | 'park'>;
}

/**
 * Where the parked machine stands (#2359): the middle of its box on plan, at
 * its soles (machineBox), not its pivot some metres up.
 */
export function machineFeet(
	craft: FlightState,
	mode: Standing['mode'],
	tuning: GuardianTuning
): Vec3 {
	const box = machineBox(craft, mode, tuning);
	return { x: box.center.x, y: box.center.y - box.half.y, z: box.center.z };
}

/**
 * The parked machine's outline: one box round its legs and body, turned to
 * its heading. Guardian is long and low, Battloid tall and narrow. Boarding
 * reach is measured from it (exit canBoard); the pilot walks round the
 * fitted parts instead (machineSolids, #523).
 */
export function machineBox(
	craft: FlightState,
	mode: Standing['mode'],
	tuning: GuardianTuning
): Box {
	const psi = headingOf(craft);
	// The Fighter on its wheels (#674, #2107): the fuselage, its pivot
	// `rideHeight` over the street. The wings stand clear over the pilot's head.
	const wheels = wheeledFighter(mode);
	const t = tuningAt(tuning, mode.stand, mode.park);
	const sole = craft.position.y - (wheels ? wheelHeight(craft.orientation) : t.footHeight);
	const top = craft.position.y + (wheels ? WHEELED_BODY.top : 2 + mode.stand);
	const half = wheels
		? { x: WHEELED_BODY.halfWidth, y: (top - sole) / 2, z: WHEELED_BODY.halfLength }
		: { x: 2.4, y: (top - sole) / 2, z: 4.2 - 1.8 * mode.stand };
	return {
		center: { x: craft.position.x, y: (sole + top) / 2, z: craft.position.z },
		half,
		orientation: { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) }
	};
}

/**
 * One box in the machine's own frame, metres: x to its right, y up from its
 * soles, z toward its nose. `mirror` puts a second one at -x.
 */
export interface Part {
	readonly name: string;
	readonly x: readonly [number, number];
	readonly y: readonly [number, number];
	readonly z: readonly [number, number];
	readonly mirror?: boolean;
}

/**
 * Parked Guardian, its pivot `parkFootHeight` (7.9 m) over the soles. The
 * body's underside is 5.2 m up or more everywhere but the legs.
 */
export const GUARDIAN_PARTS: readonly Part[] = [
	{ name: 'shin', x: [1.15, 3.35], y: [0, 3], z: [-1.95, 0.95], mirror: true },
	{ name: 'thigh', x: [0.5, 3.1], y: [3, 5.3], z: [-1.95, 0.6], mirror: true },
	{ name: 'body', x: [-3.9, 3.9], y: [5.2, 10.55], z: [-4.1, 4.1] },
	{ name: 'nose', x: [-0.7, 2.3], y: [6.7, 8.6], z: [4.1, 7.2] },
	{ name: 'wings', x: [-6.05, 6.05], y: [5.3, 8.4], z: [-6.1, -1.8] }
];

/** Battloid, its pivot `battloid.footHeight` (11.37 m) over the soles: the crotch is 4.3 m up. */
export const BATTLOID_PARTS: readonly Part[] = [
	{ name: 'leg', x: [1.3, 3.85], y: [0, 7.6], z: [-1.0, 1.75], mirror: true },
	{ name: 'hips', x: [-1.3, 1.3], y: [4.3, 7.6], z: [-0.6, 1.3] },
	{ name: 'torso', x: [-5.3, 5.3], y: [7.5, 14.2], z: [-3.2, 4.1] },
	{ name: 'forearms', x: [-3.95, 3.95], y: [9.1, 10.4], z: [4.1, 5.0] },
	{ name: 'pack', x: [-1.55, 1.55], y: [8.7, 10.8], z: [-5.1, -3.2] },
	{ name: 'gun', x: [3.0, 3.6], y: [9.7, 10.4], z: [4.1, 7.0] }
];

/** Each part, and its mirror, as plain boxes in the machine's own frame. */
export function expandParts(parts: readonly Part[]): Part[] {
	return parts.flatMap((p) =>
		p.mirror ? [p, { ...p, x: [-p.x[1], -p.x[0]] as const, mirror: false }] : [p]
	);
}

/**
 * The solids the pilot walks round: the fitted parts while the machine stands
 * settled in Guardian or Battloid (the only forms it is left in, onfoot/exit
 * canExit), turned to its heading. A Guardian whose legs have not come down
 * into the stance yet (`park` under 1) has its parts' heights scaled to its
 * lower pivot. Anything else (a fighter, mid-transform) keeps the one coarse
 * box (exit machineBox).
 */
export function machineSolids(craft: FlightState, mode: ModeState, tuning: GuardianTuning): Box[] {
	if (mode.form === 'fighter' || mode.progress < 1 || (mode.stand > 0 && mode.stand < 1))
		return [machineBox(craft, mode, tuning)];
	const standing = mode.stand >= 1;
	const foot = tuningAt(tuning, mode.stand, mode.park).footHeight;
	const sole = craft.position.y - foot;
	const scale = standing ? foot / tuning.battloid.footHeight : foot / tuning.parkFootHeight;
	const psi = headingOf(craft);
	const c = Math.cos(psi),
		s = Math.sin(psi);
	const orientation = { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) };
	return expandParts(standing ? BATTLOID_PARTS : GUARDIAN_PARTS).map((p) => {
		const lx = (p.x[0] + p.x[1]) / 2;
		const lz = (p.z[0] + p.z[1]) / 2;
		return {
			center: {
				x: craft.position.x + c * lx + s * lz,
				y: sole + ((p.y[0] + p.y[1]) / 2) * scale,
				z: craft.position.z - s * lx + c * lz
			},
			half: {
				x: (p.x[1] - p.x[0]) / 2,
				y: ((p.y[1] - p.y[0]) / 2) * scale,
				z: (p.z[1] - p.z[0]) / 2
			},
			orientation
		};
	});
}
