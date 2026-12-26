// The arrival's city (#215): the city biome loaded into the running space
// scene under the black, with the way in the fighter comes through: the
// doors high on the end wall (#594, ./wall.ts), or with `?entry=ceiling` the
// torn ceiling and the plates it knocks loose. main.ts imports this module only when an
// arrival is on its way, so it shares the city's lazy chunk and the space boot
// never downloads it.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Arrival, CeilingBreach } from '../../core/arrival/arrival';
import { pickDoorSpace, stepDoors } from '../../core/arrival/doors';
import { stepShutter, type RaidHall } from '../../core/waves/raid';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { debrisAt, debrisClock, looseDebris } from '../../core/arrival/debris';
import type { Path } from '../../core/mission/path';
import type { GrazeTuning } from '../../core/collision/graze';
import { loadCityBiome, type CityBiome } from '../city/biome';
import { relist } from '../lightOrder';
import { coplanar, type OverlayKind } from '../coplanar';
import { WORLD_GROUP } from '../groups';
import { holeGeometry, type HoleGeometry } from './hole';
import {
	doorway,
	edgesGeometry,
	LEAF_PROUD,
	leavesGeometry,
	SHUTTER_LIP,
	slideLeaves,
	wallGeometry
} from './wall';
import { spaceDiorama } from './space';
import { diorama } from '../../core/arrival/diorama';
import type { BreachCut } from '../city';
import { cityHaze } from '../city/hazePlugin';
import { noShadow } from '../shadowPolicy';
import { pickAirRush } from '../../core/waves/airRush';
import { createAirRushView, type AirRushView } from './airRushView';
import { prefersReducedMotion } from '../motes';

export interface ArrivalCity {
	readonly city: CityBiome;
	readonly breach: CeilingBreach;
	/** The hold's walls, for a raid's holes (#834, core/waves/raid). */
	readonly hall: RaidHall;
	/** The way the intruder leads the arrival on through the city (#226, core/guide/route). */
	readonly route: Path;
	/** Shows or hides the whole city, its light included: a replay goes back to space. */
	show(on: boolean): void;
	/** Poses the falling plates for the arrival now; null hides them. */
	frame(arrival: Arrival | null): void;
	/**
	 * The wall's doors (#594, core/arrival/doors), `dtMs` on toward open or
	 * shut as `want` says; `snap` puts them there at once (under the black).
	 * Returns how far open they are (0 shut, 1 open), or null with no doors
	 * (the ceiling's hole): the blast doors' sound follows it (#658).
	 */
	doors(want: boolean, dtMs: number, snap: boolean): number | null;
	/** Draws the wall's doors at an openness stepped in core (0 shut .. 1 open, #2215). */
	doorsAt(open: number): number | null;
	/**
	 * A raid's holes (#834, core/waves/raid), as the run has them: each torn
	 * open with space through it, its shutter `dtMs` on toward open or shut
	 * as `open` says. A replay's empty list takes them all away.
	 */
	holes(holes: readonly CeilingBreach[], open: readonly boolean[], dtMs: number): void;
	/** The dust and paper a raid's hole sucks out (#2583); null when off, or with reduced motion. */
	readonly airRush: AirRushView | null;
}

/**
 * One hole, by where it is (#2431): never by the object, as a view copied over
 * a pipe is new objects every snapshot and the same holes. Two never share a spot.
 */
const samePlace = (a: CeilingBreach, b: CeilingBreach) =>
	a.hole.x === b.hole.x && a.hole.y === b.hole.y && a.hole.z === b.hole.z;

/** The hold's wall cut out in `breach`'s opening (#1398): the mouth of the box behind it. */
export function breachCut(breach: CeilingBreach, framed: boolean): BreachCut {
	const d = diorama(breach, framed);
	return { centre: d.centre, across: { x: d.across.x, z: d.across.z }, u: d.u, v: d.v };
}

/** Unlit, and hazed with the city (#1134): everything the arrival draws in the hold fades as its walls do. */
function unlit(scene: Scene, name: string, colour?: Color3): StandardMaterial {
	const m = cityHaze(new StandardMaterial(name, scene));
	m.disableLighting = true;
	m.diffuseColor = Color3.Black();
	m.specularColor = Color3.Black();
	m.emissiveColor = colour ?? Color3.White();
	m.backFaceCulling = false;
	return m;
}

/** A mesh of vertex colours under a white emissive. Exported for the coplanar guard's tests (#1028). */
export function coloured(
	scene: Scene,
	name: string,
	geometry: HoleGeometry,
	/** What it lies on, flush or a hand's breadth off (#1028): the coplanar rule orders the stack. */
	kind?: OverlayKind,
	/** Its vertices move (#2776, the doors' leaves). */
	moves = false
): Mesh {
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = geometry.positions;
	data.colors = geometry.colors;
	data.indices = geometry.indices;
	data.applyToMesh(mesh, moves);
	// Vertex colours times a white emissive: the colours are the look, no light needed.
	const material = unlit(scene, name);
	if (kind) coplanar(material, kind);
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	return mesh;
}

