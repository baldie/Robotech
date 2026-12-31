// The Cyclone and its rider (#3068): danyelon's VR-052 (CREDITS.md), cut down by
// tools/assets/blender/cyclone.py, and EricBlend's CVR-3 suit on the joints its own
// rider came with (#3401, tools/pilot/suit.ts). Two skinned models, one draw a pass each, both
// with the clip `Change`: the motorcycle standing up as a Battloid round its
// rider. Both clips are in the bike's frame (y = 0 the road, front +z), so the
// two hang on one root and are scrubbed together, forward and back.
//
// The clip never moves `Steer` or the wheels: they are turned here, whatever the
// clip is doing. The paint is the maker's own (Taste.md, #277), in the cel bands
// every Veritech wears (#2839).
//
// Nothing here decides when: the caller says how far through the change, how far
// the bars are turned and how far the wheels have rolled.
//
// Its rider holds the bars wherever they are turned (cycloneRider.ts), and may
// get off (`seat`). What the town hangs on it, lamps and all, is cycloneView's.
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { celCraft } from '../craftCel';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { rotateVector, smoothstep, type Vec3 } from '../../core/math';
import { CYCLONE_MODEL, CYCLONE_RIDER_MODEL, modelRoot } from '../gameAssets';
import { tagWorld } from '../groups';
import { casting, castShadow } from '../shadowPolicy';
import { CycloneBurnPlugin } from './cycloneBurn';
import { dressCyclonePaint } from './cyclonePaint';
import { dressEarthHelmet } from './earthHelmet';
import { flashOf } from './cycloneFlash';
import { smudgeable, smudgesAt, wearSmudges } from './riderSmudges';
import { back, riderHold, type JointAt } from './cycloneRider';
import type { Boots } from './bigBoots';
import { LEVEL_ROAD, RIDE_JOINTS, riderLegs, SEATED, type RidePose, type Road } from './ridePose';
import { cycloneStance, type StanceJoint, type StancePose } from './cycloneStance';

/** The clip both files carry, and how long it runs (s). */
export const CHANGE_CLIP = 'Change';
export const CHANGE_SECONDS = 2.875;
/** The front wheel's turn at full lock (radians), the stand-in's too (cycloneStandIn). */
export const LOCK = 0.35;
/** The wheels' radius as made (m): how far a turn of one takes the bike. */
export const WHEEL_RADIUS = 0.37;

/** How much of the bars' turn, and of the rider's hold on them, is left `k` through the change: none past the first of it. */
export const barsIn = (k: number): number => 1 - smoothstep(0, 0.25, k);

/** The gun on its right forearm, and its tip once it has changed (m, measured: the player's right +x). */
const GUN = { part: 'Part.Arma002', tip: [0.78, 0.65, 0.87] } as const;

/** Room for every pose of the change (m, the bike's frame): the skin leaves the mesh's own box. */
const REACH = { lo: [-1.5, 0, -1.4], hi: [1.5, 2.6, 2.1] } as const;

export interface CycloneModels {
	readonly cyclone: AssetContainer;
	readonly rider: AssetContainer;
}

export const CYCLONE_URLS = {
	cyclone: `${modelRoot(CYCLONE_MODEL)}cyclone.glb`,
	rider: `${modelRoot(CYCLONE_RIDER_MODEL)}rider.glb`
} as const;

/** Both files, loaded side by side; `urls` is a test's. */
export async function loadCyclone(
	scene: Scene,
	urls: Readonly<Record<keyof CycloneModels, string>> = CYCLONE_URLS
): Promise<CycloneModels> {
	// The loader plays a file's first clip unless told not to (0 is its
	// GLTFLoaderAnimationStartMode.NONE), and the rider on foot stands as bound:
	// no clip may have touched them.
	const options = {
		pluginExtension: '.glb',
		pluginOptions: { gltf: { animationStartMode: 0 } }
	};
	const [cyclone, rider] = await Promise.all([
		LoadAssetContainerAsync(urls.cyclone, scene, options),
		LoadAssetContainerAsync(urls.rider, scene, options)
	]);
	return { cyclone, rider };
}

