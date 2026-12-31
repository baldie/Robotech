// The driven car's shadow caster (#2766): the car the pilot sits in, as plain
// meshes at its own world matrix, for the fine map the city's shadow rig draws
// round it (carSquare.ts). Apart from the driven cars' InstanceSet, whose
// casters go into the cascades: a phone's one cascade has 45 cm texels, and a
// car's outline came out as blocks.
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Placement } from '../../core/city/dressing';
import { setCarCaster, shadowOnly } from '../casters';
import type { KitItems } from './kitView';
import { rigOf } from './shadowRig';

export interface DrivenCaster {
	/**
	 * This frame: the driven car's placement, or null when not driving, and
	 * what writes its matrix. True while it casts here, so nothing else must.
	 */
	frame(
		kit: KitItems,
		car: Placement | null,
		pose: (p: Placement, out: Float32Array, at: number) => boolean
	): boolean;
	dispose(): void;
}

export function createDrivenCaster(scene: Scene): DrivenCaster {
	let item: string | null = null;
	let meshes: Mesh[] = [];
	/** The car's middle in its own frame, and the corner of its box from there. */
	const middle = new Vector3();
	const corner = new Vector3();
	const raw = new Float32Array(16);
	const world = Matrix.Identity();
	const at = new Vector3();
	const reach = new Vector3();

	const drop = () => {
		for (const m of meshes) {
			shadowOnly(scene).delete(m);
			m.dispose(false, false);
		}
		meshes = [];
		item = null;
		setCarCaster(scene, null);
	};

	const build = (kit: KitItems, p: Placement) => {
		drop();
		item = p.item;
		const lo = new Vector3(Infinity, Infinity, Infinity);
		const hi = new Vector3(-Infinity, -Infinity, -Infinity);
		meshes = (kit.get(p.item)?.parts ?? []).map(({ mesh }, k) => {
			const m = new Mesh(`Driven car ${p.item} shadow ${k}`, scene);
			// Its own buffers: the kit's carry the street's thin instances. Its shape alone: with
			// the paint's vertex colours the hulls' shader was built again as the pilot got in (#4186).
			m.setVerticesData('position', mesh.getVerticesData('position')!, false, 3);
			m.setIndices(mesh.getIndices()!);
			m.isPickable = false;
			m.alwaysSelectAsActiveMesh = true;
			// No camera draws it: the rig's pass alone.
			m.layerMask = 0x10000000;
			shadowOnly(scene).add(m);
			const box = m.getBoundingInfo().boundingBox;
			lo.minimizeInPlace(box.minimum);
			hi.maximizeInPlace(box.maximum);
			return m;
		});
		lo.addToRef(hi, middle).scaleInPlace(0.5);
		hi.subtractToRef(middle, corner);
	};

	return {
		frame(kit, car, pose) {
			if (!car || rigOf(scene)?.mode !== 'full' || !pose(car, raw, 0)) {
				if (item) drop();
				return false;
			}
			if (car.item !== item) build(kit, car);
			if (!meshes.length) return false;
			Matrix.FromArrayToRef(raw, 0, world);
			for (const m of meshes) m.freezeWorldMatrix(world);
			Vector3.TransformCoordinatesToRef(middle, world, at);
			// The box's corner at the car's scale and stretch: a turn never changes it.
			const along = (o: number) => Math.hypot(raw[o]!, raw[o + 1]!, raw[o + 2]!);
			reach.set(corner.x * along(0), corner.y * along(4), corner.z * along(8));
			setCarCaster(scene, { meshes, x: at.x, y: at.y, z: at.z, radius: reach.length() });
			return true;
		},
		dispose: drop
	};
}
