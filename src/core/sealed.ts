// Sealed models (#280): a model whose licence lets the game ship it only in a
// proprietary format, with reasonable measures against a player extracting it
// (CGTrader Royalty Free, terms 21A.2-21A.3: "encrypting the Product data").
// What ships is a blob of our own layout, AES-GCM over the baked GLB's bytes;
// the game fetches it, opens it in memory and hands the bytes straight to
// Babylon's loader (render/sealedModel.ts). Nothing writes a .glb url.
//
// This is a measure, not a vault: the key has to reach the browser, so a
// determined reader of the bundle can recover it. What it does is keep the
// model out of "Save as", out of the network panel as a glTF, out of every
// glTF ripper that sniffs for the magic, and out of the public repo in a form
// anyone could open. The key is never a string beside the blob: it is
// assembled here at run time from masked pieces and the model's id.
//
// Engine-free, and the same code seals at bake time (tools/assets/sealed.ts)
// and opens at run time: WebCrypto is in every browser the game supports and
// in Node.
//
// Layout, version 1:
//   0..3   magic, 'R' 'T' 'S' 'M'
//   4      version (1)
//   5..7   zero
//   8..19  AES-GCM nonce: the first 12 bytes of sha-256(plain || id), so a
//          re-bake of the same bytes writes the same blob (assets:verify)
//   20..   ciphertext with its 16-byte tag; the header and the id are its
//          additional data, so a blob relabelled as another model fails

const MAGIC = [0x52, 0x54, 0x53, 0x4d] as const;
export const SEALED_VERSION = 1;
export const SEALED_HEADER_BYTES = 20;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

// The pieces, each XOR'd with its own mask. Neither half alone is the key, and
// the key is a digest of the pieces with the model's id, so it differs per model.
const PIECES: readonly (readonly number[])[] = [
	[78, 75, 53, 219, 73, 236, 195, 214],
	[190, 248, 233, 191, 140, 9, 196, 250],
	[169, 148, 144, 40, 209, 240, 230, 187],
	[167, 95, 149, 35, 21, 93, 182, 233]
];
const MASKS: readonly (readonly number[])[] = [
	[118, 26, 52, 41, 16, 232, 179, 246],
	[255, 26, 155, 200, 223, 66, 184, 248],
	[104, 190, 157, 237, 156, 23, 166, 13],
	[121, 210, 194, 161, 185, 235, 255, 217]
];
/** Which mask opens which piece: the order the two lists are stored in is not it. */
const PAIRS = [
	[1, 2],
	[3, 0],
	[2, 3],
	[0, 1]
] as const;

const encoder = new TextEncoder();

// Spelled through globalThis so the same file typechecks under the DOM's lib and Node's.
type Subtle = typeof globalThis.crypto.subtle;
type Key = Awaited<ReturnType<Subtle['importKey']>>;

function subtle(): Subtle {
	const s = globalThis.crypto?.subtle;
	if (!s) throw new Error('sealed models need WebCrypto (a secure context)');
	return s;
}

/** A standalone ArrayBuffer holding exactly these bytes, for WebCrypto. */
function own(bytes: Uint8Array): ArrayBuffer {
	return bytes.slice().buffer;
}

function concat(...parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}

/**
 * The raw key bytes for one model. Exported for the tests, which check it is
 * not spelled out in this file; nothing else should need it.
 */
export async function sealKeyBytes(id: string): Promise<Uint8Array> {
	const material = new Uint8Array(32);
	PAIRS.forEach(([piece, mask], i) => {
		for (let b = 0; b < 8; b++) material[i * 8 + b] = PIECES[piece]![b]! ^ MASKS[mask]![b]!;
	});
	const salted = concat(material, encoder.encode(`robotech/${id}/v${SEALED_VERSION}`));
	return new Uint8Array(await subtle().digest('SHA-256', own(salted)));
}

async function sealKey(id: string): Promise<Key> {
	return subtle().importKey('raw', own(await sealKeyBytes(id)), 'AES-GCM', false, [
		'encrypt',
		'decrypt'
	]);
}

function header(nonce: Uint8Array): Uint8Array {
	const h = new Uint8Array(SEALED_HEADER_BYTES);
	h.set(MAGIC, 0);
	h[4] = SEALED_VERSION;
	h.set(nonce, 8);
	return h;
}

/** True when the bytes start like a sealed blob (says nothing about whether they open). */
export function isSealed(bytes: Uint8Array): boolean {
	return bytes.length >= SEALED_HEADER_BYTES + TAG_BYTES && MAGIC.every((m, i) => bytes[i] === m);
}

/** Seals a model's bytes. Deterministic: the same bytes and id give the same blob. */
export async function seal(plain: Uint8Array, id: string): Promise<Uint8Array> {
	const digest = new Uint8Array(
		await subtle().digest('SHA-256', own(concat(plain, encoder.encode(id))))
	);
	const nonce = digest.subarray(0, NONCE_BYTES);
	const h = header(nonce);
	const cipher = await subtle().encrypt(
		{ name: 'AES-GCM', iv: own(nonce), additionalData: own(concat(h, encoder.encode(id))) },
		await sealKey(id),
		own(plain)
	);
	return concat(h, new Uint8Array(cipher));
}

/**
 * Opens a sealed blob in memory. Throws on anything that is not a blob of this
 * version sealed for this id, including one changed by a single bit.
 */
export async function unseal(blob: Uint8Array, id: string): Promise<Uint8Array> {
	if (!isSealed(blob)) throw new Error(`${id}: not a sealed model`);
	if (blob[4] !== SEALED_VERSION) throw new Error(`${id}: sealed with version ${blob[4]}`);
	const h = blob.subarray(0, SEALED_HEADER_BYTES);
	const nonce = blob.subarray(8, 8 + NONCE_BYTES);
	try {
		const plain = await subtle().decrypt(
			{ name: 'AES-GCM', iv: own(nonce), additionalData: own(concat(h, encoder.encode(id))) },
			await sealKey(id),
			own(blob.subarray(SEALED_HEADER_BYTES))
		);
		return new Uint8Array(plain);
	} catch (error) {
		throw new Error(`${id}: the sealed model would not open`, { cause: error });
	}
}
