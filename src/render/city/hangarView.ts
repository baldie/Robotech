// The Earth town's hangar with the Alpha Fighter in it (#4362, core/earth/alphaHangar): a
// round-roofed shed of weathered sheet steel, a faded orange and white chequer over its
// doorway and a windsock over its roof, so it is known down a street; in it the Alpha and
// the Beta under their cloths. The Alpha's comes off and lies in a heap under its nose; its
// repair shows a stage at a time: the engines glow, the drooped wing comes up, the open
// panels on its back close, and then its engines light.
//
// Its walls, roof and jets stand where core has them solid. Render only reads the run.
// Every look here is a guess (taste:materials, taste:silhouettes), not yet seen by David.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { pileCans } from '../../core/earth/alphaPile';
import {
	ALPHA_BODY,
	ALPHA_HANGAR,
	BETA_BODY,
	ROOF_EDGES,
	ROOF_THICK,
	roofAt,
	type AlphaHangar,
	type HangarPlace
} from '../../core/earth/alphaHangar';
import type { HangarHold } from '../../core/earth/alphaHangarStep';
import {
	atHangarDoors,
	HANGAR_RAID,
	hangarDoorState,
	type HangarDoorState
} from '../../core/earth/hangarRaid';
import { spotFrom } from '../../core/earth/garage';
import { HOLDS } from '../../core/hold/hold';
import { clamp, smoothstep, type Quat, type Vec3 } from '../../core/math';
import { TAKEOFF } from '../../core/spare/takeoff';
import { WORLD_GROUP } from '../groups';
import { markCraft } from '../reticle';
import { castShadow } from '../shadowPolicy';
import { engines } from './alphaPreview';
import { createAlphaUpgrades } from './alphaUpgrades';
import { benchBoxes, createHangarPile } from './hangarPile';
import { alphaGear } from './fighterGear';
import { createAlphaModel, loadAlpha, type AlphaModel } from './alphaModel';
import { clothAt, layCloth, type Cloth, type ClothMove } from './clothShape';
import { rgb, type RGB } from './geometry';
import type { CityLook } from './looks';
import { geometry, material, type Geometry } from './supplyView';

const LOOK = {
	sheetA: rgb('#8d978c'),
	sheetB: rgb('#7f8a80'),
	rust: rgb('#9a6a4a'),
	foot: rgb('#8b8273'),
	insideA: rgb('#bfae84'),
	insideB: rgb('#b0a079'),
	roofA: rgb('#7c6f62'),
	roofB: rgb('#716558'),
	skylight: rgb('#c6cdb8'),
	under: rgb('#7b7768'),
	rib: rgb('#3d403d'),
	frame: rgb('#4d4943'),
	orange: rgb('#c9713a'),
	white: rgb('#ddd3bd'),
	doorA: rgb('#9c8a6c'),
	doorB: rgb('#8e7d61'),
	slab: rgb('#b8a886'),
	line: rgb('#c9a548'),
	sockA: rgb('#d0793c'),
	sockB: rgb('#e2d8c2'),
	alphaCloth: rgb('#ffdf96'),
	betaCloth: rgb('#d6cf98'),
	panel: rgb('#cfd2c8'),
	bay: rgb('#33363a'),
	wire: rgb('#c8963a')
} as const;

/** The jet under the cloth is the standard one, the green (Canon.md: "usually painted green"). */
const PAINT = 'Green';
/** The jet is fetched, and the hangar's cloths made, once the eye is this near (m); nothing in it is drawn from further than `seen`. */
const NEAR = { load: 170, seen: 260 } as const;
/** How dull its paint is at each stage, and how long a stage takes to show (ms). */
const PAINTED = [0.5, 0.66, 0.82, 1] as const;
const STAGE_MS = 1400;
/** The wing that droops (its left): from this far out (m), and how far down (radians). */
const DROOP = { from: 2, hinge: 1.62, by: 0.5 } as const;
/** The colour their light turns the cloth behind them. */
const GLOW = [1, 0.74, 0.42] as const;
/** How bright the engines stand once mended: a pilot light, until it is ready. */
const PILOT_LIGHT = 0.42;

