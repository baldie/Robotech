/**
 * The New Veritech (#4282): two other models' parts hung on the pivots of today's
 * Veritech, so its clip and everything that moves it (render/transform.ts) move them, and a third's gun (#4386).
 *
 * Runs on the baked hero, at its size and place: today's hull and gun go, its gear,
 * missiles, cockpit, pilot and glass stay, and the parts tools/assets/blender/new_veritech.py
 * cut and gu11.py fitted go in. A part both models have hangs twice, under `New:F:<part>` (the fighter's) and
 * `New:B:<part>` (the battloid's); render/partSwap.ts shows one of the two. Beside each is an
 * empty node, `New:F:<part>@<seconds>`: when in the clip the part changes over, and the
 * stretch and shift that bring it to the other's size there.
 */
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Accessor, Document, Node, NodeIO, Primitive } from '@gltf-transform/core';
import {
	dedup,
	joinPrimitives,
	mergeDocuments,
	prune,
	unpartition
} from '@gltf-transform/functions';

export interface Graft {
	/** Files of parts, relative to the repo root, and the name each one's credit has beside the game's copy. */
	readonly parts: readonly { readonly file: string; readonly credit: string }[];
	/** The longest side of the parts' own paint; what stays of the baked model keeps the variant's `maxTextureSize`. */
	readonly maxTextureSize: number;
	/** What stays of the baked model: a pivot, and the materials kept on it (all of them without). */
	readonly keep: readonly { readonly pivot: RegExp; readonly only?: readonly string[] }[];
	/** The cockpit, made to fit the new nose: how it is scaled, about where, and what it takes along. */
	readonly cockpit: Cockpit;
	readonly grip: Grip;
}

/**
 * Where the gun is all through the clip (#4386). Today's clip flies it loose under the body, through
 * the legs and both forearms, then lays it through the hand. Here it stays under the wing, as the
 * Fighter has it, until the arm swings round beside it; it drops clear of the wing into the fist,
 * and the hand carries it from there. Its turn in the hand changes only while the craft stands up;
 * from then on its turn is the clip's own.
 */
export interface Grip {
	readonly gun: RegExp;
	readonly hand: RegExp;
	/** How much bigger the gun is drawn than its part was cut (#4479). The game reads it off the pivot's own scale. */
	readonly size: number;
	/** How far (metres) its pivot goes under the wing at that size, off where today's clip has it: the barrels still end in one place. */
	readonly stow: readonly [number, number, number];
	/** Seconds in the clip: the gun leaves the wing, and the hand has it. */
	readonly taken: readonly [number, number];
	/** How far (metres) it dips on its way from the one to the other, to clear the wing. */
	readonly dip: number;
	/** Seconds in the clip between which the gun's turn is the hand's: from as a Guardian's, to as a Battloid's. */
	readonly rises: readonly [number, number];
	/** The gun's pivot off the hand's, in the hand's own frame (metres). */
	readonly at: readonly [number, number, number];
	/** The same as the hand first has it, still closing, and the seconds in the clip between which it settles to `at` (#4479). */
	readonly caught: {
		readonly at: readonly [number, number, number];
		readonly settles: readonly [number, number];
	};
}

export interface Cockpit {
	readonly pivot: RegExp;
	/** The part its nodes go away with. */
	readonly part: string;
	readonly size: number;
	/** The point (metres, as baked) it is scaled about, and where that point goes. */
	readonly from: readonly [number, number, number];
	readonly to: readonly [number, number, number];
	/** Faces of one of its materials that belong with another's: the pilot's gloves, of the gears' grey. */
	readonly gather: {
		readonly material: string;
		readonly into: string;
		readonly min: readonly [number, number, number];
		readonly max: readonly [number, number, number];
	};
}

const NEW = 'New:';
const APART = 'Apart';

/** Keeps only the faces of `prim` whose every corner is in the box. */
function cutToBox(prim: Primitive, inside: (p: readonly number[]) => boolean): number {
	const place = prim.getAttribute('POSITION')!;
	const index = prim.getIndices()!;
	const faces: number[] = [];
	const p = [0, 0, 0];
	for (let i = 0; i < index.getCount(); i += 3) {
		const corners = [0, 1, 2].map((k) => index.getScalar(i + k));
		if (corners.every((c) => inside(place.getElement(c, p)))) faces.push(...corners);
	}
	prim.setIndices(index.clone().setArray(new Uint32Array(faces)));
	return faces.length / 3;
}

/** The hero's own frame, and its pivots. */
function rigOf(doc: Document, graft: Graft) {
	const root = doc
		.getRoot()
		.listNodes()
		.find((n) => n.getName() === 'AssetRoot');
	if (!root) throw new Error('graft: the model is not at its size yet (no AssetRoot)');
	const pivots = root.listChildren();
	const cockpit = pivots.find((n) => graft.cockpit.pivot.test(n.getName()));
	if (!cockpit) throw new Error('graft: the model has no cockpit');
	return { scale: root.getScale()[0]!, shift: root.getTranslation(), pivots, cockpit };
}

