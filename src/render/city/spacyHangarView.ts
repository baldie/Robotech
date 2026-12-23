// The U.N. Spacy hangar on screen (#1258, core/city/spacyHangar, core/spacy/lift):
//
// - on the depot's apron, a hazard-banded collar round the lift, and its two
//   grey leaves with the U.N. Spacy emblem painted across them (David's
//   UN_Spacy_Logo.svg, #2346, render/city/emblem; the depots' marks are the
//   same), which slide apart as the door opens;
// - a lamp at each of the door's corners, yellow, green or red as the lift's
//   light is;
// - the lift's deck, riding the shaft, and the shaft's walls; at the bottom the
//   deck lies in a pit in the hall's floor, its top flush with it (#1488);
// - under the street, the hall: concrete floor, walls and ceiling, a blue band
//   and hazard stripes; three Destroid Monsters (kit `destroid`, the strike's
//   model, posed standing, powered off) against the far wall; two Veritech
//   fighters (kit `parkedvf1`, cho3dman's VF-1 without its armour, #1602: never
//   the player's own model) on service rigs, a gantry over each and a
//   generator (kit `depotstores`) cabled to it;
// - the Destroids', the fighters' and the generators' shadows on the hall's floor (#1489):
//   each one's silhouette dropped along the hall's light (`HALL_LIGHT`, its
//   lamps overhead: no sun reaches under the street) onto the floor, flat, in
//   one mesh built once their models load. No shadow map: one draw call, the
//   same on a phone;
// - the walls dressed (#1489, core/city/spacyDress): the `bunkerdress` kit's
//   pipes, conduits, cable trays, junction boxes, vents and lamps, large.
//
// Made in code in the supplies' cel look (render/city/supplyView), as the
// spare's bay doors are (render/city/bayView). The street and the apron's
// paving are open over the shaft (#1479, core/city/ground): the leaves close
// it, and once they part the deck and the shaft's walls show under it. The
// rest of the hall is hidden by the street from above, so nothing of it shows
// until the eye goes down the shaft (the hall's meshes are off until then).
//
// Taste: materials and silhouettes, guesses not yet seen by David.
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Placement } from '../../core/city/dressing';
import type { ItemRef } from '../../core/city/kits';
import type { SpacyHangar } from '../../core/city/spacyHangar';
import type { CityLayout } from '../../core/city/layout';
import {
	passageDoorAt,
	passageDoorModel,
	passageLampsModel,
	passageModel,
	passageShown
} from './passageView';
import { spacyDress } from '../../core/city/spacyDress';
import { consolePlacement } from '../../core/city/storeConsole';
import type { Vec3 } from '../../core/math';
import { createLift, deckTop, type LiftLight, type SpacyLift } from '../../core/spacy/lift';
import { WORLD_GROUP } from '../groups';
import { coplanar } from '../coplanar';
import { rgb } from './geometry';
import { emblemHalf } from './emblem/unSpacyEmblem';
import { EMBLEM_COLOUR } from './emblem/emblemColour';
import { standing } from './destroidStance';
import { placementMatrix } from './kitFrame';
import { InstanceSet, loadKit } from './kitView';
import type { CityLook } from './looks';
import { geometry, material, SUPPLY_LOOK, type Geometry } from './supplyView';
import { deckModel, SHAFT_LOOK, shaftModel } from './liftShaftView';
import { padShaft, SHAFT } from '../../core/spacy/shaft';
import { castShadow, noShadow } from '../shadowPolicy';
import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { floorTexels } from './hangarFloorTexture';
import { deckBake } from './deckTexture';

type P = [number, number, number];
type G = ReturnType<typeof geometry>;

/** The look and the sizes, in one place (taste: materials, a guess not yet seen by David). Metres. */
export const SPACY_LOOK = {
	concrete: SHAFT_LOOK.concrete,
	concreteDark: SHAFT_LOOK.concreteDark,
	floor: rgb('#7b7d78'),
	hazard: SHAFT_LOOK.hazard,
	hazardDark: rgb('#2c2b28'),
	leaf: rgb('#9a9f9b'),
	leafDark: rgb('#6e7370'),
	white: SUPPLY_LOOK.white,
	field: SUPPLY_LOOK.blue,
	band: SUPPLY_LOOK.blue,
	rig: rgb('#c9a43a'),
	rigDark: rgb('#4a4d49'),
	cable: rgb('#22252a'),
	/** The lamps, by the lift's light. */
	lamp: {
		yellow: rgb('#ffd23a'),
		green: rgb('#46f06a'),
		red: rgb('#ff3b2e')
	} as Record<LiftLight, readonly [number, number, number]>,
	/** The collar's width round the door, and its rise over the street. */
	collar: 1.2,
	rise: 0.1,
	leafDepth: 0.3,
	/**
	 * How far the shut leaves lap over the cut paving's kerb round the shaft
	 * (core/city/ground): their sides inside the paving, never in its faces (#1488).
	 */
	lap: 0.05,
	/** The roundel's radius on the door, as a share of its half side. */
	roundel: 0.78,
	/** A lamp's housing: its half side and height. */
	lamp_half: 0.35,
	lampHeight: 0.6,
	/** Its foot, down in the paving (0.25 m, core/city/ground KERB) clear of the street plate and the collar. */
	lampFoot: 0.15,
	/** The deck's thickness: the shared lift's (core/spacy/shaft, #1747). */
	deckDepth: SHAFT.deck,
	/**
	 * The pit the deck sinks into at the bottom (#1488): its top flush with the
	 * hall's floor, which stops round it, its sides and foot this far clear of the pit's.
	 */
	pitClear: 0.1,
	/** The hall's meshes are on with the eye this far under the street, or in the shaft. */
	below: 0.5,
	/** A Veritech fighter's length, nose to tail (Canon.md VF-1: about 14.2 m). */
	veritechLength: 14.2,
	/** The fighter stands on its rig this far off the floor. */
	rigHeight: 1.2,
	/** The cast shadows (#1489): the floor's colour darkened, laid this far over it (past FIGHT_GAP, as PAINT_STEP). */
	shadow: rgb('#5a5c59'),
	shadowLift: 0.04
} as const;

