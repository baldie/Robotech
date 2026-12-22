/**
 * The SDF-1's pinpoint barrier (#265): a banded disc on the hull's front, and
 * the short burst of Zentraedi bolts it slides over to catch. When it goes
 * and where is core/barrier; this only draws it.
 *
 * Drawn like the shield bubble (shield.ts, whose band function it shares):
 * additive, no depth write, never a shadow caster, outside the image
 * processing, with the bloom carrying the flash. Two meshes, one draw call
 * each. It stands in world
 * space, placed from the same SDF1_SCALE figures the hull is (core/sdf1), so
 * it rides the 5x ship without a parent: the glTF root's handedness flip
 * would turn a child's right and up round.
 *
 * Colour: pale green, white-hot at the impact, from the show (Canon.md).
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3, Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../core/math';
import {
	barrierLook,
	DISC_RADIUS,
	startBarrier,
	stepBarrier,
	type BarrierLook,
	type BarrierState
} from '../core/barrier/barrier';
import type { Run, RunRules } from '../core/run';
import { ZENTRAEDI_FIRE } from './battle/plan';
import { WORLD_GROUP } from './groups';
import { BANDS_GLSL } from './shield';

/**
 * The disc's colours, from the show's frame David gave (2026-12-09): a pale mint-green
 * glow, near-white hot where the beam strikes. The bolts stay the Zentraedi pink.
 */
const TINT = new Color3(0.5, 0.95, 0.65);
const HOT = new Color3(0.94, 1, 0.94);

/** Rings that can be up at once. */
const MAX_RINGS = 8;
/** A bolt's length and half-width, metres. */
const BOLT_LENGTH = 260;
const BOLT_HALF_WIDTH = 3.5;
const MAX_BOLTS = 8;

const discVertex = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
uniform float radius;
varying vec2 vP;
void main() {
	vP = position.xy / radius;
	gl_Position = worldViewProjection * vec4(position, 1.0);
}`;

const discFragment = /* glsl */ `
precision highp float;
uniform float fade;
uniform float flash;
uniform vec3 tint;
uniform vec3 hot;
uniform vec4 hits[${MAX_RINGS}]; // right, up, age 0..1, live
varying vec2 vP;
${BANDS_GLSL}
void main() {
	float r = length(vP);
	if (r > 1.0) discard;
	// Bright at the rim, a faint stepped body: a drawn energy disc.
	float body = 0.14 * bands(1.0 - r, 2.0) + 0.5 * bands(smoothstep(0.55, 1.0, r), 3.0);
	float strike = 0.0;
	for (int i = 0; i < ${MAX_RINGS}; i++) {
		if (hits[i].w < 0.5) continue;
		float age = hits[i].z;
		float d = length(vP - hits[i].xy);
		float spread = 0.1 + age * 0.55;
		// A flat ring that thins as it goes, and a hot core as the shot lands.
		float ring = 1.0 - step(0.045 * (1.0 - 0.6 * age), abs(d - spread));
		float core = 1.0 - step(0.13 * (1.0 - age), d);
		strike += (ring * 0.7 + core * 0.7) * (1.0 - age);
	}
	float k = fade * (body + strike) + flash * bands(1.0 - r * 0.8, 3.0) * 0.4;
	if (k <= 0.003) discard;
	vec3 colour = mix(tint, hot, clamp(strike * 0.5 + flash * 0.6, 0.0, 1.0));
	gl_FragColor = vec4(colour * k, 1.0);
}`;

const boltVertex = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 color;
uniform mat4 viewProjection;
varying vec3 vColor;
void main() {
	vColor = color;
	gl_Position = viewProjection * vec4(position, 1.0);
}`;

const boltFragment = /* glsl */ `
precision highp float;
varying vec3 vColor;
void main() {
	gl_FragColor = vec4(vColor, 1.0);
}`;

