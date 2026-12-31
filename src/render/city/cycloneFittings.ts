// What the town hangs on the Cyclone's model (#2910), made in code:
//  - **Its lamps.** A glass over each of the six its maker painted on the front,
//    and a red plate behind the louvres of its tail: one mesh on the machine's own
//    skeleton, so each goes wherever its part does. Lit, they are plain bright
//    colour and a soft light stands round them, wide enough to find from down the
//    street; out, they are dark glass.
//  - **Where a cell goes in,** under the lid on its tank: seen while one does.
//  - **Its stand,** down while nobody is on it.
//
// Taste calls (silhouettes, materials, colour-lighting): every number is a guess (Taste.md).
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Material } from '@babylonjs/core/Materials/material';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { smoothstep } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { warmShader } from '../warmShader';
import {
	applyCanisterPart,
	canisterBandMaterial,
	canisterBodyMaterial,
	celCanister,
	loadCanister
} from './canisterModel';
import { CELL_SIZE } from './cellView';
import type { CycloneModel } from './cycloneModel';
import { cityHaze } from './hazePlugin';

type P = readonly [number, number, number];
type Rgb = readonly [number, number, number];

const YELLOW = { lit: [1, 0.9, 0.5], out: [0.16, 0.15, 0.07] } as const;
const RED = { lit: [1, 0.16, 0.1], out: [0.13, 0.03, 0.03] } as const;

/** The front's lamps on the bike's right, m in its frame (the left's are their mirror): the part each is set in, its middle, its radius. */
export const LENSES = [
	{ part: 'Part.HombLuces00', at: [0.287, 1.002, 0.505], size: 0.026, glass: YELLOW },
	{ part: 'Part.RLuzfrontal00', at: [0.104, 0.975, 0.612], size: 0.021, glass: YELLOW },
	{ part: 'Part.RLuzfrontal00', at: [0.0625, 0.955, 0.61], size: 0.028, glass: RED }
] as const;
/** The plate in its tail: its lower and upper edge (y, z), and half its width. */
export const TAIL = {
	part: 'Part.Turbina002',
	low: [0.985, -0.975],
	high: [1.175, -1.02],
	half: 0.07,
	glass: RED
} as const;

/** The light round a lamp: metres across at the least and the most, its share of the way to the eye between, and how strong at its middle. */
export const LAMP_LIGHT = { least: 0.3, most: 2.4, share: 0.05, strength: 0.85 } as const;
/** Those lights: one for each inner lamp in front, one behind. Where, and which way it shines. */
const LIGHTS = [
	{ at: [0.104, 0.975, 0.63], way: 1, colour: [1, 0.86, 0.5] },
	{ at: [-0.104, 0.975, 0.63], way: 1, colour: [1, 0.86, 0.5] },
	{ at: [0, 1.08, -1.08], way: -1, colour: [1, 0.16, 0.1] }
] as const;

/** A cell going in (s): the lid up, the cell down into its seat, the lid shut on it. */
export const FILL = { lid: 0.25, down: 0.85, hold: 1.15, shut: 1.5 } as const;
/** The lid's hinge at its front (y, z), and how far it opens (radians). */
const LID = { part: 'Part.tapa008', hinge: [1.155, -0.02], open: 1.15 } as const;
/** Where the cell's foot is when it is in, and how far over that it starts (m). */
const SEAT = { y: 0.955, z: -0.2, over: 0.3 } as const;

/** What a cell going in looks like `s` seconds in: the lid's opening (0..1), how far down the cell is (0..1). Null once done. */
export function fillAt(s: number): { readonly lid: number; readonly down: number } | null {
	if (!(s >= 0) || s >= FILL.shut) return null;
	return {
		lid: smoothstep(0, FILL.lid, s) * (1 - smoothstep(FILL.hold, FILL.shut, s)),
		down: smoothstep(FILL.lid, FILL.down, s)
	};
}