/**
 * The hall's light (#1489): its lamps are overhead, so a shadow falls nearly
 * straight down, a little aslant so it shows past a thing's foot. A unit
 * vector, the way the light travels. Taste (colour-lighting), a guess.
 */
export const HALL_LIGHT = (() => {
	const v = { x: 0.28, y: -1, z: 0.36 };
	const l = Math.hypot(v.x, v.y, v.z);
	return { x: v.x / l, y: v.y / l, z: v.z / l } as const;
})();

const DESTROID: readonly ItemRef[] = [
	'destroid/body' as ItemRef,
	'destroid/legA' as ItemRef,
	'destroid/legB' as ItemRef
];
const GENERATOR = 'depotstores/generator' as ItemRef;
/** A parked fighter (#1602): its own kit, baked in Fighter at the VF-1's length, never the player's model. */
const FIGHTER = 'parkedvf1/fighter' as ItemRef;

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
	return mesh;
}

/** The hangar's frame: (u along its front, v out of it to the street) about the door's middle. */
function frameOf(h: SpacyHangar) {
	const o = { x: h.out[0], z: h.out[1] };
	const s = { x: o.z, z: -o.x };
	const at = (u: number, v: number, y: number): P => [s.x * u + o.x * v, y, s.z * u + o.z * v];
	return { o, s, at };
}

/**
 * The leaf's paint layers apart, metres (#1531): over FIGHT_GAP (render/coplanar),
 * so a layer holds clear of the one under it at play distance.
 */
export const PAINT_STEP = 0.03;

/** One leaf, its meeting edge on the door's middle line: `sign` -1 the leaf toward -u. With its half of the roundel. */
function leafModel(h: SpacyHangar, sign: 1 | -1): Geometry {
	const g = geometry();
	const L = SPACY_LOOK;
	const { at } = frameOf(h);
	const half = h.side / 2;
	const y = L.rise + L.leafDepth / 2;
	const top = L.rise + L.leafDepth;
	// The leaf's slab, as a box in (u, v): its four corners up and down, lapping the kerb but at the meeting edge.
	const w = half + L.lap;
	const u0 = sign < 0 ? -w : 0,
		u1 = sign < 0 ? 0 : w;
	const lo = y - L.leafDepth / 2;
	const c = (u: number, v: number, yy: number) => at(u, v, yy);
	g.quad(c(u0, -w, top), c(u1, -w, top), c(u1, w, top), c(u0, w, top), L.leaf);
	g.quad(c(u0, -w, lo), c(u0, w, lo), c(u1, w, lo), c(u1, -w, lo), L.leafDark);
	for (const [a, b] of [
		[c(u0, -w, lo), c(u1, -w, lo)],
		[c(u1, -w, lo), c(u1, w, lo)],
		[c(u1, w, lo), c(u0, w, lo)],
		[c(u0, w, lo), c(u0, -w, lo)]
	] as const)
		g.quad(a, b, [b[0], top, b[2]], [a[0], top, a[2]], L.leafDark);
	// The paint on the leaf, a layer every PAINT_STEP over its top: a fixed gap
	// over FIGHT_GAP, so each holds clear of the one under from the street
	// (#1531). The yellow strip on the meeting edge runs only past the roundel:
	// it lay a centimetre under it, and fought it.
	const step = PAINT_STEP;
	const e = sign * 0.25;
	const R = half * L.roundel;
	for (const [v0, v1] of [
		[-half + 0.2, -R],
		[R, half - 0.2]
	] as const)
		if (v1 > v0)
			g.quad(
				at(0, v0, top + step),
				at(e, v0, top + step),
				at(e, v1, top + step),
				at(0, v1, top + step),
				L.hazard
			);
	// Its half of the emblem (#2346): each layer a step over the last, the kite's tip out of the depot's front.
	for (const t of emblemHalf(sign)) {
		const colour = EMBLEM_COLOUR[t.colour];
		const q = (p: readonly [number, number]) => at(p[0] * R, p[1] * R, top + (t.layer + 1) * step);
		g.tri(q(t.a), q(t.b), q(t.c), colour, [false, false, false]);
	}
	return g;
}