export interface BarrierView {
	/**
	 * Advances the barrier by `dtMs` (the battle's frame time) and draws it.
	 * `allowed` is false before the launch press and from first contact on
	 * (core/barrier stepBarrier). Returns what it drew, or null.
	 */
	frame(dtMs: number, allowed: boolean): BarrierLook | null;
	/** Hides it and starts the schedule over (a restart). */
	reset(): void;
	readonly meshes: readonly Mesh[];
}

function additive(
	scene: Scene,
	name: string,
	vertexSource: string,
	fragmentSource: string,
	options: ConstructorParameters<typeof ShaderMaterial>[3]
) {
	const material = new ShaderMaterial(name, scene, { vertexSource, fragmentSource }, options);
	material.alphaMode = Constants.ALPHA_ONEONE;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	return material;
}

export function createBarrierView(
	scene: Scene,
	options: { lowPower?: boolean; seed?: number; onHit?: (point: Vec3) => void } = {}
): BarrierView {
	const lowPower = options.lowPower ?? false;
	const seed = options.seed ?? 265;
	const onHit = options.onHit;
	let state: BarrierState = startBarrier(seed);

	const disc = CreateDisc('Pinpoint barrier', { radius: DISC_RADIUS, tessellation: 64 }, scene);
	// The disc's right is the world's +Z and its up +Y: its face looks out along +X, at the battle.
	disc.rotation.y = -Math.PI / 2;
	const discMaterial = additive(scene, 'Pinpoint barrier', discVertex, discFragment, {
		attributes: ['position'],
		uniforms: ['worldViewProjection', 'radius', 'fade', 'flash', 'tint', 'hot', 'hits'],
		needAlphaBlending: true
	});
	discMaterial.setFloat('radius', DISC_RADIUS);
	discMaterial.setColor3('tint', TINT);
	discMaterial.setColor3('hot', HOT);
	disc.material = discMaterial;

	const bolts = new Mesh('Pinpoint barrier fire', scene);
	const positions = new Float32Array(MAX_BOLTS * 4 * 3);
	const colors = new Float32Array(MAX_BOLTS * 4 * 3);
	const indices: number[] = [];
	for (let i = 0; i < MAX_BOLTS; i++) {
		const v = i * 4;
		indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
	}
	bolts.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
	bolts.setVerticesData(VertexBuffer.ColorKind, colors, true, 3);
	bolts.setIndices(indices);
	bolts.material = additive(scene, 'Pinpoint barrier fire', boltVertex, boltFragment, {
		attributes: ['position', 'color'],
		uniforms: ['viewProjection'],
		needAlphaBlending: true
	});
	bolts.alwaysSelectAsActiveMesh = true;

	for (const mesh of [disc, bolts]) {
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.receiveShadows = false;
		mesh.setEnabled(false);
	}

	const hitsUniform = new Array<number>(MAX_RINGS * 4).fill(0);
	const eye = new Vector3();
	const along = new Vector3();
	const side = new Vector3();
	const toHead = new Vector3();
	// Compile once the first frame is out, so the first event does not stall on it.
	scene.onAfterRenderObservable.addOnce(() => {
		void discMaterial.forceCompilationAsync(disc).catch(() => undefined);
	});

	function drawBolts(look: BarrierLook): boolean {
		const camera = scene.activeCamera;
		if (!camera || look.bolts.length === 0) return false;
		eye.copyFrom(camera.globalPosition);
		look.bolts.slice(0, MAX_BOLTS).forEach((bolt, i) => {
			const to = bolt.to;
			const head = {
				x: bolt.from.x + (to.x - bolt.from.x) * bolt.progress,
				y: bolt.from.y + (to.y - bolt.from.y) * bolt.progress,
				z: bolt.from.z + (to.z - bolt.from.z) * bolt.progress
			};
			along.set(to.x - bolt.from.x, to.y - bolt.from.y, to.z - bolt.from.z).normalize();
			toHead.set(head.x - eye.x, head.y - eye.y, head.z - eye.z);
			side.copyFrom(Vector3.Cross(along, toHead)).normalize().scaleInPlace(BOLT_HALF_WIDTH);
			const tail = {
				x: head.x - along.x * BOLT_LENGTH,
				y: head.y - along.y * BOLT_LENGTH,
				z: head.z - along.z * BOLT_LENGTH
			};
			const corners = [
				[tail.x - side.x, tail.y - side.y, tail.z - side.z],
				[tail.x + side.x, tail.y + side.y, tail.z + side.z],
				[head.x + side.x, head.y + side.y, head.z + side.z],
				[head.x - side.x, head.y - side.y, head.z - side.z]
			];
			for (let q = 0; q < 4; q++) {
				positions.set(corners[q]!, (i * 4 + q) * 3);
				// Dark at the tail, the Zentraedi pink at the head: additive, so dark is clear.
				const glow = q < 2 ? 0 : 1;
				colors.set(
					[ZENTRAEDI_FIRE[0] * glow, ZENTRAEDI_FIRE[1] * glow, ZENTRAEDI_FIRE[2] * glow],
					(i * 4 + q) * 3
				);
			}
		});
		// The bolts not flying are collapsed to a point.
		for (let i = Math.min(look.bolts.length, MAX_BOLTS); i < MAX_BOLTS; i++) {
			positions.fill(0, i * 12, i * 12 + 12);
		}
		bolts.updateVerticesData(VertexBuffer.PositionKind, positions);
		bolts.updateVerticesData(VertexBuffer.ColorKind, colors);
		return true;
	}

	return {
		meshes: [disc, bolts],
		frame(dtMs, allowed) {
			const step = stepBarrier(state, dtMs, allowed, lowPower);
			state = step.state;
			if (step.hitFired && state.event) onHit?.(state.event.point);
			const look = state.event ? barrierLook(state.event, state.ageMs) : null;
			if (!look || look.fade <= 0.003) {
				disc.setEnabled(false);
				bolts.setEnabled(false);
				return null;
			}
			disc.setEnabled(true);
			disc.position.set(look.position.x, look.position.y, look.position.z);
			discMaterial.setFloat('fade', look.fade);
			discMaterial.setFloat('flash', look.flash);
			hitsUniform.fill(0);
			look.rings.slice(0, MAX_RINGS).forEach((ring, i) => {
				hitsUniform.splice(i * 4, 4, ring.right, ring.up, ring.age, 1);
			});
			discMaterial.setArray4('hits', hitsUniform);
			bolts.setEnabled(drawBolts(look));
			return look;
		},
		reset() {
			state = startBarrier(seed);
			disc.setEnabled(false);
			bolts.setEnabled(false);
		}
	};
}

/**
 * The barrier if the run is in space; in the city null, and nothing is made:
 * no mesh, no material, no observer.
 */
export function barrierFor(
	scene: Scene,
	inCity: boolean,
	options: { lowPower?: boolean; onHit?: (point: Vec3) => void } = {}
): BarrierView | null {
	return !inCity ? createBarrierView(scene, options) : null;
}

/** What the barrier's gate reads: the run, the rules it is on now, and the page's space rules. */
export interface BarrierMoment {
	readonly run: Pick<Run, 'intro' | 'mission' | 'arrival'>;
	readonly rules: RunRules;
	readonly spaceRules: RunRules;
}

/**
 * Whether the barrier may go now: in space, from the launch press until first
 * contact, whose beat is its own frame (#67). A city is in free flight for good,
 * and a joined world's has no arrival either (#2510), so it is the rules that
 * say where the run is. Not `pageCity`: the arrival's city stays built after a
 * replay goes back to space.
 */
export function barrierAllowed({ run, rules, spaceRules }: BarrierMoment): boolean {
	return (
		rules === spaceRules &&
		run.intro?.phase !== 'title' &&
		run.mission.phase === 'free-flight' &&
		!run.arrival
	);
}