/**
 * Two blast door leaves and their hazard edges (#2776), in the opening's own
 * frame: one mesh for both leaves, one for both edges. The leaves keep their
 * outer side at the opening's and slide their meeting edges in and out of it.
 */
function blastLeaves(
	scene: Scene,
	names: { readonly leaves: string; readonly edges: string },
	{ u, v }: { readonly u: number; readonly v: number },
	lip = 0
) {
	const parts = (
		[
			[names.leaves, leavesGeometry(u, v, lip), 'doorLeaf'],
			[names.edges, edgesGeometry(v), 'doorEdge']
		] as const
	).map(([name, geometry, kind]) => {
		const mesh = coloured(scene, name, geometry, kind, true);
		return { mesh, geometry, at: new Float32Array(geometry.positions.length) };
	});
	let posed = 1;
	return {
		meshes: parts.map((p) => p.mesh),
		/** Shows them `shut`, 0 (open, not drawn) to 1. */
		pose(shut: number) {
			const on = shut > 1e-3;
			for (const { mesh, geometry, at } of parts) {
				mesh.setEnabled(on);
				if (!on || shut === posed) continue;
				slideLeaves(geometry, shut, u, v, at);
				mesh.updateVerticesData(VertexBuffer.PositionKind, at);
			}
			if (on) posed = shut;
		}
	};
}

/** The wall's doors (#594): two leaves sliding into the frame's sides, and their hazard edges. Exported for the coplanar guard's tests (#1028). */
export function wallDoors(scene: Scene, breach: CeilingBreach) {
	const leaves = blastLeaves(
		scene,
		{ leaves: 'Wall door leaves', edges: 'Wall door edges' },
		doorway(breach)
	);
	for (const mesh of leaves.meshes)
		mesh.position.set(breach.hole.x + LEAF_PROUD, breach.hole.y, breach.hole.z);
	// Set in the hold's wall, which stands for the horizon and casts nothing (city/index.ts, #1650).
	noShadow(leaves.meshes, 'sky');
	let open = 0;
	let shown = false;
	const pose = () => leaves.pose(shown ? 1 - open : 0);
	pose();
	return {
		show(on: boolean) {
			shown = on;
			pose();
		},
		step(want: boolean, dtMs: number, snap: boolean): number {
			open = snap ? (want ? 1 : 0) : stepDoors(open, want, dtMs);
			pose();
			return open;
		},
		set(value: number): number {
			open = Math.max(0, Math.min(1, value));
			pose();
			return open;
		}
	};
}

/** A raid's hole (#834): the torn wound, space through it, and the shutter's two leaves that slam together across it (#2776). Exported for the coplanar guard's tests (#1028). */
export function raidHole(scene: Scene, breach: CeilingBreach, index: number) {
	const h = breach.heading;
	const u = breach.half.z;
	const v = breach.half.y ?? 0;
	const wound = coloured(
		scene,
		`Raid hole ${index}`,
		wallGeometry(breach, { frame: false, seed: 8340 + index * 17, open: { u, v } }),
		'breachWound'
	);
	const space = spaceDiorama(scene, `Raid hole space ${index}`, breach, false, index + 1);
	// The shutter in the hole's own frame: x into the hold, y up from its middle, z across.
	const frame = new TransformNode(`Raid shutter ${index}`, scene);
	frame.position.set(
		breach.hole.x + h.x * LEAF_PROUD,
		breach.hole.y,
		breach.hole.z + h.z * LEAF_PROUD
	);
	frame.rotation.y = Math.atan2(-h.z, h.x);
	const leaves = blastLeaves(
		scene,
		{ leaves: `Raid shutter leaf ${index}`, edges: `Raid shutter edge ${index}` },
		{ u, v },
		SHUTTER_LIP
	);
	for (const mesh of leaves.meshes) mesh.parent = frame;
	let shut = 0;
	leaves.pose(shut);
	return {
		breach,
		step(open: boolean, dtMs: number) {
			shut = stepShutter(shut, open, dtMs);
			leaves.pose(shut);
		},
		dispose() {
			for (const m of [wound, space, ...leaves.meshes]) {
				m.material?.dispose();
				m.dispose();
			}
			frame.dispose();
		}
	};
}

/**
 * Builds the city in `scene` now, hidden: main.ts calls this under the black,
 * where its half-second of main-thread work cannot be seen, then `show`s it.
 */