/** The collar round the door, flush with the street, banded in hazard stripes. */
function collarModel(h: SpacyHangar): Geometry {
	const g = geometry();
	const L = SPACY_LOOK;
	const { at } = frameOf(h);
	const half = h.side / 2;
	const c = L.collar;
	const y = L.rise;
	const n = 7;
	const run = h.side + 2 * c;
	for (let side = 0; side < 4; side++)
		for (let k = 0; k < n; k++) {
			const a = -run / 2 + (k * run) / n,
				b = a + run / n;
			const colour = k % 2 === 0 ? L.hazard : L.hazardDark;
			const out = half + c;
			const rect = (u0: number, u1: number, v0: number, v1: number) =>
				g.quad(at(u0, v0, y), at(u1, v0, y), at(u1, v1, y), at(u0, v1, y), colour);
			if (side === 0) rect(a, b, -out, -half);
			else if (side === 1) rect(a, b, half, out);
			else if (side === 2) rect(-out, -half, Math.max(a, -half), Math.min(b, half));
			else rect(half, out, Math.max(a, -half), Math.min(b, half));
		}
	return g;
}

/** The four lamps, in one colour: a mesh a light. */
function lampsModel(h: SpacyHangar, colour: readonly [number, number, number]): Geometry {
	const g = geometry();
	const L = SPACY_LOOK;
	// Each housing's foot down in the paving, in no other face's plane (#1488).
	for (const p of h.lights) {
		g.box(
			[p.x - h.at.x, (L.lampFoot + L.lampHeight) / 2, p.z - h.at.z],
			[L.lamp_half, (L.lampHeight - L.lampFoot) / 2, L.lamp_half],
			L.rigDark
		);
		g.box(
			[p.x - h.at.x, L.lampHeight + 0.2, p.z - h.at.z],
			[L.lamp_half * 0.8, 0.2, L.lamp_half * 0.8],
			colour
		);
	}
	return g;
}

/** The deck: its top at the origin, the hazard stripe round its rim (render/city/liftShaftView, #1747). */
function hangarDeck(h: SpacyHangar): Geometry {
	const d = h.side / 2 - SPACY_LOOK.pitClear;
	return deckModel(d, d);
}

/** The shaft's four walls, from the street down to the hall's ceiling (core/spacy/shaft, #1747). */
function hangarShaft(h: SpacyHangar): Geometry {
	// Up to the street's level, where the cut paving's kerb takes over (#1479): no gap under the lip.
	return shaftModel(padShaft(h.pad, h.ground, h.ceiling));
}

/**
 * A face of the hall less the shaft on plan, at height y, facing up or down:
 * the ceiling open to the shaft, the floor to the pit the deck sinks into at
 * the bottom, its top flush with the floor (#1488).
 */
function around(
	g: G,
	h: SpacyHangar,
	y: number,
	up: boolean,
	colour: readonly [number, number, number]
) {
	const r = h.hall,
		p = h.pad;
	const rect = (x0: number, x1: number, z0: number, z1: number) => {
		if (x1 - x0 > 0.01 && z1 - z0 > 0.01) {
			if (up) g.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], colour);
			else g.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], colour);
		}
	};
	rect(r.x0, r.x1, r.z0, p.z0);
	rect(r.x0, r.x1, p.z1, r.z1);
	rect(r.x0, p.x0, p.z0, p.z1);
	rect(p.x1, r.x1, p.z0, p.z1);
}

/**
 * Where the passage's exit (#1773) comes through the hall's wall from `a` to
 * `b`: its share along the wall and its foot and head, or null.
 */
function exitHole(
	h: SpacyHangar,
	a: readonly [number, number],
	b: readonly [number, number]
): { t0: number; t1: number; y0: number; y1: number } | null {
	const e = h.passage?.exit;
	if (!e) return null;
	const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
	const line = alongX ? a[1] : a[0];
	const [c0, c1] = alongX ? [e.z0, e.z1] : [e.x0, e.x1];
	if (!(c0 < line && c1 > line)) return null;
	const [s0, s1] = alongX ? [a[0], b[0]] : [a[1], b[1]];
	const [e0, e1] = alongX ? [e.x0, e.x1] : [e.z0, e.z1];
	const t = (v: number) => (v - s0) / (s1 - s0);
	const t0 = Math.max(0, Math.min(t(e0), t(e1))),
		t1 = Math.min(1, Math.max(t(e0), t(e1)));
	return t1 > t0 ? { t0, t1, y0: e.y0, y1: e.y1 } : null;
}

/** The hall's floor alone, in one colour (the textured floor's tint, #1647). */
export function floorModel(h: SpacyHangar, colour: readonly [number, number, number]): Geometry {
	const g = geometry();
	around(g, h, h.floor, true, colour);
	return g;
}

/**
 * The hall's floor (unless `floor` is false: drawn on its own, textured,
 * #1647), walls and ceiling, its band and stripes, and the Veritechs' rigs.
 */
