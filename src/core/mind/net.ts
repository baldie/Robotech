/**
 * The learned enemies' mind (#627): a tiny multilayer perceptron, raw senses
 * in, motor commands out. One hidden layer of tanh units, tanh outputs, and
 * nothing else: no library, no engine, a few thousand weights.
 *
 * The weights live flat in one Float32Array, layer by layer, each layer's
 * weight matrix (row per output) then its biases, so the trainer
 * (tools/mind/train.ts) can perturb the whole mind as one vector.
 *
 * Engine-free and deterministic.
 */

export interface NetShape {
	readonly inputs: number;
	readonly hidden: number;
	readonly outputs: number;
}

export interface Net {
	readonly shape: NetShape;
	readonly weights: Float32Array;
	/** Scratch for the hidden layer, so a step allocates nothing. */
	readonly scratch: Float32Array;
}

/** How many numbers a net of `shape` holds. */
export function weightCount(s: NetShape): number {
	return s.hidden * s.inputs + s.hidden + s.outputs * s.hidden + s.outputs;
}

export function createNet(shape: NetShape, weights?: Float32Array): Net {
	const n = weightCount(shape);
	if (weights && weights.length !== n)
		throw new Error(`a ${shape.inputs}-${shape.hidden}-${shape.outputs} net has ${n} weights`);
	return {
		shape,
		weights: weights ?? new Float32Array(n),
		scratch: new Float32Array(shape.hidden)
	};
}

/** One pass: `input` in, the outputs (each -1..1) written to `out`. */
export function runNet(net: Net, input: ArrayLike<number>, out: Float32Array): Float32Array {
	const { inputs, hidden, outputs } = net.shape;
	const w = net.weights;
	const h = net.scratch;
	let k = 0;
	for (let j = 0; j < hidden; j++) {
		let s = 0;
		for (let i = 0; i < inputs; i++) s += w[k++]! * (input[i] ?? 0);
		h[j] = s;
	}
	for (let j = 0; j < hidden; j++) h[j] = Math.tanh(h[j]! + w[k++]!);
	for (let o = 0; o < outputs; o++) {
		let s = 0;
		for (let j = 0; j < hidden; j++) s += w[k++]! * h[j]!;
		out[o] = s;
	}
	for (let o = 0; o < outputs; o++) out[o] = Math.tanh(out[o]! + w[k++]!);
	return out;
}

/** The committed asset: the shape, the weights as base64 little-endian float32, and how they were made. */
export interface NetFile {
	readonly shape: NetShape;
	readonly weights: string;
	readonly meta?: Readonly<Record<string, unknown>>;
}

export function encodeWeights(w: Float32Array): string {
	const bytes = new Uint8Array(w.length * 4);
	const view = new DataView(bytes.buffer);
	for (let i = 0; i < w.length; i++) view.setFloat32(i * 4, w[i]!, true);
	let s = '';
	for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
	return btoa(s);
}

export function decodeWeights(b64: string): Float32Array {
	const s = atob(b64);
	const view = new DataView(new ArrayBuffer(s.length));
	for (let i = 0; i < s.length; i++) view.setUint8(i, s.charCodeAt(i));
	const out = new Float32Array(s.length / 4);
	for (let i = 0; i < out.length; i++) out[i] = view.getFloat32(i * 4, true);
	return out;
}

export function netFromFile(file: NetFile): Net {
	return createNet(file.shape, decodeWeights(file.weights));
}
