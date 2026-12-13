// Tint slots (#1043): what a part of a bought model is, by role, so the game
// can recolour it per instance (a car's body, a building's wall) without
// knowing the pack it came from.
//
// The bake (tools/assets/kit.ts) reads a slot off each source material
// (tools/assets/kits.ts MaterialStyle.slot) and writes it per vertex as a code
// in the glTF's second UV set, which Babylon loads as `uv2`: 0 for no slot,
// else the slot's place in SLOTS plus one. A kit whose materials name no slot
// gets no second UV set at all, so its bytes are as they were.
//
// The prop shader then tints the vertices of the slots an item's kit asks for
// (TINTED_SLOTS) with the instance's tint (render/city/propShader SLOT_TINT),
// as it tints a car's body paint (carPaint). Engine-free.
import type { KitId } from './kits';

export const SLOTS = ['wall', 'trim', 'glass', 'body', 'accent'] as const;
export type Slot = (typeof SLOTS)[number];

/**
 * See-through glass (#1081): a `glass` part with no texture is baked as a
 * primitive of its own (tools/assets/kit.ts), and the game draws a part all of
 * whose vertices are glass blended over what is behind it (render/city/kitView).
 * A far hull's glass is a colour of its box, opaque.
 */
export const GLASS_SLOT: Slot = 'glass';

/** Whether every vertex of a part is the glass slot (`uv2` as `slotWeights` reads it). */
export function isGlassPart(uv2: ArrayLike<number> | null | undefined, count: number): boolean {
	if (!uv2 || count === 0) return false;
	for (let i = 0; i < count; i++) if (slotOf(uv2[i * 2] ?? 0) !== GLASS_SLOT) return false;
	return true;
}

/** The glTF attribute a slot code is baked into: Babylon's `uv2`. */
export const SLOT_ATTRIBUTE = 'TEXCOORD_1';

/** A slot's code as baked: 1 to SLOTS.length. 0 is no slot. */
export const slotCode = (slot: Slot): number => SLOTS.indexOf(slot) + 1;

/** The slot a baked code stands for, or null. Codes are rounded: Draco quantises them. */
export function slotOf(code: number): Slot | null {
	return SLOTS[Math.round(code) - 1] ?? null;
}

/**
 * The slots each kit's instances take their tint on, as each city-upgrade
 * slice names its own. The facade relief (#1051): its trim takes its
 * building's trim shade (core/city/relief trimOf).
 */
export const TINTED_SLOTS: Readonly<Partial<Record<KitId, readonly Slot[]>>> = {
	relief: ['trim']
};

/**
 * 1 for each vertex whose baked slot is one of `tinted`, else 0. `uv2` is the
 * item's second UV set as loaded (two a vertex, the code in the first);
 * `count` its vertices, for an item baked with no slots at all.
 */
export function slotWeights(
	uv2: ArrayLike<number> | null | undefined,
	count: number,
	tinted: readonly Slot[]
): Float32Array {
	const out = new Float32Array(count);
	if (!uv2 || tinted.length === 0) return out;
	for (let i = 0; i < count; i++) {
		const slot = slotOf(uv2[i * 2] ?? 0);
		if (slot && tinted.includes(slot)) out[i] = 1;
	}
	return out;
}