function hallModel(h: SpacyHangar, floor = true): Geometry {
	const g = geometry();
	const L = SPACY_LOOK;
	const r = h.hall;
	const f = h.floor,
		c = h.ceiling;
	const p = h.pad;
	if (floor) around(g, h, f, true, L.floor);
	around(g, h, c, false, L.concreteDark);
	// The pit: its foot clear of the deck's underside, its walls of the deck's sides.
	const pit = f - L.deckDepth - L.pitClear;
	g.quad([p.x0, pit, p.z0], [p.x0, pit, p.z1], [p.x1, pit, p.z1], [p.x1, pit, p.z0], L.hazardDark);
	for (const [a, b] of [
		[
			[p.x0, p.z0],
			[p.x1, p.z0]
		],
		[
			[p.x1, p.z0],
			[p.x1, p.z1]
		],
		[
			[p.x1, p.z1],
			[p.x0, p.z1]
		],
		[
			[p.x0, p.z1],
			[p.x0, p.z0]
		]
	] as const)
		g.quad([a[0], pit, a[1]], [b[0], pit, b[1]], [b[0], f, b[1]], [a[0], f, a[1]], L.concreteDark);
	const corners: [number, number][] = [
		[r.x0, r.z0],
		[r.x1, r.z0],
		[r.x1, r.z1],
		[r.x0, r.z1]
	];
	for (let i = 0; i < 4; i++) {
		const a = corners[i]!,
			b = corners[(i + 1) % 4]!;
		// The passage's exit (#1773) comes through this wall: its opening is left out.
		const hole = exitHole(h, a, b);
		const wall = (y0: number, y1: number, colour: readonly [number, number, number]) => {
			const span = (t0: number, t1: number, q0: number, q1: number) => {
				const at = (t: number): [number, number] => [
					a[0] + (b[0] - a[0]) * t,
					a[1] + (b[1] - a[1]) * t
				];
				const p0 = at(t0),
					p1 = at(t1);
				g.quad(
					[p0[0], q0, p0[1]],
					[p1[0], q0, p1[1]],
					[p1[0], q1, p1[1]],
					[p0[0], q1, p0[1]],
					colour
				);
			};
			if (!hole || hole.y0 >= y1 || hole.y1 <= y0) return span(0, 1, y0, y1);
			span(0, hole.t0, y0, y1);
			span(hole.t1, 1, y0, y1);
			if (hole.y1 < y1) span(hole.t0, hole.t1, Math.max(y0, hole.y1), y1);
			if (hole.y0 > y0) span(hole.t0, hole.t1, y0, Math.min(y1, hole.y0));
		};
		wall(f, f + 1.2, L.hazardDark);
		wall(f + 1.2, f + 8, L.concrete);
		wall(f + 8, f + 10, L.band);
		wall(f + 10, c, i % 2 ? L.concrete : L.concreteDark);
	}
	// A hazard strip on the floor round the lift's foot.
	const m = 1.2;
	const strip = (x0: number, x1: number, z0: number, z1: number) =>
		g.quad(
			[x0, f + 0.02, z0],
			[x0, f + 0.02, z1],
			[x1, f + 0.02, z1],
			[x1, f + 0.02, z0],
			L.hazard
		);
	strip(p.x0 - m, p.x1 + m, p.z0 - m, p.z0);
	strip(p.x0 - m, p.x1 + m, p.z1, p.z1 + m);
	strip(p.x0 - m, p.x0, p.z0, p.z1);
	strip(p.x1, p.x1 + m, p.z0, p.z1);
	// Each Veritech's rig: a cradle under it and a gantry over it, cables down to its back.
	for (const v of h.veritechs) {
		const fx = Math.sin(v.yaw),
			fz = Math.cos(v.yaw);
		const sx = fz,
			sz = -fx;
		const at = (u: number, w: number, y: number): P => [
			v.x + sx * u + fx * w,
			f + y,
			v.z + sz * u + fz * w
		];
		const post = (u: number, w: number, hgt: number, half: number, colour: typeof L.rig) => {
			const q = at(u, w, hgt / 2);
			g.box(q, [half, hgt / 2, half], colour);
		};
		// The cradle: three stands under the fighter.
		post(0, 3.5, L.rigHeight, 0.6, L.rigDark);
		post(-2.2, -2.5, L.rigHeight, 0.6, L.rigDark);
		post(2.2, -2.5, L.rigHeight, 0.6, L.rigDark);
		// The gantry: two legs either side, a beam across over its back.
		const top = 9;
		post(-9, -1, top, 0.45, L.rig);
		post(9, -1, top, 0.45, L.rig);
		const beam = at(0, -1, top);
		const alongX = Math.abs(sx) > 0.5;
		g.box(beam, alongX ? [9.4, 0.5, 0.5] : [0.5, 0.5, 9.4], L.rig);
		// Cables down from the beam to the fighter's back, and over to the generator.
		for (const u of [-2.5, 0, 2.5]) {
			const q = at(u, -1, (top + L.rigHeight + 2.5) / 2);
			g.box(q, [0.12, (top - L.rigHeight - 2.5) / 2, 0.12], L.cable);
		}
		const run = at(-6.5, -6, 0.15);
		g.box(run, alongX ? [2.6, 0.15, 0.2] : [0.2, 0.15, 2.6], L.cable);
	}
	return g;
}

/**
 * What casts a shadow on the hall's floor (#1489): the three Destroids, each
 * as its body and legs, each parked Veritech on its rig (#1602), and the
 * generator beside each Veritech's rig. These
 * are also the hall's kit placements (render only: core holds where the
 * Destroids and the rigs stand, and their boxes).
 */