export interface CycloneModel {
	readonly root: TransformNode;
	readonly meshes: readonly AbstractMesh[];
	/** The machine's own mesh, and its rider's. */
	readonly bike: readonly AbstractMesh[];
	readonly rider: readonly AbstractMesh[];
	/** The machine's joints, and its rider's, by their names in the files. */
	readonly nodes: Readonly<Record<'bike' | 'rider', ReadonlyMap<string, TransformNode>>>;
	/** Its arm blade's white arc in armour (#3817): it casts nothing. Absent: it has no blade. */
	readonly arc?: AbstractMesh;
	/** Whether its rider is on it. They are, to begin with. */
	seat(on: boolean): void;
	/** 0 its own paint .. 1 burnt out: only of a model made `ofItsOwn`. */
	burn(k: number): void;
	/** Its rider's smudges for `harm` (#4072), gone as the armour closes round them (`armoured`): only of a model made `ofItsOwn`. */
	smudge(harm: number, armoured?: number): void;
	/** Puts what hangs on its tail back on it (#4276), after its parts were bent. Absent: nothing of another model's does. */
	mount?(): void;
	/** One of the machine's joints by its name in the file; null (and said so) where it has none. */
	joint(name: string): TransformNode | null;
	/** How far through the change: 0 the motorcycle .. 1 the Battloid. */
	change(k: number): void;
	/**
	 * On its feet (cycloneStance.ts), until `change` is called again: all the way
	 * changed, or `k` through it with that much (`share`) of its stance left.
	 */
	stand(pose: StancePose, k?: number, share?: number): void;
	/** The tip of its gun in the world as it stands; null until it does. */
	muzzle(): Vec3 | null;
	/** The bars: -1 left .. 1 right, the front wheel with them. */
	steer(k: number): void;
	/** How its rider moves on it (#4085), over `road`, and how far it is down on its wheels; null sat as made. */
	ride(pose: RidePose | null, road: Road): void;
	/** Has them ride in the armour's boots (#4277, ./bigBoots), each held at its foot's joint; what draws those sees to the rest. */
	wear(boots: Boots): void;
	/** How far (m) the bike has rolled ahead. */
	roll(metres: number): void;
	dispose(): void;
}

export interface CycloneModelOptions {
	/**
	 * One of the town's (#2910), not the show's: a paint of its own, that burns
	 * without the others', and a shadow its view sees to (cycloneShadow.ts).
	 */
	readonly ofItsOwn?: boolean;
}

/** `paint` over again, on the very same sheet: a clone of Babylon's own would load it twice. */
export function repaint(paint: PBRMaterial): PBRMaterial {
	const sheet = paint.albedoTexture;
	paint.albedoTexture = null;
	const own = paint.clone(`${paint.name}, its own`);
	paint.albedoTexture = sheet;
	own.albedoTexture = sheet;
	return own;
}

/** One figure from a file: its meshes dressed (`own`: each in a paint of its own, handed over), its clip held where `change` puts it. */
function figure(
	scene: Scene,
	from: AssetContainer,
	root: TransformNode,
	own?: (paint: PBRMaterial) => void
) {
	const made = from.instantiateModelsToScene((name) => name, false, { doNotInstantiate: true });
	for (const node of made.rootNodes) node.parent = root;
	const nodes = root.getChildTransformNodes(false);
	const meshes = root.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);
	for (const mesh of meshes) {
		mesh.isPickable = false;
		// 59 joints are more than a small device's vertex uniforms should hold.
		if (mesh.skeleton) mesh.skeleton.useTextureToStoreBoneMatrices = true;
		mesh.buildBoundingInfo(new Vector3(...REACH.lo), new Vector3(...REACH.hi));
	}
	tagWorld(meshes);
	const paints: PBRMaterial[] = [];
	if (own) {
		for (const mesh of meshes) {
			if (!(mesh.material instanceof PBRMaterial)) continue;
			const paint = repaint(mesh.material);
			paints.push(paint);
			own(paint);
			mesh.material = paint;
		}
		casting(meshes);
	} else castShadow(scene, meshes);
	celCraft(meshes);
	// Before it is ever drawn: a paint takes no plugin after (#3428).
	for (const mesh of meshes) if (mesh.material) flashOf(mesh.material);
	const clip: AnimationGroup | undefined = made.animationGroups.find((g) => g.name === CHANGE_CLIP);
	if (!clip) console.warn(`Cyclone: no '${CHANGE_CLIP}' clip in ${meshes[0]?.name ?? 'the model'}`);
	return {
		nodes,
		meshes,
		clip,
		dispose() {
			made.dispose();
			for (const paint of paints) paint.dispose(false, false);
		}
	};
}

