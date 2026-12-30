import { modelRoot } from './gameAssets';
import { Quaternion, Vector2, Vector3 } from '@babylonjs/core/Maths/math';
import { ImportMeshAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { Quat, Vec3 } from '../core/math';
import { NEW_SDF1_LAYOUT, type Breach } from '../core/mission/breach';
import type { MissionState } from '../core/mission/sequencer';
import type { Projected } from '../ui/hud/targetMarker';
import { WORLD_GROUP, tagWorld } from './groups';
import { addFoeCaster } from './casters';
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
import {
	FOE_LOOKS,
	intruderModel,
	type FoeLook,
	type FoeModelId,
	type PodTuning
} from '../core/foes/pods';
import { loadPodModel } from './foeModels';
import { foeCelMaterial, warmFoePaints } from './foeCel';
import { shadeFoes } from './foeShade';
import { rigCopy, rigPod, type PodRigView } from './podRig';
import { rigRau, rigRauCopy, type RauRigView } from './rauRig';
import type { CraftBurner, Exhaust } from './exhaust';
import { FOE_THRUST, foeThrust } from '../core/exhaust/foeThrust';
import { footJetNozzles, footJetThrust } from '../core/exhaust/footJets';
import { STEP_MS } from '../core/loop';
import { swapWhenReady } from './readySwap';

/** What the beat sequencer puts in the world: the intruder and the breach. */
export interface MissionView {
	/** The city's foes' shaders, to compile behind its card (#3026): called once the city is made. */
	warmFoes(): void;
	/** Pose the intruder between two sim steps. */
	update(previous: MissionState, current: MissionState, alpha: number): void;
	/** Where the HUD marker should point, projected with the last rendered camera. */
	/** `way` (#3829, core/nudge): where to head for the hole while the ship is between; absent, the hole. */
	markerTarget(state: MissionState, way?: Vec3 | null): Projected | null;
	/**
	 * Poses the intruder leading the way into the city (#226, core/guide/lead)
	 * between two sim steps; null hides it. Instead of `update` while it leads.
	 */
	lead(
		before: Vec3,
		now: Vec3,
		orientation: Quat,
		alpha: number,
		moving: boolean,
		look?: FoeLook
	): void;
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
	/** Which model it wears and how its stride carries it (#448); absent, the intruder's own. */
	readonly look?: FoeLook;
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
	/**
	 * A foe well off the ground burns its foot jets (#785, core/exhaust/footJets;
	 * default true). False (`?footjets=off`): its soles burn with its main
	 * thrust, as the verniers they were.
	 */
	readonly footJets?: boolean;
	/** The battle pods (#448, core/foes/pods): which model each foe wears; absent or null, the power armour. */
	readonly pods?: PodTuning | null;
	/** A pod with legs walks on them (#653, core/foes/podGait; default true). False (`?podwalk=off`): it floats on its bob. */
	readonly podWalk?: boolean;
	/**
	 * The green Rau's body and limbs follow its thrust (#2045, core/foes/rauRig;
	 * default true). False (`?raurig=off`): the rigid scan at its fixed pitch.
	 */
	readonly rauRig?: boolean;
	/** Where the breach is: the SDF-1 shown's (#589); the standard ship's if absent. */
	readonly portal?: Breach;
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
		foeBurn = true,
		footJets = true,
		pods = null,
		podWalk = true,
		rauRig = true,
		portal = NEW_SDF1_LAYOUT.breach
	}: MissionViewOptions = {}
): MissionView {
	const pivot = new TransformNode('Intruder pivot', scene);
	pivot.rotationQuaternion = Quaternion.Identity();
	const craft = CRAFTS[INTRUDER_CRAFT];
	const nozzles = footJetNozzles(craft.nozzles, footJets);
	const align = new TransformNode('Intruder alignment', scene);
	align.parent = pivot;
	const { x, y, z, w } = craft.alignment;
	align.rotationQuaternion = new Quaternion(x, y, z, w);
	pivot.setEnabled(false);
	// Built now, not on load: it does not depend on the model, and the pivot
	// hides it until the intruder shows.
	const craftBurner =
		exhaust?.look && exhaust.craft(INTRUDER_CRAFT, pivot, nozzles, exhaust.look[INTRUDER_CRAFT]);
	/** Each model with its own thrusters (#1289, FoeModel `nozzles`): its own burner, made on first wear. */
	const ownBurners = new Map<FoeModelId, CraftBurner | null>();
	function burnerOf(id: FoeModelId): CraftBurner | null | undefined {
		const own = FOE_LOOKS[id].nozzles;
		if (!own) return craftBurner || null;
		if (!ownBurners.has(id)) {
			const made =
				exhaust?.look &&
				exhaust.craft(
					`${INTRUDER_CRAFT} ${id}`,
					pivot,
					footJetNozzles(own, footJets),
					exhaust.look[INTRUDER_CRAFT]
				);
			ownBurners.set(id, made || null);
		}
		return ownBurners.get(id);
	}
	/** The burner the intruder's worn model burns. */
	let burner = craftBurner || null;
	// Each model a foe may wear (#448): a node under the pivot, loaded on first
	// wear. The Queadluun-Rau (Canon.md) is the craft's own model; the pods
	// (core/foes/pods) are SD figures from #436's kit, hung so their body is
	// at the pivot.
	interface Dress {
		readonly node: TransformNode;
		/** A walker's hang: its soles `stand` below the pivot. */
		readonly stand: number;
		loaded: boolean;
		readonly ready: Promise<void>;
		start(): void;
	}
	const dresses = new Map<FoeModelId, Dress>();
	/**
	 * The one way an enemy's meshes enter the scene (#1131), whatever its kind
	 * and whether loaded or copied: the world's group, lit and shadowed by the
	 * sun's cascades (`onMeshes`), and casting in the city's own shadow pass
	 * (casters.ts) until they are disposed.
	 */
	function foeMeshes(meshes: readonly AbstractMesh[]) {
		// Each foe in cel bands (#1419, decided #1485). Once per geometry, so a
		// copy's shared geometry is already done.
		shadeFoes(scene, meshes);
		tagWorld(meshes);
		onMeshes?.(meshes);
		addFoeCaster(scene, meshes);
	}
	/** Each pod model's legs (#653), by the node it hangs from: the intruder's dress, or an escort's copy. */
	const legs = new Map<TransformNode, PodRigView>();
	/** The power armour's limbs (#2045), the same way: its dress (`align`), or an escort's copy. */
	const limbs = new Map<TransformNode, RauRigView>();
	function dressOf(id: FoeModelId): Dress {
		const dress = dresses.get(id);
		if (dress) return dress;
		const spec = FOE_LOOKS[id];
		const node = spec.source.kind === 'craft' ? align : new TransformNode(`Intruder ${id}`, scene);
		if (node !== align) {
			node.parent = pivot;
			node.rotationQuaternion = Quaternion.Identity();
		}
		// Hidden till the intruder wears it (`wear`). The power armour's dress is
		// the pivot's own `align`: made for an escort while the intruder wore
		// another model, it once stayed shown, so the lead drew two (#2010).
		node.setEnabled(false);
		const stand = spec.stand ?? spec.hang ?? 0;
		node.position.y = -stand;
		let begin: () => void = () => undefined;
		const ready = new Promise<void>((resolve, reject) => {
			if (!intruder) return;
			begin = () => {
				begin = () => undefined;
				const loading =
					spec.source.kind === 'craft'
						? ImportMeshAsync(`${modelRoot(craft.model)}scene.gltf`, scene).then((result) => {
								result.meshes[0]!.parent = align;
								return result.meshes;
							})
						: loadPodModel(scene, spec.source.item, node, spec.source.kit, spec.textured);
				loading.then((meshes) => {
					// Shading first (#1419), so the rig and the shaders below see it.
					shadeFoes(scene, meshes);
					// Its legs (#653): skinned now, before its shaders compile below.
					if (podWalk && spec.rig) legs.set(node, rigPod(scene, node, meshes, spec.rig));
					// The power armour's limbs (#2045): skinned now too, in the model's frame (`align`).
					if (rauRig && spec.source.kind === 'craft') {
						const rig = rigRau(scene, node, meshes);
						if (rig) limbs.set(node, rig);
					}
					foeMeshes(meshes);
					// Compile its shaders now, while it is still hidden, so the first
					// frame of contact does not stall on them (#56 review). Babylon
					// caches the compiled effects, so the real draw reuses them.
					const compiling = meshes.flatMap((mesh) =>
						mesh.material ? [mesh.material.forceCompilationAsync(mesh).catch(() => undefined)] : []
					);
					// The endless boss's blue (#1831) too, so wave 4's ace does not hitch on its first frame.
					const first = meshes.find((mesh) => mesh.getTotalVertices() > 0);
					if (id === 'miriya' && first)
						compiling.push(
							foeCelMaterial(scene, null, undefined, 'ace')
								.forceCompilationAsync(first)
								.catch(() => undefined)
						);
					// The plume's shader too: it was built hidden with the pivot.
					const own = burnerOf(id);
					if (own && spec.thrusters) compiling.push(own.compiled);
					void Promise.all(compiling).then(() => {
						made.loaded = true;
						resolve();
					});
				}, reject);
			};
		});
		// A failed load must not surface as an unhandled rejection (a page error
		// that fails the release boot check). The marker still tracks the pivot.
		ready.catch((error: unknown) => {
			console.warn(`The intruder's ${id} did not load; the HUD marker still tracks it.`, error);
		});
		const made: Dress = { node, stand, loaded: false, ready, start: () => begin() };
		dresses.set(id, made);
		return made;
	}
	/** The model the space chase's intruder wears: the one you then follow in (#448). */
	const spaceModel = intruderModel(pods);
	const loaded = dressOf(spaceModel).ready;
	let worn: FoeModelId | null = null;
	/** Puts the intruder in `id`, loading it the first time. */
	function wear(id: FoeModelId) {
		const dress = dressOf(id);
		dress.start();
		if (worn === id) return;
		worn = id;
		for (const [k, d] of dresses) d.node.setEnabled(k === id);
		// The power armour's thrusters are the craft's; a pod's are not drawn
		// (#448); Miriya burns her own (#1289).
		const next = burnerOf(id) ?? null;
		if (craftBurner && craftBurner !== next) craftBurner.mesh.setEnabled(false);
		for (const b of ownBurners.values()) if (b && b !== next) b.mesh.setEnabled(false);
		burner = next;
		burner?.mesh.setEnabled(FOE_LOOKS[id].thrusters);
	}

	// Beat 7's breach: the torn hole with the city inside (#195), or the old
	// dark plane (`?breach=off`). The trigger is core (crossedPortal); this is
	// only what the player sees.
	const { center } = portal;
	const breachView = createBreach(scene, breach, {
		lowPower,
		reducedMotion,
		onMeshes,
		doors,
		portal
	});

	// A wave's other foes (#447): a pivot each, each model it wears (#448)
	// instanced off the intruder's once loaded (one draw call per part, shared
	// with the intruder).
	// Each has its own thrusters (#481), made with its pivot and pooled with it:
	// one small plume mesh and one draw call a foe, at most a wave's escorts.
	const escortPivots: {
		pivot: TransformNode;
		dressed: Map<FoeModelId, TransformNode>;
		worn: FoeModelId | null;
		burner: CraftBurner | null;
	}[] = [];
	function escortPivot(i: number, id: FoeModelId) {
		while (escortPivots.length <= i) {
			const k = escortPivots.length;
			const node = new TransformNode(`Escort pivot ${k}`, scene);
			node.rotationQuaternion = Quaternion.Identity();
			node.setEnabled(false);
			const plume =
				exhaust?.look && exhaust.craft(`Escort ${k}`, node, nozzles, exhaust.look[INTRUDER_CRAFT]);
			escortPivots.push({ pivot: node, dressed: new Map(), worn: null, burner: plume || null });
		}
		const escort = escortPivots[i]!;
		const source = dressOf(id);
		source.start();
		if (source.loaded && !escort.dressed.has(id)) {
			// A pod's copy is a clone, not instances: its template under the
			// intruder's pivot is hidden while the intruder wears another model.
			// The power armour's too once it has limbs (#2045): each escort poses its own.
			const copy = source.node.instantiateHierarchy(escort.pivot, {
				doNotInstantiate: FOE_LOOKS[id].source.kind === 'kit' || limbs.has(source.node)
			});
			if (copy) {
				const copied = rigCopy(source.node, copy as TransformNode);
				if (copied) legs.set(copy as TransformNode, copied);
				const rau = rigRauCopy(source.node, copy as TransformNode);
				if (rau) limbs.set(copy as TransformNode, rau);
				const meshes = copy.getChildMeshes(false);
				foeMeshes(meshes);
				escort.dressed.set(id, copy as TransformNode);
				escort.worn = null;
			}
		}
		if (escort.worn !== id && escort.dressed.has(id)) {
			escort.worn = id;
			for (const [k, n] of escort.dressed) n.setEnabled(k === id);
			// A model with its own thrusters (#1289) burns no craft plume on an escort.
			escort.burner?.mesh.setEnabled(FOE_LOOKS[id].thrusters && !FOE_LOOKS[id].nozzles);
		}
		return escort;
	}

	/**
	 * The endless boss in the Quadrono battalion's blue (#1831, spec §8.3): a node's
	 * map-less cel meshes (a kit item's) swapped to the blue variant while its foe
	 * is an ace, and back. Only reads the look; a mesh's list is made once.
	 */
	const paintMeshes = new WeakMap<TransformNode, AbstractMesh[]>();
	function paint(node: TransformNode | undefined, ace: boolean) {
		if (!node) return;
		let meshes = paintMeshes.get(node);
		if (!meshes) {
			meshes = node.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);
			paintMeshes.set(node, meshes);
		}
		const plain = foeCelMaterial(scene, null, undefined, 'plain');
		const blue = foeCelMaterial(scene, null, undefined, 'ace');
		const want = ace ? blue : plain;
		// Only the map-less cel meshes swap; a textured foe's own colour map (the Torrak's) is left alone.
		// The ace's shader is compiled with the city (`warmFoes`, #3026). Were it not, each mesh takes
		// it once compiled (#2458), keeping the plain paint meanwhile. Called every frame, so it lands.
		for (const mesh of meshes)
			if ((mesh.material === plain || mesh.material === blue) && mesh.material !== want)
				swapWhenReady([mesh], want);
	}

	/** A model hung and posed under its pivot: a walker, or a flyer on legs of its own (#1289, Miriya). */
	function posed(id: FoeModelId): boolean {
		const spec = FOE_LOOKS[id];
		return spec.stand !== null || (spec.source.kind === 'kit' && spec.rig !== null);
	}

	/** A pod on its legs (#448): upright whatever its flight said, bobbing with its stride. */
	function carry(
		node: TransformNode,
		hang: TransformNode | undefined,
		stand: number,
		look?: FoeLook
	) {
		const q = node.rotationQuaternion!;
		if (look && FOE_LOOKS[look.model].stand !== null) {
			// Yaw only: the forward, flattened.
			const fx = 2 * (q.x * q.z + q.w * q.y);
			const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
			if (Math.hypot(fx, fz) > 1e-6) {
				const yaw = Math.atan2(fx, fz);
				q.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
			}
		}
		if (!hang) return;
		hang.position.y = -stand + (look?.lift ?? 0);
		hang.rotation.z = look?.roll ?? 0;
		const rig = legs.get(hang);
		if (!rig) return;
		if (look?.legs) rig.pose(look.legs, look.gaze ?? 0, look.pitch ?? 0, look.tilt ?? 0);
		else rig.rest();
	}

	/**
	 * The boss on its feet (#1395, core/foes/bossMoves): the flying pose eased
	 * out of toward the scan's own upright one, by `upright`; its stride's dip
	 * on the pivot and its sway about its forward. Read only.
	 */
	const flying = new Quaternion(
		craft.alignment.x,
		craft.alignment.y,
		craft.alignment.z,
		craft.alignment.w
	);
	const forward = new Vector3(0, 0, 1);
	const upright = Quaternion.Identity();
	const sway = new Quaternion();
	function stand(look?: FoeLook) {
		const up = look?.upright ?? 0;
		const q = align.rotationQuaternion!;
		if (up <= 0) {
			q.copyFrom(flying);
			return;
		}
		Quaternion.SlerpToRef(flying, upright, up, q);
		Quaternion.RotationAxisToRef(forward, look?.roll ?? 0, sway);
		sway.multiplyToRef(q, q);
		pivot.position.y += look?.lift ?? 0;
	}

	/**
	 * The green Rau's body and limbs (#2045, core/foes/rauRig `rauLook`): its
	 * pivot turned from its flying pitch to the attitude its push gives it
	 * (so its plumes, hung off the pivot, turn with it), and its limbs posed.
	 * Without a pose (another model, `?raurig=off`, or the boss standing up
	 * on its feet, #1395) it keeps its fixed flying pitch and its limbs rest.
	 * Read only.
	 */
	const flyingInverse = Quaternion.Inverse(flying);
	const pitchAxis = new Vector3(1, 0, 0);
	const turnPitch = new Quaternion();
	const turnRoll = new Quaternion();
	const turnBy = new Quaternion();
	function attitude(node: TransformNode, dress: TransformNode | undefined, look?: FoeLook) {
		const rau =
			rauRig && look?.model === 'queadluun' && !(look.upright ?? 0) ? look.rau : undefined;
		const rig = dress ? limbs.get(dress) : undefined;
		if (!rau) {
			rig?.rest();
			return;
		}
		Quaternion.RotationAxisToRef(pitchAxis, rau.pitch, turnPitch);
		Quaternion.RotationAxisToRef(forward, rau.roll, turnRoll);
		// Out of the flying pitch, into its own: pitched, then banked.
		turnRoll.multiplyToRef(turnPitch, turnBy);
		turnBy.multiplyToRef(flyingInverse, turnBy);
		const q = node.rotationQuaternion!;
		q.multiplyToRef(turnBy, q);
		rig?.pose(rau);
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

	/**
	 * Places the intruder between two steps, its thrusters burning at `thrust`
	 * (0-1) and its feet at `feet` (#785).
	 */
	function pose(before: Vec3, now: Vec3, q: Quat, alpha: number, thrust: number, feet: number) {
		pivot.position.set(
			before.x + (now.x - before.x) * alpha,
			before.y + (now.y - before.y) * alpha,
			before.z + (now.z - before.z) * alpha
		);
		const dtMs = scene.getEngine().getDeltaTime();
		burner?.drive(thrust, dtMs);
		if (footJets) burner?.driveFeet(feet, dtMs);
		pivot.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
	}

	/** How hard a city foe's feet burn (#785): by its height and its climb over the last step. */
	function feetOf(before: Vec3, now: Vec3, walking: boolean): number {
		return footJetThrust(now.y, (now.y - before.y) / (STEP_MS / 1000), walking);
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
		warmFoes: () => warmFoePaints(scene),
		masked: breachView.masked,
		breachReady: breachView.ready,
		doors: (closed) => breachView.doors(closed),
		drawOverBreach: (meshes) => breachView.drawOver(meshes),
		breachEffects: (on) => breachView.effects(on),
		breachOpen: (on) => breachView.open(on),
		breachBurst: () => breachView.burst(),
		intruder: pivot,
		lead(before, now, orientation, alpha, moving, look) {
			wear(look?.model ?? 'queadluun');
			pivot.setEnabled(true);
			// In the city (#481): full in the air, moving or hovering.
			const walking = !!look?.walking;
			pose(
				before,
				now,
				orientation,
				alpha,
				walking ? 0 : foeThrust(moving, now.y, foeBurn),
				feetOf(before, now, walking)
			);
			if (look && FOE_LOOKS[look.model].source.kind === 'kit' && dressOf(look.model).loaded)
				paint(dressOf(look.model).node, !!look.ace);
			if (look && posed(look.model)) {
				const dress = dressOf(look.model);
				carry(pivot, dress.node, dress.stand, look);
			}
			attitude(pivot, align, look);
			stand(look);
		},
		intruderTarget() {
			return pivot.isEnabled(false) ? project(pivot.position) : null;
		},
		escorts(foes, alpha) {
			const dtMs = scene.getEngine().getDeltaTime();
			foes.forEach((foe, i) => {
				const model = foe.look?.model ?? 'queadluun';
				const escort = escortPivot(i, model);
				const node = escort.pivot;
				node.setEnabled(true);
				const walking = !!foe.look?.walking;
				escort.burner?.drive(walking ? 0 : foeThrust(foe.moving, foe.now.y, foeBurn), dtMs);
				if (footJets) escort.burner?.driveFeet(feetOf(foe.before, foe.now, walking), dtMs);
				node.position.set(
					foe.before.x + (foe.now.x - foe.before.x) * alpha,
					foe.before.y + (foe.now.y - foe.before.y) * alpha,
					foe.before.z + (foe.now.z - foe.before.z) * alpha
				);
				const q = foe.orientation;
				node.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
				if (model === 'queadluun') attitude(node, escort.dressed.get(model), foe.look);
				if (foe.look && FOE_LOOKS[model].source.kind === 'kit' && escort.dressed.has(model))
					paint(escort.dressed.get(model), !!foe.look.ace);
				if (foe.look && posed(model))
					carry(node, escort.dressed.get(model), dressOf(model).stand, foe.look);
			});
			for (let i = foes.length; i < escortPivots.length; i++)
				escortPivots[i]!.pivot.setEnabled(false);
		},
		project,
		update(previous, current, alpha) {
			wear(spaceModel);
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
			// In space there is no ground: the feet burn with the main thrust.
			const thrust = moving ? FOE_THRUST.full : FOE_THRUST.idle;
			pose(
				previous.intruder?.position ?? now.position,
				now.position,
				now.orientation,
				alpha,
				thrust,
				thrust
			);
			// In space it flies as it always has (#2045 is the city's): rigid, at its fixed pitch.
			limbs.get(align)?.rest();
			// The city's pose (#448, `carry`) on the shared pod model is undone too (#3944): legs at rest, no lift or roll.
			if (posed(spaceModel)) {
				const dress = dressOf(spaceModel);
				carry(pivot, dress.node, dress.stand);
			}
			stepGlintView(current);
		},
		markerTarget(state, way) {
			if (state.phase === 'entry') return project(way ?? center);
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