export function loadArrivalCity(
	scene: Scene,
	search: string,
	options: { lowPower: boolean; graze: GrazeTuning }
): ArrivalCity {
	const lightsBefore = new Set(scene.lights);
	const city = loadCityBiome(scene, search, options);
	const lights = scene.lights.filter((light) => !lightsBefore.has(light));
	// Where it comes in, and the route on (#835 slice 4): the sim's, as a server builds it.
	const { breach, hall, route } = city.sim;
	// A place with no hold has no way in to arrive by (#2889): only the SDF-1's city comes here.
	if (!breach || !hall || !route) throw new Error('No way in to arrive by');
	const wall = breach.kind === 'wall';
	// Space through the doors (#834), not a black void; `?doorspace=off` keeps the black.
	const spaced = wall && pickDoorSpace(search);
	const hole = wall
		? coloured(
				scene,
				'Wall breach',
				wallGeometry(breach, spaced ? { open: doorway(breach) } : {}),
				'breachWound'
			)
		: coloured(scene, 'Ceiling breach', holeGeometry(breach), 'breachWound');
	// The wound in the hold's wall or roof: the hold casts nothing (city/index.ts, #1650).
	noShadow([hole], 'sky');
	const doors = wall ? wallDoors(scene, breach) : null;
	// Behind the doorway, the box space is drawn on (#1398), the wall cut out in its mouth.
	const doorSpace = spaced ? spaceDiorama(scene, 'Wall door space', breach, true) : null;
	const doorCut = spaced ? [breachCut(breach, true)] : [];
	const cut = (holes: readonly CeilingBreach[]) =>
		city.view.breaches?.([...doorCut, ...holes.map((h) => breachCut(h, false))]);
	cut([]);
	let raidHoles: ReturnType<typeof raidHole>[] = [];
	const pieces = looseDebris(breach);
	const plateMaterial = unlit(scene, 'Ceiling debris', new Color3(0.22, 0.24, 0.24));
	const plates = pieces.map((piece, i) => {
		const plate = CreateBox(
			`Ceiling debris ${i}`,
			{ width: piece.size, height: piece.size * 0.12, depth: piece.size * 0.6 },
			scene
		);
		plate.material = plateMaterial;
		plate.renderingGroupId = WORLD_GROUP;
		plate.isPickable = false;
		plate.setEnabled(false);
		return plate;
	});
	const own: Mesh[] = [...city.view.meshes, hole, ...(doorSpace ? [doorSpace] : [])];
	const airRush =
		pickAirRush(search) && !prefersReducedMotion()
			? createAirRushView(scene, options.lowPower)
			: null;
	const show = (on: boolean) => {
		for (const mesh of own) mesh.setEnabled(on);
		// The doors show as far as they are shut.
		doors?.show(on);
		for (const light of lights) {
			light.setEnabled(on);
			// The craft may have drawn since the city was built dark (#3027).
			if (on) relist(light);
		}
		if (!on) for (const plate of plates) plate.setEnabled(false);
		if (!on) {
			// The depots, shops, billboards and hangar doors built on first use (#3194): not in `own`, so dropped here, built again on the next arrival.
			city.depots.release();
			city.cassette.release();
			city.spacy?.release();
			for (const r of raidHoles) r.dispose();
			raidHoles = [];
			cut([]);
		}
	};
	show(false);
	return {
		city,
		breach,
		hall,
		route,
		airRush,
		show,
		frame(arrival) {
			const t = arrival && debrisClock(arrival);
			pieces.forEach((piece, i) => {
				const plate = plates[i]!;
				const at = t === null || t === undefined ? null : debrisAt(piece, t);
				plate.setEnabled(at !== null && at.position.y > 0);
				if (!at) return;
				plate.position.set(at.position.x, at.position.y, at.position.z);
				plate.rotation.set(at.spin.x, at.spin.y, at.spin.z);
			});
		},
		doors(want, dtMs, snap) {
			return doors ? doors.step(want, dtMs, snap) : null;
		},
		doorsAt(open) {
			return doors ? doors.set(open) : null;
		},
		holes(list, open, dtMs) {
			// A hole the run no longer has (a replay) goes; a new one is torn.
			const keep = raidHoles.filter((r, i) => !!list[i] && samePlace(list[i], r.breach));
			for (const r of raidHoles) if (!keep.includes(r)) r.dispose();
			const changed = keep.length !== raidHoles.length || keep.length !== list.length;
			raidHoles = keep;
			for (let i = raidHoles.length; i < list.length; i++)
				raidHoles.push(raidHole(scene, list[i]!, i));
			if (changed) cut(list);
			raidHoles.forEach((r, i) => r.step(open[i] ?? false, dtMs));
		}
	};
}
