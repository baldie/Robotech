import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Quaternion } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../core/camera/chase';
import { shakeFor, type Contact, type GrazeTuning } from '../core/collision/graze';
import type { Box } from '../core/collision/proxy';
import { createShake, kick, settle, shakeView } from '../core/collision/shake';
import { WORLD_GROUP } from './groups';

/** What a graze looks like: a camera jolt and a trail of hot flashes on the hull. */
export interface GrazeFeedback {
	contact(contact: Contact): void;
	/** A harder shake on top: a hit with the shield down (#227), `amplitude` metres of aim offset. */
	jolt(amplitude: number): void;
	/** A hot flash at `at`, `size` metres, and no shake: a damaged hull's sparks (#441). */
	spark(at: { x: number; y: number; z: number }, size: number): void;
	/** Advances the effects by a display frame and returns the view to render. */
	frame(view: ChaseView, dtMs: number): ChaseView;
	/**
	 * Any other view shaken as `frame` last left the shake, without advancing
	 * it (#960): the on-foot shoulder camera, which never passes `frame`, so a
	 * footfall's or a hit's jolt is felt on foot as in the machine.
	 */
	shake<V extends ChaseView>(view: V): V;
	showProxies(visible: boolean): void;
	reset(): void;
}

const SPARKS = 10;
const SPARK_MS = 260;
/** A continuous scrape lays a flash this often, so it reads as a trail. */
const SPARK_INTERVAL_MS = 45;

export function createGrazeFeedback(
	scene: Scene,
	proxies: readonly Box[],
	tuning: GrazeTuning
): GrazeFeedback {
	let shake = createShake();
	let clock = 0;
	let lastSpark = -Infinity;
	const hot = new StandardMaterial('Graze spark', scene);
	hot.disableLighting = true;
	hot.emissiveColor = new Color3(1, 0.72, 0.38);
	hot.diffuseColor = Color3.Black();
	hot.specularColor = Color3.Black();
	const sparks = Array.from({ length: SPARKS }, (_, i) => {
		const mesh = CreateSphere('Graze spark ' + i, { diameter: 1, segments: 6 }, scene);
		mesh.material = hot;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.setEnabled(false);
		return { mesh, born: -Infinity, size: 1 };
	});
	// Compile the spark shader once the first frame is out, so the first hit
	// does not stall on it (#57 review) and the first frame does not wait for it.
	scene.onAfterRenderObservable.addOnce(() => {
		void hot.forceCompilationAsync(sparks[0]!.mesh).catch(() => undefined);
	});
	let next = 0;
	let outlines: Mesh[] | null = null;

	function hide() {
		for (const spark of sparks) spark.mesh.setEnabled(false);
	}

	return {
		contact(contact) {
			shake = kick(shake, shakeFor(contact, tuning));
			const hard = contact.impactSpeed > 40;
			if (!hard && clock - lastSpark < SPARK_INTERVAL_MS) return;
			lastSpark = clock;
			const spark = sparks[next]!;
			next = (next + 1) % SPARKS;
			spark.born = clock;
			spark.size = 2.5 + Math.min(6, contact.impactSpeed * 0.03);
			spark.mesh.position.set(contact.point.x, contact.point.y, contact.point.z);
			spark.mesh.setEnabled(true);
		},
		jolt(amplitude) {
			shake = kick(shake, amplitude);
		},
		spark(at, size) {
			const spark = sparks[next]!;
			next = (next + 1) % SPARKS;
			spark.born = clock;
			spark.size = size;
			spark.mesh.position.set(at.x, at.y, at.z);
			spark.mesh.setEnabled(true);
		},
		frame(view, dtMs) {
			clock += dtMs;
			shake = settle(shake, dtMs, tuning.shakeDecay);
			for (const spark of sparks) {
				if (!spark.mesh.isEnabled()) continue;
				const age = (clock - spark.born) / SPARK_MS;
				if (age >= 1) {
					spark.mesh.setEnabled(false);
					continue;
				}
				// Flares fast, then shrinks away as it cools.
				spark.mesh.scaling.setAll(spark.size * (age < 0.15 ? age / 0.15 : 1 - (age - 0.15) / 0.85));
				spark.mesh.visibility = 1 - age;
			}
			return shakeView(shake, view);
		},
		shake(view) {
			return shakeView(shake, view);
		},
		showProxies(visible) {
			if (!outlines && visible) {
				const wire = new StandardMaterial('Collision proxy', scene);
				wire.wireframe = true;
				wire.disableLighting = true;
				wire.emissiveColor = new Color3(0.2, 1, 0.45);
				outlines = proxies.map((proxy, i) => {
					const mesh = CreateBox(
						'Collision proxy ' + i,
						{ width: proxy.half.x * 2, height: proxy.half.y * 2, depth: proxy.half.z * 2 },
						scene
					);
					const { center: c, orientation: q } = proxy;
					mesh.position.set(c.x, c.y, c.z);
					mesh.rotationQuaternion = new Quaternion(q.x, q.y, q.z, q.w);
					mesh.material = wire;
					mesh.renderingGroupId = WORLD_GROUP;
					mesh.isPickable = false;
					return mesh;
				});
			}
			for (const mesh of outlines ?? []) mesh.setEnabled(visible);
		},
		reset() {
			shake = createShake();
			hide();
		}
	};
}
