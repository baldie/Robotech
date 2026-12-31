// The Cyclone, its rider and the armour it changes into, as one model (#3428): danyelon's
// bike and the rider on it (./cycloneModel) and DREAMTOYS' armour (./randModel, CREDITS.md),
// posed by ./cycloneSwap through the change. Once the armour stands, it is all that is drawn.
//
// It answers to all ./cycloneModel does, so its view tells it the same things. Without the
// armour's file, or with `?armour=old`, that model's own change and form are what is drawn.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { add, multiply, rotateVector, scale, slerp, type Quat } from '../../core/math';
import { createBladeArc } from './armBladeArc';
import { createArmourPanels } from './armourPanels';
import { swingAt } from './armBladeSwing';
import { RIDER_JOINTS, type RiderJoint } from './armouredRiderModel';
import { createRiderRig, RAND } from './armouredRiderMoves';
import { APART, flashOf, inLockOrder, showParts } from './cycloneFlash';
import { CycloneBurnPlugin } from './cycloneBurn';
import { nodeAt, repaint, type CycloneModel } from './cycloneModel';
import { PIPE_JOINTS, PIPE_TAIL, pipeOnBike, SLIM_PIPES, type PipeSide } from './cyclonePipes';
import { back, turnAbout, within, type JointAt } from './cycloneRider';
import { LEVEL_ROAD } from './ridePose';
import { STANDING, type StanceJoint, type StancePose } from './cycloneStance';
import {
	createSwap,
	flashAt,
	inParents,
	lockedAt,
	lockOf,
	LOCK_ORDER,
	placed,
	type Lock,
	type SizedAt
} from './cycloneSwap';
import { createRandModel } from './randModel';

// `view`: `?armour=old` brings back the form the Cyclone had before #3428, and its change.
export const pickNewArmour = (search: string): boolean =>
	new URLSearchParams(search).get('armour')?.trim().toLowerCase() !== 'old';

export interface CycloneSwapModel extends CycloneModel {
	/** How far behind the bike's own middle its rider sits, and so the armour stands (m). */
	readonly behind: number;
	/** The part of the armour a part of the bike goes for; null for a joint that holds none. */
	lock(part: string): Lock | null;
}

const NONE: Quat = { x: 0, y: 0, z: 0, w: 1 };
/** As it is before it has settled into its stance: what the change ends in. */
const RISEN: StancePose = { ...STANDING, settle: 0 };
const ARMOUR_JOINTS: readonly string[] = [...RIDER_JOINTS, 'pack', ...PIPE_JOINTS];
/** `there`, from `on`. */
const from = (on: JointAt, there: JointAt): JointAt => {
	const turn = back(on.turn);
	return within({ at: rotateVector(turn, scale(on.at, -1)), turn }, there);
};

const jointsOf = (nodes: ReadonlyMap<string, TransformNode>): StanceJoint[] =>
	[...nodes].map(([name, node]) => ({
		name,
		parent: node.parent && nodes.has(node.parent.name) ? node.parent.name : null,
		...nodeAt(node)
	}));
const put = (nodes: ReadonlyMap<string, TransformNode>, all: ReadonlyMap<string, SizedAt>) => {
	for (const [name, { at, turn, size }] of all) {
		const node = nodes.get(name)!;
		node.position.set(at.x, at.y, at.z);
		node.rotationQuaternion!.set(turn.x, turn.y, turn.z, turn.w);
		node.scaling.setAll(size);
	}
};

