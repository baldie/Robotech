// The intruder chase dressed with EH98 bundle pieces, drawn: the hull torn open
// round the breach (core/spaceDress, #1023), the wreckage that bursts out of it
// (core/spaceWreck, #2456) and the hardware on the Prometheus's deck
// (core/deckGear, #2457).
// Instanced with the props' inked, cel-banded shader (kitView.ts InstanceSet),
// lit by the sun. The kits are sealed and load after the scene is up: until
// then, and if they fail, the chase is bare. Hidden with the rest of space
// inside the city. Nothing of the breach's is drawn until the hull blows.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { GATHER_SLACK } from '../core/city/budget';
import type { Placement } from '../core/city/dressing';
import type { ItemRef } from '../core/city/kits';
import { rotateVector, type Vec3 } from '../core/math';
import { deckGearDrawn } from '../core/deckGear';
import { RIM_PROP, spaceDressPlacements, spaceDressReach } from '../core/spaceDress';
import {
	wreckDrawn,
	wreckOrigin,
	wreckPose,
	type WreckPiece,
	type WreckPose
} from '../core/spaceWreck';
import { InstanceSet, loadKit } from './city/kitView';
import { CITY_LOOK, type CityLook } from './city/looks';
import { SUN_DIRECTION } from './lighting/looks';
import { WORLD_GROUP } from './groups';
import { castShadow } from './shadowPolicy';

/**
 * The props' look under the sun in space: its key the sun, harder bands than
 * the hold's soft daylight (the dark side reads), no haze, the ink kept out to
 * the wreck's reach. A colour-lighting guess.
 */
export const SPACE_PROP_LOOK: CityLook = {
	...CITY_LOOK,
	name: 'Space, inked',
	key: [SUN_DIRECTION[0], SUN_DIRECTION[1], SUN_DIRECTION[2]],
	bands: [3, 0.42, 1],
	inkFade: 2400,
	hazeRange: [1e6, 2e6, 0]
};

export interface SpaceDressView {
	/** Parent of the instances: hidden inside the city. */
	readonly root: Mesh;
	readonly ready: Promise<void>;
	/** The breach blown open or shut: the torn hull round it shows only while it is open. */
	breachOpen(on: boolean): void;
	/** The sim's milliseconds since the hull blew (#2456), null before: where the wreckage is drawn. */
	wreckage(sinceMs: number | null): void;
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

/** A piece's matrix (row-major, as Babylon's) into slot `at`: its own axes turned and scaled, then its origin. */
function writePose(out: Float32Array, at: number, pose: WreckPose, origin: Vec3, size: number) {
	AXES.forEach((axis, row) => {
		const v = rotateVector(pose.orientation, axis);
		out.set([v.x * size, v.y * size, v.z * size, 0], at * 16 + row * 4);
	});
	out.set([origin.x, origin.y, origin.z, 1], at * 16 + 12);
}
const AXES: readonly Vec3[] = [
	{ x: 1, y: 0, z: 0 },
	{ x: 0, y: 1, z: 0 },
	{ x: 0, y: 0, z: 1 }
];

export function createSpaceDressView(
	scene: Scene,
	{ lowPower }: { lowPower: boolean }
): SpaceDressView {
	// Each piece of wreckage as a placement: its item, size and char; the poser says where.
	const wreck = new Map<Placement, WreckPiece>(
		wreckDrawn(lowPower).map((piece) => [
			{
				item: piece.item,
				...piece.from,
				yaw: 0,
				scale: piece.scale,
				prop: -1,
				still: true,
				char: piece.char
			},
			piece
		])
	);
	const wreckItems = new Set([...wreck.keys()].map((p) => p.item));
	const placements = [
		...spaceDressPlacements(lowPower),
		...deckGearDrawn(lowPower),
		...wreck.keys()
	];
	const root = new Mesh('Space dressing', scene);
	root.renderingGroupId = WORLD_GROUP;
	root.isPickable = false;
	const eye = new Vector3();
	const uploaded = new Vector3(Infinity, 0, 0);
	let set: InstanceSet | null = null;
	let disposed = false;
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	// The torn hull round the breach (`rim` pieces): hidden until the hole is blown.
	const rimPieces = new Set(placements.filter((p) => p.prop === RIM_PROP));
	let open = false;
	let blownMs: number | null = null;
	let drawnMs: number | null = null;
	const rimItems = new Set(placements.filter((p) => rimPieces.has(p)).map((p) => p.item));
	const kits = [...new Set(placements.map((p) => p.item.split('/')[0]!))] as (
		'holdjoin' | 'depotstores' | 'deckgear'
	)[];
	const ready = Promise.all(kits.map((id) => loadKit(scene, id)))
		.then((loaded) => {
			if (disposed) return;
			const sources = new Map(loaded.flatMap((k) => [...k]));
			set = new InstanceSet(scene, sources, placements, {
				name: 'Space dressing',
				look: SPACE_PROP_LOOK,
				parent: root,
				reach: (item: ItemRef) => spaceDressReach(item, lowPower),
				charrable: () => true,
				ownGeometry: true
			});
			set.setCharrer((p) => p.char ?? 0);
			set.setHider((p) => (wreck.has(p) ? blownMs === null : !open && rimPieces.has(p)));
			set.setPoser((p, out, at) => {
				const piece = wreck.get(p);
				const pose = piece && wreckPose(piece, blownMs);
				if (!pose) return false;
				writePose(out, at, pose, wreckOrigin(piece, pose), piece.scale);
				return true;
			});
			// In the sun's cascades, as anything else standing in space (#1650).
			castShadow(scene, set.meshes());
			observer = scene.onBeforeRenderObservable.add(() => {
				const camera = scene.activeCamera;
				if (!camera || !set) return;
				eye.copyFrom(camera.globalPosition);
				set.setEye(eye);
				if (Vector3.DistanceSquared(eye, uploaded) > (GATHER_SLACK * 4) ** 2) {
					uploaded.copyFrom(eye);
					set.updateFixed(uploaded);
					drawnMs = blownMs;
				} else if (blownMs !== drawnMs && root.isEnabled()) {
					// The burst, and after it the pieces still turning.
					set.updateFixed(uploaded, wreckItems);
					drawnMs = blownMs;
				}
			});
			console.info(`Space chase dressing: ${placements.length} pieces`);
		})
		.catch((error: unknown) => {
			console.warn('Space chase dressing did not load; the chase stays bare.', error);
		});
	return {
		root,
		ready,
		breachOpen(on) {
			if (on === open) return;
			open = on;
			if (set && rimItems.size) set.updateFixed(uploaded, rimItems);
		},
		wreckage(sinceMs) {
			blownMs = sinceMs;
		},
		stats: () => set?.stats() ?? { drawCalls: 0, triangles: 0 },
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			set?.dispose();
			root.dispose();
		}
	};
}
