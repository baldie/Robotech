/**
 * Whether the craft holds a pose (#795, #2230): its parts' places under its
 * alignment pivot and whether each shows, compared frame to frame. While
 * nothing moves against the pivot (flying straight, parked, standing, the
 * pilot out), what the parts draw can be baked once and drawn in a few calls
 * (the sun's shadow stand-in, lighting/standIn.ts; the city's shadow stand-in,
 * city/craftCaster.ts; the craft's snapshot, craftSnapshot.ts); the moment
 * anything moves (a transformation, the gear, the canopy, a part shown or
 * hidden) they draw live again, until the pose settles.
 *
 * A place is composed from the local transforms between the part and the
 * pivot, never from world matrices, so the pivot flying about leaves it
 * exactly as it was: compared bit for bit.
 */
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Node } from '@babylonjs/core/node';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Consecutive unchanged render frames required before baking a stand-in
 * (#2230). Gameplay steps on the fixed 60 Hz tick (`STEP_MS = 16.67 ms`), so
 * above 60 FPS (or under 60 Hz vsync jitter) 1–5 render frames routinely fall
 * between two simulation ticks with identical transforms. Waiting 10 frames
 * (~167 ms at 60 Hz, ~40 ms at 250 FPS) prevents mid-animation bake thrashing
 * while settling well inside benchmark and route warm-ups.
 */
export const POSE_SETTLE_FRAMES = 10;

const scratch = {
	r: new Quaternion(),
	local: new Matrix(),
	s: new Vector3(),
	min: new Vector3(),
	max: new Vector3()
};

/**
 * The leg a part hangs from, by its source bone's name (#218, #2230): the right
 * leg's bones end `.R_<n>`, the left's `.L_<n>` or `x.L_<n>`; the main gear
 * doors ride on the lower legs.
 */
export function legOf(name: string): 'R' | 'L' | null {
	if (name === 'GearDoor.MainR') return 'R';
	if (name === 'GearDoor.MainL') return 'L';
	if (!/LEG|Exhaust|twig|BrakeFlaps/.test(name)) return null;
	if (/\.R_\d+$/.test(name)) return 'R';
	if (/\.L_\d+$/.test(name)) return 'L';
	return null;
}

/**
 * Whether `node` hangs from one of the Veritech's leg pivots beneath `root`
 * (#2230): during Guardian and Battloid walking only leg parts swing, so the
 * upper-body parts (~85% of the craft) can remain merged and standing.
 */
export function isLegPart(node: Node, root: Node | null): boolean {
	let n: Node | null = node;
	while (n && n !== root) {
		if (legOf(n.name) !== null) return true;
		n = n.parent;
	}
	return false;
}

/**
 * A limb of the Veritech that is merged apart from the rest (#2230, #4077): the
 * legs, which walk; and on a craft that takes aim, the torso (`body`) and the
 * arms with the gun, each turning whole on a pivot, and the hips that stay.
 */
export type Limb = 'body' | 'leg' | 'arms' | 'hips';

interface Hung {
	readonly limb: Limb;
	/** The pivot it turns on, whole; null: it hangs from the craft's own root. */
	readonly on: TransformNode | null;
}

const hung = new WeakMap<AbstractMesh, Hung>();

/**
 * Tells the merges what turns as a Battloid takes aim (#4077), before they are
 * made: each merge hangs on the pivot its parts turn on, so it goes with the
 * aim and stands while it moves. Only the frames that bring the hands together
 * or part them draw the arms live.
 */
export function letBodyTurn(
	meshes: readonly AbstractMesh[],
	{ torso, arms }: { readonly torso: TransformNode; readonly arms: TransformNode }
): void {
	for (const m of meshes) {
		let on: TransformNode | null = null;
		for (let n: Node | null = m.parent; n && !on; n = n.parent)
			if (n === arms || n === torso) on = n as TransformNode;
		hung.set(m, { limb: on === arms ? 'arms' : on ? 'body' : 'hips', on });
	}
}

/** The limb `mesh` is on under `root`, and the pivot it turns on. */
export function limbOf(mesh: AbstractMesh, root: Node | null): Hung {
	if (isLegPart(mesh, root)) return { limb: 'leg', on: null };
	return hung.get(mesh) ?? { limb: 'body', on: null };
}

/** `meshes` by limb, in the order the limbs are met. */
export function splitLimbs(
	meshes: readonly AbstractMesh[],
	root: Node | null
): (Hung & { readonly meshes: AbstractMesh[] })[] {
	const out = new Map<Limb, Hung & { readonly meshes: AbstractMesh[] }>();
	for (const m of meshes) {
		const at = limbOf(m, root);
		const there = out.get(at.limb);
		if (there) there.meshes.push(m);
		else out.set(at.limb, { ...at, meshes: [m] });
	}
	return [...out.values()];
}

/**
 * Which way `gun`'s barrels point in the world, as last posed: along the rig's
 * nose (the glTF's -z) as the hand holding it is turned (#4077), not down the
 * bone's own axes, which the clip turns.
 */
export function barrelOf(gun: TransformNode, out: Vector3): Vector3 {
	const holds = (gun.parent as TransformNode).getWorldMatrix();
	Vector3.TransformNormalFromFloatsToRef(0, 0, -1, holds, out);
	return out.normalize();
}

/** The head's pivots, its lasers' with it (#2603): `Bone.Head_…`, `Bone.Head_Lasers_…`. */
export const HEAD_PART = /Bone\.Head_/;

const live = new WeakSet<AbstractMesh>();

/**
 * Keeps the head's parts out of every merge (#2603), before the merges are
 * made: a head that follows the aim moves most frames, and would otherwise
 * hold the whole upper body to live draws with it.
 */
export function keepHeadLive(meshes: readonly AbstractMesh[]): void {
	keepLive(meshes, HEAD_PART);
}

/** The wings' pivots (#2978), the missiles under them with them: `Bone.Wing.L.…`, `Bone.Wing.R.…`. */
export const WING_PART = /Bone\.Wing\.[LR]\./;

const hinges = new WeakMap<AbstractMesh, TransformNode>();

/**
 * Tells the merges the wings can sweep, their missiles with them (#3021),
 * before they are made. A sweep then never breaks up the rest of the craft: the
 * shadow copies hold each wing as a piece of its own on its hinge, which turns
 * whole, and the snapshot leaves the wings out only while they turn.
 */
export function letWingsSweep(meshes: readonly AbstractMesh[]): void {
	for (const m of meshes) {
		// The outermost match: the pivot the sweep turns.
		for (let n: Node | null = m.parent; n; n = n.parent) {
			if (WING_PART.test(n.name)) hinges.set(m, n as TransformNode);
		}
	}
}

/** The hinge of the wing `mesh` rides on, or null: not on a wing, or its wings never sweep (`letWingsSweep`). */
export function wingHinge(mesh: AbstractMesh): TransformNode | null {
	return hinges.get(mesh) ?? null;
}

/** The parts that ride on each sweeping wing, by its hinge, and the rest. */
export function splitWings(meshes: readonly AbstractMesh[]): {
	readonly rest: AbstractMesh[];
	readonly wings: ReadonlyMap<TransformNode, AbstractMesh[]>;
} {
	const rest: AbstractMesh[] = [];
	const wings = new Map<TransformNode, AbstractMesh[]>();
	for (const m of meshes) {
		const hinge = wingHinge(m);
		if (!hinge) rest.push(m);
		else if (wings.has(hinge)) wings.get(hinge)!.push(m);
		else wings.set(hinge, [m]);
	}
	return { rest, wings };
}

/**
 * Keeps the nose gear's leg out of every merge (#2980), as the head: only while
 * it can crouch. The rest of the craft then stays merged through the crouch, so
 * nothing is split or baked again just before the launch.
 */
export function keepNoseLegLive(meshes: readonly AbstractMesh[]): void {
	keepLive(meshes, /^Gear\.Nose$/);
}

/** The feet's pivots (#2979): the four tail nozzles, `Transform:Exhaust.UPPER.R_…` and so on. */
export const NOZZLE_PART = /Exhaust\.(UPPER|LOWER)x?\.[LR]_/;

/** Keeps the tail nozzles out of every merge, as the head: only while they can steer (#2979). */
export function keepNozzlesLive(meshes: readonly AbstractMesh[]): void {
	keepLive(meshes, NOZZLE_PART);
}

function keepLive(meshes: readonly AbstractMesh[], part: RegExp): void {
	for (const m of meshes) {
		for (let n: Node | null = m; n; n = n.parent) {
			if (part.test(n.name)) live.add(m);
		}
	}
}

/** Whether `mesh` always draws itself, never through a stand-in (`keepHeadLive`, `keepNozzlesLive`, `keepNoseLegLive`). */
export function isKeptLive(mesh: AbstractMesh): boolean {
	return live.has(mesh);
}

/**
 * Updates `mesh` (and its global sub-meshes) to the local axis-aligned bounds
 * accumulated during a vertex bake (#2230), avoiding `refreshBoundingInfo()`'s
 * full vertex and index rescan.
 */
export function applyBounds(
	mesh: Mesh,
	minX: number,
	minY: number,
	minZ: number,
	maxX: number,
	maxY: number,
	maxZ: number
): void {
	if (Number.isFinite(minX)) {
		scratch.min.set(minX, minY, minZ);
		scratch.max.set(maxX, maxY, maxZ);
	} else {
		scratch.min.set(0, 0, 0);
		scratch.max.set(0, 0, 0);
	}
	const info = mesh.getBoundingInfo();
	info.reConstruct(scratch.min, scratch.max, mesh.getWorldMatrix());
	if (mesh.subMeshes) {
		for (const sub of mesh.subMeshes) sub.setBoundingInfo(info);
	}
}

/**
 * `node`'s place under `root`, composed from the local transforms between;
 * false if one of them is not a plain position, rotation and scaling.
 */
export function placeUnder(node: Node, root: Node, out: Matrix): boolean {
	out.copyFrom(Matrix.IdentityReadOnly);
	let n: Node | null = node;
	while (n && n !== root) {
		const t = n as TransformNode;
		if (!t.position || !t.scaling) return false;
		if (t.billboardMode || t.infiniteDistance || !t.getPivotMatrix().isIdentity()) return false;
		const q = t.rotationQuaternion ?? Quaternion.FromEulerVectorToRef(t.rotation, scratch.r);
		Matrix.ComposeToRef(t.scaling, q, t.position, scratch.local);
		out.multiplyToRef(scratch.local, out);
		n = n.parent;
	}
	return n === root;
}

/** Whether a part draws: enabled, visible, whole. */
export function shows(mesh: AbstractMesh): boolean {
	return mesh.isEnabled() && mesh.isVisible && mesh.visibility === 1 && !mesh.isDisposed();
}

export interface PoseWatch {
	/** Counts up each time the pose changes. */
	readonly version: number;
	/** Frames the pose has held since it last changed (0: it changed this frame). */
	readonly held: number;
	/** Every part could be placed under the root. */
	readonly placeable: boolean;
	dispose(): void;
}

/** Watches `parts` under `root`, once a frame before the scene draws. */
export function watchPose(
	scene: Scene,
	root: TransformNode,
	parts: readonly AbstractMesh[]
): PoseWatch {
	const places = parts.map(() => new Float32Array(16).fill(NaN));
	const shown = parts.map(() => false);
	const m = new Matrix();
	const state = { version: 0, held: 0, placeable: true };
	const observer = scene.onBeforeRenderObservable.add(() => {
		let changed = false;
		state.placeable = true;
		parts.forEach((part, i) => {
			const on = shows(part);
			if (!placeUnder(part, root, m)) state.placeable = false;
			const place = places[i]!;
			let same = on === shown[i];
			for (let k = 0; same && k < 16; k++) same = place[k] === m.m[k];
			if (!same) {
				changed = true;
				shown[i] = on;
				place.set(m.m);
			}
		});
		if (changed) {
			state.version++;
			state.held = 0;
		} else state.held++;
	});
	return {
		get version() {
			return state.version;
		},
		get held() {
			return state.held;
		},
		get placeable() {
			return state.placeable;
		},
		dispose() {
			scene.onBeforeRenderObservable.remove(observer);
		}
	};
}
