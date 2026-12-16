/**
 * A transformation clip carried through the bake (#218): the VF-1 source rig
 * has an animation that walks it from Fighter to Guardian and on to Battloid
 * (`__ActionLegGERWALKgunner`). The baked slice throws animation away, so the
 * Guardian half of it is sampled here, before the bake, and written back after
 * it as a clip on the slice's pivot nodes.
 *
 * Which parts move is read off the clip, not configured: every mesh that moves
 * inside the window hangs off the highest bone that moves exactly as it does,
 * and that bone becomes a pivot (`bakeToRestPose`'s `parts`). So the slice
 * keeps one pivot per rigid group the transform moves (a lower leg, a wing, the
 * gun pod), and nothing else.
 *
 * Each key is the part's world delta from the authored (Fighter) pose: the
 * rotation, and where its pivot has moved to. The pivots are flat (children of
 * the scene, at their bone's authored world position, no rotation), so a world
 * delta is exactly their local transform, and no hierarchy needs rebuilding.
 */
import {
	MathUtils,
	type AnimationSampler,
	type Document,
	type mat4,
	type Node,
	type vec3,
	type vec4
} from '@gltf-transform/core';

export interface TransformClip {
	/** The source animation to sample. */
	readonly clip: string;
	/** Source seconds the transform spans: from Fighter (`from`) to the pose held at `to`. */
	readonly from: number;
	readonly to: number;
	/** Sampling interval, source seconds. */
	readonly step: number;
	/**
	 * Seconds of the output clip spent getting from the authored pose to the
	 * clip's pose at `from`. The source's first frame is not quite the authored
	 * Fighter (its gun pod sits under the belly; the model's beside it), so the
	 * output starts at the authored pose and eases into the clip.
	 */
	readonly lead: number;
	/** The output animation's name. */
	readonly name: string;
	/**
	 * Parts already articulated (`articulate`, the landing gear) whose bones ride
	 * on a moving part: the clip carries them too. Here, the main gear doors on
	 * the lower legs.
	 */
	readonly carry: readonly string[];
}

/** What sampling found: the pivots to keep, and each one's keys. */
export interface SampledTransform {
	/** Part name -> bone name, for `bakeToRestPose`. */
	readonly parts: Record<string, string>;
	/** Output seconds of each key. */
	readonly times: readonly number[];
	/** Part name -> one world delta per key (column-major 4x4). */
	readonly deltas: ReadonlyMap<string, readonly mat4[]>;
	readonly spec: TransformClip;
}

/** The prefix every transform pivot's name carries, before its bone's name. */
export const TRANSFORM_PART = 'Transform:';

const IDENTITY: mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** Two deltas closer than this (source units; rotation terms weighted x10) are one rigid motion. */
const RIGID = 0.02;

function product(a: readonly number[], b: readonly number[]): mat4 {
	const out = new Array<number>(16);
	for (let col = 0; col < 4; col++) {
		for (let row = 0; row < 4; row++) {
			let sum = 0;
			for (let k = 0; k < 4; k++) sum += a[k * 4 + row]! * b[col * 4 + k]!;
			out[col * 4 + row] = sum;
		}
	}
	return out as mat4;
}

/** Inverse of an affine column-major matrix (rotation and uniform scale, plus translation). */
function invertAffine(m: readonly number[]): mat4 {
	const [a, b, c, , d, e, f, , g, h, i] = m as number[];
	const det = a! * (e! * i! - f! * h!) - d! * (b! * i! - c! * h!) + g! * (b! * f! - c! * e!);
	const inv = [
		(e! * i! - f! * h!) / det,
		(c! * h! - b! * i!) / det,
		(b! * f! - c! * e!) / det,
		(f! * g! - d! * i!) / det,
		(a! * i! - c! * g!) / det,
		(c! * d! - a! * f!) / det,
		(d! * h! - e! * g!) / det,
		(b! * g! - a! * h!) / det,
		(a! * e! - b! * d!) / det
	];
	const [tx, ty, tz] = [m[12]!, m[13]!, m[14]!];
	return [
		inv[0]!,
		inv[1]!,
		inv[2]!,
		0,
		inv[3]!,
		inv[4]!,
		inv[5]!,
		0,
		inv[6]!,
		inv[7]!,
		inv[8]!,
		0,
		-(inv[0]! * tx + inv[3]! * ty + inv[6]! * tz),
		-(inv[1]! * tx + inv[4]! * ty + inv[7]! * tz),
		-(inv[2]! * tx + inv[5]! * ty + inv[8]! * tz),
		1
	] as mat4;
}

