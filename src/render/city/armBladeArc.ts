// The arm blade's one white arc (#3817), as a cel in the show has it: a flat crescent along
// the way the blade goes (./armBladeSwing), its head at the blade and its tail closing up
// behind, there for a few frames. It is shaped again each of them, so what shows is always a
// whole crescent with a point at each end, never a piece cut out of one (#3996). One
// see-through draw while it lasts, and none after.
//
// Its shape and its white are guesses (taste:colour-lighting), not yet seen by David.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { ARM_BLADE } from '../../core/drive/armBlade';
import { BIKE_CAMERA } from '../../core/drive/camera';
import { clamp, smoothstep, type Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { SWING, swingAt, swingWay } from './armBladeSwing';

const ARC = {
	/** What it goes round: up from the soles, and ahead of the hips (m). */
	up: 1.3,
	ahead: 0.05,
	/** Its two points, past the blade's tip to what it cuts (m). */
	radius: ARM_BLADE.reach + 0.2,
	/**
	 * How far its outer and inner edges bow off the line between its points at their most, in that
	 * line's lengths: over it, and square to it as the chase camera sees it. The blade's own way is
	 * near level, and from there a straight line.
	 */
	outer: 0.38,
	inner: 0.18,
	/** The ink round it, as round everything the town draws: how wide (m), and its colour. It reads against a white blast by it. */
	ink: 0.06,
	inked: [0.04, 0.08, 0.22],
	/** Pieces of it. */
	parts: 28,
	/** Ms the tail is behind the head, and the ms it is gone by. */
	tailMs: 130,
	lastMs: ARM_BLADE.swingMs + 60,
	alpha: 0.95
} as const;

export interface BladeArc {
	readonly mesh: AbstractMesh;
	/** `ms` into the swing, or undefined for none; `off` where the armour's middle is in its frame. */
	frame(ms: number | undefined, off: Vec3 | null): void;
	dispose(): void;
}

/** Under `frame`, the node the armour's joints are placed in. */
export function createBladeArc(scene: Scene, parent: TransformNode): BladeArc {
	const mesh = new Mesh('Cyclone arm blade arc', scene);
	const positions = new Float32Array((ARC.parts + 1) * 18);
	const colours: number[] = [];
	const indices: number[] = [];
	for (let i = 0; i <= ARC.parts; i++) {
		// Ink, white, ink: each its own two edges, so no colour runs into the next.
		for (const [b, colour] of [ARC.inked, [1, 1, 1], ARC.inked].entries()) {
			colours.push(...colour, 1, ...colour, 1);
			const [was, now] = [6 * (i - 1) + 2 * b, 6 * i + 2 * b];
			if (i) indices.push(was, was + 1, now, now, was + 1, now + 1);
		}
	}
	/** A place on the blade's way, `k` of the swing in (0..1). */
	const along = (k: number): Vec3 => {
		const way = swingWay(SWING.from + (SWING.to - SWING.from) * k);
		return {
			x: way.x * ARC.radius,
			y: ARC.up + way.y * ARC.radius,
			z: ARC.ahead + way.z * ARC.radius
		};
	};
	/** Where that is to the chase camera, as if all of it were as far off as the armour (m). */
	const seen = ({ x, y, z }: Vec3) => {
		const near = BIKE_CAMERA.back / (BIKE_CAMERA.back + z);
		return { x: x * near, y: (y - BIKE_CAMERA.up) * near };
	};
	/** The crescent from `tail` to `head`, each how much of the swing (0..1). */
	const shape = (tail: number, head: number) => {
		const [a, b] = [seen(along(tail)), seen(along(head))];
		// Square to the line between them and as long: up, as it goes from the right to the left.
		const over = { x: a.y - b.y, y: b.x - a.x };
		const ink = ARC.ink / Math.hypot(over.x, over.y);
		let n = 0;
		for (let i = 0; i <= ARC.parts; i++) {
			const k = i / ARC.parts;
			const at = along(tail + (head - tail) * k);
			const bow = Math.sin(Math.PI * k);
			const [outer, inner] = [ARC.outer * bow, ARC.inner * bow];
			// To a point with the white, or it would end square.
			const edge = ink * Math.sqrt(Math.max(0, bow));
			for (const off of [outer + edge, outer, outer, inner, inner, inner - edge]) {
				positions[n++] = at.x + over.x * off;
				positions[n++] = at.y + over.y * off;
				positions[n++] = at.z;
			}
		}
	};
	shape(0, 1);
	const data = new VertexData();
	data.positions = positions;
	data.colors = colours;
	data.indices = indices;
	data.applyToMesh(mesh, true);
	const white = new StandardMaterial('Cyclone arm blade arc', scene);
	white.disableLighting = true;
	white.emissiveColor = Color3.White();
	white.diffuseColor = Color3.Black();
	white.specularColor = Color3.Black();
	white.backFaceCulling = false;
	white.alpha = ARC.alpha;
	white.disableDepthWrite = true;
	// On top, as if painted on the cel: what it cut still stands in its way for the frames it lasts.
	white.depthFunction = Constants.ALWAYS;
	mesh.material = white;
	mesh.isPickable = false;
	mesh.renderingGroupId = WORLD_GROUP;
	// Over the blast of what it cut.
	mesh.alphaIndex = 1e6;
	mesh.parent = parent;
	mesh.setEnabled(false);
	noShadow([mesh], 'vfx');
	/** How much of it there is behind the blade `ms` in. */
	const reached = (ms: number) => (swingAt(ms).yaw - SWING.from) / (SWING.to - SWING.from);
	return {
		mesh,
		frame(ms, off) {
			const on = ms !== undefined && off !== null && ms < ARC.lastMs;
			const tail = on ? reached(Math.max(0, ms - ARC.tailMs)) : 0;
			const head = on ? clamp(reached(ms), 0, 1) : 0;
			const lit = head > tail;
			if (mesh.isEnabled(false) !== lit) mesh.setEnabled(lit);
			if (!lit) return;
			mesh.position.set(off!.x, off!.y, off!.z);
			shape(tail, head);
			mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
			white.alpha = ARC.alpha * (1 - smoothstep(ARM_BLADE.swingMs, ARC.lastMs, ms!));
		},
		dispose: () => mesh.dispose(false, true)
	};
}
