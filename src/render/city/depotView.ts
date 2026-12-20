// The UN Spacy depots' fittings on screen (#446): the roll-up doors along
// each front, a blue band over them, the toolkit rack on the sidewalk, and the
// mark on the roof that reads from the air; and the toolkit the pilot carries.
// The shell itself (olive walls, grey coping, roof) is the city's
// (render/city/build depotBody), so the depot falls with #454's buildings.
//
// Made here in code, in the supplies' cel look (render/city/supplyView: the
// city's light bands, ink on the outlines, haze). The roof mark is an
// original UN Spacy-style roundel: a white ring round a UN-blue field and a
// white arrowhead, shapes only. Nothing is copied from the show's artwork.
// Taste: materials, a guess not yet seen by David.
//
// Two meshes, two draw calls: the fittings of every depot still standing,
// rebuilt when one falls, and the carried toolkit. Their triangles come out
// of the lobbies' cap (render/city/lobbies.checks, footStage `reserve`).
//
// The toolkit itself is David's model since #756 (kit `repairkit`, core/depot
// kitModel): one drawn at a time, in the hand or on the nearest rack, a third
// draw call. Until it loads, or with `?repairkit=old`, the code box above.
//
// A kit put down in the street (#918, core/hand) is drawn too: the nearest
// one to the eye, beside the hand's or the rack's, the code box's own copy
// till the model is in.
//
// The comms mast on each depot's roof (#1617, core/depot/mast): a slim grey
// lattice with white antenna panels near its head, in the fittings (so it goes
// when its depot falls), and the blue light on its tip, a fourth draw call:
// the city's beacons drawn blue (render/city/beacons), remade when one falls.
// The mast casts through its shadow hull (render/city/shadowHull).
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { coplanar } from '../coplanar';
import { carriedKit, type KitCarrier } from '../../core/depot/carry';
import { DEPOT, type Depot } from '../../core/depot/depots';
import { depotMast, mastRing, type Mast } from '../../core/depot/mast';
import { apronRoundel, BUNKER } from '../../core/city/bunker';
import { KERB } from '../../core/city/ground';
import { rackKits } from '../../core/depot/kitModel';
import type { Placement } from '../../core/city/dressing';
import { ITEM_TRIANGLES } from '../../core/city/kits';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { createBeacons, type BeaconView } from './beacons';
import { rgb } from './geometry';
import type { CityLook } from './looks';
import { InstanceSet, loadKit } from './kitView';
import { geometry, material, SUPPLY_LOOK, type Geometry } from './supplyView';
import { castShadow } from '../shadowPolicy';

/** The look, in one place (taste: materials, a guess not yet seen by David). Metres. */
export const DEPOT_LOOK = {
	door: SUPPLY_LOOK.grey,
	doorDark: SUPPLY_LOOK.greyDark,
	band: SUPPLY_LOOK.blue,
	white: SUPPLY_LOOK.white,
	field: SUPPLY_LOOK.blue,
	crate: SUPPLY_LOOK.olive,
	/** The toolkit: a red steel box, as any workshop's. */
	kit: rgb('#b8452f'),
	handle: SUPPLY_LOOK.greyDark,
	/** The doors and band stand this far proud of the wall; the mark this far over the roof. */
	proud: 0.12,
	over: 0.15,
	/** The roof mark's radius, as a share of the roof's shorter side. */
	mark: 0.32,
	/** The band over the doors: its foot over the doors' heads, and its depth. */
	bandGap: 0.5,
	bandDepth: 0.9,
	/** A bunker's blast door (#1074): a steel leaf slid open beside the doorway, a little wider and taller. */
	leaf: SUPPLY_LOOK.greyDark,
	leafGrow: 0.2,
	/** The hazard band over the blast door: yellow, its depth. */
	hazard: rgb('#d9a520'),
	hazardDepth: 0.3,
	/** Each coat's rise of the mark painted on a bunker's apron (its size: core/city/bunker APRON_MARK). */
	coat: 0.03,
	/** The comms mast (#1617): galvanised steel, its antenna panels white. Taste: colour-lighting, a guess. */
	steel: rgb('#76828a'),
	panel: SUPPLY_LOOK.white,
	/** The lattice's stacked bays, each inked at its joints. */
	bays: 6,
	/** The antenna panels: tall, wide, deep (m), their middles this far under the lattice's head. */
	panelSize: [3.2, 0.7, 0.22] as const,
	panelDrop: 2.2
} as const;

