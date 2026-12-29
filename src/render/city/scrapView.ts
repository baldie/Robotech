// Scrap in the Earth town (#3438): the part worth having on a wreck, a wall or a
// machine, and the soft band of pale light that sweeps over it every few seconds.
// The part and never the whole object, as David described it. Emptied, the part has
// gone and the dark hole it was in is left; #3444 does that properly, and gives
// each kind its own look.
//
// Stand-ins, made here: an engine, a run of pipes and an open panel. No beam, no
// dot on the radar and no flash: it is not a loot beam (#3185), glass in the sun
// (#2415) or the glint on an enemy (#268).
//
// Render only reads: which shine, and where, are the run's (core/earth/scrapStep).
import { Constants } from '@babylonjs/core/Engines/constants';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { ScrapKind, ScrapPart } from '../../core/earth/scrap';
import type { ScrapShown } from '../../core/earth/scrapStep';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { cityHaze } from './hazePlugin';

/** The shine: every so often (ms), how long it takes to cross, and how wide it is (m). A guess (taste:colour-lighting), not yet seen by David. */
export const SHINE = { everyMs: 4000, crossMs: 1100, wide: 0.24, holds: 9, slant: 0.32 } as const;
/** Further than this (m) none is drawn. */
const REACH = 70;
/** The most drawn at once, nearest first: 16 shine, and the emptied nearby. */
const SLOTS = 32;
const PIECES = 32;

type Shape = 'engine' | 'pipes' | 'panel';
/** Which stand-in each kind is, and how wide and tall (m). */
const LOOK: Readonly<
	Record<ScrapKind, { readonly as: Shape; readonly w: number; readonly h: number }>
> = {
	car: { as: 'engine', w: 0.9, h: 0.42 },
	generator: { as: 'engine', w: 0.8, h: 0.6 },
	pump: { as: 'engine', w: 0.42, h: 0.6 },
	pipes: { as: 'pipes', w: 0.7, h: 0.95 },
	sink: { as: 'pipes', w: 0.5, h: 0.42 },
	rubble: { as: 'pipes', w: 0.85, h: 0.5 },
	dumpster: { as: 'pipes', w: 1.1, h: 0.6 },
	panel: { as: 'panel', w: 0.55, h: 0.75 },
	copier: { as: 'panel', w: 0.7, h: 0.4 },
	tv: { as: 'panel', w: 0.65, h: 0.4 },
	fridge: { as: 'panel', w: 0.5, h: 0.5 },
	stove: { as: 'panel', w: 0.55, h: 0.35 },
	transformer: { as: 'panel', w: 0.7, h: 0.75 }
};

/** How far across its part a shine is at `clock`, 0 to 1; null between two. Neighbours are out of step. */
export function shineAt(place: number, clock: number): number | null {
	const ms = (clock + place * 1373) % SHINE.everyMs;
	return ms < SHINE.crossMs ? ms / SHINE.crossMs : null;
}

const STEEL = [0.42, 0.44, 0.46];
const DARK = [0.2, 0.21, 0.22];
const COPPER = [0.4, 0.27, 0.19];
const BRASS = [0.5, 0.44, 0.28];
const HOSE = [0.09, 0.09, 0.1];
const RED = [0.36, 0.17, 0.14];

type Bit = Mesh;

