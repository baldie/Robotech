// The evacuation's signs on screen (#336): smoke rising from a few small
// fires, and the things left behind, drawn in the prop shader's bands, ink and
// haze (propShader.ts).
//
// The smoke and the fires are the boom's cel puffs (#402, #1303, core/smoke/column on
// render/smokeView): born at each fire, they climb the column's path, swell,
// churn, spread under the ceiling and fade, and the flames burn. One draw
// call for all of it. The things left behind stand still.
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Evacuation } from '../../core/city/evacuation';
import { WORLD_GROUP } from '../groups';
import { seeded } from '../../core/breach/random';
import { claimFx } from '../../core/city/fxBudget';
import { evacuationSmoke } from '../../core/smoke/column';
import { OVERDRAW_BUDGET, stepSmoke } from '../../core/smoke/system';
import { CITY_SMOKE_LOOK, createSmokeView } from '../smokeView';
import { propGeometry, type Soup } from './evacuationGeometry';
import { inkGeometry } from './ink';
import { propMaterial } from './kitView';
import type { CityLook } from './looks';
import { coplanar } from '../coplanar';
import { castShadow } from '../shadowPolicy';

export interface EvacuationView {
	readonly meshes: readonly Mesh[];
	/** Triangles drawn when all of it is in view. */
	readonly triangles: number;
	dispose(): void;
}

/** Past this a prop's shader would dissolve it: the evacuation is never faded out. */
const NEVER = 1e7;
function toMesh(scene: Scene, name: string, soup: Soup, crease: number): Mesh | null {
	if (!soup.indices.length) return null;
	const g = inkGeometry(
		{ positions: soup.positions, indices: soup.indices, colors: soup.colors },
		crease
	);
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = g.positions;
	data.normals = g.normals;
	data.uvs = g.uvs;
	data.colors = g.colors;
	data.indices = g.indices;
	data.applyToMesh(mesh, false);
	mesh.setVerticesData('bary', g.bary, false, 3);
	mesh.geometry?.clearCachedData();
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	return mesh;
}

export function createEvacuationView(
	scene: Scene,
	evac: Evacuation,
	{ look, lowPower, smokeTime = 0 }: { look: CityLook; lowPower: boolean; smokeTime?: number }
): EvacuationView {
	const white = RawTexture.CreateRGBATexture(
		new Uint8Array([255, 255, 255, 255]),
		1,
		1,
		scene,
		false
	);
	const materials: ShaderMaterial[] = [];
	const material = (name: string, shaded: boolean) => {
		const m = propMaterial(scene, name, white, look, NEVER, 0, false, shaded);
		materials.push(m);
		return m;
	};
	const ground = material('Evacuation things', true);
	coplanar(ground, 'evacuation');

	const meshes: Mesh[] = [];
	const props = toMesh(scene, 'Evacuation things', propGeometry(evac), 40);
	if (props) {
		props.material = ground;
		props.freezeWorldMatrix();
		// The cases, bags and carts left on the street cast (#1650).
		castShadow(scene, [props]);
		meshes.push(props);
	}

	// The smoke and the fires: one pool, one draw call, the same puffs every visit.
	const smoke = evacuationSmoke(evac.smokes, { lowPower, rnd: seeded(402) });
	// Its share of the city's effects slice (#519).
	claimFx('evacuationSmoke', lowPower, 2 * smoke.system.capacity);
	const view = createSmokeView(scene, 'Evacuation smoke', smoke.system.capacity, {
		...CITY_SMOKE_LOOK,
		key: look.key,
		haze: look.haze,
		hazeRange: look.hazeRange
	});
	meshes.push(view.mesh);
	const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;

	// Two triangles a puff, every puff drawn.
	const triangles = (props ? props.getTotalIndices() / 3 : 0) + 2 * smoke.system.capacity;
	const eye = new Vector3();
	// The smoke's clock; a capture may start it on (`?smoketime=`).
	let seconds = Math.max(0, smokeTime);
	if (seconds > 0) stepSmoke(smoke.system, seconds, seconds);
	const observer = scene.onBeforeRenderObservable.add(() => {
		const dt = Math.min(scene.getEngine().getDeltaTime(), 250) / 1000;
		seconds += dt;
		const camera = scene.activeCamera;
		if (camera) {
			eye.copyFrom(camera.globalPosition);
			for (const m of materials) m.setVector3('eye', eye);
		}
		stepSmoke(smoke.system, seconds, dt);
		view.frame(smoke.system, seconds, budget);
	});

	return {
		meshes,
		triangles,
		dispose() {
			scene.onBeforeRenderObservable.remove(observer);
			props?.dispose(false, false);
			view.dispose();
			for (const m of materials) m.dispose();
			white.dispose();
		}
	};
}