export function createCycloneSwapModel(
	scene: Scene,
	bare: CycloneModel,
	file: AssetContainer,
	/** Whether the bike wears the armour's exhaust pipes (#4276, ./cyclonePipes `pickNewPipes`), or its own. */
	newPipes = true
): CycloneSwapModel {
	const { bike, rider } = bare.nodes;
	const burns: CycloneBurnPlugin[] = [];
	const armour = createRandModel(scene, file, {
		own(paint) {
			const mine = repaint(paint);
			burns.push(new CycloneBurnPlugin(mine));
			return mine;
		}
	});
	armour.root.parent = bare.root;
	const suit = new Map(
		ARMOUR_JOINTS.map((name) => {
			const node = armour.root.getChildTransformNodes(false, (n) => n.name === name)[0];
			if (!node) throw new Error(`The armour has no joint ${name}`);
			return [name, node];
		})
	);

	// ---- how the bike and its rider are as made, and where its maker's change leaves them ----
	bare.ride(null, LEVEL_ROAD);
	bare.steer(0);
	bare.roll(0);
	bare.change(0);
	const made = { bike: jointsOf(bike), rider: jointsOf(rider) };
	bare.change(1);
	const ends = { bike: jointsOf(bike), rider: jointsOf(rider) };
	bare.change(0);
	const joints = jointsOf(suit);
	const inFile = placed(joints);
	const tail = placed(made.bike).get(PIPE_TAIL)!;
	/** Where the pipes are on the bike's tail. */
	const pipes = new Map<string, JointAt>(
		(newPipes ? PIPE_JOINTS : []).map((name) => [
			name,
			from(tail, pipeOnBike(name.slice(-1) as PipeSide, inFile.get(name)!))
		])
	);
	const swap = createSwap({ bikeEnd: ends.bike, riderEnd: ends.rider, armour: joints, pipes });
	const rig = createRiderRig(armour, RAND, {
		gun: 'L',
		launchers: false,
		// Far bigger than the rider's own (measured).
		sole: { toe: 0.44, heel: 0.24 }
	});
	const behind = -swap.seat(made.rider, rig.stance.at(RISEN)).z;

	// ---- the faces in the order they go ----
	const [bikeMesh, riderMesh] = [bare.bike[0] as Mesh, bare.rider[0] as Mesh];
	const [shell, light] = ['shell', 'flash'].map((n) =>
		armour.meshes.find((m) => m.name.endsWith(n))
	) as [Mesh, Mesh];
	const runs = {
		// Its own slim pipes, never drawn...
		bike: inLockOrder(bikeMesh, (j) => (newPipes && j === SLIM_PIPES ? APART : swap.lock(j))),
		rider: inLockOrder(riderMesh, (j) => lockOf(j, 'rider')),
		// ...and the armour's, always.
		armour: inLockOrder(shell, (j) => (pipes.has(j) ? APART : lockOf(j, 'armour')))
	};
	const flashes = [bikeMesh, riderMesh, shell].map((m) => flashOf(m.material!));
	const ALL = LOCK_ORDER.length;

	// ---- its gun's tip, from the joint it is on ----
	const tip = (() => {
		const at = light.getVerticesData(VertexBuffer.PositionKind)!;
		const sum = Vector3.Zero();
		for (let i = 0; i < at.length; i += 3) sum.addInPlaceFromFloats(at[i]!, at[i + 1]!, at[i + 2]!);
		return sum
			.scaleInPlace(3 / at.length)
			.subtractInPlace(armour.stands('lower_arm_L' as RiderJoint).at);
	})();

	// Its arm blade's one white arc (#3817), in the frame its joints are in.
	const arc = createBladeArc(scene, suit.get('hips')!.parent as TransformNode);
	// Its missiles' panels (#4088), on the housings outside its wheels.
	const panels = createArmourPanels(scene, suit.get('pack')!, armour.stands('chest').at);

	let turned = 0;
	let rides: Parameters<CycloneModel['ride']> | null = null;
	let rolled = 0;
	let changed = 0;
	let stood = false;

	/** The armour's joints in one another as it does `pose`. */
	const stanceOf = (pose: StancePose): Map<string, JointAt> => {
		const all = new Map(rig.stance.at(pose));
		for (const side of ['L', 'R'] as const) {
			// Its arms held clear of what comes up between them, easing off as the braced firing stance places both arms (#3695).
			const arm = all.get(`upper_arm_${side}`)!;
			// A skid has no brace, so its free arm keeps its clearance.
			const braced = (pose.brace ?? pose.aim) * (1 - (pose.skid ?? 0));
			const hold = 1 - (side === 'L' ? pose.aim : Math.max(braced, swingAt(pose.slash).held));
			const out = RAND.arms * (side === 'L' ? 1 : -1) * hold;
			all.set(`upper_arm_${side}`, {
				at: arm.at,
				turn: multiply(turnAbout({ x: 0, y: 0, z: 1 }, out), arm.turn)
			});
			const { turn } = all.get(`lower_leg_${side}`)!;
			const cap = joints.find((j) => j.name === `kneecap_${side}`)!;
			all.set(`kneecap_${side}`, {
				at: cap.at,
				turn: slerp(NONE, { x: -turn.x, y: -turn.y, z: -turn.z, w: turn.w }, 0.4)
			});
		}
		for (const { name, at, turn } of joints) if (pipes.has(name)) all.set(name, { at, turn });
		return all;
	};
	const show = (k: number) => {
		const on = lockedAt(k);
		showParts(shell, runs.armour, APART, on);
		showParts(riderMesh, runs.rider, on, ALL);
		showParts(bikeMesh, runs.bike, on, ALL);
		if (on < ALL) armour.glow('flash', 0);
		const now = flashAt(k);
		for (const f of flashes) {
			f.part = now ? LOCK_ORDER.indexOf(now.lock) : 0;
			f.glow = now?.glow ?? 0;
		}
	};
	/** Bike and rider as they are ridden, whatever the change had made of them. */
	const ridden = () => {
		for (const [nodes, was] of [
			[bike, made.bike],
			[rider, made.rider]
		] as const)
			put(nodes, new Map(was.map((j) => [j.name, { ...j, size: 1 }])));
		bare.ride(null, LEVEL_ROAD);
		bare.change(0);
		bare.steer(turned);
		if (rides) bare.ride(...rides);
		bare.roll(rolled);
	};
	/** The pipes on the bike's tail, as that is now. */
	const mount = () => {
		if (!pipes.size) return;
		const on = placed(jointsOf(bike)).get(PIPE_TAIL)!;
		const pack = placed(jointsOf(suit)).get('pack')!;
		for (const [name, at] of pipes)
			put(suit, new Map([[name, { ...from(pack, within(on, at)), size: 1 }]]));
	};
	const pose = (k: number, stance: ReadonlyMap<string, JointAt>) => {
		ridden();
		const at = swap.at(k, jointsOf(bike), jointsOf(rider), stance);
		put(bike, inParents(made.bike, at.bike));
		put(rider, inParents(made.rider, at.rider));
		put(suit, inParents(joints, at.armour));
	};
	const change = (k: number, stance = stanceOf(RISEN)) => {
		stood = false;
		arc.frame(undefined, null);
		panels.frame(undefined);
		if (k > 0) pose(k, stance);
		else if (changed > 0) {
			ridden();
			mount();
		}
		changed = k;
		show(k);
	};
	mount();
	show(0);
	return {
		...bare,
		behind,
		lock: swap.lock,
		arc: arc.mesh,
		meshes: [...bare.meshes, ...armour.meshes, panels.mesh],
		// Lost in armour, it is the armour that lies there (#2902).
		burn(k) {
			bare.burn(k);
			for (const b of burns) b.burnt = k;
		},
		mount() {
			if (changed === 0) mount();
		},
		joint: (name) => suit.get(name) ?? bare.joint(name),
		change: (k) => change(Math.min(1, Math.max(0, k))),
		stand(to, k = 1) {
			const stance = stanceOf(to);
			if (k < 1) return change(k, stance);
			const off = swap.seat(made.rider, stanceOf(RISEN));
			for (const [name, { at, turn }] of stance) {
				const node = suit.get(name)!;
				const { x, y, z } = name === 'hips' ? add(at, off) : at;
				node.position.set(x, y, z);
				node.rotationQuaternion!.set(turn.x, turn.y, turn.z, turn.w);
			}
			if (changed !== 1 || !stood) show(1);
			armour.glow('flash', to.kick > 0.5 ? 1 : 0);
			arc.frame(to.slash, off);
			panels.frame(to.salvo);
			changed = 1;
			stood = true;
		},
		muzzle() {
			if (!stood) return null;
			const arm = suit.get('lower_arm_L')!;
			// Moved since it was last drawn: every joint over it first.
			const chain: TransformNode[] = [];
			for (let n = arm as TransformNode | null; n; n = n.parent as TransformNode | null)
				chain.push(n);
			for (const n of chain.reverse()) n.computeWorldMatrix(true);
			const { x, y, z } = Vector3.TransformCoordinates(tip, arm.getWorldMatrix());
			return { x, y, z };
		},
		steer(k) {
			turned = k;
			bare.steer(k);
		},
		ride(pose, road) {
			rides = pose && [pose, road];
			// Part changed, it is posed as the change is.
			if (changed === 0) bare.ride(pose, road);
		},
		roll(metres) {
			rolled = metres;
			// Its wheels are on its back by then, or on the way there.
			if (changed === 0) bare.roll(metres);
		},
		dispose() {
			arc.dispose();
			panels.dispose();
			armour.dispose();
			bare.dispose();
		}
	};
}
