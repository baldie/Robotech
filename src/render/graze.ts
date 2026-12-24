import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Quaternion } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../core/camera/chase';
import { shakeFor, type Contact, type GrazeTuning } from '../core/collision/graze';
import { boxFaces } from '../core/collision/cuts';
import type { Box } from '../core/collision/proxy';
import { calmed, createShake, kick, settle, shakeView } from '../core/collision/shake';
import { WORLD_GROUP } from './groups';

/** What a graze looks like: a camera jolt and a trail of hot flashes on the hull. */
export interface GrazeFeedback {
	contact(contact: Contact): void;
	/** A harder shake on top: a hit with the shield down (#227), `amplitude` metres of aim offset. */
	jolt(amplitude: number): void;
	/** A hot flash at `at`, `size` metres, and no shake: a damaged hull's sparks (#441). */
	spark(at: { x: number; y: number; z: number }, size: number): void;
	/**
	 * An electrical arc at `at` (#1055: a transformer popping): a white core
	 * and a ring of blue-white sparks thrown up round it, from the same pool,
	 * and no shake.
	 */
	arc(at: { x: number; y: number; z: number }): void;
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

/**
 * A transformer's pop (#1055): its core's size (m), and its ring of sparks,
 * each this size, thrown this far out and up. The blue-white is the card's
 * #cfe8ff. Colour-lighting guesses, logged in Taste.md.
 */
export const ARC = {
	core: 3.2,
	ring: 6,
	spark: 1.6,
	out: 1.4,
	up: [0.4, 1.6],
	blue: [0xcf / 255, 0xe8 / 255, 1]
} as const;

export function createGrazeFeedback(
	scene: Scene,
	proxies: readonly Box[],
	tuning: GrazeTuning,
	/** Quarters the camera jolt for a player who asks for reduced motion (#1435). */
	reducedMotion: () => boolean = () => false
): GrazeFeedback {
	let shake = createShake();
	let clock = 0;
	let lastSpark = -Infinity;
	const hot = new StandardMaterial('Graze spark', scene);
	hot.disableLighting = true;
	hot.emissiveColor = new Color3(1, 0.72, 0.38);
	hot.diffuseColor = Color3.Black();
	hot.specularColor = Color3.Black();
	// The arc's two colours (#1055): its white core and its blue-white sparks.
	const flat = (name: string, color: Color3) => {
		const m = new StandardMaterial(name, scene);
		m.disableLighting = true;
		m.emissiveColor = color;
		m.diffuseColor = Color3.Black();
		m.specularColor = Color3.Black();
		return m;
	};
	const white = flat('Arc core', new Color3(1, 1, 1));
	const blue = flat('Arc spark', new Color3(...ARC.blue));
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
		// The arc's two (#1055) are the same shader, their colour a uniform: one compile serves all three.
		void hot.forceCompilationAsync(sparks[0]!.mesh).catch(() => undefined);
	});
	let next = 0;
	let outlines: Mesh[] | null = null;

	/** The next spark of the pool, lit at `at` in `material`. */
	function light(at: { x: number; y: number; z: number }, size: number, material = hot) {
		const spark = sparks[next]!;
		next = (next + 1) % SPARKS;
		spark.born = clock;
		spark.size = size;
		spark.mesh.material = material;
		spark.mesh.position.set(at.x, at.y, at.z);
		spark.mesh.setEnabled(true);
	}

	function hide() {
		for (const spark of sparks) spark.mesh.setEnabled(false);
	}

	return {
		contact(contact) {
			shake = kick(shake, shakeFor(contact, tuning));
			const hard = contact.impactSpeed > 40;
			if (!hard && clock - lastSpark < SPARK_INTERVAL_MS) return;
			lastSpark = clock;
			light(contact.point, 2.5 + Math.min(6, contact.impactSpeed * 0.03));
		},
		jolt(amplitude) {
			shake = kick(shake, amplitude);
		},
		spark(at, size) {
			light(at, size);
		},
		arc(at) {
			for (const p of arcSparks(at)) light(p, ARC.spark, blue);
			// The core last, so the ring never takes its slot.
			light(at, ARC.core, white);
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
			return shakeView(calmed(shake, reducedMotion()), view);
		},
		shake(view) {
			return shakeView(calmed(shake, reducedMotion()), view);
		},
		showProxies(visible) {
			if (!outlines && visible) {
				const wire = new StandardMaterial('Collision proxy', scene);
				wire.wireframe = true;
				wire.disableLighting = true;
				wire.emissiveColor = new Color3(0.2, 1, 0.45);
				outlines = proxies.map((proxy, i) => {
					const name = 'Collision proxy ' + i;
					const mesh = proxy.cuts
						? cutMesh(name, proxy, scene)
						: CreateBox(
								name,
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

/** A cut box's own faces (#2878, the SDF-1's hull), for the debug wireframe. */
function cutMesh(name: string, proxy: Box, scene: Scene): Mesh {
	const positions: number[] = [];
	const indices: number[] = [];
	for (const { ring } of boxFaces(proxy)) {
		const first = positions.length / 3;
		for (const p of ring) positions.push(p.x, p.y, p.z);
		for (let i = 1; i + 1 < ring.length; i++) indices.push(first, first + i, first + i + 1);
	}
	const data = new VertexData();
	data.positions = positions;
	data.indices = indices;
	const mesh = new Mesh(name, scene);
	data.applyToMesh(mesh);
	return mesh;
}

/**
 * Where an arc's ring of sparks sits round `at` (#1055): evenly round it,
 * thrown out and up by turns. Fixed, not random: render never draws on chance.
 */
export function arcSparks(at: {
	x: number;
	y: number;
	z: number;
}): { x: number; y: number; z: number }[] {
	return Array.from({ length: ARC.ring }, (_, i) => {
		const a = (i / ARC.ring) * Math.PI * 2 + 0.4;
		const up = i % 2 ? ARC.up[1] : ARC.up[0];
		return { x: at.x + Math.cos(a) * ARC.out, y: at.y + up, z: at.z + Math.sin(a) * ARC.out };
	});
}