function distance(a: readonly mat4[], b: readonly mat4[]): number {
	let worst = 0;
	for (let k = 0; k < a.length; k++) {
		for (let i = 0; i < 16; i++) {
			const weight = i >= 12 ? 1 : 10;
			worst = Math.max(worst, Math.abs(a[k]![i]! - b[k]![i]!) * weight);
		}
	}
	return worst;
}

/** A sampler's value at `t`, held at either end; rotations normalised. */
function sample(sampler: AnimationSampler, t: number, size: number): number[] {
	const input = sampler.getInput()!.getArray()!;
	const output = sampler.getOutput()!.getArray()!;
	const cubic = sampler.getInterpolation() === 'CUBICSPLINE';
	const stride = cubic ? size * 3 : size;
	const offset = cubic ? size : 0;
	const at = (k: number) =>
		Array.from(output.slice(k * stride + offset, k * stride + offset + size) as ArrayLike<number>);
	const n = input.length;
	if (t <= input[0]!) return at(0);
	if (t >= input[n - 1]!) return at(n - 1);
	let k = 0;
	while (input[k + 1]! < t) k++;
	const a = at(k);
	if (sampler.getInterpolation() === 'STEP') return a;
	const b = at(k + 1);
	const u = (t - input[k]!) / (input[k + 1]! - input[k]!);
	// Linear between keys, for rotations too: the source keys are a frame apart.
	return a.map((x, i) => x + (b[i]! - x) * u);
}

function pose(doc: Document, clip: string, t: number | null): void {
	const animation = doc
		.getRoot()
		.listAnimations()
		.find((a) => a.getName() === clip);
	if (!animation) throw new Error(`transform: no animation named '${clip}'`);
	if (t === null) return;
	for (const channel of animation.listChannels()) {
		const node = channel.getTargetNode();
		const sampler = channel.getSampler();
		if (!node || !sampler) continue;
		const path = channel.getTargetPath();
		if (path === 'rotation') {
			const q = sample(sampler, t, 4);
			const l = Math.hypot(...q);
			node.setRotation(q.map((v) => v / l) as vec4);
		} else if (path === 'translation') {
			node.setTranslation(sample(sampler, t, 3) as vec3);
		} else if (path === 'scale') {
			node.setScale(sample(sampler, t, 3) as vec3);
		}
	}
}

/**
 * Samples `spec` from the source document and picks the pivots it needs.
 * Leaves every node as authored. `articulated` is the variant's `articulate`:
 * meshes under those bones are theirs, never regrouped.
 */