/**
 * Takes today's hull off, all but what `graft` keeps. The cockpit's pieces each get a node of
 * their own over them, so no join makes one of them: the pilot leaves the seat and the glass opens.
 */
export function stripHero(doc: Document, graft: Graft): number {
	const { scale, shift, pivots, cockpit } = rigOf(doc, graft);
	const materialOf = (node: Node) => {
		const prims = node.getMesh()?.listPrimitives() ?? [];
		if (prims.length !== 1) throw new Error(`graft: '${node.getName()}' is not one material`);
		return prims[0]!.getMaterial()?.getName() ?? '';
	};

	// The gloves off the gears' grey, before the rest of that goes.
	const { gather } = graft.cockpit;
	const pick = (name: string) => cockpit.listChildren().find((n) => materialOf(n) === name);
	const from = pick(gather.material)?.getMesh()?.listPrimitives()[0];
	const into = pick(gather.into)?.getMesh();
	if (!from || !into) throw new Error('graft: the cockpit has not what it gathers');
	const at = cockpit.getTranslation();
	const metres = (p: readonly number[], i: number) => (p[i]! + at[i]!) * scale + shift[i]!;
	const gloves = from.clone();
	const faces = cutToBox(gloves, (p) =>
		[0, 1, 2].every((i) => metres(p, i) >= gather.min[i]! && metres(p, i) <= gather.max[i]!)
	);
	if (faces === 0) throw new Error('graft: nothing is in the box the cockpit gathers');
	const old = into.listPrimitives()[0]!;
	for (const prim of [gloves, old])
		for (const name of prim.listSemantics())
			if (name !== 'POSITION' && name !== 'NORMAL') prim.setAttribute(name, null);
	gloves.setMaterial(old.getMaterial());
	into.addPrimitive(joinPrimitives([old, gloves])).removePrimitive(old);

	let kept = 0;
	for (const pivot of pivots) {
		const rule = graft.keep.find((k) => k.pivot.test(pivot.getName()));
		for (const node of pivot.listChildren()) {
			if (rule && (!rule.only || rule.only.includes(materialOf(node)))) kept++;
			else node.dispose();
		}
	}
	for (const node of cockpit.listChildren()) {
		const apart = doc.createNode(APART);
		cockpit.addChild(apart);
		apart.addChild(node);
	}
	return kept;
}

/** How far `t` is from `from` to `to`, eased at both ends. */
const eased = ([from, to]: readonly [number, number], t: number) => {
	const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
	return k * k * (3 - 2 * k);
};

/** Makes the gun its size, and keeps it under the wing, then in the hand, all through the clip. Returns how many keys the hand has it for. */
export function holdGun(doc: Document, graft: Graft): number {
	const { gun, hand, size, stow, taken, dip, rises, at: grip, caught: loose } = graft.grip;
	const { scale, pivots } = rigOf(doc, graft);
	const pod = pivots.find((n) => gun.test(n.getName()));
	if (!pod) throw new Error('graft: the model has no gun');
	pod.setScale([size, size, size]);
	const channels = doc
		.getRoot()
		.listAnimations()
		.flatMap((a) => a.listChannels());
	const track = (name: RegExp, path: string) => {
		const sampler = channels
			.find((c) => name.test(c.getTargetNode()?.getName() ?? '') && c.getTargetPath() === path)
			?.getSampler();
		if (!sampler) throw new Error(`graft: the clip has no ${path} for ${name}`);
		return sampler;
	};
	const places = track(gun, 'translation');
	const turns = track(gun, 'rotation');
	const [at, turn] = [track(hand, 'translation'), track(hand, 'rotation')];
	const times = places.getInput()!;
	for (const other of [turns, at, turn])
		if (String(other.getInput()!.getArray()) !== String(times.getArray()))
			throw new Error('graft: the gun and the hand are not keyed at the same times');
	// Its own copies: another part's track may share the numbers.
	const [place, way] = [places.getOutput()!.clone(), turns.getOutput()!.clone()];
	const vec = (a: Accessor, i: number) => Vector3.FromArray(a.getElement(i, []));
	const quat = (a: Accessor, i: number) => Quaternion.FromArray(a.getElement(i, []));
	/** The gun's turn in the hand's frame, at key `i`. */
	const inHand = (i: number) => quat(turn.getOutput()!, i).conjugate().multiply(quat(way, i));
	const keyAt = (t: number) => [...times.getArray()!].findIndex((x) => x >= t - 1e-3);
	const [from, to] = [inHand(keyAt(rises[0])), inHand(keyAt(rises[1]))];
	const off = (t: number) =>
		Vector3.Lerp(
			Vector3.FromArray(loose.at),
			Vector3.FromArray(grip),
			eased(loose.settles, t)
		).scaleInPlace(1 / scale);
	/** Where the hand has the gun, and how it is turned there, at key `i`. */
	const held = (i: number) => {
		const wrist = quat(turn.getOutput()!, i);
		return {
			at: off(times.getScalar(i)).applyRotationQuaternion(wrist).add(vec(at.getOutput()!, i)),
			way: wrist.multiply(Quaternion.Slerp(from, to, eased(rises, times.getScalar(i))))
		};
	};
	const under = Vector3.FromArray(stow).scaleInPlace(1 / scale);
	const stowed = { at: vec(place, 0).addInPlace(under), way: quat(way, 0) };
	// And so at rest, with no clip playing.
	pod.setTranslation(stowed.at.asArray());
	const caught = held(keyAt(taken[1]));
	let carried = 0;
	for (let i = 0; i < times.getCount(); i++) {
		const t = times.getScalar(i);
		const k = eased(taken, t);
		if (k === 1) {
			const now = held(i);
			place.setElement(i, now.at.asArray());
			if (t < rises[1]) way.setElement(i, now.way.normalize().asArray());
			carried++;
			continue;
		}
		const on = Vector3.Lerp(stowed.at, caught.at, k);
		on.y -= (4 * k * (1 - k) * dip) / scale;
		place.setElement(i, on.asArray());
		way.setElement(i, Quaternion.Slerp(stowed.way, caught.way, k).normalize().asArray());
	}
	places.setOutput(place);
	turns.setOutput(way);
	return carried;
}

