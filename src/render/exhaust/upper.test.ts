/**
 * Guardian's upper nozzles (#2245): both fire backwards while forward thrust
 * is held in the air and stay dark while it only hovers, and the foot jets'
 * lift is the same either way. The flight is the real Guardian step (core
 * stepGuardian) on its default tuning; the plumes are the real burners.
 */
import { readFileSync } from 'node:fs';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../../core/collision/graze';
import { box } from '../../core/collision/proxy';
import { BURNER } from '../../core/exhaust/plume';
import type { ProjectedPlume } from '../../core/exhaust/shimmer';
import type { FlightState } from '../../core/flight/model';
import {
	createMode,
	defaultGuardianTuning,
	footThrust,
	stepGuardian,
	tapForm,
	upperThrust,
	type GuardianWorld,
	type ModeState
} from '../../core/guardian/guardian';
import type { InputIntent } from '../../core/input/intent';
import { STEP_MS } from '../../core/loop';
import { createFootBurners } from './feet';
import { createExhaust } from './index';
import { createUpperBurner, UPPER_NOZZLES, UPPER_PIVOT } from './upper';

const tuning = defaultGuardianTuning;
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const world: GuardianWorld = {
	graze: passThrough,
	grazeRadius: defaultGrazeTuning.radius,
	ground: [box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 })],
	minSpeed: 40
};
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const hover: InputIntent = { ...still, boost: true };
/** Forward on the stick (W): the pitch pushed forward. */
const forward: InputIntent = { ...hover, pitch: -1 };
const east = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };

/** Guardian stood on the street, facing +X. */
function stood(): { mode: ModeState; craft: FlightState } {
	return {
		mode: { ...tapForm(createMode()), progress: 1, grounded: true },
		craft: { position: { x: 0, y: tuning.footHeight, z: 0 }, orientation: east, speed: 0 }
	};
}

function fly(
	from: { mode: ModeState; craft: FlightState },
	intent: InputIntent,
	seconds: number
): { mode: ModeState; craft: FlightState } {
	let { mode, craft } = from;
	for (let ms = 0; ms < seconds * 1000; ms += STEP_MS) {
		({ mode, craft } = stepGuardian(mode, craft, intent, STEP_MS, tuning, world));
	}
	return { mode, craft };
}

/** Guardian in the air over the street, just unfolded from flight, facing +X, still. */
function aloft(): { mode: ModeState; craft: FlightState } {
	const { mode, craft } = stood();
	return {
		mode: { ...mode, grounded: false },
		craft: { ...craft, position: { ...craft.position, y: 60 } }
	};
}