/** Triangles with a colour to each corner. */
class Shape {
	readonly positions: number[] = [];
	readonly colors: number[] = [];
	readonly indices: number[] = [];
	corner(p: P, [r, g, b]: Rgb, a = 1): number {
		this.positions.push(...p);
		this.colors.push(r, g, b, a);
		return this.positions.length / 3 - 1;
	}
	quad(a: P, b: P, c: P, d: P, colour: Rgb): void {
		const [i, j, k, l] = [a, b, c, d].map((p) => this.corner(p, colour)) as [
			number,
			number,
			number,
			number
		];
		this.indices.push(i, j, k, i, k, l);
	}
	/** A tube from `a` to `b`, `r` thick, closed at both ends. */
	rod(a: P, b: P, r: number, colour: Rgb, sides = 8): void {
		const [from, to] = [new Vector3(...a), new Vector3(...b)];
		const along = to.subtract(from).normalize();
		const u = Vector3.Cross(along, Math.abs(along.y) > 0.9 ? Vector3.Right() : Vector3.Up());
		u.normalize();
		const v = Vector3.Cross(along, u);
		const ring = (c: Vector3, k: number): P => {
			const t = (k / sides) * 2 * Math.PI;
			const p = c.add(u.scale(Math.cos(t) * r)).add(v.scale(Math.sin(t) * r));
			return [p.x, p.y, p.z];
		};
		for (let k = 0; k < sides; k++) {
			this.quad(ring(from, k), ring(from, k + 1), ring(to, k + 1), ring(to, k), colour);
			this.quad(a, a, ring(from, k + 1), ring(from, k), colour);
			this.quad(b, b, ring(to, k), ring(to, k + 1), colour);
		}
	}
	mesh(scene: Scene, name: string, mat: StandardMaterial, updatable = false): Mesh {
		const mesh = new Mesh(name, scene);
		const data = new VertexData();
		const { positions, colors, indices } = this;
		const normals: number[] = [];
		VertexData.ComputeNormals(positions, indices, normals);
		Object.assign(data, { positions, colors, indices, normals });
		data.applyToMesh(mesh, updatable);
		mesh.material = mat;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		return mesh;
	}
}

/** The glasses, each corner with the part it is set in and whether it is glass (or its dark rim). */
function lampShape() {
	const shape = new Shape();
	const parts: string[] = [];
	const glass: ({ lit: Rgb; out: Rgb } | null)[] = [];
	const RIM: Rgb = [0.03, 0.035, 0.045];
	const SIDES = 16;
	const put = (p: P, part: string, g: { lit: Rgb; out: Rgb } | null) => {
		parts.push(part);
		glass.push(g);
		return shape.corner(p, g?.out ?? RIM);
	};
	for (const side of [1, -1] as const)
		for (const { part, at, size, glass: g } of LENSES) {
			// The file numbers its left parts 4 and its right ones 5; its left is this frame's right.
			const name = `${part}${side > 0 ? 4 : 5}`;
			const [x, y, z] = [at[0] * side, at[1], at[2]];
			const ring = (r: number, out: number, dress: typeof g | null) =>
				Array.from({ length: SIDES }, (_, k) => {
					const t = (k / SIDES) * 2 * Math.PI;
					return put([x + Math.cos(t) * r, y + Math.sin(t) * r, z + out], name, dress);
				});
			const sew = (a: number[], b: number[]) =>
				a.forEach((i, k) => {
					const n = (k + 1) % SIDES;
					shape.indices.push(i, a[n]!, b[n]!, i, b[n]!, b[k]!);
				});
			sew(ring(size * 1.22, -0.03, null), ring(size * 1.22, 0.008, null));
			sew(ring(size * 1.22, 0.008, null), ring(size, 0.009, null));
			const inner = ring(size, 0.007, g);
			sew(inner, ring(size * 0.6, 0.013, g));
			const top = put([x, y, z + 0.016], name, g);
			const last = top - SIDES;
			for (let k = 0; k < SIDES; k++) shape.indices.push(last + k, last + ((k + 1) % SIDES), top);
		}
	const { low, high, half, part, glass: g } = TAIL;
	const q = [
		put([-half, ...low], part, g),
		put([half, ...low], part, g),
		put([half, ...high], part, g),
		put([-half, ...high], part, g)
	] as const;
	shape.indices.push(q[0], q[1], q[2], q[0], q[2], q[3]);
	return { shape, parts, glass };
}