export function hallCasters(h: SpacyHangar): Placement[] {
	const out: Placement[] = [];
	// Each part as it stands, its soles flat on the floor (#1648).
	for (const d of h.destroids)
		for (const item of DESTROID) out.push(standing(item, d.x, d.y, d.z, d.yaw));
	for (const v of h.veritechs) {
		// The fighter on its rig, belly on the cradle, its middle over it (#1602).
		out.push({
			item: FIGHTER,
			x: v.x,
			y: v.y + SPACY_LOOK.rigHeight,
			z: v.z,
			yaw: v.yaw,
			scale: 1,
			prop: -1
		});
		const fx = Math.sin(v.yaw),
			fz = Math.cos(v.yaw);
		// Beside the rig, to the fighter's left and back, its cable run to it.
		out.push({
			item: GENERATOR,
			x: v.x - fz * 9.5 - fx * 6,
			y: v.y,
			z: v.z + fx * 9.5 - fz * 6,
			yaw: v.yaw,
			scale: 1,
			prop: -1
		});
	}
	// The store's console by the front wall (#2176).
	out.push(consolePlacement(h.console));
	return out;
}

/** An item's triangles as drawn, in its own frame: one entry a part. */
export interface ShadowSource {
	readonly positions: ArrayLike<number>;
	readonly indices: ArrayLike<number>;
}

/**
 * The casters' shadows on a floor at `floor` (#1489): every triangle of each
 * caster facing the light, placed as drawn (render/city/kitFrame) and dropped
 * along `HALL_LIGHT` onto the floor, flat, face up, in the shadow's colour and
 * never inked, so the overlapping pieces read as one silhouette. A closed
 * model's lit half covers its whole silhouette, so the other half is left out.
 */
export function dropShadows(
	sources: ReadonlyMap<ItemRef, readonly ShadowSource[]>,
	casters: readonly Placement[],
	floor: number,
	/** Its colour: on a textured floor, the tint darkening the texture (#1647). */
	colour: readonly [number, number, number] = SPACY_LOOK.shadow
): Geometry {
	const g = geometry();
	const L = HALL_LIGHT;
	const y = floor + SPACY_LOOK.shadowLift;
	const m = new Float32Array(16);
	const none = [false, false, false] as const;
	for (const p of casters) {
		const parts = sources.get(p.item);
		if (!parts) continue;
		placementMatrix(m, 0, p);
		for (const { positions: pos, indices: idx } of parts) {
			const n = pos.length / 3;
			const wx = new Float32Array(n),
				wy = new Float32Array(n),
				wz = new Float32Array(n);
			for (let i = 0; i < n; i++) {
				const x = pos[i * 3]!,
					yy = pos[i * 3 + 1]!,
					z = pos[i * 3 + 2]!;
				wx[i] = x * m[0]! + yy * m[4]! + z * m[8]! + m[12]!;
				wy[i] = x * m[1]! + yy * m[5]! + z * m[9]! + m[13]!;
				wz[i] = x * m[2]! + yy * m[6]! + z * m[10]! + m[14]!;
			}
			// Dropped along the light to the floor; a point under it stays where it is.
			const drop = (i: number): P => {
				const t = Math.max(0, (wy[i]! - y) / -L.y);
				return [wx[i]! + L.x * t, y, wz[i]! + L.z * t];
			};
			for (let k = 0; k + 2 < idx.length; k += 3) {
				const a = idx[k]!,
					b = idx[k + 1]!,
					c = idx[k + 2]!;
				// Its normal against the light: only the half facing it.
				const ux = wx[b]! - wx[a]!,
					uy = wy[b]! - wy[a]!,
					uz = wz[b]! - wz[a]!;
				const vx = wx[c]! - wx[a]!,
					vy = wy[c]! - wy[a]!,
					vz = wz[c]! - wz[a]!;
				const nx = uy * vz - uz * vy,
					ny = uz * vx - ux * vz,
					nz = ux * vy - uy * vx;
				if (nx * L.x + ny * L.y + nz * L.z >= 0) continue;
				const A = drop(a),
					B = drop(b),
					C = drop(c);
				// Wound face up (counter-clockwise from above), slivers left out.
				const cross = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]);
				if (Math.abs(cross) < 1e-4) continue;
				if (cross > 0) g.tri(A, B, C, colour, none);
				else g.tri(A, C, B, colour, none);
			}
		}
	}
	return g;
}

/** The lift's state as the view reads it: the door's share open and the deck's share of the way down. */
export interface LiftPose {
	readonly door: number;
	readonly deck: number;
}

/**
 * How the lift deck's texture is painted (#2698): from this near the hangar on
 * plan (m; its door opens at 45), this many rows of texels a frame, times
 * `hurry` once the door is half open.
 */
const DECK_PAINT = { near: 300, rows: 4, rowsLow: 2, hurry: 4 } as const;

/**
 * Where the moving parts stand for a lift state (null: as at the start): each
 * leaf's slide along the front, the deck's top, and whether it shows. The view
 * places its meshes by this, and the hangar's coplanar test (#1488) by the same.
 */
