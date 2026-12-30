// The Earth town's roadside garages (#2902, #3435): worn, sun-faded cel-shaded
// single-bay roadside workshops paired with Lunk's trucks. Each has a weathered
// concrete plinth, faded sandstone walls, dark steel trim and bay frame, a
// corrugated metal roof with overhanging eaves, a ribbed roll-up steel door
// that rolls into the lintel when opened, a caged amber beacon lamp over the
// bay, creeping ivy on its lower corners, and an open corrugated side awning
// sheltering a workshop timber bench that holds a repair kit (David's
// `repairkit` model, or a red steel code box until it loads / `?repairkit=old`).
//
// Also draws the carried repair kit in the Earth pilot's right fist and any
// dropped repair kit lying on the street, sharing one InstanceSet draw call.
//
// Render only reads: which garages are open, which racks are stocked, and what
// the pilot holds or dropped come from the run.
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Placement } from '../../core/city/dressing';
import { carriedKit } from '../../core/depot/carry';
import { KIT_MODEL } from '../../core/depot/kitModel';
import {
	doorUp,
	GARAGE,
	garageBoxes,
	garageFront,
	garageRack,
	rectFrom,
	spotFrom,
	type Garage,
	type Garages
} from '../../core/earth/garage';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { carriedGeometry, nearestLying, type Carrier, type LyingKit } from './depotView';
import { rgb, type RGB } from './geometry';
import { cityHaze } from './hazePlugin';
import { InstanceSet, loadKit } from './kitView';
import type { CityLook } from './looks';
import { geometry, material, type Geometry } from './supplyView';

/** taste:materials, guesses not yet seen by David (#3435). */
export const GARAGE_LOOK = {
	walls: rgb('#d2c5ad'),
	plinth: rgb('#9a907d'),
	lintel: rgb('#857c6d'),
	trim: rgb('#4d4943'),
	fascia: rgb('#59544c'),
	roof: rgb('#6e857b'),
	roofRib: rgb('#5b7067'),
	slab: rgb('#aca598'),
	doorA: rgb('#9aa09a'),
	doorB: rgb('#8c938d'),
	doorSeal: rgb('#3a3c3a'),
	awning: rgb('#6b8278'),
	bracket: rgb('#524840'),
	benchTop: rgb('#ab855e'),
	benchShelf: rgb('#786552'),
	backboard: rgb('#5c5750'),
	glass: rgb('#2f3940'),
	ivyA: rgb('#628f48'),
	ivyB: rgb('#4c7438'),
	/** A door's slats (m). */
	slat: 0.4,
	/** The lamp over the door: half its size (m), and how far up. */
	lamp: { half: [0.32, 0.08, 0.08], up: GARAGE.door + 0.2 }
} as const;

const KIT_ITEM = 'repairkit/repairkit' as const;

export interface GarageView {
	readonly meshes: readonly Mesh[];
	/** Settles once the repair kit model has loaded (or fallen back to the code box). */
	readonly ready: Promise<void>;
	frame(
		garages: Garages | undefined,
		clock: number,
		eye: Vec3,
		carrier?: Carrier | null,
		dropped?: readonly LyingKit[],
		stocked?: (garage: number) => boolean
	): void;
	dispose(): void;
}

/** Add an axis-aligned box in garage `g`'s local (right, up, out) frame to `geom`. */
function localBox(
	geom: ReturnType<typeof geometry>,
	g: Garage,
	right: readonly [number, number],
	up: readonly [number, number],
	out: readonly [number, number],
	color: RGB
) {
	const r = rectFrom(g, right, out);
	geom.box(
		[(r.x0 + r.x1) / 2, (up[0] + up[1]) / 2, (r.z0 + r.z1) / 2],
		[(r.x1 - r.x0) / 2, (up[1] - up[0]) / 2, (r.z1 - r.z0) / 2],
		color
	);
}

