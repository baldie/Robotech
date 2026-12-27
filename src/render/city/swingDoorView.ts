// The Earth town's street doors (#3366): two wooden leaves in a timber frame,
// with hinges at the jambs and a handle on either face, painted or stained to
// suit the house's own wall; a plain boarded pair at its back.
//
// Render only reads: which doors are off shut, and how far, is the run's
// (core/earth/swingDoors). Every shut one is drawn in one mesh with the frames,
// one draw call for the town. One on the move is left out of that and drawn by
// two leaves of its own, from a pool that grows to the most ever moving at once.
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { CityLayout } from '../../core/city/layout';
import type { StreetDoor } from '../../core/city/interior';
import { leafPose, SWING, type SwingDoor, type TownDoor } from '../../core/earth/swingDoors';
import type { Vec3 } from '../../core/math';
import { coplanar } from '../coplanar';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { rgb, scaleRGB, type RGB } from './geometry';
import type { CityLook } from './looks';
import { geometry, material, type Geometry } from './supplyView';

/** taste:materials, a guess: not yet seen by David. Metres. */
export const SWING_DOOR_LOOK = {
	/** Sun-faded paint or stain, by the house's wall (core/city/layout PALETTE): never its own colour. */
	finish: {
		2: rgb('#80654c'), // cream: chestnut
		3: rgb('#5f7682'), // peach: slate blue
		6: rgb('#5f4a3c'), // amber: walnut
		8: rgb('#7d554b'), // grey: oxblood
		9: rgb('#647d92'), // white: harbour blue
		11: rgb('#98805f') // steel: honey oak
	} as Readonly<Record<number, RGB>>,
	/** A wall of any other colour. */
	other: rgb('#705844'),
	/** A shop's: varnished dark, with a brass plate to push. */
	shop: rgb('#523c33'),
	brass: rgb('#b89a5c'),
	/** A back door's bare boards, weathered. */
	boards: rgb('#8b7c69'),
	iron: rgb('#3b3936'),
	/** The frame round the doorway: how wide, and how far proud of the wall. */
	frame: { wide: 0.1, proud: 0.04 }
} as const;

export interface SwingDoorView {
	readonly meshes: readonly Mesh[];
	/** The doors a run has on the move; absent, every one is shut. */
	frame(doors: readonly SwingDoor[] | undefined, eye: Vec3): void;
	/** A house fallen (#454): its doors go with it. */
	fell(building: number): void;
	/** A new run: every house's doors back. */
	stand(): void;
	/** Every leaf drawn off shut now, for a headless check. */
	readonly moving: readonly Mesh[];
	dispose(): void;
}

type Style = 'panel' | 'shop' | 'boards';
interface Finish {
	readonly style: Style;
	readonly wood: RGB;
}

/** What a door is made of: its house's, a shop's, or a back door's. */
export function finishOf(layout: CityLayout, { building, door }: TownDoor): Finish {
	const L = SWING_DOOR_LOOK;
	const part = layout.buildings[building]!.parts[0]!;
	if (door.back) return { style: 'boards', wood: L.boards };
	if (part.shops) return { style: 'shop', wood: L.shop };
	return { style: 'panel', wood: L.finish[part.color] ?? L.other };
}

