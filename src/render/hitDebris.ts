// Chips knocked off an Invid where a blow hurts it (#4333): a brief spray of dark
// armour splinters out of the strike point, tumbling down. One mesh, one draw
// call, a fixed pool; the oldest give way.
//
// Render only reads: core says what was hit, where, and which way is out
// (`RunStep.invidStruck`), and a miss says nothing. The scatter is `seeded()`
// and it moves on the frame's fx clock, as metalSparks.ts does.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../core/breach/random';
import type { InvidStruck } from '../core/earth/invidStruck';
import { WORLD_GROUP } from './groups';
import { noShadow } from './shadowPolicy';

/** Taste call (materials, pacing): every number a guess, not yet seen by David. */
export const HIT_DEBRIS = {
	/** Chips from one blow. */
	amount: 9,
	/** Ms each lives, give or take a quarter; over the last third it shrinks away. */
	lifeMs: 700,
	/** How long a chip is (m), on a Scout... */
	size: [0.1, 0.26],
	/** ...and how much bigger off the bigger ones. */
	big: { scout: 1, soldier: 1, shockTrooper: 1.4, enforcer: 2, royalCommand: 1.8 },
	/** m/s out of the strike point, how much of that goes anywhere else, and a little up. */
	speed: [3, 8],
	stray: 0.75,
	up: 1.5,
	gravity: 12,
	/** Radians a second it tumbles. */
	spin: 14,
	pool: { desktop: 108, lowPower: 54 },
	/** Scorched plate, a little warm in the shade. */
	colour: [0.2, 0.13, 0.12],
	glow: [0.07, 0.035, 0.03]
} as const;

export interface HitDebrisView {
	/** A spray off `blow`. */
	burst(blow: InvidStruck): void;
	/** Moves and draws them, `dtMs` of the fx clock on. */
	frame(dtMs: number): void;
	/** Chips in the air, for a check. */
	live(): number;
	readonly mesh: Mesh;
	dispose(): void;
}

interface ChipOff {
	readonly at: Vector3;
	readonly v: Vector3;
	readonly axis: Vector3;
	turned: number;
	size: number;
	age: number;
	life: number;
}

export function createHitDebrisView(
	scene: Scene,
	{ lowPower = false, seed = 4333 } = {}
): HitDebrisView {
	const t = HIT_DEBRIS;
	const size = t.pool[lowPower ? 'lowPower' : 'desktop'];
	const random = seeded(seed);
	const among = ([a, b]: readonly [number, number]) => a + (b - a) * random();
	const any = () => 2 * random() - 1;
	const chips = Array.from({ length: size }, (): ChipOff => ({
		at: new Vector3(),
		v: new Vector3(),
		axis: new Vector3(0, 1, 0),
		turned: 0,
		size: 0,
		age: Infinity,
		life: 1
	}));
	let next = 0;
	let flying = 0;

	// A three-cornered splinter, a metre long till it is scaled.
	const mesh = CreateCylinder(
		'hit debris',
		{ height: 0.25, diameterTop: 0.55, diameterBottom: 1, tessellation: 3 },
		scene
	);
	mesh.convertToFlatShadedMesh();
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	const material = new StandardMaterial('hit debris', scene);
	material.diffuseColor = new Color3(...t.colour);
	material.emissiveColor = new Color3(...t.glow);
	material.specularColor = Color3.Black();
	mesh.material = material;
	const buffer = new Float32Array(size * 16);
	mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
	mesh.thinInstanceCount = 0;
	// With no thin instances Babylon draws the mesh itself, at the world's origin (#2493).
	mesh.isVisible = false;
	// A hand long, and gone in under a second.
	noShadow([mesh], 'vfx');
	// Compiled once the first frame is out, so the first hit does not stall on it (#57).
	scene.onAfterRenderObservable.addOnce(() => {
		void material.forceCompilationAsync(mesh, { useInstances: true }).catch(() => undefined);
	});

	const scaling = new Vector3();
	const turn = new Quaternion();
	const m = new Matrix();

	return {
		mesh,
		live: () => flying,
		burst({ at, out, who }) {
			const big = t.big[who];
			for (let i = 0; i < t.amount; i++) {
				const chip = chips[next]!;
				next = (next + 1) % size;
				const speed = among(t.speed);
				chip.at.set(at.x, at.y, at.z);
				chip.v.set(
					(out.x + t.stray * any()) * speed,
					(out.y + t.stray * any()) * speed + t.up,
					(out.z + t.stray * any()) * speed
				);
				chip.axis.set(any(), any(), any() + 1e-3).normalize();
				chip.turned = random() * 2 * Math.PI;
				chip.size = among(t.size) * big;
				chip.age = 0;
				chip.life = t.lifeMs * (0.75 + 0.5 * random());
			}
			flying = Math.max(flying, 1);
		},
		frame(dtMs) {
			if (!flying) return;
			const dt = Math.min(100, dtMs) / 1000;
			let n = 0;
			for (const chip of chips) {
				if (chip.age >= chip.life) continue;
				chip.age += dt * 1000;
				if (chip.age >= chip.life) continue;
				chip.v.y -= t.gravity * dt;
				chip.at.addInPlaceFromFloats(chip.v.x * dt, chip.v.y * dt, chip.v.z * dt);
				chip.turned += t.spin * dt;
				const s = chip.size * Math.min(1, 3 * (1 - chip.age / chip.life));
				scaling.set(s, s, s);
				Quaternion.RotationAxisToRef(chip.axis, chip.turned, turn);
				Matrix.ComposeToRef(scaling, turn, chip.at, m);
				m.copyToArray(buffer, n++ * 16);
			}
			flying = n;
			mesh.thinInstanceCount = n;
			mesh.isVisible = n > 0;
			if (n) mesh.thinInstanceBufferUpdated('matrix');
		},
		dispose() {
			mesh.dispose(false, true);
		}
	};
}