/** Build one weathered roadside garage shell, side awning, workshop bench and ivy into `shells`. */
function buildGarageShell(shells: ReturnType<typeof geometry>, g: Garage, index: number) {
	const L = GARAGE_LOOK;
	const { wide, deep, tall, wall, door, rack, awning } = GARAGE;
	const w = wide / 2;
	const d = deep / 2;
	const half = w - wall;
	const plinth = 0.65;
	const wallTop = tall - wall;

	// Concrete bay floor pad inside the walls, and the side apron under the workbench (kept
	// within garagePlan): neither shares a wall's outer plane, or the two would flicker.
	// The floor's underside is sunk clear of the shut door's.
	localBox(shells, g, [-half, half], [-0.02, 0.045], [-d + wall, d], L.slab);
	localBox(shells, g, [w, w + awning.out], [0.005, 0.045], [-d + 0.14, d], L.slab);

	// Back, left, and right walls: darker weathered plinth below, faded sandstone stucco above.
	localBox(shells, g, [-w, w], [0, plinth], [-d, -d + wall], L.plinth);
	localBox(shells, g, [-w, w], [plinth, wallTop], [-d, -d + wall], L.walls);

	localBox(shells, g, [-w, -w + wall], [0, plinth], [-d + wall, d], L.plinth);
	localBox(shells, g, [-w, -w + wall], [plinth, wallTop], [-d + wall, d], L.walls);

	localBox(shells, g, [w - wall, w], [0, plinth], [-d + wall, d], L.plinth);
	localBox(shells, g, [w - wall, w], [plinth, wallTop], [-d + wall, d], L.walls);

	// Front header lintel over the roll-up door.
	localBox(shells, g, [-half, half], [door, wallTop], [d - wall, d], L.lintel);

	// Dark steel bay jambs & drip header framing the door opening.
	// The jambs break at the header, which stands barely prouder than they do.
	for (const up of [
		[0, door],
		[door + 0.1, wallTop]
	] as const) {
		localBox(shells, g, [-w, -half], up, [d, d + 0.05], L.trim);
		localBox(shells, g, [half, w], up, [d, d + 0.05], L.trim);
	}
	localBox(shells, g, [-w, w], [door, door + 0.1], [d, d + 0.06], L.trim);

	// Rear corner trim columns for silhouette definition.
	localBox(shells, g, [-w - 0.04, -w], [0, wallTop], [-d - 0.04, -d + 0.14], L.trim);
	localBox(shells, g, [w, w + 0.04], [0, wallTop], [-d - 0.04, -d + 0.14], L.trim);

	// Roof fascia & pitched gable corrugated metal roof (#3435: matches the town's suburban homes).
	localBox(shells, g, [-w - 0.1, w + 0.1], [wallTop, tall], [-d - 0.1, d + 0.12], L.fascia);
	const pt = (r: number, y: number, o: number): readonly [number, number, number] => {
		const s = spotFrom(g, r, o);
		return [s.x, y, s.z];
	};
	const eave = tall;
	const peak = tall + 1.15;
	const ew = w + 0.24;
	const ed = d + 0.24;
	const rt = 0.1;
	const drop = 0.09;
	// Front and back triangular gable walls.
	shells.tri(pt(-w, eave, d), pt(w, eave, d), pt(0, peak, d), L.walls);
	shells.tri(pt(w, eave, -d), pt(-w, eave, -d), pt(0, peak, -d), L.walls);
	// Left roof slope (top, underside, eave cap, front/back bargeboards).
	const lTop = [
		pt(-ew, eave - drop + rt, -ed),
		pt(-ew, eave - drop + rt, ed),
		pt(0, peak + rt, ed),
		pt(0, peak + rt, -ed)
	] as const;
	const lBot = [
		pt(-ew, eave - drop, -ed),
		pt(-ew, eave - drop, ed),
		pt(0, peak, ed),
		pt(0, peak, -ed)
	] as const;
	shells.quad(lTop[0], lTop[1], lTop[2], lTop[3], L.roof);
	shells.quad(lBot[3], lBot[2], lBot[1], lBot[0], L.fascia);
	shells.quad(lBot[0], lBot[1], lTop[1], lTop[0], L.fascia);
	shells.quad(lBot[1], lBot[2], lTop[2], lTop[1], L.fascia);
	shells.quad(lBot[3], lBot[0], lTop[0], lTop[3], L.fascia);
	// Right roof slope (top, underside, eave cap, front/back bargeboards).
	const rTop = [
		pt(0, peak + rt, -ed),
		pt(0, peak + rt, ed),
		pt(ew, eave - drop + rt, ed),
		pt(ew, eave - drop + rt, -ed)
	] as const;
	const rBot = [
		pt(0, peak, -ed),
		pt(0, peak, ed),
		pt(ew, eave - drop, ed),
		pt(ew, eave - drop, -ed)
	] as const;
	shells.quad(rTop[0], rTop[1], rTop[2], rTop[3], L.roof);
	shells.quad(rBot[3], rBot[2], rBot[1], rBot[0], L.fascia);
	shells.quad(rBot[2], rBot[3], rTop[3], rTop[2], L.fascia);
	shells.quad(rBot[1], rBot[2], rTop[2], rTop[1], L.fascia);
	shells.quad(rBot[3], rBot[0], rTop[0], rTop[3], L.fascia);
	// Ridge cap beam along the peak.
	localBox(shells, g, [-0.1, 0.1], [peak + rt - 0.02, peak + rt + 0.08], [-ed, ed], L.roofRib);

	// Boarded-up workshop window on the -right (left) side wall so it reads as an abandoned garage.
	// Four frame pieces round the glass, each layer more than FIGHT_GAP (render/coplanar) off the next.
	const frame = [-w - 0.05, -w] as const;
	localBox(shells, g, frame, [1.55, 1.62], [-0.95, 0.95], L.trim);
	localBox(shells, g, frame, [2.38, 2.45], [-0.95, 0.95], L.trim);
	localBox(shells, g, frame, [1.62, 2.38], [-0.95, -0.87], L.trim);
	localBox(shells, g, frame, [1.62, 2.38], [0.87, 0.95], L.trim);
	localBox(shells, g, [-w - 0.025, -w], [1.62, 2.38], [-0.87, 0.87], L.glass);
	localBox(shells, g, [-w - 0.09, -w - 0.05], [1.74, 1.9], [-1.02, 1.02], L.benchTop);
	localBox(shells, g, [-w - 0.09, -w - 0.05], [2.08, 2.24], [-1.02, 1.02], L.benchShelf);

	// Caged steel hood above the amber beacon lamp over the door.
	localBox(shells, g, [-0.38, 0.38], [L.lamp.up + 0.08, L.lamp.up + 0.15], [d, d + 0.2], L.trim);
	localBox(shells, g, [-0.38, -0.32], [L.lamp.up - 0.08, L.lamp.up + 0.08], [d, d + 0.16], L.trim);
	localBox(shells, g, [0.32, 0.38], [L.lamp.up - 0.08, L.lamp.up + 0.08], [d, d + 0.16], L.trim);

	// Open corrugated side awning on the +right wall facing Lunk's truck (no front posts: open sightlines).
	localBox(
		shells,
		g,
		[w, w + awning.out],
		[awning.high - 0.07, awning.high],
		[awning.from, awning.to],
		L.awning
	);
	localBox(
		shells,
		g,
		[w + awning.out - 0.06, w + awning.out + 0.02],
		[awning.low, awning.high - 0.07],
		[awning.from, awning.to],
		L.fascia
	);
	// Two dark steel wall-braced awning support arms.
	for (const az of [awning.from + 0.14, awning.to - 0.14]) {
		localBox(
			shells,
			g,
			[w, w + awning.out - 0.04],
			[awning.low + 0.02, awning.high - 0.07],
			[az - 0.04, az + 0.04],
			L.bracket
		);
		localBox(
			shells,
			g,
			[w, w + 0.45],
			[awning.low - 0.22, awning.low + 0.02],
			[az - 0.035, az + 0.035],
			L.bracket
		);
	}
	// Corrugated ribs on top of the awning.
	for (let i = 0; i < 4; i++) {
		const az = awning.from + 0.28 + i * ((awning.to - awning.from - 0.56) / 3);
		localBox(
			shells,
			g,
			[w + 0.02, w + awning.out],
			[awning.high, awning.high + 0.045],
			[az - 0.03, az + 0.03],
			L.roofRib
		);
	}

	// Sturdy workshop repair bench under the awning (matches garageBoxes(g).bench).
	const [b0, b1] = [rack.out - rack.wide / 2, rack.out + rack.wide / 2];
	const leg = 0.07;
	for (const [rx0, rx1] of [
		[w + 0.02, w + 0.02 + leg],
		[w + rack.deep - leg, w + rack.deep]
	] as const) {
		for (const [oz0, oz1] of [
			[b0 + 0.02, b0 + 0.02 + leg],
			[b1 - 0.02 - leg, b1 - 0.02]
		] as const) {
			localBox(shells, g, [rx0, rx1], [0.045, rack.tall - 0.08], [oz0, oz1], L.trim);
		}
	}
	// Lower shelf and thick sun-bleached timber benchtop.
	localBox(
		shells,
		g,
		[w + 0.04, w + rack.deep - 0.02],
		[0.22, 0.27],
		[b0 + 0.04, b1 - 0.04],
		L.benchShelf
	);
	localBox(shells, g, [w, w + rack.deep], [rack.tall - 0.08, rack.tall], [b0, b1], L.benchTop);
	// Weathered workshop pegboard strip on the garage wall above the bench.
	localBox(
		shells,
		g,
		[w, w + 0.04],
		[rack.tall + 0.06, rack.tall + 0.64],
		[b0 + 0.05, b1 - 0.05],
		L.backboard
	);

	// Low-profile creeping ivy tendrils along the rear corners and plinth (varied subtly per stop).
	const shift = (index % 3) * 0.18;
	localBox(shells, g, [-w - 0.025, -w], [0, 0.95 + shift], [-d + 0.15, -d + 0.55], L.ivyA);
	localBox(shells, g, [-w - 0.025, -w], [0, 0.55], [-d + 0.55, -d + 1.05], L.ivyB);
	localBox(
		shells,
		g,
		[-w - 0.025, -w],
		[0.95 + shift, 1.45 + shift],
		[-d + 0.18, -d + 0.4],
		L.ivyB
	);
	localBox(shells, g, [-w + 0.15, -w + 0.75], [0, 0.75 + shift * 0.5], [-d - 0.025, -d], L.ivyB);
	localBox(shells, g, [w - 0.85, w - 0.2], [0, 0.65 + shift * 0.5], [-d - 0.025, -d], L.ivyA);
}