/** The comms mast (#1617): its lattice's bays, three panels, the pole. */
export const MAST_TRIANGLES = 6 * 3 * 2 + 3 * 12 + 8;

/**
 * Each depot's fittings at most: a shed's three doors, the band, the rack, the
 * roof mark; a bunker's (#1074) leaf, hazard band, rack and two marks are fewer;
 * and the comms mast (#1617).
 */
export const DEPOT_FITTING_TRIANGLES = 3 * 8 + 2 + 12 + 14 + 18 + MAST_TRIANGLES;
/** The toolkit in the pilot's hand. */
export const TOOLKIT_TRIANGLES = 14;
/**
 * The repair kit's model (#756): one drawn at a time in the hand or on the
 * nearest rack, and (#918) the nearest one put down in the street.
 */
export const KIT_MODEL_TRIANGLES = ITEM_TRIANGLES['repairkit/repairkit']!;
/** A kit put down (#918) is drawn within this of the eye (m): the nearest one. */
export const DROPPED_KIT_NEAR = 120;
/**
 * Triangles at most, all drawn at once: for the lobbies' budget (render/city/lobbies.checks).
 * The code boxes everywhere (`?repairkit=old`, or the model not yet loaded), or
 * the fittings without them and one kit model (#756), whichever is more.
 */
export const DEPOT_TRIANGLES = Math.max(
	DEPOT.max * DEPOT_FITTING_TRIANGLES + 2 * TOOLKIT_TRIANGLES,
	DEPOT.max * (DEPOT_FITTING_TRIANGLES - TOOLKIT_TRIANGLES) + 2 * KIT_MODEL_TRIANGLES
);

type G = ReturnType<typeof geometry>;
type P = readonly [number, number, number];

/** A toolkit, its foot at (x, y, z), long across `ax` (unit, on plan): a red box and its handle. */
function toolkit(g: G, x: number, y: number, z: number, ax: { x: number; z: number }) {
	const L = DEPOT_LOOK;
	// Lying along x or z: the box's half sizes turned onto the world's axes.
	const alongX = Math.abs(ax.x) > Math.abs(ax.z);
	const hx = alongX ? 0.28 : 0.12,
		hz = alongX ? 0.12 : 0.28;
	g.box([x, y + 0.13, z], [hx, 0.13, hz], L.kit);
	// The handle: one flat bar over the lid, a quad either face.
	const h = y + 0.3;
	const a: P = [x - (alongX ? 0.16 : 0), h, z - (alongX ? 0 : 0.16)];
	const b: P = [x + (alongX ? 0.16 : 0), h, z + (alongX ? 0 : 0.16)];
	const up = 0.05;
	g.quad(a, b, [b[0], b[1] - up, b[2]], [a[0], a[1] - up, a[2]], L.handle);
}

/**
 * The UN Spacy-style roundel (#446): a white ring round a blue field and a
 * white arrowhead pointing `out`, centred on (cx, cz), lying at y, each coat
 * `rise` over the last. 18 triangles.
 */
function roundel(
	g: G,
	cx: number,
	cz: number,
	y: number,
	R: number,
	rise: number,
	out: { x: number; z: number }
) {
	const L = DEPOT_LOOK;
	const s = { x: out.z, z: -out.x };
	const disc = (radius: number, h: number, colour: typeof L.white) => {
		const n = 8;
		const at = (i: number): P => {
			const a = ((i + 0.5) / n) * Math.PI * 2;
			return [cx + Math.cos(a) * radius, h, cz + Math.sin(a) * radius];
		};
		// A fan, wound to face up; only the rim is inked.
		for (let i = 0; i < n; i++) g.tri([cx, h, cz], at(i + 1), at(i), colour, [true, false, false]);
	};
	disc(R, y + rise, L.white);
	disc(R * 0.8, y + rise * 2, L.field);
	const h = y + rise * 3;
	const q = (u: number, v: number): P => [
		cx + s.x * u * R + out.x * v * R,
		h,
		cz + s.z * u * R + out.z * v * R
	];
	// The arrowhead: two halves either side of its spine, the notch at its tail.
	g.tri(q(0, 0.6), q(0, -0.15), q(-0.42, -0.4), L.white);
	g.tri(q(0, 0.6), q(0.42, -0.4), q(0, -0.15), L.white);
}

/**
 * The comms mast (#1617): the lattice in stacked bays, a face to the street;
 * three antenna panels round its head, one on each face; the pole to the light.
 */