export function sampleTransform(
	doc: Document,
	spec: TransformClip,
	articulated: Readonly<Record<string, string>> = {}
): SampledTransform {
	const nodes = doc.getRoot().listNodes();
	const authored = new Map(
		nodes.map((n) => [n, { t: n.getTranslation(), r: n.getRotation(), s: n.getScale() }] as const)
	);
	const restore = () => {
		for (const [n, v] of authored) n.setTranslation(v.t).setRotation(v.r).setScale(v.s);
	};
	pose(doc, spec.clip, null);
	const rest = new Map(nodes.map((n) => [n, n.getWorldMatrix()]));
	const sourceTimes: number[] = [];
	for (let t = spec.from; t < spec.to + spec.step / 2; t += spec.step) sourceTimes.push(t);
	const deltas = new Map<Node, mat4[]>(nodes.map((n) => [n, []]));
	for (const t of sourceTimes) {
		restore();
		pose(doc, spec.clip, t);
		for (const n of nodes) {
			deltas.get(n)!.push(product(n.getWorldMatrix(), invertAffine(rest.get(n)!)));
		}
	}
	restore();

	const articulatedBones = new Set(Object.values(articulated));
	const underArticulated = (n: Node) => {
		for (let up = n.getParentNode(); up; up = up.getParentNode()) {
			if (articulatedBones.has(up.getName())) return true;
		}
		return false;
	};
	const still = sourceTimes.map(() => IDENTITY);
	const groups = new Set<Node>();
	for (const n of nodes) {
		if (!n.getMesh() || underArticulated(n)) continue;
		const own = deltas.get(n)!;
		if (distance(own, still) < RIGID) continue;
		let top: Node | null = null;
		for (let up = n.getParentNode(); up; up = up.getParentNode()) {
			if (distance(deltas.get(up)!, own) < RIGID) top = up;
		}
		if (!top)
			throw new Error(`transform: mesh node '${n.getName()}' moves unlike any bone above it`);
		groups.add(top);
	}
	const parts: Record<string, string> = {};
	const out = new Map<string, mat4[]>();
	for (const bone of [...groups].sort((a, b) => a.getName().localeCompare(b.getName()))) {
		const name = TRANSFORM_PART + bone.getName();
		parts[name] = bone.getName();
		out.set(name, deltas.get(bone)!);
	}
	for (const part of spec.carry) {
		const boneName = articulated[part];
		const bone = boneName && nodes.find((n) => n.getName() === boneName);
		if (!bone) throw new Error(`transform: carry names '${part}', which is not articulated`);
		out.set(part, deltas.get(bone)!);
	}
	const times = [0, ...sourceTimes.map((t) => spec.lead + t - spec.from)];
	for (const [name, keys] of out) out.set(name, [IDENTITY, ...keys]);
	return { parts, times, deltas: out, spec };
}

/**
 * Writes the sampled clip onto the baked document's pivot nodes (run after
 * `bakeToRestPose`, which made them). A pivot sits at its bone's authored world
 * position with no rotation, so each key's local transform is the delta's
 * rotation and the pivot's position carried by the delta.
 */
export function writeTransform(doc: Document, sampled: SampledTransform): void {
	const nodes = doc.getRoot().listNodes();
	const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
	const animation = doc.createAnimation(sampled.spec.name);
	const input = doc
		.createAccessor(`${sampled.spec.name} time`)
		.setType('SCALAR')
		.setArray(new Float32Array(sampled.times))
		.setBuffer(buffer);
	for (const [name, keys] of sampled.deltas) {
		const node = nodes.find((n) => n.getName() === name);
		if (!node) throw new Error(`transform: the bake made no pivot named '${name}'`);
		const [px, py, pz] = node.getTranslation();
		const rotations = new Float32Array(keys.length * 4);
		const translations = new Float32Array(keys.length * 3);
		keys.forEach((d, k) => {
			const t: vec3 = [0, 0, 0];
			const r: vec4 = [0, 0, 0, 1];
			const s: vec3 = [1, 1, 1];
			MathUtils.decompose(d, t, r, s);
			rotations.set(r, k * 4);
			translations.set(
				[
					d[0] * px + d[4] * py + d[8] * pz + d[12],
					d[1] * px + d[5] * py + d[9] * pz + d[13],
					d[2] * px + d[6] * py + d[10] * pz + d[14]
				],
				k * 3
			);
		});
		const channel = (
			path: 'rotation' | 'translation',
			array: Float32Array<ArrayBuffer>,
			type: 'VEC4' | 'VEC3'
		) => {
			const output = doc
				.createAccessor(`${name} ${path}`)
				.setType(type)
				.setArray(array)
				.setBuffer(buffer);
			const sampler = doc
				.createAnimationSampler()
				.setInput(input)
				.setOutput(output)
				.setInterpolation('LINEAR');
			animation.addSampler(sampler);
			animation.addChannel(
				doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler)
			);
		};
		channel('rotation', rotations, 'VEC4');
		channel('translation', translations, 'VEC3');
	}
}