export function createGarageView(
	scene: Scene,
	at: readonly Garage[],
	look: CityLook,
	/** David's toolbox model (#756), or the red code box (`?repairkit=old`). */
	kitLook: 'model' | 'old' = 'model'
): GarageView | null {
	if (!at.length) return null;
	const mat = material(scene, look, 'Garages', undefined, true);
	const amber = cityHaze(new StandardMaterial('Garage lamp', scene));
	amber.disableLighting = true;
	amber.emissiveColor = new Color3(1, 0.66, 0.2);
	const mesh = (name: string, g: Geometry) => {
		const m = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.colors = g.colors;
		data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(m, false);
		m.setVerticesData('bary', g.bary, false, 3);
		m.material = mat;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		return m;
	};
	const made = at.map((g) => ({ g, ...garageBoxes(g) }));
	const shells = geometry();
	made.forEach(({ g }, k) => buildGarageShell(shells, g, k));
	const walls = mesh('Garages', shells);
	walls.freezeWorldMatrix();
	const doors = made.map(({ g, door: { center: c, half: h } }, k) => {
		// Hung from its top edge, so that rolling it up is a scale.
		const geom = geometry();
		const slats = Math.round((h.y * 2) / GARAGE_LOOK.slat);
		const each = h.y / slats;
		for (let i = 0; i < slats; i++) {
			const color =
				i === slats - 1
					? GARAGE_LOOK.doorSeal
					: i % 2 === 0
						? GARAGE_LOOK.doorA
						: GARAGE_LOOK.doorB;
			geom.box([0, -each * (2 * i + 1), 0], [h.x, each, h.z], color);
		}
		// Subtle recessed lift handle on the second slat from the bottom.
		const [s, cs] = [Math.round(Math.sin(g.yaw)), Math.round(Math.cos(g.yaw))];
		const hy = -each * (2 * (slats - 2) + 1);
		const thick = Math.abs(s) * h.x + Math.abs(cs) * h.z;
		geom.box(
			[s * (thick + 0.015), hy, cs * (thick + 0.015)],
			[Math.abs(cs) * 0.22 + Math.abs(s) * 0.015, 0.035, Math.abs(s) * 0.22 + Math.abs(cs) * 0.015],
			GARAGE_LOOK.trim
		);
		const m = mesh(`Garage door ${k}`, geom);
		m.position.set(c.x, c.y + h.y, c.z);
		return m;
	});
	const lamps = made.map(({ g }, k) => {
		const [x, y, z] = GARAGE_LOOK.lamp.half;
		const body = geometry();
		body.box([0, 0, 0], [x, y, z], [1, 1, 1]);
		const m = mesh(`Garage lamp ${k}`, body);
		const front = garageFront(g, z);
		m.position.set(front.x, GARAGE_LOOK.lamp.up, front.z);
		m.rotation.y = g.yaw;
		m.material = amber;
		m.setEnabled(false);
		return m;
	});

	// Fallback red steel code toolboxes on each rack, in the pilot's hand, and dropped in the street.
	const kitGeom = carriedGeometry();
	const rackSpots = at.map((g) => ({ at: garageRack(g), yaw: g.yaw + Math.PI / 2 }));
	const rackBoxes = rackSpots.map(({ at: r, yaw }, k) => {
		const m = mesh(`Garage kit ${k}`, kitGeom);
		m.position.set(r.x, GARAGE.rack.tall, r.z);
		m.rotation.y = yaw;
		return m;
	});
	const carried = mesh('Garages: carried toolkit', kitGeom);
	carried.setEnabled(false);
	const lying = mesh('Garages: dropped toolkit', kitGeom);
	lying.setEnabled(false);

	castShadow(scene, [walls, ...doors, ...rackBoxes, carried, lying]);
	noShadow(lamps, 'vfx');

	// David's baked repair kit model (#756): drawn in one InstanceSet for racks, fist, and dropped kit.
	let model: InstanceSet | null = null;
	let disposed = false;
	const ready =
		kitLook === 'model'
			? loadKit(scene, 'repairkit')
					.then((items) => {
						if (disposed || !items.has(KIT_ITEM)) return;
						const seed: Placement = {
							item: KIT_ITEM,
							x: 0,
							y: 0,
							z: 0,
							yaw: 0,
							scale: 1,
							prop: -1
						};
						model = new InstanceSet(scene, items, [seed], {
							name: 'Garages: repair kit',
							look,
							parent: null,
							reach: () => 1e6
						});
						for (const b of rackBoxes) b.setEnabled(false);
						carried.setEnabled(false);
						lying.setEnabled(false);
					})
					.catch((e: unknown) => console.warn('Garages: repair kit model did not load', e))
			: Promise.resolve();

	const placement = (x: number, y: number, z: number, yaw: number): Placement => ({
		item: KIT_ITEM,
		x,
		y,
		z,
		yaw,
		scale: 1,
		prop: -1
	});
	const eyeAt = new Vector3();
	const reach2 = KIT_MODEL.reach ** 2;
	return {
		meshes: [walls, ...doors, ...lamps, ...rackBoxes, carried, lying],
		ready,
		frame(garages, clock, eye, carrier = null, dropped = [], stocked = () => true) {
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
			doors.forEach((door, k) => {
				const o = garages?.open.find((d) => d.garage === k);
				const up = o ? doorUp(o, clock) : 0;
				// Rolled up, a last hand's breadth shows under its head.
				door.scaling.y = 1 - 0.96 * up;
				lamps[k]!.setEnabled(!!o && clock >= o.atMs);
			});
			const down = nearestLying(dropped, eye);
			if (model) {
				const shown: Placement[] = [];
				rackSpots.forEach(({ at: r, yaw }, k) => {
					if (!stocked(k)) return;
					const d2 = (r.x - eye.x) ** 2 + (r.z - eye.z) ** 2;
					if (d2 <= reach2) shown.push(placement(r.x, GARAGE.rack.tall, r.z, yaw));
				});
				if (carrier) {
					const k = carriedKit(carrier);
					shown.push(placement(k.x, k.y, k.z, k.yaw));
				}
				if (down) shown.push(placement(down.x, down.y, down.z, down.yaw));
				model.replace(shown);
				model.setEye(eyeAt);
				model.updateFixed(eyeAt);
				for (const b of rackBoxes) b.setEnabled(false);
				carried.setEnabled(false);
				lying.setEnabled(false);
				return;
			}
			rackBoxes.forEach((b, k) => b.setEnabled(stocked(k)));
			carried.setEnabled(!!carrier);
			if (carrier) {
				const k = carriedKit(carrier);
				carried.position.set(k.x, k.y, k.z);
				carried.rotation.y = k.yaw;
			}
			lying.setEnabled(!!down);
			if (down) {
				lying.position.set(down.x, down.y, down.z);
				lying.rotation.y = down.yaw;
			}
		},
		dispose() {
			disposed = true;
			model?.dispose();
			for (const m of [walls, ...doors, ...lamps, ...rackBoxes, carried, lying]) m.dispose();
			mat.dispose();
			amber.dispose();
		}
	};
}