export function mastGeometry(g: G, m: Mast): void {
	const L = DEPOT_LOOK;
	const n = L.bays;
	const ringAt = (k: number) => mastRing(m, k);
	for (let k = 0; k < n; k++) {
		const r0 = ringAt(k / n),
			r1 = ringAt((k + 1) / n);
		const y0 = m.y + ((m.head - m.y) * k) / n,
			y1 = m.y + ((m.head - m.y) * (k + 1)) / n;
		for (let i = 0; i < 3; i++) {
			const j = (i + 1) % 3;
			// Wound so each face's normal points out of the mast.
			g.quad(
				[r0[j]![0], y0, r0[j]![1]],
				[r0[i]![0], y0, r0[i]![1]],
				[r1[i]![0], y1, r1[i]![1]],
				[r1[j]![0], y1, r1[j]![1]],
				L.steel
			);
		}
	}
	// The panels: one on each face's middle, standing a little proud of it.
	const head = ringAt(1);
	const [ph, pw, pd] = L.panelSize;
	const py = m.head - L.panelDrop;
	for (let i = 0; i < 3; i++) {
		const a = head[i]!,
			b = head[(i + 1) % 3]!;
		const mx = (a[0] + b[0]) / 2,
			mz = (a[1] + b[1]) / 2;
		const ox = mx - m.x,
			oz = mz - m.z;
		const l = Math.hypot(ox, oz) || 1;
		const ux = ox / l,
			uz = oz / l;
		const c: P = [mx + ux * (pd / 2 + 0.05), py, mz + uz * (pd / 2 + 0.05)];
		// Square to the face: its half sizes along the face (w) and out of it (d), turned onto the world's axes.
		panel(g, c, ph / 2, pw / 2, pd / 2, { x: ux, z: uz }, L.panel);
	}
	// The pole from the lattice's head to the light.
	const w = 0.12;
	const top = m.light.y - 0.3;
	const corners: P[] = [
		[m.x - w, 0, m.z - w],
		[m.x + w, 0, m.z - w],
		[m.x + w, 0, m.z + w],
		[m.x - w, 0, m.z + w]
	];
	for (let i = 0; i < 4; i++) {
		const a = corners[i]!,
			b = corners[(i + 1) % 4]!;
		g.quad(
			[b[0], m.head, b[2]],
			[a[0], m.head, a[2]],
			[a[0], top, a[2]],
			[b[0], top, b[2]],
			L.steel
		);
	}
}

/** A box centred on `c`, half `hy` tall, half `hw` across `out` and half `hd` along it: 12 triangles. */
function panel(
	g: G,
	c: P,
	hy: number,
	hw: number,
	hd: number,
	out: { x: number; z: number },
	colour: typeof DEPOT_LOOK.white
): void {
	const s = { x: out.z, z: -out.x };
	const p = (u: number, y: number, v: number): P => [
		c[0] + s.x * u * hw + out.x * v * hd,
		c[1] + y * hy,
		c[2] + s.z * u * hw + out.z * v * hd
	];
	// Each face counter-clockwise seen from outside, its normal out.
	g.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), colour);
	g.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), colour);
	g.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), colour);
	g.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), colour);
	g.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), colour);
	g.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), colour);
}

/**
 * A bunker's fittings (#1074): the blast door slid open beside its doorway and
 * the hazard band over it, the rack in the room, the mark on the blockhouse's
 * roof and a bigger one painted on the apron, so it reads from the air.
 */