export interface HangarView {
	readonly meshes: readonly Mesh[];
	/** `clock`: the run's (ms); `hold`: the player's own pull at the cloth; `flown`: the jet out of its stall (#4473); `player`: local player's position for the sliding doors (#4369). */
	frame(
		h: AlphaHangar | undefined,
		hold: HangarHold | undefined,
		clock: number,
		eye: Vec3,
		flown?: FlownJet | null,
		player?: Vec3 | null
	): void;
	dispose(): void;
}

/** The Alpha anywhere but in its stall (#4473): its pivot as the flight model has it, its wheels (1 down, 0 away), and how hard its engines burn (0 to 1). */
export interface FlownJet {
	readonly position: Vec3;
	readonly orientation: Quat;
	readonly gear: number;
	readonly burn: number;
}
/** How far its wheels' ground is under that pivot; with them away, how far the model's own floor is. */
const PIVOT = { down: TAKEOFF.rideHeight, away: 1.7 } as const;

type P = readonly [number, number, number];

/** The building, in the town's own frame: one mesh, and it never moves. */
function shed(h: HangarPlace): Geometry {
	const g = geometry();
	const { wide, deep, wall, eaves, ridge, door } = ALPHA_HANGAR;
	const [w, d, gap] = [wide / 2, deep / 2, door.wide / 2];
	const at = (right: number, up: number, out: number): P => {
		const { x, z } = spotFrom(h, right, out);
		return [x, up, z];
	};
	const slab = (
		right: readonly [number, number],
		up: readonly [number, number],
		out: readonly [number, number],
		color: RGB
	) => {
		const [a, b] = [spotFrom(h, right[0], out[0]), spotFrom(h, right[1], out[1])];
		g.box(
			[(a.x + b.x) / 2, (up[0] + up[1]) / 2, (a.z + b.z) / 2],
			[Math.abs(b.x - a.x) / 2, (up[1] - up[0]) / 2, Math.abs(b.z - a.z) / 2],
			color
		);
	};
	/** A flat face looking along `way` (right, up, out), however its corners run. */
	const face = (corners: readonly [P, P, P, P], way: P, color: RGB) => {
		const [a, b, c, e] = corners.map((q) => at(...q)) as [P, P, P, P];
		const o = at(0, 0, 0);
		const to = at(...way).map((v, i) => v - o[i]!);
		const u = b.map((v, i) => v - a[i]!);
		const v = e.map((q, i) => q - a[i]!);
		const looks =
			(u[1]! * v[2]! - u[2]! * v[1]!) * to[0]! +
			(u[2]! * v[0]! - u[0]! * v[2]!) * to[1]! +
			(u[0]! * v[1]! - u[1]! * v[0]!) * to[2]!;
		if (looks >= 0) g.quad(a, b, c, e, color);
		else g.quad(e, c, b, a, color);
	};
	// The floor, its edges inside the walls, and the line in from the street.
	slab([-w + wall / 2, w - wall / 2], [-0.02, 0.045], [-d + wall / 2, d - 0.04], LOOK.slab);
	slab([-gap, gap], [-0.02, 0.03], [d - 0.04, d + 6], LOOK.slab);
	slab([-0.12, 0.12], [0.045, 0.085], [-3.5, d - 0.08], LOOK.line);

	// The bench the Protoculture is stacked on (#4368).
	benchBoxes(slab);

	// A kerb round the foot of its walls, inside.
	for (const s of [-1, 1]) {
		const [a, b] = [s * (w - wall), s * (w - wall - 0.14)].sort((p, q) => p - q) as [
			number,
			number
		];
		slab([a, b], [0.045, 0.34], [-d + wall, d - wall], LOOK.foot);
	}
	slab(
		[-w + wall + 0.14, w - wall - 0.14],
		[0.045, 0.34],
		[-d + wall, -d + wall + 0.14],
		LOOK.foot
	);

	// The side walls: sheets a stride wide, in two shades, on a low footing; rust here and there.
	const sheets = 20;
	for (const s of [-1, 1]) {
		const [outer, inner] = [s * w, s * (w - wall)];
		for (let k = 0; k < sheets; k++) {
			const [a, b] = [-d + (deep * k) / sheets, -d + (deep * (k + 1)) / sheets];
			const sheet = (x: number, way: number, lo: number, hi: number, color: RGB) =>
				face(
					[
						[x, lo, a],
						[x, lo, b],
						[x, hi, b],
						[x, hi, a]
					],
					[way, 0, 0],
					color
				);
			const rusts = (k * 7 + (s > 0 ? 3 : 0)) % 9 === 0;
			sheet(outer, s, 0, 0.7, LOOK.foot);
			sheet(outer, s, 0.7, eaves, rusts ? LOOK.rust : k % 2 ? LOOK.sheetA : LOOK.sheetB);
			sheet(inner, -s, 0, eaves, k % 2 ? LOOK.insideA : LOOK.insideB);
		}
	}

	// The end walls, a strip to each of the roof's flats, with the chequer over the eaves in front.
	const strips = (out: number, front: boolean, inside: boolean) => {
		const cuts = ROOF_EDGES;
		cuts.slice(1).forEach((b, k) => {
			const a = cuts[k]!;
			const foot = front && Math.abs((a + b) / 2) < gap ? door.high : 0;
			// One of the roof's flats, never the curve: the two meet.
			const top = (r: number) => flatAt(r);
			const plain = inside
				? k % 2
					? LOOK.insideA
					: LOOK.insideB
				: k % 2
					? LOOK.sheetA
					: LOOK.sheetB;
			const band = front && !inside ? eaves - 1.3 : Infinity;
			const rows = [foot, ...(band > foot && band < Infinity ? [band] : [])];
			for (let y = Math.max(foot, band); y < ridge; y += 1.3) if (y > foot) rows.push(y);
			const tops = [...new Set(rows)].sort((p, q) => p - q);
			tops.forEach((lo, i) => {
				const hi = tops[i + 1] ?? Infinity;
				const [ta, tb] = [Math.min(hi, top(a)), Math.min(hi, top(b))];
				if (ta <= lo && tb <= lo) return;
				const row = Math.round((lo - band) / 1.3);
				const color = lo >= band - 1e-6 ? ((k + row) % 2 ? LOOK.orange : LOOK.white) : plain;
				face(
					[
						[a, lo, out],
						[b, lo, out],
						[b, Math.max(lo, tb), out],
						[a, Math.max(lo, ta), out]
					],
					[0, 0, front === inside ? -1 : 1],
					color
				);
			});
		});
	};
	strips(-d, false, false);
	strips(-d + wall, false, true);
	strips(d, true, false);
	strips(d - wall, true, true);
	// Round the doorway: its jambs and its head, proud of the wall, and the rail its doors hang from.
	for (const s of [-1, 1])
		slab([s * gap - 0.12, s * gap + 0.12], [0, door.high], [d - wall - 0.05, d + 0.1], LOOK.frame);
	slab(
		[-gap - 0.12, gap + 0.12],
		[door.high, door.high + 0.25],
		[d - wall - 0.05, d + 0.1],
		LOOK.frame
	);
	// The overhead rail the sliding doors hang from (#4362, #4369): spans the full front so the doors slide shut across the doorway.
	slab([-w + 0.06, w - 0.06], [eaves - 1.5, eaves - 1.34], [d + 0.04, d + 0.44], LOOK.frame);

	// The roof: its flats in bays, a row of them skylights gone milky, and its ribs inside.
	const bays = 9;
	const over = 0.35;
	ROOF_EDGES.slice(1).forEach((b, k) => {
		const a = ROOF_EDGES[k]!;
		const up = ROOF_THICK;
		for (let j = 0; j < bays; j++) {
			const [o0, o1] = [-d - over, d + over];
			const [p, q] = [o0 + ((o1 - o0) * j) / bays, o0 + ((o1 - o0) * (j + 1)) / bays];
			const clear = (k === 3 || k === 6) && j % 3 === 1;
			const color = clear ? LOOK.skylight : (j + k) % 2 ? LOOK.roofA : LOOK.roofB;
			face(
				[
					[a, roofAt(a) + up, p],
					[b, roofAt(b) + up, p],
					[b, roofAt(b) + up, q],
					[a, roofAt(a) + up, q]
				],
				[0, 1, 0],
				color
			);
			face(
				[
					[a, roofAt(a), p],
					[b, roofAt(b), p],
					[b, roofAt(b), q],
					[a, roofAt(a), q]
				],
				[0, -1, 0],
				clear ? LOOK.skylight : LOOK.under
			);
		}
		for (const s of [-1, 1]) {
			const o = s * (d + over);
			face(
				[
					[a, roofAt(a), o],
					[b, roofAt(b), o],
					[b, roofAt(b) + up, o],
					[a, roofAt(a) + up, o]
				],
				[0, 0, s],
				LOOK.frame
			);
		}
		const low = (r: number) => roofAt(r) - 0.28;
		for (const o of [-10.5, -5.2, 0, 5.2, 10.5]) {
			for (const s of [-1, 1])
				face(
					[
						[a, roofAt(a), o + s * 0.1],
						[b, roofAt(b), o + s * 0.1],
						[b, low(b), o + s * 0.1],
						[a, low(a), o + s * 0.1]
					],
					[0, 0, s],
					LOOK.rib
				);
			face(
				[
					[a, low(a), o - 0.1],
					[b, low(b), o - 0.1],
					[b, low(b), o + 0.1],
					[a, low(a), o + 0.1]
				],
				[0, -1, 0],
				LOOK.rib
			);
		}
	});
	// Its posts, down the insides of the side walls under each rib.
	for (const o of [-10.5, -5.2, 0, 5.2, 10.5])
		for (const s of [-1, 1]) {
			const [a, b] = [s * (w - wall), s * (w - wall - 0.18)].sort((p, q) => p - q) as [
				number,
				number
			];
			slab([a, b], [0.34, eaves], [o - 0.1, o + 0.1], LOOK.rib);
		}

	// The windsock, over the front of its roof: a mast, and what is left of the sock hanging off it.
	const mast = { right: -4, out: d - 1.5 };
	const foot = roofAt(mast.right);
	slab(
		[mast.right - 0.07, mast.right + 0.07],
		[foot, foot + 5.4],
		[mast.out - 0.07, mast.out + 0.07],
		LOOK.frame
	);
	const ring = (k: number): P[] => {
		const r = 0.52 - 0.07 * k;
		const mid = { right: mast.right + 0.55 + 0.72 * k, up: foot + 5.1 - 0.13 * k * k };
		return Array.from({ length: 6 }, (_, i) => {
			const t = (i / 6) * Math.PI * 2;
			return at(mid.right, mid.up + r * Math.sin(t), mast.out + r * Math.cos(t));
		});
	};
	for (let k = 0; k < 4; k++) {
		const [p, q] = [ring(k), ring(k + 1)];
		for (let i = 0; i < 6; i++) {
			const j = (i + 1) % 6;
			g.quad(p[i]!, q[i]!, q[j]!, p[j]!, k % 2 ? LOOK.sockB : LOOK.sockA);
		}
	}
	return g;
}