describe('the upper nozzles fire with forward thrust (#2245)', () => {
	// Boost holds it up in the air (core/guardian hoverThrust); on the street it is the dash.
	const up = fly(aloft(), hover, 1);
	const thrusting = fly(up, forward, 1);
	const coasting = fly(thrusting, hover, 0.1);

	it('flies the moments the check names: hovering, thrusting forward, then coasting', () => {
		expect(up.mode.grounded).toBe(false);
		expect(thrusting.mode.grounded).toBe(false);
		expect(thrusting.craft.speed).toBeGreaterThan(5);
		expect(coasting.mode.grounded).toBe(false);
		expect(coasting.craft.speed).toBeGreaterThan(1);
	});

	it('is dark hovering, full with the stick forward, and out again coasting', () => {
		expect(upperThrust(up.mode, hover, false)).toBe(0);
		expect(upperThrust(thrusting.mode, forward, false)).toBe(1);
		expect(upperThrust(thrusting.mode, { ...forward, pitch: -0.5 }, false)).toBe(0.5);
		expect(upperThrust(coasting.mode, hover, false)).toBe(0);
	});

	it('is dark on the ground, as a fighter, in Battloid, backing, with the pilot out or no record', () => {
		const ground = stood().mode;
		expect(upperThrust(ground, forward, false)).toBe(0);
		expect(upperThrust(createMode(), forward, false)).toBe(0);
		expect(upperThrust({ ...thrusting.mode, form: 'battloid', stand: 1 }, forward, false)).toBe(0);
		expect(upperThrust(thrusting.mode, { ...hover, pitch: 1 }, false)).toBe(0);
		expect(upperThrust(thrusting.mode, forward, true)).toBe(0);
		expect(upperThrust(thrusting.mode, null, false)).toBe(0);
		expect(upperThrust(null, forward, false)).toBe(0);
	});

	it('leaves the feet lifting the same with and without forward thrust', () => {
		const feet = (m: ModeState, i: InputIntent, speed: number) =>
			footThrust(m, i.boost, speed, false, tuning);
		expect(feet(up.mode, hover, up.craft.speed)).toBe(1);
		expect(feet(thrusting.mode, forward, thrusting.craft.speed)).toBe(1);
		expect(feet(coasting.mode, hover, coasting.craft.speed)).toBe(1);
	});

	it('lights both upper plumes only with forward thrust, the four foot plumes in both', () => {
		const engine = new NullEngine();
		const scene = new Scene(engine);
		try {
			const exhaust = createExhaust(scene, BURNER);
			// The rig's pivots, as the battloid model names them; each foot a small mesh to measure.
			const torso = new TransformNode('Transform:Bone.Torsel_133', scene);
			const cannon = new TransformNode('Transform:Bone.Torsel.FastpackCANNON_119', scene);
			const feetNodes = ['UPPER.R_15', 'UPPERx.L_139', 'LOWER.R_18', 'LOWERx.L_142'].map(
				(name, i) => {
					const node = new TransformNode(`Transform:Exhaust.${name}`, scene);
					node.position.set(i < 2 ? 1 : -1, -3, 0);
					MeshBuilder.CreateBox(`foot ${name}`, { size: 0.6 }, scene).parent = node;
					return node;
				}
			);
			const upper = createUpperBurner(exhaust, [cannon, torso, ...feetNodes])!;
			const feet = createFootBurners(exhaust, feetNodes);
			expect(upper.mesh.parent).toBe(torso);
			expect(feet).toHaveLength(4);
			new FreeCamera('behind', new Vector3(0, 2, 40), scene).setTarget(Vector3.Zero());
			scene.render();
			const lit = (intent: InputIntent, at: { mode: ModeState; craft: FlightState }) => {
				for (let i = 0; i < 120; i++) {
					upper.drive(upperThrust(at.mode, intent, false), STEP_MS);
					const f = footThrust(at.mode, intent.boost, at.craft.speed, false, tuning);
					for (const b of feet) b.drive(f, STEP_MS);
				}
				// As the scene does: drawn only while it burns.
				upper.mesh.setEnabled(upper.thrust > 0.001);
				const plumes: ProjectedPlume[] = [];
				upper.project(scene, plumes);
				const footPlumes: ProjectedPlume[] = [];
				for (const b of feet) b.project(scene, footPlumes);
				return {
					upper: plumes.length,
					feet: footPlumes.map((p) => p.strength)
				};
			};
			const hovering = lit(hover, up);
			const pushing = lit(forward, thrusting);
			const released = lit(hover, coasting);
			expect(hovering.upper).toBe(0);
			expect(pushing.upper).toBe(2);
			expect(released.upper).toBe(0);
			// The same lift (full, on boost) in all three, give or take the spool's last 1e-4.
			for (const run of [hovering, pushing, released]) {
				expect(run.feet).toHaveLength(4);
				for (const s of run.feet) expect(s).toBeCloseTo(1, 4);
			}
		} finally {
			scene.dispose();
			engine.dispose();
		}
	});
});

describe('the upper nozzles on the model (#2245)', () => {
	const g = JSON.parse(readFileSync('public/assets/vermillion/battloid/scene.gltf', 'utf8'));
	const pivot = g.nodes.findIndex((n: { name: string }) => UPPER_PIVOT.test(n.name));

	it('hang on the torso pivot, which carries the FAST pack boosters', () => {
		expect(g.nodes[pivot].name).toBe('Transform:Bone.Torsel_133');
		// The low-power form merges its materials but keeps the pivot, at the same place.
		const lite = JSON.parse(
			readFileSync('public/assets/vermillion/battloid-lite/scene.gltf', 'utf8')
		);
		const litePivot = lite.nodes.find((n: { name: string }) => UPPER_PIVOT.test(n.name));
		expect(litePivot.translation).toEqual(g.nodes[pivot].translation);
	});

	it('sit at the aft face of the FastPackBoostNozzle mesh, one each side, facing aft', () => {
		const boosters = (g.nodes[pivot].children as number[])
			.map((i) => g.nodes[i])
			.filter(
				(n: { mesh?: number }) =>
					n.mesh !== undefined &&
					g.materials[g.meshes[n.mesh].primitives[0].material].name === 'FastPackBoostNozzle'
			);
		expect(boosters).toHaveLength(1);
		const a = g.accessors[g.meshes[boosters[0].mesh].primitives[0].attributes.POSITION];
		const [lo, hi] = [a.min as number[], a.max as number[]];
		expect(UPPER_NOZZLES).toHaveLength(2);
		expect(UPPER_NOZZLES.map((n) => Math.sign(n.position.x)).sort()).toEqual([-1, 1]);
		for (const n of UPPER_NOZZLES) {
			expect(n.direction).toEqual({ x: 0, y: 0, z: 1 });
			expect(n.position.x).toBeGreaterThan(lo[0]! + n.radius);
			expect(n.position.x).toBeLessThan(hi[0]! - n.radius);
			expect(n.position.y).toBeGreaterThan(lo[1]!);
			expect(n.position.y).toBeLessThan(hi[1]!);
			expect(hi[2]! - n.position.z).toBeLessThan(0.1);
		}
	});
});
