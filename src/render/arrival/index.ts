// The arrival's city (#215): the city biome loaded into the running space
// scene under the black, with the way in the fighter comes through: the
// doors high on the end wall (#594, ./wall.ts), or with `?entry=ceiling` the
// torn ceiling and the plates it knocks loose. main.ts imports this module only when an
// arrival is on its way, so it shares the city's lazy chunk and the space boot
// never downloads it.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Arrival, CeilingBreach } from '../../core/arrival/arrival';
import { stepDoors } from '../../core/arrival/doors';
import { cityEntry, pickEntry } from '../../core/arrival/wall';
import { debrisAt, debrisClock, looseDebris } from '../../core/arrival/debris';
import { boulevardZ, leadRoute } from '../../core/guide/route';
import type { Path } from '../../core/mission/path';
import type { GrazeTuning } from '../../core/collision/graze';
import { loadCityBiome, type CityBiome } from '../city/biome';
import { WORLD_GROUP } from '../groups';
import { holeGeometry, type HoleGeometry } from './hole';
import { doorway, edgeGeometry, LEAF_PROUD, leafGeometry, wallGeometry } from './wall';

export interface ArrivalCity {
	readonly city: CityBiome;
	readonly breach: CeilingBreach;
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
}

function unlit(scene: Scene, name: string, colour?: Color3): StandardMaterial {
	const m = new StandardMaterial(name, scene);
	m.disableLighting = true;
	m.diffuseColor = Color3.Black();
	m.specularColor = Color3.Black();
	m.emissiveColor = colour ?? Color3.White();
	m.backFaceCulling = false;
	return m;
}

function coloured(scene: Scene, name: string, geometry: HoleGeometry): Mesh {
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = geometry.positions;
	data.colors = geometry.colors;
	data.indices = geometry.indices;
	data.applyToMesh(mesh, false);
	// Vertex colours times a white emissive: the colours are the look, no light needed.
	mesh.material = unlit(scene, name);
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	return mesh;
}

/** The wall's doors (#594): two leaves sliding into the frame's sides, and their hazard edges. */
function wallDoors(scene: Scene, breach: CeilingBreach) {
	const { u, v } = doorway(breach);
	const leaf = leafGeometry(v);
	const edge = edgeGeometry(v);
	const x = breach.hole.x + LEAF_PROUD;
	// Left (-z) and right (+z): the right is the left mirrored across the doorway.
	const sides = [-1, 1].map((side) => {
		const l = coloured(scene, `Wall door ${side}`, leaf);
		const e = coloured(scene, `Wall door edge ${side}`, edge);
		l.position.set(x, breach.hole.y, breach.hole.z + side * u);
		e.position.set(x, breach.hole.y, 0);
		e.scaling.z = -side;
		return { side, leaf: l, edge: e };
	});
	let open = 0;
	let shown = false;
	const pose = () => {
		const shut = 1 - open;
		for (const { side, leaf: l, edge: e } of sides) {
			const on = shown && shut > 1e-3;
			l.setEnabled(on);
			e.setEnabled(on);
			l.scaling.z = -side * shut * u;
			e.position.z = breach.hole.z + side * u - side * shut * u;
		}
	};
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
	// Where the ceiling's bays are, over the city as built.
	const layout = city.layout;
	const breach = cityEntry(layout, pickEntry(search));
	const wall = breach.kind === 'wall';
	const hole = wall
		? coloured(scene, 'Wall breach', wallGeometry(breach))
		: coloured(scene, 'Ceiling breach', holeGeometry(breach));
	const doors = wall ? wallDoors(scene, breach) : null;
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
	const own: Mesh[] = [...city.view.meshes, hole];
	const show = (on: boolean) => {
		for (const mesh of own) mesh.setEnabled(on);
		// The doors show as far as they are shut.
		doors?.show(on);
		for (const light of lights) light.setEnabled(on);
		if (!on) for (const plate of plates) plate.setEnabled(false);
	};
	show(false);
	return {
		city,
		breach,
		route: leadRoute(breach, boulevardZ(layout, breach)),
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
		}
	};
}