/** The roof's underside on its flats, `right` of the middle (m). */
function flatAt(right: number): number {
	const k = ROOF_EDGES.findIndex((_, i) => right <= (ROOF_EDGES[i + 1] ?? Infinity) + 1e-9);
	const [a, b] = [ROOF_EDGES[k]!, ROOF_EDGES[k + 1] ?? ROOF_EDGES[k]!];
	const t = b > a ? clamp((right - a) / (b - a), 0, 1) : 0;
	return roofAt(a) + (roofAt(b) - roofAt(a)) * t;
}

/** One cloth as it is drawn: two triangles a square, shaded smooth, and never inked inside. */
interface ClothMesh {
	readonly mesh: Mesh;
	/** `glow`: how bright the engines burn at it, 0 to 1. */
	pose(move: ClothMove, glow?: number): void;
}
function clothMesh(
	scene: Scene,
	name: string,
	cloth: Cloth,
	color: RGB,
	dress: (mesh: Mesh) => void
): ClothMesh {
	const { nx, cells } = cloth;
	const mesh = new Mesh(name, scene);
	const n = cloth.x.length;
	const at = new Float32Array(n * 3);
	const indices = cells.flatMap((k) => [k, k + nx, k + 1, k + 1, k + nx, k + nx + 1]);
	const normals = new Float32Array(n * 3);
	const place = (move: ClothMove) => {
		for (let k = 0; k < n; k++) clothAt(cloth, k, move, at, k * 3);
		VertexData.ComputeNormals(at, indices, normals);
		// Up and out, whichever way the grid is wound.
		for (let k = 0; k < n; k++)
			if (normals[k * 3 + 1]! < 0) for (let i = 0; i < 3; i++) normals[k * 3 + i]! *= -1;
	};
	// The hall is all in shade, where the city's light has one band: its folds are painted on,
	// in three flat shades by how each part faces, and darker down by the floor.
	const colors = new Float32Array(n * 4).fill(1);
	const paint = (glow: number) => {
		for (let k = 0; k < n; k++) {
			const [x, y, z] = [normals[k * 3]!, normals[k * 3 + 1]!, normals[k * 3 + 2]!];
			const faces = 0.62 * y + 0.5 * z + 0.34 * x;
			const shade =
				(faces > 0.6 ? 1 : faces > 0.3 ? 0.8 : 0.62) * (at[k * 3 + 1]! < 0.25 ? 0.85 : 1);
			// The Alpha's engines burn at the Beta's nose, just ahead of it and low.
			const warm = glow
				? glow * Math.exp(-(at[k * 3]! ** 2 / 7 + (at[k * 3 + 2]! - 5) ** 2 / 14))
				: 0;
			for (let i = 0; i < 3; i++) {
				const own = color[i]! * shade;
				colors[k * 4 + i] = own + (GLOW[i]! - own) * 0.85 * warm;
			}
		}
	};
	place({});
	paint(0);
	const data = new VertexData();
	data.positions = at;
	data.normals = normals;
	data.indices = indices;
	data.colors = colors;
	data.applyToMesh(mesh, true);
	mesh.setVerticesData(
		'bary',
		Array.from({ length: n * 3 }, () => 2),
		false,
		3
	);
	dress(mesh);
	return {
		mesh,
		pose(move, glow = 0) {
			place(move);
			paint(glow);
			mesh.updateVerticesData(VertexBuffer.PositionKind, at, true);
			mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
			mesh.updateVerticesData(VertexBuffer.NormalKind, normals);
			// Its bounds start again at the origin: put back where it stands, or the eye skips it.
			mesh.computeWorldMatrix(true);
		}
	};
}