/** `mesh`, made in the machine's frame as it stands, put on the skeleton of `body`: each corner held by the part named for it. */
function skinOnto(mesh: Mesh, body: AbstractMesh, parts: readonly string[]): void {
	const skeleton = body.skeleton;
	if (!skeleton) return;
	const index = new Map(
		skeleton.bones.map((b) => [b.getTransformNode()?.name ?? b.name, b.getIndex()])
	);
	const held = parts.flatMap((name) => [index.get(name) ?? 0, 0, 0, 0]);
	body.computeWorldMatrix(true);
	mesh.bakeTransformIntoVertices(Matrix.Invert(body.getWorldMatrix()));
	mesh.setVerticesData('matricesIndices', new Float32Array(held), false);
	mesh.setVerticesData(
		'matricesWeights',
		new Float32Array(parts.flatMap(() => [1, 0, 0, 0])),
		false
	);
	mesh.numBoneInfluencers = 1;
	mesh.parent = body.parent;
	mesh.position.copyFrom(body.position);
	mesh.scaling.copyFrom(body.scaling);
	mesh.rotationQuaternion = body.rotationQuaternion?.clone() ?? null;
	mesh.skeleton = skeleton;
	mesh.setBoundingInfo(body.getBoundingInfo());
}

export interface CycloneFittings {
	readonly meshes: readonly Mesh[];
	/** The engine running: the lamps lit. */
	lights(on: boolean): void;
	/** Whether light shows round them as they burn: only where a motorcycle's are (#2915). */
	halo(on: boolean): void;
	/** Its stand down. */
	stand(down: boolean): void;
	/** A cell going in, `s` seconds since it was put to the tank; past the end, or NaN, nothing. */
	/** ...`byHand` (#4083): the lid alone, the cell being in the hand over it. */
	fill(s: number, byHand?: boolean): void;
	dispose(): void;
}

const RINGS = 5;
const SPOKES = 18;

