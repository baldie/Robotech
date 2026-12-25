// The Invid Scout's stand-in (#2895): three plain blocks in one flat colour, at
// its true size (Canon.md), until David's model is in (#2909). Its look gets no
// verdict, so it has none: the claws are blocks of their own only because
// seeing one go up is the warning before it comes down.
//
// Render only reads: where each stands and what its claw does is core's
// (core/earth/scout), drawn between steps.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { clawLift, scoutUp, SCOUT, type Scout } from '../../core/earth/scout';
import { WORLD_GROUP } from '../groups';
import { castShadow } from '../shadowPolicy';
import { cityHaze } from './hazePlugin';

/** The body's share of the whole, and each claw's: together they fill its size and no more. */
const CLAW = { x: 0.7, y: 0.9, z: 1.5 } as const;
const BODY = {
	x: SCOUT.size.x - 2 * CLAW.x,
	y: SCOUT.size.y,
	z: SCOUT.size.z - 0.6
} as const;
/** A raised claw tips up this far about its shoulder, radians. */
const TIP = 1.2;

export interface ScoutView {
	/** The Scouts as they are `alpha` of the way through the step. */
	frame(scouts: readonly Scout[], alpha: number): void;
	dispose(): void;
}

interface Blocks {
	readonly root: TransformNode;
	readonly shoulders: readonly TransformNode[];
}

export function createScoutView(scene: Scene): ScoutView {
	const material = cityHaze(new StandardMaterial('Scout stand-in', scene));
	material.diffuseColor = new Color3(0.3, 0.3, 0.32);
	material.specularColor = Color3.Black();
	const made: Blocks[] = [];

	const make = (n: number): Blocks => {
		const root = new TransformNode(`Scout ${n}`, scene);
		const block = (name: string, size: { x: number; y: number; z: number }): Mesh => {
			const mesh = CreateBox(
				`Scout ${n} ${name}`,
				{ width: size.x, height: size.y, depth: size.z },
				scene
			);
			mesh.material = material;
			mesh.renderingGroupId = WORLD_GROUP;
			mesh.isPickable = false;
			return mesh;
		};
		const body = block('body', BODY);
		body.parent = root;
		body.position.set(0, BODY.y / 2, (BODY.z - SCOUT.size.z) / 2);
		const claws: Mesh[] = [];
		const shoulders = [-1, 1].map((side) => {
			const shoulder = new TransformNode(`Scout ${n} shoulder ${side}`, scene);
			shoulder.parent = root;
			shoulder.position.set(
				(side * (SCOUT.size.x - CLAW.x)) / 2,
				SCOUT.size.y * 0.5,
				SCOUT.size.z / 2 - CLAW.z
			);
			const claw = block(`claw ${side}`, CLAW);
			claw.parent = shoulder;
			claw.position.set(0, 0, CLAW.z / 2);
			claws.push(claw);
			return shoulder;
		});
		castShadow(scene, [body, ...claws]);
		return { root, shoulders };
	};

	return {
		frame(scouts, alpha) {
			while (made.length < scouts.length) made.push(make(made.length));
			made.forEach(({ root, shoulders }, k) => {
				const s = scouts[k];
				const up = !!s && scoutUp(s);
				if (root.isEnabled(false) !== up) root.setEnabled(up);
				if (!up) return;
				const { position: a, heading: h } = s.before;
				const { position: b } = s;
				root.position.set(
					a.x + (b.x - a.x) * alpha,
					a.y + (b.y - a.y) * alpha,
					a.z + (b.z - a.z) * alpha
				);
				const turn = s.heading - h;
				root.rotation.y = h + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha;
				for (const shoulder of shoulders) shoulder.rotation.x = -TIP * clawLift(s.claw);
			});
		},
		dispose() {
			for (const { root } of made) root.dispose(false);
			material.dispose();
		}
	};
}