/** Scrubs `clip` to `k` of its length without letting it play. */
function scrub(clip: AnimationGroup, k: number): void {
	const at = clip.from + (clip.to - clip.from) * Math.min(1, Math.max(0, k));
	if (!clip.isStarted) {
		clip.start(false, 1, clip.from, clip.to);
		clip.pause();
	}
	clip.goToFrame(at);
}

/** Where a node stands in its parent, as plain records. */
export function nodeAt(node: TransformNode): JointAt {
	const { x, y, z } = node.position;
	const q = node.rotationQuaternion ?? Quaternion.Identity();
	return { at: { x, y, z }, turn: { x: q.x, y: q.y, z: q.z, w: q.w } };
}

/** Every joint of both figures, each in the nearest one over it; what hangs on neither, in the model. */
function stanceJoints(joints: ReadonlyMap<string, TransformNode>): StanceJoint[] {
	return [...joints].map(([name, node]) => ({
		name,
		parent: node.parent && joints.has(node.parent.name) ? node.parent.name : null,
		...nodeAt(node)
	}));
}

const named = (nodes: readonly TransformNode[], is: (name: string) => boolean) =>
	new Map(nodes.filter((n) => is(n.name)).map((n) => [n.name, n]));

export function createCycloneModel(
	scene: Scene,
	from: CycloneModels,
	{ ofItsOwn = false }: CycloneModelOptions = {}
): CycloneModel {
	const root = new TransformNode('Cyclone model', scene);
	const burns: CycloneBurnPlugin[] = [];
	const bike = figure(
		scene,
		from.cyclone,
		root,
		ofItsOwn ? (paint) => burns.push(new CycloneBurnPlugin(paint)) : undefined
	);
	dressCyclonePaint(bike.meshes, 'cyclone');
	const seat = new TransformNode('Cyclone rider', scene);
	seat.parent = root;
	const rider = figure(
		scene,
		from.rider,
		seat,
		ofItsOwn ? (paint) => smudgeable(paint) : undefined
	);
	dressEarthHelmet(rider.meshes, 'cvr3');
	const clips = [bike.clip, rider.clip].filter((c) => c !== undefined);
	/** A joint the clip leaves alone, turned about one of its own axes from where it rests. */
	const joint = (name: string): TransformNode | null => {
		const node = bike.nodes.find((n) => n.name === name) ?? null;
		if (!node) console.warn(`Cyclone: the model has no joint ${name}`);
		return node;
	};
	const free = (name: string, axis: Vector3) => {
		const node = joint(name);
		if (!node) return () => {};
		const rest = node.rotationQuaternion?.clone() ?? Quaternion.Identity();
		const turn = new Quaternion();
		node.rotationQuaternion = rest.clone();
		return (angle: number) => {
			Quaternion.RotationAxisToRef(axis, angle, turn);
			rest.multiplyToRef(turn, node.rotationQuaternion!);
		};
	};
	const bars = free('Steer', Vector3.Up());
	const wheels = [free('Wheel.Front', Vector3.Right()), free('Wheel.Rear', Vector3.Right())];
	let changed = 0;
	let turned = 0;
	const restOf = () => new Map(rider.nodes.map((n) => [n.name, nodeAt(n)]));
	/** Stood on their soles, before the clip has touched them. */
	const bound = restOf();
	clips.forEach((clip) => scrub(clip, 0));
	const sat = restOf();
	const legs = riderLegs(sat, bound);
	// The rider's hold on the bars, from where the clip's first frame seats them.
	const steer = bike.nodes.find((n) => n.name === 'Steer');
	const hold =
		steer &&
		riderHold({
			rest: sat,
			bars: nodeAt(steer)
		});
	if (!hold) console.warn('Cyclone: the rider has no hold on the bars');
	const limbs = new Map(rider.nodes.map((n) => [n.name, n]));
	const held = new Quaternion();
	let riding: { readonly pose: RidePose; readonly road: Road } | null = null;
	let boots: Boots | null = null;
	/** Whether their hips and legs are off where they were made. */
	let moved = false;
	/** Their hips and legs back where they were made: the clip moves only some of them. */
	const settle = () => {
		if (!moved) return;
		moved = false;
		for (const name of RIDE_JOINTS) {
			const [node, was] = [limbs.get(name), sat.get(name)];
			if (!node || !was) continue;
			node.position.set(was.at.x, was.at.y, was.at.z);
			node.rotationQuaternion?.set(was.turn.x, was.turn.y, was.turn.z, was.turn.w);
		}
	};
	// Down on its wheels (#4085): all of it, and the two hubs back up by as much.
	const hubs = ['Hub.Front', 'Hub.Rear'].flatMap((name) => {
		const node = joint(name);
		if (!node) return [];
		const over = node.parent instanceof TransformNode ? node.parent : null;
		// (Straight up, in whatever each hangs from: the steering is raked.)
		const up = { x: 0, y: 1, z: 0 };
		const turn = over && over.name === 'Steer' ? back(nodeAt(over).turn) : null;
		return [{ node, at: node.position.clone(), up: turn ? rotateVector(turn, up) : up }];
	});
	let squashed = 0;
	const squash = (by: number) => {
		if (by === squashed) return;
		squashed = by;
		root.position.y = -by;
		for (const { node, at, up } of hubs)
			node.position.set(at.x + up.x * by, at.y + up.y * by, at.z + up.z * by);
	};
	/** Their hands let go of the bars over the first of the change, and take them over the last of it (#3298). */
	const grip = () => {
		const share = barsIn(changed);
		if (!hold || !share) return;
		const on = riding && legs ? legs.at(riding.pose, riding.road, boots) : null;
		if (on) {
			moved = true;
			for (const [name, { at, turn }] of on.joints) {
				const node = limbs.get(name)!;
				// Seated outright, then over to what the clip has done as the hold lets go (#4158).
				const to = node.rotationQuaternion ?? new Quaternion();
				node.position.set(
					node.position.x + (at.x - node.position.x) * share,
					node.position.y + (at.y - node.position.y) * share,
					node.position.z + (at.z - node.position.z) * share
				);
				node.rotationQuaternion = Quaternion.SlerpToRef(
					to,
					held.copyFromFloats(turn.x, turn.y, turn.z, turn.w),
					share,
					to
				);
			}
		}
		for (const [name, q] of hold.at(-turned * LOCK, turned, on?.body)) {
			const at = limbs.get(name)?.rotationQuaternion;
			if (at) Quaternion.SlerpToRef(at, held.copyFromFloats(q.x, q.y, q.z, q.w), share, at);
		}
	};
	grip();
	// How it stands, from where the change's last moment leaves every joint: worked out the first time it does.
	let stance: ReturnType<typeof cycloneStance> | undefined;
	let stood = false;
	// (Not the loader's own root over each, which turns the file's frame to the scene's.)
	const joints = new Map(
		[...bike.nodes, ...rider.nodes].filter((n) => n.name !== '__root__').map((n) => [n.name, n])
	);
	const put = (all: Iterable<readonly [string, JointAt]>) => {
		for (const [name, { at, turn }] of all) {
			const node = joints.get(name)!;
			node.position.set(at.x, at.y, at.z);
			(node.rotationQuaternion ??= new Quaternion()).set(turn.x, turn.y, turn.z, turn.w);
		}
	};
	/** Where the change leaves every joint: put back as it starts to fold, for the clip moves only some of them. */
	let folded: readonly (readonly [string, JointAt])[] = [];
	/** The gun's tip in the gun's own joint, found as the change leaves it. */
	let tip: Vector3 | null = null;
	const gun = joints.get(GUN.part);
	const stand = (pose: StancePose, k = 1, share = 1) => {
		riding = null;
		settle();
		squash(0);
		if (stance === undefined) {
			clips.forEach((clip) => scrub(clip, 1));
			if (gun) {
				const over = root.computeWorldMatrix(true);
				const [x, y, z] = GUN.tip;
				const at = Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, over, new Vector3());
				for (const n of joints.values()) n.computeWorldMatrix(true);
				tip = Vector3.TransformCoordinates(at, gun.computeWorldMatrix(true).clone().invert());
			}
			const all = stanceJoints(joints);
			folded = all.map((j) => [j.name, j]);
			stance = cycloneStance(all);
			if (!stance) console.warn('Cyclone: the model has no legs to stand on');
		}
		changed = k;
		stood = true;
		const all = stance?.at(pose);
		if (!all) return;
		if (share >= 1) return put(all);
		put(folded);
		clips.forEach((clip) => scrub(clip, k));
		for (const [name, { at, turn }] of all) {
			const node = joints.get(name)!;
			const to = held.copyFromFloats(turn.x, turn.y, turn.z, turn.w);
			node.position.scaleInPlace(1 - share);
			node.position.addInPlaceFromFloats(at.x * share, at.y * share, at.z * share);
			const from = (node.rotationQuaternion ??= new Quaternion());
			Quaternion.SlerpToRef(from, to, share, from);
		}
	};
	return {
		root,
		meshes: [...bike.meshes, ...rider.meshes],
		bike: bike.meshes,
		rider: rider.meshes,
		nodes: {
			bike: named(bike.nodes, (n) => /^(Part\.|Steer|Hub|Wheel)/.test(n)),
			rider: named(
				rider.nodes,
				(n) => n === 'hips' || limbs.get(n)!.isDescendantOf(limbs.get('hips')!)
			)
		},
		seat: (on) => seat.setEnabled(on),
		smudge(harm, armoured) {
			const worn = smudgesAt(harm, armoured);
			for (const { material } of rider.meshes) if (material) wearSmudges(material, worn);
		},
		burn: (k) => burns.forEach((b) => (b.burnt = k)),
		joint,
		change(k) {
			changed = k;
			if (stood) put(folded);
			stood = false;
			settle();
			clips.forEach((clip) => scrub(clip, k));
			grip();
		},
		stand,
		muzzle() {
			if (!stood || !gun || !tip) return null;
			// Moved since it was last drawn: every joint over it first.
			const chain: TransformNode[] = [];
			for (let n = gun as typeof gun | null; n; n = n.parent as typeof gun | null) chain.push(n);
			for (const n of chain.reverse()) n.computeWorldMatrix(true);
			const { x, y, z } = Vector3.TransformCoordinates(tip, gun.getWorldMatrix());
			return { x, y, z };
		},
		// The file's left is +x: a turn to the right is a negative one about up.
		steer(k) {
			bars(-k * LOCK);
			turned = k;
			grip();
		},
		ride(pose, road) {
			if (!pose && !riding) return;
			// In big boots there is no pose they were made in: sat still is one of these too.
			riding = pose ? { pose, road } : boots && { pose: SEATED, road: LEVEL_ROAD };
			squash(pose?.squash ?? 0);
			if (!riding) settle();
			grip();
		},
		wear(worn) {
			boots = worn;
			riding ??= { pose: SEATED, road: LEVEL_ROAD };
			grip();
		},
		roll: (metres) => wheels.forEach((spin) => spin((metres / WHEEL_RADIUS) % (Math.PI * 2))),
		dispose() {
			bike.dispose();
			rider.dispose();
			root.dispose();
		}
	};
}

/** The rider without the Cyclone: standing on their soles at the root, arms out, as bound. */
export function createRiderAlone(
	scene: Scene,
	from: CycloneModels
): { readonly root: TransformNode; readonly meshes: readonly AbstractMesh[]; dispose(): void } {
	const root = new TransformNode('Cyclone rider alone', scene);
	const { dispose, meshes } = figure(scene, from.rider, root);
	dressEarthHelmet(meshes, 'cvr3');
	return {
		root,
		meshes,
		dispose() {
			dispose();
			root.dispose();
		}
	};
}