export function hangarPose(h: SpacyHangar, lift: LiftPose | null) {
	const L = SPACY_LOOK;
	const door = lift?.door ?? 0;
	const deck = lift?.deck ?? 0;
	// Up, the deck lies just under the leaves; going down, it rides the shaft; at the bottom it
	// lies in its pit, its top flush with the hall's floor, which stops round it (#1488).
	const top = deckTop(h, deck);
	return {
		slide: door * (h.side / 2 + L.collar * 0.5),
		deckY: Math.min(top, h.ground - 0.02) + (deck > 0 ? 0 : 0.05),
		deckShown: door > 0.01 || deck > 0
	};
}

/**
 * Whether the hall's meshes are on for an eye (#1516): under the street, in the
 * shaft or over the hall's plan (2 m round it). Over it from anywhere else the
 * street hides the hall, so it is off; from anywhere in the hall or the shaft
 * it is on, and its faces draw both sides, never culled on their bounds.
 * With the lift's door `open`, an eye over the shaft above the street sees the
 * hall down it too (#2419: the camera overhead on the ride).
 */
export function hallShown(h: SpacyHangar, eye: Vec3, open = false): boolean {
	const inShaft = eye.x > h.pad.x0 && eye.x < h.pad.x1 && eye.z > h.pad.z0 && eye.z < h.pad.z1;
	if (open && inShaft) return true;
	if (eye.y >= h.ground - SPACY_LOOK.below) return false;
	const r = h.hall;
	return inShaft || (eye.x > r.x0 - 2 && eye.x < r.x1 + 2 && eye.z > r.z0 - 2 && eye.z < r.z1 + 2);
}

/** The hangar's meshes as geometry: the moving ones about the door's middle on the street, the shaft and the hall in the world. */
export function hangarModels(h: SpacyHangar) {
	return {
		collar: collarModel(h),
		leaves: [leafModel(h, -1), leafModel(h, 1)] as const,
		lamps: lampsModel(h, SPACY_LOOK.lamp.yellow),
		deck: hangarDeck(h),
		shaft: hangarShaft(h),
		hall: hallModel(h)
	};
}