/** The bits of each stand-in, a metre wide and tall about its middle, its face to +z. */
function bitsOf(scene: Scene, shape: Shape): Bit[] {
	const out: Bit[] = [];
	const tint = (m: Mesh, c: readonly number[]) => {
		const n = m.getTotalVertices();
		m.setVerticesData(
			'color',
			Float32Array.from({ length: n * 4 }, (_, k) => [...c, 1][k % 4]!)
		);
		out.push(m);
	};
	const block = (c: number[], x: number, y: number, z: number, w: number, h: number, d: number) => {
		const m = CreateBox('bit', { width: w, height: h, depth: d }, scene);
		m.bakeTransformIntoVertices(Matrix.Translation(x, y, z));
		tint(m, c);
	};
	const rod = (
		c: number[],
		[x, y, z]: readonly [number, number, number],
		long: number,
		r: number,
		way: 'x' | 'y' | 'z' = 'y',
		lean = 0
	) => {
		const m = CreateCylinder('bit', { height: long, diameter: r * 2, tessellation: 8 }, scene);
		const turn =
			way === 'x'
				? Matrix.RotationZ(Math.PI / 2 + lean)
				: way === 'z'
					? Matrix.RotationX(Math.PI / 2)
					: Matrix.RotationZ(lean);
		m.bakeTransformIntoVertices(turn.multiply(Matrix.Translation(x, y, z)));
		tint(m, c);
	};
	if (shape === 'engine') {
		block(STEEL, 0, -0.08, 0.05, 0.62, 0.62, 0.1);
		block(DARK, 0, 0.32, 0.07, 0.7, 0.2, 0.1);
		for (const x of [-0.24, -0.08, 0.08, 0.24]) rod(BRASS, [x, 0.44, 0.09], 0.12, 0.035);
		rod(DARK, [-0.2, -0.22, 0.12], 0.05, 0.15, 'z');
		rod(STEEL, [-0.2, -0.22, 0.15], 0.03, 0.07, 'z');
		rod(DARK, [0.16, -0.1, 0.12], 0.05, 0.1, 'z');
		rod(HOSE, [0.38, 0.05, 0.09], 0.7, 0.04, 'y', 0.2);
		rod(HOSE, [-0.39, 0.0, 0.08], 0.75, 0.035, 'y', -0.12);
		rod(COPPER, [0.02, 0.13, 0.12], 0.6, 0.022, 'x', 0.1);
	} else if (shape === 'pipes') {
		for (const [x, c, r] of [
			[-0.33, COPPER, 0.045],
			[-0.14, STEEL, 0.06],
			[0.12, COPPER, 0.035]
		] as const)
			rod([...c], [x, 0, 0.06], 0.94, r);
		rod(STEEL, [0.08, 0.2, 0.07], 0.75, 0.045, 'x');
		rod(DARK, [-0.14, 0.2, 0.08], 0.14, 0.085);
		rod(RED, [-0.14, 0.2, 0.17], 0.03, 0.11, 'z');
		rod(HOSE, [0.3, -0.2, 0.06], 0.55, 0.022, 'y', 0.35);
		rod(COPPER, [0.36, -0.24, 0.07], 0.5, 0.014, 'y', 0.6);
		rod(BRASS, [0.02, -0.28, 0.07], 0.4, 0.03, 'x', -0.08);
	} else {
		for (const y of [0.28, 0.06, -0.16])
			for (const x of [-0.28, -0.1, 0.08]) block(DARK, x, y, 0.06, 0.13, 0.16, 0.07);
		for (const x of [-0.28, -0.1, 0.08]) block(BRASS, x, 0.42, 0.05, 0.03, 0.12, 0.03);
		rod(COPPER, [0.3, 0.1, 0.07], 0.34, 0.08);
		rod(DARK, [0.3, 0.3, 0.07], 0.05, 0.1);
		rod(DARK, [0.3, -0.1, 0.07], 0.05, 0.1);
		rod(RED, [-0.16, -0.36, 0.06], 0.4, 0.018, 'x', 0.15);
		rod(COPPER, [0.02, -0.4, 0.07], 0.62, 0.016, 'x', -0.12);
		rod(STEEL, [0.05, -0.33, 0.06], 0.55, 0.018, 'x', 0.05);
	}
	return out;
}

/** The band of light: strongest down its middle, gone at every edge. */
function bandMesh(scene: Scene): Mesh {
	const [across, up] = [
		[-0.5, -0.2, 0, 0.2, 0.5],
		[-0.5, -0.3, 0.3, 0.5]
	];
	const strong = [0, 0.45, 1, 0.45, 0];
	const positions: number[] = [];
	const colors: number[] = [];
	const indices: number[] = [];
	up.forEach((y, j) =>
		across.forEach((x, i) => {
			positions.push(x, y, 0);
			colors.push(1, 1, 1, strong[i]! * (j === 0 || j === 3 ? 0 : 0.75));
			if (i === 4 || j === 3) return;
			const n = i + j * 5;
			indices.push(n, n + 1, n + 6, n, n + 6, n + 5);
		})
	);
	const mesh = new Mesh('Scrap: shine', scene);
	const data = new VertexData();
	Object.assign(data, { positions, colors, indices });
	data.applyToMesh(mesh);
	mesh.hasVertexAlpha = true;
	const light = new StandardMaterial('Scrap: shine', scene);
	light.diffuseColor = Color3.Black();
	light.specularColor = Color3.Black();
	light.emissiveColor = new Color3(0.95, 0.93, 0.84);
	light.disableLighting = true;
	light.backFaceCulling = false;
	light.disableDepthWrite = true;
	light.alphaMode = Constants.ALPHA_ADD;
	mesh.material = light;
	return mesh;
}

export interface ScrapView {
	/** This frame's parts and the pieces in the air, at the run's `clock` (ms). */
	frame(parts: readonly ScrapShown[], pieces: readonly Vec3[], clock: number, eye: Vec3): void;
	dispose(): void;
}