/** A leaf from its hinge along +x, its foot at y 0, the same on both faces. */
function leafGeometry({ style, wood }: Finish, long: number, tall: number): Geometry {
	const L = SWING_DOOR_LOOK;
	const g = geometry();
	const half = SWING.thick / 2;
	const slab = (x0: number, x1: number, y0: number, y1: number, z: number, color: RGB) =>
		g.box([(x0 + x1) / 2, (y0 + y1) / 2, 0], [(x1 - x0) / 2, (y1 - y0) / 2, z], color);
	/** Boards side by side on both faces, no two the same shade: no edges between them, to fight each other. */
	const boards = (from: number, to: number, y0: number, y1: number, z: number, shades: number[]) =>
		shades.forEach((k, i) => {
			const [a, b] = [i, i + 1].map((n) => from + ((to - from) * n) / shades.length) as [
				number,
				number
			];
			const color = scaleRGB(wood, k);
			g.quad([a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z], color);
			g.quad([b, y0, -z], [a, y0, -z], [a, y1, -z], [b, y1, -z], color);
		});
	const hinges = [0.3, tall / 2, tall - 0.3];
	if (style === 'boards') {
		// Upright boards on three ledges.
		slab(0, long, 0, tall, half * 0.5, scaleRGB(wood, 0.9));
		boards(0, long, 0, tall, half * 0.62, [1, 0.88, 1.06, 0.94, 1.01]);
		for (const y of hinges) slab(0.04, long - 0.04, y - 0.09, y + 0.09, half, scaleRGB(wood, 0.8));
	} else {
		// Tongue-and-groove, sunk between its stiles and rails.
		boards(0.14, long - 0.14, 0.26, tall - 0.16, half * 0.5, [0.84, 0.78, 0.88, 0.8]);
		for (const x of [0, long - 0.14]) slab(x, x + 0.14, 0, tall, half, wood);
		for (const [y0, y1] of [
			[0, 0.26],
			[1.12, 1.3],
			[tall - 0.16, tall]
		] as const)
			slab(0.14, long - 0.14, y0, y1, half, wood);
	}
	// A knuckle at the pin, and its strap along the leaf: a long one on boards.
	const strap = style === 'boards' ? 0.55 : 0.16;
	const metal = style === 'shop' ? L.brass : L.iron;
	for (const y of hinges) {
		slab(-0.024, 0.024, y - 0.08, y + 0.08, half + 0.012, metal);
		slab(0.024, strap, y - 0.025, y + 0.025, half + 0.006, metal);
	}
	if (style === 'shop') {
		slab(long - 0.12, long - 0.03, 0.95, 1.4, half + 0.008, L.brass);
		slab(0.02, long - 0.02, 0.03, 0.2, half + 0.006, L.brass);
	} else {
		slab(long - 0.1, long - 0.04, 0.95, 1.15, half + 0.006, metal);
		slab(long - 0.2, long - 0.055, 1.04, 1.07, half + 0.03, metal);
	}
	return g;
}

/** `g`'s corners put where a leaf stands: turned to point `along`, its pin at `hinge` over the sill. */
function stood(g: Geometry, d: StreetDoor, side: 0 | 1): Geometry {
	const { hinge, along } = leafPose(d, side, 0);
	const turn = (from: readonly number[], x: number, y: number, z: number) => {
		const out: number[] = [];
		for (let i = 0; i < from.length; i += 3) {
			const [lx, ly, lz] = [from[i]!, from[i + 1]!, from[i + 2]!];
			out.push(x + along[0] * lx - along[1] * lz, y + ly, z + along[1] * lx + along[0] * lz);
		}
		return out;
	};
	return {
		...g,
		positions: turn(g.positions, hinge[0], d.y0 + FOOT, hinge[1]),
		normals: turn(g.normals, 0, 0, 0)
	};
}

/** How far a leaf's foot hangs over the sill, and its head under the lintel (m). */
const FOOT = 0.015;