/** Hangs the parts, and puts the cockpit in the new nose. Returns how many meshes went on. */
export async function hangParts(
	doc: Document,
	io: NodeIO,
	paths: readonly string[],
	graft: Graft
): Promise<number> {
	const { scale, shift, pivots, cockpit } = rigOf(doc, graft);
	const pivotOf = (name: string) => {
		const pivot = pivots.find((n) => n.getName() === name);
		if (!pivot) throw new Error(`graft: the model has no pivot '${name}'`);
		return pivot;
	};

	// Metres as baked, into a pivot's own frame: `stretch` and `move` as its child has them.
	const childOf = (
		pivot: Node,
		stretch: readonly number[],
		move: readonly number[],
		child: Node
	): Node => {
		const home = pivot.getTranslation();
		return child
			.setScale([stretch[0]!, stretch[1]!, stretch[2]!])
			.setTranslation(
				[0, 1, 2].map(
					(i) =>
						(stretch[i]! * shift[i]! + move[i]! - shift[i]!) / scale + (stretch[i]! - 1) * home[i]!
				) as [number, number, number]
			);
	};
	const { size, from: a, to: b, part } = graft.cockpit;
	const fitted = [0, 1, 2].map((i) => b[i]! - size * a[i]!);
	const holders = new Map<string, Node>();
	const holderOf = (pivot: Node, which: string, name: string) => {
		const id = `${NEW}${which}:${name}`;
		const holder = holders.get(id) ?? doc.createNode(id);
		if (!holders.has(id)) pivot.addChild(holder);
		holders.set(id, holder);
		return holder;
	};

	let hung = 0;
	for (const path of paths) {
		const source = await io.read(path);
		const map = mergeDocuments(doc, source);
		for (const from of source.getRoot().listNodes()) {
			const node = map.get(from) as Node;
			const [name, which, swapped, what] = from.getName().split('|') as [
				string,
				string,
				string,
				string
			];
			const pivot = pivotOf(name);
			if (what === 'at') {
				const when = (from.getExtras() as { at: number }).at;
				const move = childOf(pivot, from.getScale(), from.getTranslation(), node);
				pivot.addChild(move.setName(`${NEW}${which}:${swapped}@${when}`).setExtras({}));
				continue;
			}
			// The vertices are metres as baked; a mesh's own node keeps none of that.
			const home = pivot.getTranslation();
			for (const prim of node.getMesh()!.listPrimitives()) {
				const place = prim.getAttribute('POSITION')!;
				const p = [0, 0, 0];
				for (let v = 0; v < place.getCount(); v++) {
					place.getElement(v, p);
					place.setElement(
						v,
						p.map((x, i) => (x - shift[i]!) / scale - home[i]!)
					);
				}
			}
			// A part only one of the models has just hangs there.
			const on = which === 'A' ? pivot : holderOf(pivot, which, swapped);
			on.addChild(node.setName(`${NEW}${which}:${swapped}.${what}`));
			hung++;
		}
		for (const scene of map.values()) if (scene.propertyType === 'Scene') scene.dispose();
	}

	const seat = holderOf(cockpit, 'F', part);
	for (const apart of cockpit.listChildren()) {
		if (apart.getName() !== APART) continue;
		const node = apart.listChildren()[0]!;
		const mesh = node.getMesh()!;
		const box = childOf(cockpit, [size, size, size], fitted, doc.createNode());
		const [s, t] = [box.getScale(), box.getTranslation()];
		box.dispose();
		for (const prim of mesh.listPrimitives()) {
			const place = prim.getAttribute('POSITION')!.clone();
			const p = [0, 0, 0];
			for (let v = 0; v < place.getCount(); v++) {
				place.getElement(v, p);
				place.setElement(
					v,
					p.map((x, i) => x * s[i]! + t[i]!)
				);
			}
			prim.setAttribute('POSITION', place);
		}
		seat.addChild(node);
		apart.dispose();
	}
	await doc.transform(prune({ keepLeaves: true, keepExtras: false }), dedup(), unpartition());
	return hung;
}
