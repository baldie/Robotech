// The spare's bay doors on screen (#451): a lift shaft under a Macross City
// intersection, made here in code, plain on purpose (taste: materials, a guess
// not yet seen by David, logged in Taste.md). An original piece in the city's
// cel style, the supplies' material (render/city/supplyView):
//
// - a concrete collar flush with the street, banded in hazard stripes, yellow
//   and near-black, round a dark square opening;
// - two heavy grey leaves that meet over it, a yellow strip on each meeting
//   edge, and slide apart over the collar as the bay opens;
// - the lift's deck, which comes up the dark with the spare standing on it.
//
// The street is not cut: the opening is a dark plate laid on it, and what is
// still below street level is hidden by the street itself, so the machine
// rises out of the dark. Four draw calls and a few hundred triangles, and
// nothing at all until a bay has opened.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';
import type { Bay, Rise } from '../../core/spare/spare';
import { WORLD_GROUP } from '../groups';
import { rgb } from './geometry';
import type { CityLook } from './looks';
import { geometry, material, type Geometry } from './supplyView';

/** The look and the sizes, in one place (taste: materials, a guess not yet seen by David). Metres. */
export const BAY_LOOK = {
	concreteDark: rgb('#7d7c74'),
	hazard: rgb('#e2b42d'),
	hazardDark: rgb('#2c2b28'),
	leaf: rgb('#8c938f'),
	leafDark: rgb('#646b67'),
	/** The shaft's dark, a deep blue-grey rather than black. */
	dark: rgb('#1b1f27'),
	/** The opening's side, and the collar's width round it. */
	opening: 16,
	collar: 1.6,
	/** The collar's height over the street, and a leaf's thickness. */
	rise: 0.12,
	leafDepth: 0.35,
	/** Hazard stripes along each side of the collar. */
	stripes: 8,
	/** The lift's deck: its side and thickness. */
	deck: 13,
	deckDepth: 0.6
} as const;

function build(scene: Scene, name: string, g: Geometry, mat: ShaderMaterial): Mesh {
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = g.positions;
	data.normals = g.normals;
	data.colors = g.colors;
	data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
	data.applyToMesh(mesh, false);
	mesh.setVerticesData('bary', g.bary, false, 3);
	mesh.material = mat;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.setEnabled(false);
	return mesh;
}

/** The collar, the stripes and the dark: fixed, its origin the opening's middle on the street. */
function frameModel(): Geometry {
	const g = geometry();
	const L = BAY_LOOK;
	const h = L.opening / 2;
	const c = L.collar;
	const y = L.rise / 2;
	// The dark, just over the street, under the collar's lip.
	g.quad([-h, 0.03, -h], [-h, 0.03, h], [h, 0.03, h], [h, 0.03, -h], L.dark);
	// The collar's four sides, each a run of stripes: yellow, dark, yellow...
	const n = L.stripes;
	const run = L.opening + 2 * c;
	for (let side = 0; side < 4; side++) {
		for (let k = 0; k < n; k++) {
			const along = -run / 2 + ((k + 0.5) * run) / n;
			const color = k % 2 === 0 ? L.hazard : L.hazardDark;
			const half = run / n / 2;
			const out = h + c / 2;
			if (side < 2) {
				const z = side === 0 ? -out : out;
				g.box([along, y, z], [half, y, c / 2], color);
			} else {
				const x = side === 2 ? -out : out;
				// The corners are the x-sides' already.
				if (Math.abs(along) > h) continue;
				g.box([x, y, along], [c / 2, y, half], color);
			}
		}
	}
	return g;
}

/** One leaf: half the opening, its meeting edge at x = 0, toward -x. */
function leafModel(sign: 1 | -1): Geometry {
	const g = geometry();
	const L = BAY_LOOK;
	const h = L.opening / 2;
	const w = h / 2;
	const y = L.rise + L.leafDepth / 2;
	g.box([sign * w, y, 0], [w, L.leafDepth / 2, h], L.leaf);
	// Ribs across it, and the yellow strip on the edge where the two meet.
	for (const z of [-h * 0.5, 0, h * 0.5])
		g.box([sign * w, y + L.leafDepth / 2 + 0.06, z], [w - 0.4, 0.06, 0.35], L.leafDark);
	g.box([sign * 0.3, y + L.leafDepth / 2 + 0.02, 0], [0.3, 0.03, h - 0.2], L.hazard);
	return g;
}

/** The lift's deck: its top at the origin. */
function deckModel(): Geometry {
	const g = geometry();
	const L = BAY_LOOK;
	const d = L.deck / 2;
	g.box([0, -L.deckDepth / 2, 0], [d, L.deckDepth / 2, d], L.concreteDark);
	// A stripe round its rim, so it reads as machinery coming up.
	for (const s of [-1, 1]) {
		g.box([0, 0.02, s * (d - 0.4)], [d, 0.03, 0.25], L.hazard);
		g.box([s * (d - 0.4), 0.02, 0], [0.25, 0.03, d - 0.7], L.hazard);
	}
	return g;
}

export interface BayView {
	/** This frame: the bay (null: none to draw), where it is in its opening, and the eye. */
	frame(bay: Bay | null, rise: Rise | null, eye: Vec3): void;
	/** Draw calls and triangles this frame, for the budget. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

export function createBayView(scene: Scene, look: CityLook): BayView {
	const mat = material(scene, look, 'Bay doors');
	const parts = (
		[
			['Bay: frame', frameModel()],
			['Bay: leaf -', leafModel(-1)],
			['Bay: leaf +', leafModel(1)],
			['Bay: deck', deckModel()]
		] as const
	).map(([name, g]) => ({ mesh: build(scene, name, g, mat), triangles: g.positions.length / 9 }));
	const [frame, left, right, deck] = parts.map((p) => p.mesh) as [Mesh, Mesh, Mesh, Mesh];
	const at = new Vector3();
	let shown: Bay | null = null;
	return {
		frame(bay, rise, eye) {
			if (bay !== shown) {
				shown = bay;
				for (const p of parts) p.mesh.setEnabled(!!bay);
				if (bay) for (const p of parts) p.mesh.position.set(bay.at.x, bay.at.y, bay.at.z);
			}
			if (!bay || !rise) return;
			// The leaves slide apart over the collar.
			const slide = rise.doors * (BAY_LOOK.opening / 2 + BAY_LOOK.collar * 0.5);
			left.position.x = bay.at.x - slide;
			right.position.x = bay.at.x + slide;
			// The deck under the spare's soles; out of sight until it nears the street.
			deck.position.y = bay.at.y - rise.sink;
			deck.setEnabled(rise.sink < BAY_LOOK.deckDepth + 0.5 || rise.rise > 0);
			frame.position.y = bay.at.y;
			mat.setVector3('eye', at.set(eye.x, eye.y, eye.z));
		},
		stats() {
			let drawCalls = 0,
				triangles = 0;
			for (const p of parts)
				if (p.mesh.isEnabled()) {
					drawCalls++;
					triangles += p.triangles;
				}
			return { drawCalls, triangles };
		},
		dispose() {
			for (const p of parts) p.mesh.dispose();
			mat.dispose();
		}
	};
}