/** The Alpha itself, as its repair has it. */
interface Jet {
	/** Whether it is drawn at all. */
	seen(on: boolean): void;
	/** Says how bright its engines are, 0 to 1. */
	show(stage: number, k: number, clock: number): number;
	/** Away from its stall: its wheels, and how hard it burns. */
	flies(gear: number, burn: number): void;
	dispose(): void;
}
async function loadJet(
	scene: Scene,
	stand: TransformNode,
	panels: readonly TransformNode[]
): Promise<Jet> {
	const file = await loadAlpha(scene, PAINT);
	const model: AlphaModel = createAlphaModel(scene, file, PAINT);
	// Write CRAFT_BIT on the Alpha's opaque meshes so the world reticle obeys depth against it too (#4581).
	markCraft(model.meshes);
	model.root.parent = stand;
	const body = model.meshes.find((m) => m.name.endsWith('body'))!;
	const paints = [
		...new Set(
			model.meshes.flatMap((m) => (m.material && 'albedoColor' in m.material ? [m.material] : []))
		)
	] as PBRMaterial[];
	const rest = Float32Array.from(body.getVerticesData(VertexBuffer.PositionKind)!);
	const now = rest.slice();
	body.setVerticesData(VertexBuffer.PositionKind, now, true);
	let bent = NaN;
	/** Its left wing `down` of the way (1 to 0). */
	const droop = (down: number) => {
		if (down === bent) return;
		bent = down;
		const [s, c] = [Math.sin(DROOP.by * down), Math.cos(DROOP.by * down)];
		for (let i = 0; i < rest.length; i += 3) {
			const out = rest[i]! - DROOP.from;
			if (out <= 0) continue;
			const up = rest[i + 1]! - DROOP.hinge;
			now[i] = DROOP.from + out * c + up * s;
			now[i + 1] = DROOP.hinge + up * c - out * s;
		}
		body.updateVerticesData(VertexBuffer.PositionKind, now);
	};
	let dull = NaN;
	let wheels = 1;
	return {
		seen: (on) => model.root.setEnabled(on),
		show(stage, k, clock) {
			/** How far stage `n`'s own change has come, 0 to 1. */
			const done = (n: number) => (stage > n ? 1 : stage === n ? smoothstep(0, 1, k) : 0);
			droop(1 - done(2));
			panels.forEach((p, i) => (p.rotation.z = (i ? -1 : 1) * 1.25 * (1 - done(3))));
			const was = PAINTED[Math.max(0, stage - 1)]!;
			const paint = stage ? was + (PAINTED[stage]! - was) * smoothstep(0, 1, k) : PAINTED[0];
			if (paint !== dull) {
				dull = paint;
				for (const m of paints) m.albedoColor = new Color3(paint, paint, paint);
			}
			const waver = 0.9 + 0.1 * Math.cos((clock / 1000) * 5);
			const low = PILOT_LIGHT * waver * done(1);
			const lit =
				stage >= 3 ? (k < 1 ? engines('start', k) : engines('burn', (clock / 3000) % 1)) : 0;
			const bright = Math.max(low, lit);
			model.glow('engines', bright);
			return bright;
		},
		flies(gear, burn) {
			if (gear !== wheels) alphaGear(model, (wheels = gear));
			model.glow('engines', burn);
		},
		dispose() {
			model.dispose();
			file.dispose();
		}
	};
}