export function createScrapView(scene: Scene): ScrapView {
	const metal = cityHaze(new StandardMaterial('Scrap', scene));
	metal.diffuseColor = Color3.White();
	metal.emissiveColor = new Color3(0.06, 0.06, 0.06);
	metal.specularColor = Color3.Black();
	const hole = cityHaze(new StandardMaterial('Scrap: hole', scene));
	hole.diffuseColor = new Color3(0.13, 0.12, 0.11);
	hole.specularColor = Color3.Black();

	const slotted = (mesh: Mesh, slots = SLOTS) => {
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.alwaysSelectAsActiveMesh = true;
		mesh.setEnabled(false);
		const buffer = new Float32Array(slots * 16);
		mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
		return { mesh, buffer, n: 0, slots };
	};
	const shaped = (shape: Shape) => {
		const made = Mesh.MergeMeshes(bitsOf(scene, shape), true)!;
		made.name = `Scrap: ${shape}`;
		made.material = metal;
		return slotted(made);
	};
	const shapes = { engine: shaped('engine'), pipes: shaped('pipes'), panel: shaped('panel') };
	const plate = slotted(CreateBox('Scrap: hole', { width: 1, height: 1, depth: 0.04 }, scene));
	plate.mesh.material = hole;
	const bit = CreateBox('Scrap: piece', { width: 0.12, height: 0.07, depth: 0.05 }, scene);
	bit.setVerticesData(
		'color',
		Float32Array.from({ length: bit.getTotalVertices() * 4 }, (_, k) => [...BRASS, 1][k % 4]!)
	);
	bit.material = metal;
	const flying = slotted(bit, PIECES);
	const band = slotted(bandMesh(scene));
	castShadow(
		scene,
		Object.values(shapes).map((s) => s.mesh)
	);
	// The hole is flat on what it is in; the pieces are in the air for half a second.
	noShadow([plate.mesh, flying.mesh, band.mesh], 'vfx');
	const all = [...Object.values(shapes), plate, flying, band];

	const at = new Vector3();
	const turn = new Quaternion();
	const size = new Vector3();
	const matrix = new Matrix();
	const local = new Vector3();
	type Slotted = ReturnType<typeof slotted>;
	/** One more of `s`, `off` from part `p`'s middle in its own frame. */
	const put = (s: Slotted, p: ScrapPart, off: readonly [number, number, number], roll = 0) => {
		if (s.n >= s.slots) return;
		Quaternion.RotationYawPitchRollToRef(p.yaw, p.up ? -Math.PI / 2 : 0, 0, turn);
		local.set(...off).rotateByQuaternionToRef(turn, at);
		at.addInPlaceFromFloats(p.x, p.y, p.z);
		if (roll) Quaternion.RotationYawPitchRollToRef(p.yaw, p.up ? -Math.PI / 2 : 0, roll, turn);
		Matrix.ComposeToRef(size, turn, at, matrix);
		matrix.copyToArray(s.buffer, s.n++ * 16);
	};
	return {
		frame(parts, pieces, clock, eye) {
			if (!parts.length && !pieces.length && all.every((s) => !s.mesh.isEnabled(false))) return;
			const away = ({ part: p }: ScrapShown) => Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
			for (const s of all) s.n = 0;
			const near = parts
				.map((s) => ({ s, d: away(s) }))
				.filter(({ d }) => d < REACH)
				.sort((a, b) => a.d - b.d)
				.slice(0, SLOTS);
			for (const { s, d } of near) {
				const { part, place, shines } = s;
				const { as, w, h } = LOOK[part.kind];
				size.set(w * 1.05, h * 1.05, 1);
				put(plate, part, [0, 0, 0]);
				if (!shines) continue;
				size.set(w, h, 1);
				put(shapes[as], part, [0, 0, 0]);
				const k = shineAt(place, clock);
				if (k === null) continue;
				// Thin as it comes and goes, and never too thin to see across a street.
				const wide = SHINE.wide * Math.max(1, d / SHINE.holds) * Math.sin(Math.PI * k);
				size.set(Math.min(wide, w), h * 0.92, 1);
				put(band, part, [(k - 0.5) * w * 0.72, 0, 0.21], SHINE.slant);
			}
			pieces.slice(0, PIECES).forEach((p, k) => {
				at.set(p.x, p.y, p.z);
				Quaternion.RotationYawPitchRollToRef(clock / 90 + k, clock / 70 + k * 2, 0, turn);
				Matrix.ComposeToRef(size.setAll(1), turn, at, matrix);
				matrix.copyToArray(flying.buffer, flying.n++ * 16);
			});
			for (const { mesh, n } of all) {
				mesh.thinInstanceCount = n;
				mesh.setEnabled(n > 0);
				if (n) mesh.thinInstanceBufferUpdated('matrix');
			}
		},
		dispose() {
			for (const { mesh } of all) mesh.dispose();
			band.mesh.material?.dispose();
			metal.dispose();
			hole.dispose();
		}
	};
}
