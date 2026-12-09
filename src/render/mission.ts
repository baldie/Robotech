import { modelRoot } from './gameAssets';
import { Quaternion, Vector2, Vector3 } from '@babylonjs/core/Maths/math';
import { ImportMeshAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { Quat, Vec3 } from '../core/math';
import { SDF1_BREACH } from '../core/mission/breach';
import type { MissionState } from '../core/mission/sequencer';
import type { Projected } from '../ui/hud/targetMarker';
import { WORLD_GROUP, tagWorld } from './groups';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import {
	GLINT_PEAK_PX,
	GLINT_START,
	glintLook,
	stepGlint,
	type GlintState
} from '../core/mission/glint';
import { createBreach } from './breach';
import { DEFAULT_BREACH, type BreachLook } from '../core/breach/look';
import { CRAFTS, INTRUDER_CRAFT } from '../core/craft';
import type { CraftBurner, Exhaust } from './exhaust';
import { FOE_THRUST, foeThrust } from '../core/exhaust/foeThrust';

/** What the beat sequencer puts in the world: the intruder and the breach. */
export interface MissionView {
	/** Pose the intruder between two sim steps. */
	update(previous: MissionState, current: MissionState, alpha: number): void;
	/** Where the HUD marker should point, projected with the last rendered camera. */
	markerTarget(state: MissionState): Projected | null;
	/**
	 * Poses the intruder leading the way into the city (#226, core/guide/lead)
	 * between two sim steps; null hides it. Instead of `update` while it leads.
	 */
	lead(before: Vec3, now: Vec3, orientation: Quat, alpha: number, moving: boolean): void;
	/** The intruder where it was last drawn, for the HUD marker; null while it is hidden. */
	intruderTarget(): Projected | null;
	/**
	 * Poses a wave's other foes (#447, core/waves) between two sim steps, each
	 * a copy of the intruder's model (#448 swaps in the pods); the ones not
	 * listed hide. Their models show once the intruder's has loaded.
	 */
	escorts(foes: readonly EscortPose[], alpha: number): void;
	/** Projects a point in the world with the last rendered camera (the lock on an escort, #447). */
	project(at: Vec3): Projected;
	/** The intruder's pivot: its model and thrusters hang off it. */
	readonly intruder: TransformNode;
	/** Settles once the intruder model has loaded and its shaders compiled. Loading starts on the first update. */
	readonly loaded: Promise<void>;
	/** The breach's stencilled meshes, which the canopy's pass must not draw (render/breach). */
	readonly masked: readonly AbstractMesh[];
	/** Settles once the breach's painted textures are up, or failed (render/breach). */
	readonly breachReady: Promise<void>;
	/** How shut the doors behind the craft are, 0 to 1 (#200); nothing without them. */
	doors(closed: number): void;
	/** Draws the player's craft after the city, so it is seen flying in (#200). */
	drawOverBreach(meshes: readonly AbstractMesh[]): void;
	/** Runs or stops the breach's smoke and sparks (#215: off inside the city). */
	breachEffects(on: boolean): void;
	/** Whether the breach exists yet (#390): plain hull until it is torn open. */
	breachOpen(on: boolean): void;
	/** The breach has just been torn open: a heavy burst of smoke. */
	breachBurst(): void;
	/** Hears of the star glint (#268) the frame it fires, for its sound; . */
	onGlint(listener: () => void): void;
}

/** A wave foe to draw (#447): where it was a step back, where it is, which way it faces. */
export interface EscortPose {
	readonly before: Vec3;
	readonly now: Vec3;
	readonly orientation: Quat;
	/** Whether it moved this step: on the ground, its thrusters burn full, else low (#481). */
	readonly moving: boolean;
}

/** Where the glint sits on the intruder's pivot, metres: over the head, toward the camera side. */
const GLINT_HEAD = new Vector3(0, 2.2, 0);

const GLINT_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 viewProjection;
uniform vec2 halfNdc;
varying vec2 vUv;
void main() {
	vUv = uv;
	vec4 clip = viewProjection * world * vec4(0.0, 0.0, 0.0, 1.0);
	// Sized in screen pixels, not metres: the same at any range.
	clip.xy += uv * halfNdc * clip.w;
	gl_Position = clip;
}`;

// Two crossed thin gaussians, cut to cel bands: a hard four-point star.
const GLINT_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float angle;
void main() {
	float c = cos(angle);
	float s = sin(angle);
	vec2 p = vec2(c * vUv.x - s * vUv.y, s * vUv.x + c * vUv.y);
	float taper = exp(-3.2 * length(p));
	float arms = exp(-pow(p.y / 0.07, 2.0)) * exp(-pow(p.x / 0.9, 2.0))
		+ exp(-pow(p.x / 0.07, 2.0)) * exp(-pow(p.y / 0.9, 2.0));
	float v = max(arms * (0.35 + taper), exp(-pow(length(p) / 0.14, 2.0)));
	if (v < 0.22) discard;
	// Cel bands: a white core, a pale warm body, and a thin cool rim.
	vec3 col = v > 0.8 ? vec3(1.0) : (v > 0.45 ? vec3(1.0, 0.96, 0.82) : vec3(0.7, 0.9, 1.0));
	gl_FragColor = vec4(col * 1.6, 1.0);
}`;

export interface MissionViewOptions {
	/** Gives the intruder its thrusters (#78); omitted, it flies without them. */
	readonly exhaust?: Exhaust;
	/** Hears of the intruder's meshes when they load, to light and shadow them (#77). */
	readonly onMeshes?: (meshes: readonly AbstractMesh[]) => void;
	/** How the breach looks (#195; `?breach=off` for the old dark plane). */
	readonly breach?: BreachLook;
	readonly lowPower?: boolean;
	readonly reducedMotion?: boolean;
	/** The doors that close behind the craft (#200, `?autopilot=on`). */
	readonly doors?: boolean;
	/**
	 * Whether the intruder's model may load (default true). The city (#244) has
	 * no mission, so it never shows and its 3 MB never downloads; `loaded` then
	 * never settles.
	 */
	readonly intruder?: boolean;
	/**
	 * A city foe in the air burns its thrusters full, moving or not (#481,
	 * core/exhaust/foeThrust; default true). False (`?foeburn=off`): full only
	 * while it moves, as before.
	 */
	readonly foeBurn?: boolean;
}

export function createMissionView(
	scene: Scene,
	{
		exhaust,
		onMeshes,
		breach = DEFAULT_BREACH,
		lowPower = false,
		reducedMotion = false,
		doors = false,
		intruder = true,
		foeBurn = true
	}: MissionViewOptions = {}
): MissionView {
	const pivot = new TransformNode('Intruder pivot', scene);
	pivot.rotationQuaternion = Quaternion.Identity();
	const craft = CRAFTS[INTRUDER_CRAFT];
	const align = new TransformNode('Intruder alignment', scene);
	align.parent = pivot;
	const { x, y, z, w } = craft.alignment;
	align.rotationQuaternion = new Quaternion(x, y, z, w);
	pivot.setEnabled(false);
	// Built now, not on load: it does not depend on the model, and the pivot
	// hides it until the intruder shows.
	const burner =
		exhaust?.look &&
		exhaust.craft(INTRUDER_CRAFT, pivot, craft.nozzles, exhaust.look[INTRUDER_CRAFT]);
	// The Queadluun-Rau (Canon.md), processed into public/assets as its craft's model.
	// It is not needed until contact, so it stays out of the initial download:
	// 3.1 MB that would otherwise sit between the click and the first frame.
	// Until it arrives the pivot still moves, so the HUD marker still works.
	let startLoad: () => void = () => undefined;
	const loaded = new Promise<void>((resolve, reject) => {
		if (!intruder) return;
		startLoad = () => {
			startLoad = () => undefined;
			ImportMeshAsync(`${modelRoot(craft.model)}scene.gltf`, scene).then((result) => {
				result.meshes[0]!.parent = align;
				tagWorld(result.meshes);
				onMeshes?.(result.meshes);
				// Compile its shaders now, while it is still hidden, so the first
				// frame of contact does not stall on them (#56 review). Babylon
				// caches the compiled effects, so the real draw reuses them.
				const compiling = result.meshes.flatMap((mesh) =>
					mesh.material ? [mesh.material.forceCompilationAsync(mesh).catch(() => undefined)] : []
				);
				// The plume's shader too: it was built hidden with the pivot.
				if (burner) compiling.push(burner.compiled);
				void Promise.all(compiling).then(() => resolve());
			}, reject);
		};
	});

	// A failed load must not surface as an unhandled rejection (a page error that
	// fails the release boot check). The marker still tracks the pivot without it.
	loaded.catch((error: unknown) => {
		console.warn('The Queadluun-Rau did not load; the HUD marker still tracks it.', error);
	});

	// Beat 7's breach: the torn hole with the city inside (#195), or the old
	// dark plane (`?breach=off`). The trigger is core (crossedPortal); this is
	// only what the player sees.
	const { center } = SDF1_BREACH;
	const breachView = createBreach(scene, breach, {
		lowPower,
		reducedMotion,
		onMeshes,
		doors
	});

	// A wave's other foes (#447): a pivot each, the intruder's model instanced
	// onto it once loaded (one draw call per part, shared with the intruder).
	let modelReady = false;
	loaded.then(
		() => void (modelReady = true),
		() => undefined
	);
	// Each has its own thrusters (#481), made with its pivot and pooled with it:
	// one small plume mesh and one draw call a foe, at most a wave's escorts.
	const escortPivots: {
		pivot: TransformNode;
		dressed: boolean;
		burner: CraftBurner | null;
	}[] = [];
	function escortPivot(i: number) {
		while (escortPivots.length <= i) {
			const k = escortPivots.length;
			const node = new TransformNode(`Escort pivot ${k}`, scene);
			node.rotationQuaternion = Quaternion.Identity();
			node.setEnabled(false);
			const plume =
				exhaust?.look &&
				exhaust.craft(`Escort ${k}`, node, craft.nozzles, exhaust.look[INTRUDER_CRAFT]);
			escortPivots.push({ pivot: node, dressed: false, burner: plume || null });
		}
		const escort = escortPivots[i]!;
		if (modelReady && !escort.dressed) {
			escort.dressed = true;
			const copy = align.instantiateHierarchy(escort.pivot);
			const meshes = copy?.getChildMeshes(false) ?? [];
			tagWorld(meshes);
			onMeshes?.(meshes);
		}
		return escort;
	}

	const world = new Vector3();
	const out = new Vector3();
	const glintView = createGlint(scene, pivot);
	let glintState: GlintState = GLINT_START;
	const glintListeners: (() => void)[] = [];
	function project(p: Vec3): Projected {
		world.set(p.x, p.y, p.z);
		Vector3.TransformCoordinatesToRef(world, scene.getViewMatrix(), out);
		const behind = out.z <= 0;
		Vector3.TransformCoordinatesToRef(world, scene.getTransformMatrix(), out);
		return { x: out.x, y: out.y, behind };
	}

	/** Places the intruder between two steps, its thrusters burning at `thrust` (0-1). */
	function pose(before: Vec3, now: Vec3, q: Quat, alpha: number, thrust: number) {
		pivot.position.set(
			before.x + (now.x - before.x) * alpha,
			before.y + (now.y - before.y) * alpha,
			before.z + (now.z - before.z) * alpha
		);
		if (burner) burner.drive(thrust, scene.getEngine().getDeltaTime());
		pivot.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
	}

	/** The glint's frame: fires it at first contact once the intruder is seen, then plays it out. */
	function stepGlintView(current: MissionState) {
		const dtMs = scene.getEngine().getDeltaTime();
		const visible = pivot.isEnabled(false) && onScreen(pivot.position, GLINT_HEAD);
		const step = stepGlint(glintState, { phase: current.phase, visible, dtMs });
		glintState = step.state;
		if (step.fire) for (const listener of glintListeners) listener();
		glintView.show(glintState.age === null ? null : glintLook(glintState.age));
	}

	function onScreen(at: Vector3, head: Vector3): boolean {
		world.set(at.x + head.x, at.y + head.y, at.z + head.z);
		Vector3.TransformCoordinatesToRef(world, scene.getViewMatrix(), out);
		if (out.z <= 0) return false;
		Vector3.TransformCoordinatesToRef(world, scene.getTransformMatrix(), out);
		return Math.abs(out.x) < 1 && Math.abs(out.y) < 1;
	}

	return {
		onGlint: (listener) => void glintListeners.push(listener),
		loaded,
		masked: breachView.masked,
		breachReady: breachView.ready,
		doors: (closed) => breachView.doors(closed),
		drawOverBreach: (meshes) => breachView.drawOver(meshes),
		breachEffects: (on) => breachView.effects(on),
		breachOpen: (on) => breachView.open(on),
		breachBurst: () => breachView.burst(),
		intruder: pivot,
		lead(before, now, orientation, alpha, moving) {
			startLoad();
			pivot.setEnabled(true);
			// In the city (#481): full in the air, moving or hovering.
			pose(before, now, orientation, alpha, foeThrust(moving, now.y, foeBurn));
		},
		intruderTarget() {
			return pivot.isEnabled(false) ? project(pivot.position) : null;
		},
		escorts(foes, alpha) {
			if (foes.length) startLoad();
			const dtMs = scene.getEngine().getDeltaTime();
			foes.forEach((foe, i) => {
				const escort = escortPivot(i);
				const node = escort.pivot;
				node.setEnabled(true);
				escort.burner?.drive(foeThrust(foe.moving, foe.now.y, foeBurn), dtMs);
				node.position.set(
					foe.before.x + (foe.now.x - foe.before.x) * alpha,
					foe.before.y + (foe.now.y - foe.before.y) * alpha,
					foe.before.z + (foe.now.z - foe.before.z) * alpha
				);
				const q = foe.orientation;
				node.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
			});
			for (let i = foes.length; i < escortPivots.length; i++)
				escortPivots[i]!.pivot.setEnabled(false);
		},
		project,
		update(previous, current, alpha) {
			startLoad();
			const now = current.intruder;
			pivot.setEnabled(!!now?.visible);
			if (!now?.visible) {
				stepGlintView(current);
				return;
			}
			// Full thrust while it flies its route; a low burn while it waits.
			// The tactical intruder (#192) can move while holding its place on the route.
			const moving =
				current.travelled !== previous.travelled ||
				(!!previous.intruder &&
					Math.hypot(
						now.position.x - previous.intruder.position.x,
						now.position.y - previous.intruder.position.y,
						now.position.z - previous.intruder.position.z
					) > 0.05);
			pose(
				previous.intruder?.position ?? now.position,
				now.position,
				now.orientation,
				alpha,
				moving ? FOE_THRUST.full : FOE_THRUST.idle
			);
			stepGlintView(current);
		},
		markerTarget(state) {
			if (state.phase === 'entry') return project(center);
			if (state.phase !== 'contact' && state.phase !== 'chase') return null;
			return project(pivot.position);
		}
	};
}

/**
 * The star glint's sprite (#268): one camera-facing quad, unlit and additive,
 * on the intruder's pivot at a head offset, drawn in a tiny shader with no
 * texture. Hidden except for its 300 ms.
 */
function createGlint(scene: Scene, pivot: TransformNode) {
	const mesh = new Mesh('Intruder glint', scene);
	const data = new VertexData();
	data.positions = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
	data.uvs = [-1, -1, 1, -1, 1, 1, -1, 1];
	data.indices = [0, 1, 2, 0, 2, 3];
	data.applyToMesh(mesh, false);
	mesh.parent = pivot;
	mesh.position.copyFrom(GLINT_HEAD);
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	// The quad is a point to Babylon: never cull it on its bounds.
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.setEnabled(false);
	const material = new ShaderMaterial(
		'Intruder glint',
		scene,
		{ vertexSource: GLINT_VERTEX, fragmentSource: GLINT_FRAGMENT },
		{
			attributes: ['position', 'uv'],
			uniforms: ['world', 'viewProjection', 'halfNdc', 'angle']
		}
	);
	material.backFaceCulling = false;
	material.alphaMode = Constants.ALPHA_ADD;
	material.needDepthPrePass = false;
	material.disableDepthWrite = true;
	// Over the head it sits on, never cut by it.
	material.depthFunction = Constants.ALWAYS;
	mesh.material = material;
	const half = new Vector2();
	return {
		show(look: { readonly scale: number; readonly angle: number } | null) {
			mesh.setEnabled(look !== null);
			if (!look) return;
			const engine = scene.getEngine();
			const px = (GLINT_PEAK_PX * look.scale) / 2;
			half.set((2 * px) / engine.getRenderWidth(), (2 * px) / engine.getRenderHeight());
			material.setVector2('halfNdc', half);
			material.setFloat('angle', look.angle);
		}
	};
}