/** The timber round a doorway, on the wall outside it. */
function frameGeometry(d: StreetDoor, wood: RGB): Geometry {
	const { wide, proud } = SWING_DOOR_LOOK.frame;
	const g = geometry();
	const across = Math.abs(d.out[1]) > 0.5;
	const piece = (at: readonly [number, number], y0: number, y1: number, half: number) =>
		g.box(
			[at[0] + (d.out[0] * proud) / 2, (y0 + y1) / 2, at[1] + (d.out[1] * proud) / 2],
			across ? [half, (y1 - y0) / 2, proud / 2] : [proud / 2, (y1 - y0) / 2, half],
			wood
		);
	const span = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
	const u = [(d.b[0] - d.a[0]) / span, (d.b[1] - d.a[1]) / span] as const;
	for (const [p, way] of [
		[d.a, -1],
		[d.b, 1]
	] as const)
		piece([p[0] + (u[0] * way * wide) / 2, p[1] + (u[1] * way * wide) / 2], d.y0, d.y1, wide / 2);
	piece([(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], d.y1, d.y1 + wide, span / 2 + wide);
	return g;
}

const corners = (g: Geometry) => g.positions.length / 3;

/** The town's doors, or null for a town with none. */
export function createSwingDoorView(
	scene: Scene,
	layout: CityLayout,
	at: readonly TownDoor[],
	look: CityLook
): SwingDoorView | null {
	if (!at.length) return null;
	const mat = material(scene, look, 'Swing doors', undefined, true);
	coplanar(mat, 'farDoor');
	const mesh = (name: string, g: Geometry) => {
		const m = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.colors = g.colors;
		data.indices = Array.from({ length: corners(g) }, (_, i) => i);
		data.applyToMesh(m, false);
		m.setVerticesData('bary', g.bary, false, 3);
		m.material = mat;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		return m;
	};

	// One leaf's shape a finish and size, and how the town's one mesh is cut up by door.
	const shapes = new Map<string, Geometry>();
	const all: Geometry = { positions: [], normals: [], colors: [], bary: [] };
	const add = (g: Geometry) => {
		for (const k of ['positions', 'normals', 'colors', 'bary'] as const)
			for (const v of g[k]) all[k].push(v);
	};
	const made = at.map((town) => {
		const { door } = town;
		const finish = finishOf(layout, town);
		const { long } = leafPose(door, 0, 0);
		const tall = door.y1 - door.y0 - 2 * FOOT;
		const key = `${finish.style} ${finish.wood.join()} ${long.toFixed(3)} ${tall.toFixed(3)}`;
		let shape = shapes.get(key);
		if (!shape) shapes.set(key, (shape = leafGeometry(finish, long, tall)));
		const from = corners(all);
		add(frameGeometry(door, scaleRGB(finish.wood, 0.7)));
		const leaves = corners(all);
		add(stood(shape, door, 0));
		add(stood(shape, door, 1));
		return { ...town, key, from, leaves, to: corners(all) };
	});
	const still = mesh('Swing doors', all);
	noShadow(
		[still],
		'perf',
		`${corners(all) / 3} triangles over the whole town in every cascade, for wood 7 cm off a wall`
	);

	const fallen = new Set<number>();
	/** What the one mesh leaves out, as a word: it is cut again only when that changes. */
	let cut = '';
	function recut(moving: ReadonlySet<number>) {
		const word = `${[...moving].join()}|${[...fallen].join()}`;
		if (word === cut) return;
		cut = word;
		const indices: number[] = [];
		made.forEach((d, k) => {
			if (fallen.has(d.building)) return;
			for (let i = d.from; i < (moving.has(k) ? d.leaves : d.to); i++) indices.push(i);
		});
		still.setIndices(indices, corners(all));
		still.setEnabled(indices.length > 0);
	}

	/** The leaves of doors on the move, by shape. */
	const pool = new Map<string, Mesh[]>();
	let shown: Mesh[] = [];
	const eyeAt = new Vector3();
	return {
		meshes: [still],
		get moving() {
			return shown;
		},
		frame(doors, eye) {
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
			for (const m of shown) m.setEnabled(false);
			shown = [];
			const used = new Map<string, number>();
			const moving = new Set<number>();
			for (const { at: k, leaves } of doors ?? []) {
				const d = made[k];
				if (!d || fallen.has(d.building)) continue;
				moving.add(k);
				for (const side of [0, 1] as const) {
					const n = used.get(d.key) ?? 0;
					used.set(d.key, n + 1);
					let own = pool.get(d.key);
					if (!own) pool.set(d.key, (own = []));
					let leaf = own[n];
					if (!leaf) {
						leaf = mesh('Swing door leaf', shapes.get(d.key)!);
						castShadow(scene, [leaf]);
						own.push(leaf);
					}
					const { hinge, along } = leafPose(d.door, side, leaves[side].angle);
					leaf.position.set(hinge[0], d.door.y0 + FOOT, hinge[1]);
					leaf.rotation.y = Math.atan2(-along[1], along[0]);
					leaf.setEnabled(true);
					shown.push(leaf);
				}
			}
			recut(moving);
		},
		fell(building) {
			fallen.add(building);
		},
		stand() {
			fallen.clear();
		},
		dispose() {
			for (const m of [still, ...[...pool.values()].flat()]) m.dispose();
			mat.dispose();
		}
	};
}