export interface SpacyHangarView {
	/** This frame: the lift's state (null: as at the start), and the eye. */
	frame(lift: SpacyLift | null, eye: Vec3): void;
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

export function createSpacyHangarView(
	scene: Scene,
	h: SpacyHangar,
	look: CityLook,
	options: {
		/** The hall's models: true loads them now, 'near' (#1771) the first frame its door opens or its hall shows. */
		readonly models?: boolean | 'near';
		readonly lowPower?: boolean;
		/** The city (#1773): the depot's room the passage opens off. Without it, no passage is drawn. */
		readonly layout?: CityLayout;
	} = {}
): SpacyHangarView {
	const { models = true, lowPower = false, layout } = options;
	const mat = material(scene, look, 'U.N. Spacy hangar');
	// The floor (#1647, #1726): one texture over the whole hall, made the first time the hall
	// shows (a few hundred milliseconds, so not at boot). Until then its meshes are off.
	let texture: RawTexture | null = null;
	let floorMat: ShaderMaterial | null = null;
	let floorShadowMat: ShaderMaterial | null = null;
	// The shadows lie on the floor and its hazard strip: the coplanar rule orders them over both at any range.
	const shadowMat = material(scene, look, 'U.N. Spacy hangar: shadows');
	coplanar(shadowMat, 'hallShadow');
	const makeFloor = () => {
		if (floorMat) return;
		const t = floorTexels(h, lowPower);
		texture = new RawTexture(
			t.data,
			t.width,
			t.height,
			Constants.TEXTUREFORMAT_RGBA,
			scene,
			true,
			false,
			Texture.TRILINEAR_SAMPLINGMODE
		);
		texture.name = 'Hangar floor';
		texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
		texture.anisotropicFilteringLevel = lowPower ? 2 : 8;
		const detail = {
			texture,
			origin: t.frame.origin,
			s: t.frame.s,
			w: t.frame.w,
			size: [t.frame.length, t.frame.depth] as const
		};
		floorMat = material(scene, look, 'U.N. Spacy hangar: floor', detail);
		// Over a textured floor the shadows darken it, so its paint still reads in them.
		floorShadowMat = material(scene, look, 'U.N. Spacy hangar: floor shadows', detail);
		coplanar(floorShadowMat, 'hallShadow');
		floorMesh.material = floorMat;
		if (shadows) shadows.material = floorShadowMat;
	};
	const L = SPACY_LOOK;
	const shadowTint = [0, 1, 2].map((k) => L.shadow[k]! / L.floor[k]!) as unknown as readonly [
		number,
		number,
		number
	];
	const { s } = frameOf(h);
	const parts: { mesh: Mesh; triangles: number }[] = [];
	const add = (name: string, g: Geometry) => {
		const mesh = build(scene, name, g, mat);
		parts.push({ mesh, triangles: g.positions.length / 9 });
		return mesh;
	};
	const collar = add('Hangar: collar', collarModel(h));
	const left = add('Hangar: leaf -', leafModel(h, -1));
	const right = add('Hangar: leaf +', leafModel(h, 1));
	// The lift's leaves stand on the apron, out under the sun (#1650).
	castShadow(scene, [left, right]);
	const lamps = {
		yellow: add('Hangar: lamps yellow', lampsModel(h, L.lamp.yellow)),
		green: add('Hangar: lamps green', lampsModel(h, L.lamp.green)),
		red: add('Hangar: lamps red', lampsModel(h, L.lamp.red))
	};
	// The lift's signal lamps: lit glass, light rather than a solid (#1650).
	noShadow([lamps.yellow, lamps.green, lamps.red], 'vfx');
	const deck = add('Hangar: deck', hangarDeck(h));
	// The deck's tread plate (#2419): its own material, once its texture is painted. Painting it in
	// one frame froze the game for seconds (#2698), so it is painted a few rows a frame as the eye
	// nears the hangar; the deck wears the plain grey until then.
	let deckTexture: RawTexture | null = null;
	let deckMat: ShaderMaterial | null = null;
	let framed = false;
	const makeDeck = (door: number, shown: boolean, eye: Vec3) => {
		const first = !framed;
		framed = true;
		if (deckMat) return;
		if (!shown && Math.hypot(eye.x - h.at.x, eye.z - h.at.z) > DECK_PAINT.near) return;
		const half = h.side / 2 - SPACY_LOOK.pitClear;
		const bake = deckBake(half, lowPower);
		const rows = lowPower ? DECK_PAINT.rowsLow : DECK_PAINT.rows;
		// A run that starts looking at the open deck gets it whole, behind the loading. A door half
		// open with paint still to do (a machine that came fast) hurries it.
		if (!bake.step(first && shown ? Infinity : door < 0.5 ? rows : rows * DECK_PAINT.hurry)) return;
		const t = bake.texels;
		deckTexture = new RawTexture(
			t.data,
			t.size,
			t.size,
			Constants.TEXTUREFORMAT_RGBA,
			scene,
			true,
			false,
			Texture.TRILINEAR_SAMPLINGMODE
		);
		deckTexture.name = 'Hangar deck';
		deckTexture.wrapU = deckTexture.wrapV = Texture.CLAMP_ADDRESSMODE;
		deckTexture.anisotropicFilteringLevel = lowPower ? 2 : 8;
		deckMat = material(scene, look, 'U.N. Spacy hangar: deck', {
			texture: deckTexture,
			origin: [h.at.x - half, h.at.z - half],
			s: [1, 0],
			w: [0, 1],
			size: [t.side, t.side]
		});
		deck.material = deckMat;
	};
	const shaft = add('Hangar: shaft', hangarShaft(h));
	const hall = add('Hangar: hall', hallModel(h, false));
	// The floor, its own material once the texture is made (`makeFloor`); off until then.
	const floorGeometry = floorModel(h, [1, 1, 1]);
	const floorMesh: Mesh = build(scene, 'Hangar: floor', floorGeometry, mat);
	parts.push({ mesh: floorMesh, triangles: floorGeometry.positions.length / 9 });
	floorMesh.setEnabled(false);
	for (const m of [collar, left, right, deck, ...Object.values(lamps)])
		m.position.set(h.at.x, h.ground, h.at.z);
	// The passage down from the depot's room (#1773): its concrete, its lamps, its door.
	const pass = h.passage;
	const passage =
		pass && layout
			? {
					still: add('Hangar: passage', passageModel(layout, h, pass)),
					lamps: add('Hangar: passage lamps', passageLampsModel(pass)),
					door: add('Hangar: passage door', passageDoorModel(pass))
				}
			: null;
	if (passage) {
		// Underground, where the sun never reaches (#1650); the lamps are light.
		noShadow([passage.still, passage.door], 'interior-only');
		noShadow([passage.lamps], 'vfx');
		for (const m of [passage.still, passage.lamps, passage.door]) m.setEnabled(false);
	}
	let passageOn = false;

	// What stands in the hall, from the kits in the repo: the Destroids, the generators, the Veritechs.
	let kitSet: InstanceSet | null = null;
	let kitShown = false;
	let shadows: Mesh | null = null;
	let disposed = false;
	const placements: Placement[] = [...hallCasters(h)];
	const dress = spacyDress(h, lowPower).map((p) => p.placement);
	let loading = false;
	const loadModels = () => {
		if (loading) return;
		loading = true;
		void Promise.all([
			loadKit(scene, 'destroid'),
			loadKit(scene, 'depotstores'),
			loadKit(scene, 'bunkerdress'),
			loadKit(scene, 'parkedvf1'),
			loadKit(scene, 'storeconsole')
		])
			.then(([destroid, stores, bunkerdress, fighters, consoles]) => {
				if (disposed) return;
				const items = new Map([...destroid, ...stores, ...bunkerdress, ...fighters, ...consoles]);
				// The casters' shadows on the floor (#1489), from the very triangles drawn.
				const sources = new Map<ItemRef, ShadowSource[]>();
				for (const [item, source] of items)
					sources.set(
						item,
						source.parts.flatMap(({ mesh }) => {
							const positions = mesh.getVerticesData('position');
							if (!positions) return [];
							const indices =
								mesh.getIndices() ?? Array.from({ length: positions.length / 3 }, (_, i) => i);
							return [{ positions, indices }];
						})
					);
				shadows = build(
					scene,
					'Hangar: shadows',
					dropShadows(sources, hallCasters(h), h.floor, shadowTint),
					floorShadowMat ?? shadowMat
				);
				shadows.setEnabled(below === true);
				parts.push({ mesh: shadows, triangles: shadows.getTotalVertices() / 3 });
				placements.push(...dress);
				kitSet = new InstanceSet(scene, items, placements, {
					name: 'Hangar: dressing',
					// The hall underground, where the sun never reaches: its flat shadows are baked (#1489, #1650).
					shadow: 'interior-only',
					look,
					parent: null,
					reach: () => 400,
					shaded: true,
					// The strike's Destroid, the depots' stores and the bunkers' dressing draw the same items (#655).
					ownGeometry: true
				});
				kitSet.replace([]);
				kitSet.updateFixed(eyeAt);
				kitShown = false;
			})
			.catch((e: unknown) => console.warn('Hangar: the Destroid model did not load', e));
	};
	if (models === true) loadModels();

	const eyeAt = new Vector3();
	let below: boolean | null = null;
	return {
		frame(lift, eye) {
			const door = lift?.door ?? 0;
			const pose = hangarPose(h, lift);
			const slide = pose.slide;
			left.position.set(h.at.x - s.x * slide, h.ground, h.at.z - s.z * slide);
			right.position.set(h.at.x + s.x * slide, h.ground, h.at.z + s.z * slide);
			const light = lift?.light ?? 'yellow';
			for (const k of Object.keys(lamps) as LiftLight[]) lamps[k].setEnabled(k === light);
			// The shaft shows once the leaves part.
			deck.position.y = pose.deckY;
			deck.setEnabled(pose.deckShown);
			makeDeck(door, pose.deckShown, eye);
			// Down the passage (#1773), below the hall's ceiling, the hall shows through its exit.
			const showHall =
				hallShown(h, eye, door > 0.01) ||
				(!!pass && eye.y < h.ceiling && passageShown(pass, h.ground, eye));
			if (passage && pass) {
				const on = showHall || passageShown(pass, h.ground, eye);
				if (on !== passageOn) {
					passageOn = on;
					for (const m of [passage.still, passage.lamps, passage.door]) m.setEnabled(on);
				}
				if (on) {
					const at = passageDoorAt(pass, lift?.passage ?? 0);
					passage.door.position.set(at[0], at[1], at[2]);
				}
			}
			if (models === 'near' && (door > 0 || showHall)) loadModels();
			shaft.setEnabled(door > 0.01 || showHall);
			if (showHall !== below) {
				below = showHall;
				if (showHall) makeFloor();
				hall.setEnabled(showHall);
				floorMesh.setEnabled(showHall);
				shadows?.setEnabled(showHall);
			}
			if (kitSet) {
				const changed = kitShown !== showHall;
				if (changed) {
					kitShown = showHall;
					kitSet.replace(showHall ? placements : []);
				}
				// Leaving uploads the empty list once: \`replace\` only swaps the lists, so the
				// meshes disable in \`updateFixed\` (#2569).
				if (showHall || changed) {
					kitSet.setEye(eyeAt.set(eye.x, eye.y, eye.z));
					kitSet.updateFixed(eyeAt);
				}
			}
			mat.setVector3('eye', eyeAt.set(eye.x, eye.y, eye.z));
			shadowMat.setVector3('eye', eyeAt);
			floorMat?.setVector3('eye', eyeAt);
			floorShadowMat?.setVector3('eye', eyeAt);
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
			disposed = true;
			for (const p of parts) p.mesh.dispose();
			kitSet?.dispose();
			mat.dispose();
			shadowMat.dispose();
			floorMat?.dispose();
			floorShadowMat?.dispose();
			texture?.dispose();
			deckMat?.dispose();
			deckTexture?.dispose();
		}
	};
}

/**
 * Every depot's hangar on screen (#1771), as one view: the player's lift
 * (`SpacyLift.hangar`) drives its own hangar's door, deck and lamps; every
 * other hangar stands shut, its deck up, its lamps as the lift's `lights`
 * say (red with a Zentradi near it). Each hall shows only with the eye in it
 * (`hallShown`). Built on the first frame: the hangar the lift is at loads
 * its models then, the others the first frame their door opens or their hall
 * shows, so a city of several costs no more at boot than one.
 */
export function createSpacyHangarsView(
	scene: Scene,
	hangars: readonly SpacyHangar[],
	look: CityLook,
	options: { readonly lowPower?: boolean; readonly layout?: CityLayout } = {}
): SpacyHangarView {
	let views: SpacyHangarView[] | null = null;
	return {
		frame(lift, eye) {
			views ??= hangars.map((h, i) =>
				createSpacyHangarView(scene, h, look, {
					...options,
					models: i === (lift?.hangar ?? 0) ? true : 'near'
				})
			);
			views.forEach((v, i) => {
				if (!lift || lift.hangar === i) return v.frame(lift, eye);
				v.frame({ ...createLift(i), light: lift.lights[i] ?? 'yellow' }, eye);
			});
		},
		stats() {
			let drawCalls = 0,
				triangles = 0;
			for (const v of views ?? []) {
				const s = v.stats();
				drawCalls += s.drawCalls;
				triangles += s.triangles;
			}
			return { drawCalls, triangles };
		},
		dispose() {
			for (const v of views ?? []) v.dispose();
			views = null;
		}
	};
}