/** Fits `model`, standing at the origin as a motorcycle. */
export function fitCyclone(scene: Scene, model: CycloneModel): CycloneFittings {
	const { root } = model;
	const body = model.bike[0]!;
	const glow = cityHaze(new StandardMaterial('Cyclone lamps', scene));
	glow.disableLighting = true;
	glow.emissiveColor = Color3.White();
	glow.specularColor = Color3.Black();
	glow.backFaceCulling = false;
	const { shape, parts, glass } = lampShape();
	const lamps = shape.mesh(scene, 'Cyclone lamps', glow, true);
	skinOnto(lamps, body, parts);
	noShadow([lamps], 'glass');
	const shade = (lit: boolean) =>
		new Float32Array(
			glass.flatMap((g, i) =>
				g ? [...(lit ? g.lit : g.out), 1] : shape.colors.slice(i * 4, i * 4 + 4)
			)
		);
	const [bright, dark] = [shade(true), shade(false)];

	// The light round them: discs turned, as they are drawn, to whichever eye draws them.
	const soft = new StandardMaterial('Cyclone lamplight', scene);
	soft.diffuseColor = Color3.Black();
	soft.specularColor = Color3.Black();
	soft.emissiveColor = Color3.White();
	soft.disableLighting = true;
	soft.backFaceCulling = false;
	soft.disableDepthWrite = true;
	soft.alphaMode = Constants.ALPHA_ADD;
	const discs = new Shape();
	for (const { colour } of LIGHTS) {
		const first = discs.corner([0, 0, 0], colour, LAMP_LIGHT.strength);
		for (let r = 1; r <= RINGS; r++)
			for (let k = 0; k < SPOKES; k++) {
				const here = discs.corner([0, 0, 0], colour, LAMP_LIGHT.strength * (1 - r / RINGS) ** 2);
				const next = first + 1 + (r - 1) * SPOKES + ((k + 1) % SPOKES);
				if (r === 1) discs.indices.push(first, here, next);
				else discs.indices.push(here - SPOKES, here, next, here - SPOKES, next, next - SPOKES);
			}
	}
	const halo = discs.mesh(scene, 'Cyclone lamplight', soft, true);
	halo.hasVertexAlpha = true;
	halo.alwaysSelectAsActiveMesh = true;
	halo.setEnabled(false);
	noShadow([halo], 'vfx');
	const warm = warmShader(scene, soft, { kinds: ['position', 'normal', 'color'] });
	warm.hasVertexAlpha = true;

	// The stand, and the seat under the lid: plain dark metal.
	const metal = cityHaze(new StandardMaterial('Cyclone fittings', scene));
	metal.specularColor = Color3.Black();
	// Light enough to be seen on the shaded side of the machine.
	metal.emissiveColor = new Color3(0.4, 0.4, 0.42);
	metal.backFaceCulling = false;
	metal.twoSidedLighting = true;
	const legs = new Shape();
	const steel: Rgb = [0.62, 0.63, 0.68];
	legs.rod([-0.07, 0.3, -0.12], [-0.31, 0.055, -0.17], 0.014, steel);
	legs.rod([-0.31, 0.052, -0.21], [-0.31, 0.052, -0.13], 0.02, steel);
	const stand = legs.mesh(scene, 'Cyclone stand', metal);
	stand.parent = root;
	castShadow(scene, [stand]);

	const pit = new Shape();
	const deck: Rgb = [0.07, 0.08, 0.1];
	const rise = (z: number) => 1.062 + (z + 0.36) * 0.235;
	pit.quad(
		[-0.085, rise(-0.34), -0.34],
		[0.085, rise(-0.34), -0.34],
		[0.08, rise(-0.03), -0.03],
		[-0.08, rise(-0.03), -0.03],
		deck
	);
	const top = rise(SEAT.z);
	const r = CELL_SIZE.across / 2;
	pit.rod([0, top - 0.02, SEAT.z], [0, top + 0.012, SEAT.z], r * 1.45, [0.42, 0.43, 0.46], 18);
	pit.rod([0, top - 0.02, SEAT.z], [0, top + 0.014, SEAT.z], r * 1.12, [0.01, 0.01, 0.012], 18);
	const seat = pit.mesh(scene, 'Cyclone cell seat', metal);
	seat.parent = root;
	const tin = new Shape();
	const { tall, band, bandAt } = CELL_SIZE;
	tin.rod([0, 0, 0], [0, tall, 0], r, [0.42, 0.43, 0.42], 14);
	tin.rod([0, bandAt - band / 2, 0], [0, bandAt + band / 2, 0], r * 1.05, [1, 0.55, 0.78], 14);
	const cell = tin.mesh(scene, 'Cyclone cell', metal);
	cell.parent = root;
	castShadow(scene, [seat, cell]);
	const cellBand = new Mesh('Cyclone cell band', scene);
	cellBand.parent = cell;
	cellBand.renderingGroupId = WORLD_GROUP;
	cellBand.isPickable = false;
	noShadow([cellBand], 'vfx');
	for (const m of [seat, cell, cellBand]) m.setEnabled(false);
	let disposed = false;
	const canisterMats: Material[] = [];
	void loadCanister(scene).then(
		(canister) => {
			if (disposed) return;
			const bodyMat = canisterBodyMaterial(scene, canister.map, 'Cyclone cell canister');
			const bandMat = canisterBandMaterial(scene, canister.map, 'Cyclone cell band');
			canisterMats.push(bodyMat, bandMat);
			applyCanisterPart(cell, canister.body);
			cell.material = bodyMat;
			celCanister(cell);
			applyCanisterPart(cellBand, canister.band);
			cellBand.material = bandMat;
			cellBand.setEnabled(filling);
		},
		(error: unknown) => {
			console.error("The Cyclone's canister could not load: its stand-in is drawn", error);
		}
	);

	const lid = model.joint(LID.part);
	const lidAt = lid?.position.clone();
	const lidTurn = lid?.rotationQuaternion?.clone() ?? Quaternion.Identity();
	const swing = new Quaternion();
	const open = (k: number) => {
		if (!lid || !lidAt) return;
		const angle = k * LID.open;
		Quaternion.RotationAxisToRef(Vector3.Right(), angle, swing);
		const [y, z] = [lidAt.y - LID.hinge[0], lidAt.z - LID.hinge[1]];
		const [c, s] = [Math.cos(angle), Math.sin(angle)];
		lid.position.set(lidAt.x, LID.hinge[0] + y * c - z * s, LID.hinge[1] + y * s + z * c);
		lid.rotationQuaternion = swing.multiply(lidTurn);
	};

	const meshes = [lamps, halo, stand, seat, cell, cellBand];
	let lit = false;
	let round = true;
	let filling = false;
	const spot = new Vector3();
	const ahead = new Vector3();
	const [toEye, side, over] = [new Vector3(), new Vector3(), new Vector3()];
	const positions = new Float32Array(discs.positions.length);
	const turnLights = () => {
		const eye = scene.activeCamera?.globalPosition;
		if (!eye) return;
		const world = root.computeWorldMatrix(true);
		Vector3.TransformNormalFromFloatsToRef(0, 0, 1, world, ahead);
		let o = 0;
		for (const { at, way } of LIGHTS) {
			Vector3.TransformCoordinatesFromFloatsToRef(...(at as [number, number, number]), world, spot);
			toEye.set(eye.x - spot.x, eye.y - spot.y, eye.z - spot.z);
			const far = Math.max(toEye.length(), 1e-3);
			toEye.scaleInPlace(1 / far);
			// Only from the side it shines to, and full on from well round it.
			const seen = smoothstep(0, 0.45, Vector3.Dot(toEye, ahead) * way);
			const { least, most, share } = LAMP_LIGHT;
			const size = (Math.min(most, Math.max(least, far * share)) / 2) * seen;
			spot.addInPlace(toEye.scale(Math.min(0.06, far / 4)));
			Vector3.CrossToRef(Vector3.UpReadOnly, toEye, side);
			if (side.lengthSquared() < 1e-6) side.set(1, 0, 0);
			side.normalize();
			Vector3.CrossToRef(toEye, side, over);
			positions.set([spot.x, spot.y, spot.z], o);
			o += 3;
			for (let r1 = 1; r1 <= RINGS; r1++)
				for (let k = 0; k < SPOKES; k++) {
					const t = (k / SPOKES) * 2 * Math.PI;
					const [u, v] = [Math.cos(t) * size * (r1 / RINGS), Math.sin(t) * size * (r1 / RINGS)];
					positions[o++] = spot.x + side.x * u + over.x * v;
					positions[o++] = spot.y + side.y * u + over.y * v;
					positions[o++] = spot.z + side.z * u + over.z * v;
				}
		}
		halo.updateVerticesData('position', positions);
	};
	halo.onBeforeRenderObservable.add(turnLights);
	return {
		meshes,
		lights(on) {
			if (on === lit) return;
			lit = on;
			lamps.updateVerticesData('color', on ? bright : dark);
			halo.setEnabled(on && round);
		},
		halo(on) {
			if (on === round) return;
			round = on;
			halo.setEnabled(lit && on);
		},
		stand: (down) => stand.setEnabled(down),
		fill(s, byHand = false) {
			const now = fillAt(s);
			if (!now && !filling) return;
			filling = !!now;
			seat.setEnabled(filling);
			cell.setEnabled(filling && !byHand);
			if (canisterMats.length) cellBand.setEnabled(filling);
			open(now?.lid ?? 0);
			if (now) cell.position.set(0, SEAT.y + SEAT.over * (1 - now.down), SEAT.z);
		},
		dispose() {
			disposed = true;
			for (const m of [...meshes, warm]) m.dispose();
			for (const m of [glow, soft, metal, ...canisterMats]) m.dispose();
		}
	};
}
