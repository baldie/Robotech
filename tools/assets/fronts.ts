// Where each street-furniture item's front is in its baked model (#1155),
// measured from the geometry the game draws: the committed kits under
// public/assets (a sealed kit opened in memory, as the game opens it), never a
// guess from a bake's `yaw`. For fronts.test.ts, which holds
// core/city/kits ITEM_FRONTS to it, and the placement checks
// (core/city/fronts.checks.ts).
//
// The kits are glTF and the city Babylon's left-handed frame, but
// render/city/kitView mirrors x, not z, so a baked +z is the game's +z.
// The decoder ships no types. Its declarations, for the src project whose tests import this
// (its tsconfig includes only src): a reference, as an import of a .d.ts would be a module.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./draco3dgltf.d.ts" />
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { unseal } from '../../src/core/sealed';

const PUBLIC = resolve(fileURLToPath(import.meta.url), '../../../public/assets');

/**
 * How an item shows its front:
 * - `back`: by its back, the upright faces above half its height (a bench's
 *   backrest, a shelter's back wall): the front is the other side;
 * - `lit`: by its lit parts (a lamp's head, a signal's lamps, a machine's panel);
 * - `dark`: by its darkest parts (a post box's slot);
 * - `none`: it has no front to speak of (a bin, a pot plant, a parked bicycle,
 *   a lantern, an A-board's two faces), or none the geometry shows (the old
 *   pack's textured post box, whose slot is in its texture).
 */
export type FrontRule = 'back' | 'lit' | 'dark' | 'none';

/** Every item the street dressing puts in a furniture role, and how it shows its front. */
export const FRONT_RULES: Readonly<Record<string, FrontRule>> = {
	'street/bench': 'back',
	'megaprops/bench': 'back',
	'jsprops/bench': 'back',
	'rcprops/bench': 'back',
	'street/shelter': 'back',
	'megaprops/shelter': 'back',
	'vending/vending': 'lit',
	'jsprops/vending': 'lit',
	'jsprops/phone': 'lit',
	'jsprops/mailbox': 'dark',
	'lights/signal': 'lit',
	'lights/crossing': 'lit',
	'megaprops/signal': 'lit',
	'megaprops/crossing': 'lit',
	'megaprops/lamp': 'lit',
	'jsprops/light': 'lit',
	'jsprops/pole': 'lit',
	'rcprops/lamp': 'lit',
	'street/postbox': 'none',
	'street/bin': 'none',
	'street/basket': 'none',
	'street/aboard': 'none',
	'megaprops/bin': 'none',
	'jsprops/plants': 'none',
	'jsprops/bicycle': 'none',
	'jsprops/lantern': 'none'
};

/** One item's front as measured: its yaw from +z (0 or π), and how far the evidence leans, metres. */
export interface BakedFront {
	readonly yaw: number;
	readonly lean: number;
}

async function kitDocument(kit: string) {
	const io = new NodeIO()
		.registerExtensions(ALL_EXTENSIONS)
		.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
	const sealed = join(PUBLIC, 'sealed', kit, 'model.bin');
	const glb = existsSync(sealed)
		? await unseal(new Uint8Array(await readFile(sealed)), kit)
		: new Uint8Array(await readFile(join(PUBLIC, 'kits', kit, 'scene.glb')));
	return io.readBinary(glb);
}

interface Face {
	readonly area: number;
	/** Centre. */
	readonly c: readonly [number, number, number];
	/** |normal.y|: 0 upright, 1 flat. */
	readonly flat: number;
	readonly lit: boolean;
	readonly luma: number;
}

/** The measured front of each item with a rule other than `none`, by item. */
export async function bakedFronts(items: readonly string[]): Promise<Map<string, BakedFront>> {
	const out = new Map<string, BakedFront>();
	const byKit = new Map<string, string[]>();
	for (const item of items) {
		if ((FRONT_RULES[item] ?? 'none') === 'none') continue;
		const [kit, id] = item.split('/') as [string, string];
		byKit.set(kit, [...(byKit.get(kit) ?? []), id]);
	}
	for (const [kit, ids] of byKit) {
		const doc = await kitDocument(kit);
		for (const id of ids) {
			const node = doc
				.getRoot()
				.listNodes()
				.find((n) => n.getName() === id);
			if (!node?.getMesh()) throw new Error(`${kit}/${id}: no such item in the baked kit`);
			const faces = facesOf(node.getMesh()!);
			out.set(`${kit}/${id}`, measure(faces, FRONT_RULES[`${kit}/${id}`]!));
		}
	}
	return out;
}

function facesOf(mesh: NonNullable<ReturnType<import('@gltf-transform/core').Node['getMesh']>>) {
	const faces: Face[] = [];
	for (const prim of mesh.listPrimitives()) {
		const pos = prim.getAttribute('POSITION')!;
		const col = prim.getAttribute('COLOR_0');
		const idx = prim.getIndices();
		const n = idx ? idx.getCount() : pos.getCount();
		for (let i = 0; i < n; i += 3) {
			const v = [0, 1, 2].map((k) => (idx ? idx.getScalar(i + k) : i + k));
			const [a, b, c] = v.map((k) => pos.getElement(k, []) as number[]) as [
				number[],
				number[],
				number[]
			];
			const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
			const w = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
			const nx = u[1]! * w[2]! - u[2]! * w[1]!,
				ny = u[2]! * w[0]! - u[0]! * w[2]!,
				nz = u[0]! * w[1]! - u[1]! * w[0]!;
			const len = Math.hypot(nx, ny, nz);
			if (len === 0) continue;
			const rgba = col ? (col.getElement(v[0]!, []) as number[]) : [1, 1, 1, 1];
			faces.push({
				area: len / 2,
				c: [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3) as [number, number, number],
				flat: Math.abs(ny) / len,
				// Alpha 0 marks a lit part (tools/assets/kit.ts).
				lit: (rgba[3] ?? 1) < 0.5,
				luma: 0.3 * rgba[0]! + 0.59 * rgba[1]! + 0.11 * rgba[2]!
			});
		}
	}
	return faces;
}

/** The area-weighted mean z of `faces`. */
function meanZ(faces: readonly Face[]): number {
	const area = faces.reduce((n, f) => n + f.area, 0);
	return faces.reduce((n, f) => n + f.c[2] * f.area, 0) / area;
}

function measure(faces: readonly Face[], rule: FrontRule): BakedFront {
	const top = Math.max(...faces.map((f) => f.c[1]));
	let lean: number;
	if (rule === 'back') {
		const back = faces.filter((f) => f.flat < 0.5 && f.c[1] > top / 2);
		lean = -meanZ(back);
	} else {
		const marked = faces.filter((f) => (rule === 'lit' ? f.lit : !f.lit && f.luma < 0.3));
		if (!marked.length) throw new Error(`no ${rule} parts to measure a front by`);
		lean = meanZ(marked) - meanZ(faces);
	}
	return { yaw: lean >= 0 ? 0 : Math.PI, lean };
}
