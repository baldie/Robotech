// The arrival's city (#215): the city biome loaded into the running space
// scene under the black, with the torn ceiling the fighter comes in through
// and the plates it knocks loose. main.ts imports this module only when an
// arrival is on its way, so it shares the city's lazy chunk and the space boot
// never downloads it.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Arrival, CeilingBreach } from '../../core/arrival/arrival';
import { ceilingBreach } from '../../core/arrival/ceiling';
import { debrisAt, debrisClock, looseDebris } from '../../core/arrival/debris';
import { cityLayout } from '../../core/city/layout';
import { boulevardZ, leadRoute } from '../../core/guide/route';
import type { Path } from '../../core/mission/path';
import type { GrazeTuning } from '../../core/collision/graze';
import { loadCityBiome, type CityBiome } from '../city/biome';
import { WORLD_GROUP } from '../groups';
import { holeGeometry } from './hole';

export interface ArrivalCity {
	readonly city: CityBiome;
	readonly breach: CeilingBreach;
	/** The way the intruder leads the arrival on through the city (#226, core/guide/route). */
	readonly route: Path;
	/** Shows or hides the whole city, its light included: a replay goes back to space. */
	show(on: boolean): void;
	/** Poses the falling plates for the arrival now; null hides them. */
	frame(arrival: Arrival | null): void;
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

function holeMesh(scene: Scene, breach: CeilingBreach): Mesh {
	const geometry = holeGeometry(breach);
	const mesh = new Mesh('Ceiling breach', scene);
	const data = new VertexData();
	data.positions = geometry.positions;
	data.colors = geometry.colors;
	data.indices = geometry.indices;
	data.applyToMesh(mesh, false);
	// Vertex colours times a white emissive: the colours are the look, no light needed.
	mesh.material = unlit(scene, 'Ceiling breach');
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	return mesh;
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
	// The layout again, from the seed (pure and quick): where the ceiling's bays are.
	const layout = cityLayout(city.seed);
	const breach = ceilingBreach(layout);
	const hole = holeMesh(scene, breach);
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
		}
	};
}