function bunkerFittings(g: G, d: Depot, top: number, kit: boolean): void {
	const L = DEPOT_LOOK;
	const b = d.bunker!;
	const { out } = d;
	const s = { x: out.z, z: -out.x };
	const door = d.doors[0]!;
	const p = (u: number, y: number): P => [
		door.x + s.x * u + out.x * L.proud,
		y,
		door.z + s.z * u + out.z * L.proud
	];
	const { width, height } = BUNKER.door;
	// The leaf, slid aside: its near edge just past the doorway's.
	const w = width + L.leafGrow;
	const u0 = width / 2 + 0.1;
	const y0 = b.floor - 0.05,
		y1 = b.floor + height + L.leafGrow;
	g.quad(p(u0, y0), p(u0 + w, y0), p(u0 + w, y1), p(u0, y1), L.leaf);
	g.quad(
		p(-w / 2, y1 + 0.1),
		p(w / 2, y1 + 0.1),
		p(w / 2, y1 + 0.1 + L.hazardDepth),
		p(-w / 2, y1 + 0.1 + L.hazardDepth),
		L.hazard
	);
	// The rack: an olive crate against the room's far wall, a toolkit on it.
	const r = d.rack;
	g.box([r.x, r.y + 0.35, r.z], [0.45, 0.35, 0.45], L.crate);
	if (kit) toolkit(g, r.x, r.y + 0.7, r.z, s);
	const h = b.house;
	roundel(
		g,
		(h.x0 + h.x1) / 2,
		(h.z0 + h.z1) / 2,
		top,
		Math.min(h.x1 - h.x0, h.z1 - h.z0) * L.mark,
		L.over,
		out
	);
	// The apron past the blockhouse, over the room: its middle, its shorter side (core/city/bunker).
	const mark = apronRoundel(b);
	// The hangar's depot (#1258) wears its roundel on the lift's door instead.
	if (!d.hangar) roundel(g, mark.x, mark.z, b.ground + KERB, mark.r, L.coat, out);
}

/**
 * One depot's fittings, in the world's frame; the rack's code toolkit unless
 * `kit` is false (#756); its comms mast (#1617) unless `mast` is false.
 */
export function fittings(g: G, d: Depot, top: number, kit = true, mast = true): void {
	if (mast) mastGeometry(g, depotMast(d, top));
	if (d.bunker) {
		bunkerFittings(g, d, top, kit);
		return;
	}
	const L = DEPOT_LOOK;
	const { out, foot } = d;
	// Along the front, left to right seen from the street.
	const s = { x: out.z, z: -out.x };
	const onZ = out.x === 0;
	const len = onZ ? foot.x1 - foot.x0 : foot.z1 - foot.z0;
	const p = (at: Vec3, u: number, y: number, o: number): P => [
		at.x + s.x * u + out.x * o,
		y,
		at.z + s.z * u + out.z * o
	];
	const { width, height } = DEPOT.door;
	// Each roll-up door: four slats stacked, their ink the slats' lines.
	for (const at of d.doors) {
		const slats = 4;
		for (let k = 0; k < slats; k++) {
			const y0 = at.y + (height * k) / slats,
				y1 = at.y + (height * (k + 1)) / slats;
			g.quad(
				p(at, -width / 2, y0, L.proud),
				p(at, width / 2, y0, L.proud),
				p(at, width / 2, y1, L.proud),
				p(at, -width / 2, y1, L.proud),
				k === 0 ? L.doorDark : L.door
			);
		}
	}
	// The blue band over the doors, the front's length less a little each end.
	const mid = d.doors[Math.floor(d.doors.length / 2)]!;
	const centre = { x: (foot.x0 + foot.x1) / 2, y: mid.y, z: (foot.z0 + foot.z1) / 2 };
	const front = { x: onZ ? centre.x : mid.x, y: mid.y, z: onZ ? mid.z : centre.z };
	const by0 = mid.y + height + L.bandGap,
		by1 = by0 + L.bandDepth;
	g.quad(
		p(front, -len / 2 + 1, by0, L.proud),
		p(front, len / 2 - 1, by0, L.proud),
		p(front, len / 2 - 1, by1, L.proud),
		p(front, -len / 2 + 1, by1, L.proud),
		L.band
	);
	// The rack: an olive crate on the sidewalk, a toolkit on it.
	const r = d.rack;
	g.box([r.x, r.y + 0.35, r.z], [0.45, 0.35, 0.45], L.crate);
	if (kit) toolkit(g, r.x, r.y + 0.7, r.z, s);
	// The roof mark: a white ring, a blue field, a white arrowhead pointing out of the front.
	roundel(
		g,
		(foot.x0 + foot.x1) / 2,
		(foot.z0 + foot.z1) / 2,
		top,
		Math.min(foot.x1 - foot.x0, foot.z1 - foot.z0) * L.mark,
		L.over,
		out
	);
}

function apply(mesh: Mesh, g: Geometry): void {
	const data = new VertexData();
	data.positions = g.positions;
	data.normals = g.normals;
	data.colors = g.colors;
	data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
	data.applyToMesh(mesh, true);
	mesh.setVerticesData('bary', g.bary, true, 3);
}

/** The carried toolkit in its own frame: its foot at the origin, long along x. */
export function carriedGeometry(): Geometry {
	const g = geometry();
	toolkit(g, 0, 0, 0, { x: 1, z: 0 });
	return g;
}

