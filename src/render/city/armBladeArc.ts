// The arm blade's one white arc (#3817), as a cel in the show has it: a flat crescent along
// the way the blade goes (./armBladeSwing), its head at the blade and its tail closing up
// behind, there for a few frames. One see-through draw while it lasts, and none after.
//
// Its shape and its white are guesses (taste:colour-lighting), not yet seen by David.
import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { ARM_BLADE } from '../../core/drive/armBlade';
import { clamp, smoothstep, type Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { SWING, swingAt, swingWay } from './armBladeSwing';

const ARC = {
	/** What it goes round: up from the soles, and ahead of the hips (m). */
	up: 1.3,
	ahead: 0.05,
	/** Its outer edge, past the blade's tip to what it cuts, and how thick it is at its widest (m). */
	radius: 2.2,
	thick: 0.65,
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
	const positions: number[] = [];
	const colours: number[] = [];
	const indices: number[] = [];
	for (let i = 0; i <= ARC.parts; i++) {
		const k = i / ARC.parts;
		const way = swingWay(SWING.from + (SWING.to - SWING.from) * k);
		// Fattest past the middle, a point at each end; and stood up, or the camera behind sees its edge.
		const wide = ARC.thick * Math.sin(Math.PI * k ** 1.3);
		const bands = [
			[-ARC.ink, 0, ARC.inked],
			[0, wide, [1, 1, 1]],
			[wide, wide + ARC.ink, ARC.inked]
		] as const;
		for (const [b, [top, foot, colour]] of bands.entries()) {
			for (const down of [top, foot]) {
				const r = ARC.radius - down * 0.5;
				positions.push(way.x * r, ARC.up + way.y * r - down * 0.85, ARC.ahead + way.z * r);
				colours.push(...colour, 1);
			}
			const [was, now] = [6 * (i - 1) + 2 * b, 6 * i + 2 * b];
			if (i) indices.push(was, was + 1, now, now, was + 1, now + 1);
		}
	}
	const data = new VertexData();
	data.positions = positions;
	data.colors = colours;
	data.indices = indices;
	data.applyToMesh(mesh);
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
			const [tail, head] = on
				? [
						Math.floor(reached(Math.max(0, ms - ARC.tailMs)) * ARC.parts),
						Math.ceil(clamp(reached(ms), 0, 1) * ARC.parts)
					]
				: [0, 0];
			const lit = head > tail;
			if (mesh.isEnabled(false) !== lit) mesh.setEnabled(lit);
			if (!lit) return;
			mesh.position.set(off!.x, off!.y, off!.z);
			const part = mesh.subMeshes[0]!;
			part.indexStart = tail * 18;
			part.indexCount = (head - tail) * 18;
			white.alpha = ARC.alpha * (1 - smoothstep(ARM_BLADE.swingMs, ARC.lastMs, ms!));
		},
		dispose: () => mesh.dispose(false, true)
	};
}
