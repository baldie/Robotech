import { modelRoot } from './gameAssets';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { ImportMeshAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { Quat, Vec3 } from '../core/math';
import { SDF1_BREACH } from '../core/mission/breach';
import type { MissionState } from '../core/mission/sequencer';
import type { Projected } from '../ui/hud/targetMarker';
import { tagWorld } from './groups';
import { createBreach } from './breach';
import { DEFAULT_BREACH, type BreachLook } from '../core/breach/look';
import { CRAFTS, INTRUDER_CRAFT } from '../core/craft';
import type { Exhaust } from './exhaust';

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
}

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
		intruder = true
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

	const world = new Vector3();
	const out = new Vector3();
	function project(p: Vec3): Projected {
		world.set(p.x, p.y, p.z);
		Vector3.TransformCoordinatesToRef(world, scene.getViewMatrix(), out);
		const behind = out.z <= 0;
		Vector3.TransformCoordinatesToRef(world, scene.getTransformMatrix(), out);
		return { x: out.x, y: out.y, behind };
	}

	/** Places the intruder between two steps; full thrust while it flies, a low burn while it waits. */
	function pose(before: Vec3, now: Vec3, q: Quat, alpha: number, moving: boolean) {
		pivot.position.set(
			before.x + (now.x - before.x) * alpha,
			before.y + (now.y - before.y) * alpha,
			before.z + (now.z - before.z) * alpha
		);
		if (burner) burner.drive(moving ? 0.75 : 0.2, scene.getEngine().getDeltaTime());
		pivot.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
	}

	return {
		loaded,
		masked: breachView.masked,
		breachReady: breachView.ready,
		doors: (closed) => breachView.doors(closed),
		drawOverBreach: (meshes) => breachView.drawOver(meshes),
		breachEffects: (on) => breachView.effects(on),
		intruder: pivot,
		lead(before, now, orientation, alpha, moving) {
			startLoad();
			pivot.setEnabled(true);
			pose(before, now, orientation, alpha, moving);
		},
		intruderTarget() {
			return pivot.isEnabled(false) ? project(pivot.position) : null;
		},
		update(previous, current, alpha) {
			startLoad();
			const now = current.intruder;
			pivot.setEnabled(!!now?.visible);
			if (!now?.visible) return;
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
				moving
			);
		},
		markerTarget(state) {
			if (state.phase === 'entry') return project(center);
			if (state.phase !== 'contact' && state.phase !== 'chase') return null;
			return project(pivot.position);
		}
	};
}