export function createHangarView(
	scene: Scene,
	place: HangarPlace | undefined,
	look: CityLook
): HangarView | null {
	if (!place) return null;
	const mat = material(scene, look, 'Hangar', undefined, true);
	const dress = (m: Mesh) => {
		m.material = mat;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
	};
	const mesh = (name: string, g: Geometry) => {
		const m = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.colors = g.colors;
		data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(m, false);
		m.setVerticesData('bary', g.bary, false, 3);
		dress(m);
		return m;
	};
	const walls = mesh('Hangar', shed(place));
	walls.freezeWorldMatrix();
	/** Each jet's own frame: its middle on the floor, its nose to the doorway. */
	const stand = (name: string, out: number) => {
		const node = new TransformNode(name, scene);
		const { x, z } = spotFrom(place, 0, out);
		node.position.set(x, 0.045, z);
		node.rotation.y = place.yaw;
		return node;
	};
	const alphaStand = stand('Hangar: Alpha', ALPHA_HANGAR.alpha);
	const betaStand = stand('Hangar: Beta', ALPHA_HANGAR.beta);
	const alpha = clothMesh(
		scene,
		'Hangar: Alpha cloth',
		layCloth(ALPHA_BODY, 4362),
		LOOK.alphaCloth,
		dress
	);
	const beta = clothMesh(
		scene,
		'Hangar: Beta cloth',
		layCloth(BETA_BODY, 4363),
		LOOK.betaCloth,
		dress
	);
	// Its cloth stays on the floor when it goes.
	const clothStand = stand('Hangar: Alpha cloth stand', ALPHA_HANGAR.alpha);
	alpha.mesh.parent = clothStand;
	beta.mesh.parent = betaStand;
	// The Alpha's open panels: a pair of long doors on its back, and the bay under them.
	const bay = geometry();
	bay.box([0, 2.86, -2.6], [0.62, 0.08, 0.95], LOOK.bay);
	for (const [x, z] of [
		[-0.3, -2.2],
		[0.1, -2.7],
		[0.34, -2.35]
	] as const)
		bay.box([x, 2.97, z], [0.04, 0.04, 0.45], LOOK.wire);
	const open = mesh('Hangar: Alpha bay', bay);
	open.parent = alphaStand;
	const doors = [-1, 1].map((s) => {
		const hinge = new TransformNode('Hangar: Alpha panel', scene);
		hinge.parent = alphaStand;
		hinge.position.set(s * 0.68, 3.02, -2.6);
		const leaf = geometry();
		leaf.box([-s * 0.33, 0, 0], [0.33, 0.025, 1], LOOK.panel);
		const m = mesh('Hangar: Alpha panel', leaf);
		m.parent = hinge;
		return { hinge, m };
	});
	const panels = doors.map((p) => p.hinge);
	const small = [open, ...doors.map((p) => p.m)];
	// What has been bought for it (#4368), on it wherever it is.
	const upgrades = createAlphaUpgrades((name, g) => {
		const m = mesh(name, g);
		m.parent = alphaStand;
		return m;
	});
	// The sliding doors (#4369): two telescoping steel leaves on each side of the doorway.
	// Open they stack beside the jambs; shut they meet across the opening; smashed they lie knocked off their rail.
	const doorRoot = new TransformNode('Hangar: doors', scene);
	doorRoot.position.set(place.x, 0, place.z);
	doorRoot.rotation.y = place.yaw;
	const { deep: hDeep, door: hDoor, eaves: hEaves } = ALPHA_HANGAR;
	const dFront = hDeep / 2;
	const leafWide = hDoor.wide / 4;
	const leafTall = hEaves - 1.62;
	const makeLeaf = (name: string, side: -1 | 1, inner: boolean) => {
		const g = geometry();
		const hw = leafWide / 2;
		// Two ribbed vertical panels per leaf, separated cleanly in local space.
		g.box([-hw / 2, leafTall / 2, 0], [hw / 2 - 0.01, leafTall / 2, 0.06], LOOK.doorA);
		g.box([hw / 2, leafTall / 2, 0], [hw / 2 - 0.01, leafTall / 2, 0.06], LOOK.doorB);
		const m = mesh(name, g);
		m.parent = doorRoot;
		return { mesh: m, side, inner };
	};
	const slideDoors = [
		makeLeaf('Hangar: door L outer', -1, false),
		makeLeaf('Hangar: door L inner', -1, true),
		makeLeaf('Hangar: door R outer', 1, false),
		makeLeaf('Hangar: door R inner', 1, true)
	] as const;
	const doorMeshes = slideDoors.map((d) => d.mesh);
	let lastDoorPose = '';
	const poseDoors = (state: HangarDoorState, shudder: number) => {
		const key = `${state}:${shudder.toFixed(2)}`;
		if (key === lastDoorPose) return;
		lastDoorPose = key;
		const gapHalf = hDoor.wide / 2;
		for (const { mesh: m, side, inner } of slideDoors) {
			const zTrack = dFront + (inner ? 0.34 : 0.18);
			if (state === 'open') {
				const x = side * (gapHalf + 0.2 + leafWide / 2 + (inner ? 0 : 1.15));
				m.position.set(x, 0.1, zTrack);
				m.rotation.set(0, 0, 0);
			} else if (state === 'shut') {
				const x = side * (inner ? leafWide / 2 + 0.03 : leafWide * 1.5 + 0.05);
				m.position.set(x, 0.1, zTrack + shudder);
				m.rotation.set(0, 0, 0);
			} else {
				// Smashed off the rail: outer leaves blasted outward crooked beside the jambs,
				// inner leaves blown flat forward onto the concrete apron, leaving the doorway ripped wide open.
				if (inner) {
					m.position.set(side * (gapHalf - 0.9), 0.14, dFront + 1.1);
					m.rotation.set(1.48, side * 0.32, 0);
				} else {
					m.position.set(side * (gapHalf + 1.65), 0.12, dFront + 0.55);
					m.rotation.set(0.22, -side * 0.58, -side * 0.14);
				}
			}
		}
	};
	poseDoors('open', 0);

	castShadow(scene, [walls, alpha.mesh, beta.mesh, ...small, ...upgrades.meshes, ...doorMeshes]);
	const pile = createHangarPile(scene, place);

	let jet: Jet | null = null;
	let asked = false;
	let disposed = false;
	/** What each cloth was last posed as, so a still one costs nothing. */
	const posed = { alpha: '', beta: '' };
	const pose = (which: 'alpha' | 'beta', to: ClothMesh, move: ClothMove, glow = 0) => {
		const said = `${move.drag ?? 0}:${move.tug ?? 0}:${move.stir ?? 1}:${glow}`;
		if (posed[which] === said) return;
		posed[which] = said;
		to.pose(move, glow);
	};
	const eyeAt = new Vector3();
	const [home, turned, under] = [alphaStand.position.clone(), new Quaternion(), new Vector3()];
	let out = false;
	/** The jet where it is flown, or back in its stall. */
	const put = (flown: FlownJet | null) => {
		if (!flown) {
			if (!out) return;
			out = false;
			alphaStand.rotationQuaternion = null;
			alphaStand.rotation.set(0, place.yaw, 0);
			alphaStand.position.copyFrom(home);
			return;
		}
		out = true;
		const { position: p, orientation: q, gear } = flown;
		turned.set(q.x, q.y, q.z, q.w);
		alphaStand.rotationQuaternion = turned;
		under.set(0, PIVOT.away + (PIVOT.down - PIVOT.away) * gear, 0);
		under.rotateByQuaternionToRef(turned, under);
		alphaStand.position.set(p.x - under.x, p.y - under.y, p.z - under.z);
	};
	return {
		meshes: [walls, alpha.mesh, beta.mesh, ...small, ...upgrades.meshes, ...doorMeshes],
		frame(h, hold, clock, eye, flown = null, player = null) {
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
			const off = Math.hypot(eye.x - place.x, eye.z - place.z);
			if (!asked && (off < NEAR.load || flown)) {
				asked = true;
				loadJet(scene, alphaStand, panels)
					.then((made) => {
						if (disposed) made.dispose();
						else jet = made;
					})
					.catch((error: unknown) =>
						console.error('The Alpha Fighter in the hangar could not be loaded', error)
					);
			}
			const near = off < NEAR.seen;
			alphaStand.setEnabled(near || !!flown);
			clothStand.setEnabled(near);
			betaStand.setEnabled(near);
			doorRoot.setEnabled(near);
			if (near) {
				const ref = player ?? eye;
				const nearPlayer =
					Math.hypot(ref.x - place.x, ref.z - place.z) < HANGAR_RAID.doorOpenDist + hDeep / 2 ||
					!!flown;
				const atDoors =
					atHangarDoors(place, ref) || (!!flown && atHangarDoors(place, flown.position));
				const state = hangarDoorState(h, nearPlayer, atDoors);
				const shudder =
					state === 'shut' && h?.raid?.phase === 'warn'
						? Math.round(Math.sin(clock * 0.045) * 3) * 0.015
						: 0;
				poseDoors(state, shudder);
			}
			put(flown);
			if (off < NEAR.load) pile.load();
			pile.show(near ? pileCans(h) : 0);
			if (!near && !flown) return;
			const { clothMs, stirMs } = ALPHA_HANGAR;
			const from = h?.uncoveredAt;
			const drag = from === undefined ? 0 : clamp((clock - from) / clothMs, 0, 1);
			const tug =
				from === undefined && hold?.on === 'uncover' ? clamp(hold.heldMs / HOLDS.uncover, 0, 1) : 0;
			pose('alpha', alpha, { drag, tug });
			const stirred = h?.stirredAt;
			const stir = stirred === undefined ? 1 : clamp((clock - stirred) / stirMs, 0, 1);
			// Nothing of the jet shows through its cloth, nor costs anything under it until it is wanted.
			for (const m of small) m.setEnabled(drag > 0.7);
			upgrades.show(h?.levels, drag > 0.7 && !!jet);
			const stage = h?.stage ?? 0;
			const k = h?.stageAt === undefined ? 1 : clamp((clock - h.stageAt) / STAGE_MS, 0, 1);
			// Drawn from the first tug at the cloth, so its paint is ready as it comes off.
			jet?.seen(from !== undefined || tug > 0);
			const bright = jet?.show(stage, k, clock) ?? 0;
			jet?.flies(flown?.gear ?? 1, flown?.burn ?? bright);
			// In steps, and not its waver: the cloth is painted again at each.
			pose('beta', beta, { stir }, flown ? 0 : Math.round(bright * 5) / 5);
			const said = `${Math.round(place.x)},${Math.round(place.z)}:${from === undefined ? 'covered' : 'bare'}:${stage}:${jet ? 'in' : 'out'}`;
			if (typeof document !== 'undefined' && document.body.dataset['hangar'] !== said)
				document.body.dataset['hangar'] = said;
		},
		dispose() {
			disposed = true;
			jet?.dispose();
			pile.dispose();
			for (const m of [walls, alpha.mesh, beta.mesh, ...small, ...upgrades.meshes, ...doorMeshes])
				m.dispose();
			for (const n of [alphaStand, clothStand, betaStand, doorRoot, ...panels]) n.dispose();
			mat.dispose();
		}
	};
}