export interface DepotView {
	/**
	 * This frame: which depots stand (a fallen one's fittings go with it), the
	 * pilot carrying a toolkit (null when nobody is: none shown), and the eye.
	 */
	frame(
		standing: (building: number) => boolean,
		carrier: Carrier | null,
		eye: Vec3,
		/** The kits put down in the street (#918): the nearest within reach is drawn. */
		dropped?: readonly LyingKit[],
		/**
		 * The depot's rack still holds its kit (#925): false while that kit is
		 * in a hand or lying dropped. Absent: every rack is stocked.
		 */
		stocked?: (building: number) => boolean,
		/** Brighten every depot's blue beacon during the break between waves (#2177). */
		bright?: boolean
	): void;
	/** Draw calls and triangles this frame, for the budget. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

/**
 * Where the toolkit is carried: the pilot's soles and heading (0 faces +z),
 * and the right fist it hangs from (#862, core/depot/carry).
 */
export type Carrier = KitCarrier;
/** A kit lying where it was put down (#918, core/hand): its foot and yaw. */
export interface LyingKit {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
}

/** The kit put down nearest the eye within DROPPED_KIT_NEAR, or null (#918). */
export function nearestLying(dropped: readonly LyingKit[], eye: Vec3): LyingKit | null {
	let best: LyingKit | null = null;
	let bestD = DROPPED_KIT_NEAR ** 2;
	for (const k of dropped) {
		const d = (k.x - eye.x) ** 2 + (k.y - eye.y) ** 2 + (k.z - eye.z) ** 2;
		if (d <= bestD) {
			best = k;
			bestD = d;
		}
	}
	return best;
}
/** The rack's crate top, where its toolkit stands (m over the sidewalk). */
const RACK_TOP = 0.7;
const KIT_ITEM = 'repairkit/repairkit' as const;

export function createDepotView(
	scene: Scene,
	depots: readonly Depot[],
	tops: readonly number[],
	look: CityLook,
	/** David's model (#756), or #446's code box (`?repairkit=old`). */
	kitLook: 'model' | 'old' = 'model',
	/** The comms masts and their blue lights (#1617): false is `?depotmast=off`. */
	masts = true
): DepotView {
	const mat: ShaderMaterial = material(scene, look, 'Depots');
	coplanar(mat, 'depotFittings');
	const fixtures = new Mesh('Depots: fittings', scene);
	fixtures.material = mat;
	fixtures.renderingGroupId = WORLD_GROUP;
	fixtures.isPickable = false;
	fixtures.alwaysSelectAsActiveMesh = true;
	// The doors, the band, the rack and the roof mark cast (#1650).
	castShadow(scene, [fixtures]);
	const kit = new Mesh('Depots: carried toolkit', scene);
	apply(kit, carriedGeometry());
	kit.material = mat;
	kit.renderingGroupId = WORLD_GROUP;
	kit.isPickable = false;
	kit.setEnabled(false);
	// A kit put down (#918), with the code box: its own copy of the carried one.
	const lying = new Mesh('Depots: dropped toolkit', scene);
	apply(lying, carriedGeometry());
	lying.material = mat;
	lying.renderingGroupId = WORLD_GROUP;
	lying.isPickable = false;
	lying.setEnabled(false);
	let key = '';
	const at = new Vector3();
	// The blue lights (#1617): one on each standing depot's mast, remade when one falls.
	const lights = masts ? depots.map((d, i) => depotMast(d, tops[i]!).light) : [];
	let blue: BeaconView | null = null;
	let lit = '';
	let boost = 0;
	// Blinked on the frame clock, as the city's red ones are (render/city/index).
	let seconds = 0;
	const clock = masts
		? scene.onBeforeRenderObservable.add(() => {
				seconds += Math.min(scene.getEngine().getDeltaTime(), 250) / 1000;
				blue?.setTime(seconds);
			})
		: null;
	const relight = () => {
		const next = up.map((u) => (u ? '1' : '0')).join('');
		if (!masts || next === lit) return;
		lit = next;
		blue?.mesh.material?.dispose();
		blue?.mesh.dispose();
		const standing = lights
			.filter((_, i) => up[i])
			.map((l, i) => ({ ...l, phase: (i * 0.37) % 1 }));
		blue = createBeacons(scene, standing, 'blue', 'Depots: mast lights');
		blue?.setTime(seconds);
		blue?.setBoost(boost);
	};
	// The kit model (#756): until it loads (or if it never does), the code boxes.
	let model: InstanceSet | null = null;
	let disposed = false;
	if (kitLook === 'model')
		void loadKit(scene, 'repairkit')
			.then((items) => {
				if (disposed || !items.has(KIT_ITEM)) return;
				// Built with one placement: a set draws only the items it was built with.
				const seed: Placement = { item: KIT_ITEM, x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 };
				model = new InstanceSet(scene, items, [seed], {
					name: 'Depots: repair kit',
					look,
					parent: null,
					reach: () => 1e6
				});
				kit.setEnabled(false);
				key = '';
			})
			.catch((e: unknown) => console.warn('Depots: repair kit model did not load', e));
	const racks = depots.map((d) => d.rack);
	let up: boolean[] = depots.map(() => true);
	let full: boolean[] = depots.map(() => true);
	const placement = (x: number, y: number, z: number, yaw: number): Placement => ({
		item: KIT_ITEM,
		x,
		y,
		z,
		yaw,
		scale: 1,
		prop: -1
	});
	const rebuild = (
		standing: (building: number) => boolean,
		stocked: (building: number) => boolean,
		carrying: boolean,
		eye: Vec3
	) => {
		up = depots.map((d) => standing(d.building));
		// A rack holds one kit (#925): none while it is carried, or lies dropped.
		const filled = depots.map((d) => stocked(d.building));
		const boxes = rackKits(racks, up, filled, eye, carrying, 'old');
		full = filled;
		const next = (model ? 'm' : '') + up.map((u, i) => (u ? (boxes[i] ? '2' : '1') : '0')).join('');
		if (next === key) return;
		key = next;
		const g = geometry();
		depots.forEach((d, i) => {
			if (up[i]) fittings(g, d, tops[i]!, !model && boxes[i]!, masts);
		});
		if (g.positions.length) apply(fixtures, g);
		fixtures.setEnabled(g.positions.length > 0);
	};
	return {
		frame(standing, carrier, eye, dropped = [], stocked = () => true, bright = false) {
			rebuild(standing, stocked, !!carrier, eye);
			relight();
			boost = bright ? 1 : 0;
			blue?.setBoost(boost);
			at.set(eye.x, eye.y, eye.z);
			blue?.setEye(at);
			const down = nearestLying(dropped, eye);
			if (model) {
				// One kit model at a time: in the hand, else on the nearest rack in reach.
				const shown: Placement[] = [];
				if (carrier) {
					// In the fist (#862), long along the way the pilot walks.
					const k = carriedKit(carrier);
					shown.push(placement(k.x, k.y, k.z, k.yaw));
				} else {
					const i = rackKits(racks, up, full, eye, false, 'model').indexOf(true);
					if (i >= 0) {
						const d = depots[i]!;
						// Long along the front, its face to the street.
						shown.push(
							placement(d.rack.x, d.rack.y + RACK_TOP, d.rack.z, Math.atan2(d.out.x, d.out.z))
						);
					}
				}
				if (down) shown.push(placement(down.x, down.y, down.z, down.yaw));
				model.replace(shown);
				model.setEye(at);
				model.updateFixed(at);
			}
			kit.setEnabled(!!carrier && !model);
			if (carrier && !model) {
				const k = carriedKit(carrier);
				kit.position.set(k.x, k.y, k.z);
				kit.rotation.y = k.yaw;
			}
			lying.setEnabled(!!down && !model);
			if (down && !model) {
				lying.position.set(down.x, down.y, down.z);
				lying.rotation.y = down.yaw;
			}
			mat.setVector3('eye', at);
		},
		stats() {
			let drawCalls = 0,
				triangles = 0;
			for (const m of [fixtures, kit, lying, ...(blue ? [blue.mesh] : [])])
				if (m.isEnabled() && m.getTotalIndices() > 0) {
					drawCalls++;
					triangles += m.getTotalIndices() / 3;
				}
			if (model) {
				const s = model.stats();
				drawCalls += s.drawCalls;
				triangles += s.triangles;
			}
			return { drawCalls, triangles };
		},
		dispose() {
			disposed = true;
			clock?.remove();
			blue?.mesh.material?.dispose();
			blue?.mesh.dispose();
			model?.dispose();
			fixtures.dispose();
			kit.dispose();
			lying.dispose();
			mat.dispose();
		}
	};
}
