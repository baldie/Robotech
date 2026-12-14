// Which item stands in each of the street dressing's places (#1045, the city
// upgrade's slice 2): the EH98 packs' props, by the character of the street
// (core/city/streets), or the old kits' (`withOldProps`, tests only since #1252). Engine-free.
//
// Every place keeps the old item's footprint for spacing (`clearAs`), so the
// rest of the dressing stands where it stood; and every choice between new
// items draws from a stream of its own (`propStream`), so nothing else the
// city places moves with them.
import { seeded } from '../breach/random';
import { JS_TREES, LAMP_ITEM, RC_LANDMARKS, type ItemRef } from './kits';
import type { CityLayout } from './layout';
import type { StreetCharacter } from './streets';

/** A place in the dressing that a kit item fills. */
export type PropRole =
	| 'signal'
	| 'crossing'
	| 'bench'
	| 'bin'
	| 'basket'
	| 'shelter'
	| 'vending'
	| 'postbox'
	| 'aboard'
	| 'lamp';

/** Every role, for the tests that iterate them. */
export const PROP_ROLES: readonly PropRole[] = [
	'signal',
	'crossing',
	'bench',
	'bin',
	'basket',
	'shelter',
	'vending',
	'postbox',
	'aboard',
	'lamp'
];

/** What each role was before the packs (`withOldProps`): the clearance every new item keeps. */
export const OLD_PROPS: Readonly<Record<PropRole, ItemRef>> = {
	signal: 'lights/signal',
	crossing: 'lights/crossing',
	bench: 'street/bench',
	bin: 'street/bin',
	basket: 'street/basket',
	shelter: 'street/shelter',
	vending: 'vending/vending',
	postbox: 'street/postbox',
	aboard: 'street/aboard',
	lamp: LAMP_ITEM
};

/** Weighted choices: [item, weight]. */
type Choices = readonly (readonly [ItemRef, number])[];

/**
 * The new items per role and character. Pacing guess (Taste.md, #1045): a
 * shotengai is lived in (bicycles, pot plants, a phone booth, and lanterns
 * hung under its awnings: core/city/lanterns),
 * downtown is River City's white street furniture, the rest the Mega Kit's
 * plain set. Few kinds, as each is a draw call (the spec's budget): one
 * vending machine and one post box everywhere, pot plants where a shop board stood.
 */
const NEW_PROPS: Readonly<Record<PropRole, Readonly<Record<StreetCharacter, Choices>>>> = {
	signal: every([['megaprops/signal', 1]]),
	crossing: every([['megaprops/crossing', 1]]),
	bench: {
		downtown: [['rcprops/bench', 1]],
		shotengai: [['jsprops/bench', 1]],
		plain: [['megaprops/bench', 1]]
	},
	bin: {
		downtown: [['megaprops/bin', 1]],
		shotengai: [
			['jsprops/plants', 3],
			['jsprops/bicycle', 3],
			['megaprops/bin', 2]
		],
		plain: [['megaprops/bin', 1]]
	},
	basket: {
		downtown: [['megaprops/bin', 1]],
		shotengai: [
			['jsprops/plants', 1],
			['jsprops/bicycle', 1]
		],
		plain: [['megaprops/bin', 1]]
	},
	shelter: every([['megaprops/shelter', 1]]),
	vending: every([['jsprops/vending', 1]]),
	postbox: {
		downtown: [['jsprops/mailbox', 1]],
		shotengai: [
			['jsprops/mailbox', 2],
			['jsprops/phone', 1]
		],
		plain: [['jsprops/mailbox', 1]]
	},
	aboard: {
		downtown: [['jsprops/plants', 1]],
		// The lanterns hang under the awnings now (#1056, core/city/lanterns): pot plants in their place.
		shotengai: [
			['jsprops/plants', 3],
			['jsprops/bicycle', 2]
		],
		plain: [['jsprops/plants', 1]]
	},
	lamp: {
		downtown: [['rcprops/lamp', 1]],
		// About one in four a utility pole, without wires (the spec, E7), its own lamp on it.
		shotengai: [
			['jsprops/light', 3],
			['jsprops/pole', 1]
		],
		plain: [['megaprops/lamp', 1]]
	}
};

function every(c: Choices): Readonly<Record<StreetCharacter, Choices>> {
	return { downtown: c, shotengai: c, plain: c };
}

/** The street lamps the packs stand in for the city's T-lamp, and the utility pole that carries one. */
export const LAMP_ITEMS: readonly ItemRef[] = [
	LAMP_ITEM,
	'rcprops/lamp',
	'jsprops/light',
	'jsprops/pole',
	'megaprops/lamp'
];

/** Whether an item stands in a street lamp's place: the T-lamp, a pack's lamp, or a utility pole. */
export const isLampItem = (item: string): boolean =>
	(LAMP_ITEMS as readonly string[]).includes(item);

/**
 * The utility pole (#1045, the spec's E7), named for the ideas that build on
 * it (#1055): every one stands in a shotengai street lamp's place.
 */
export const UTILITY_POLE_ITEM = 'jsprops/pole' as const satisfies ItemRef;

/** The lanterns (#1045), hung under the shotengai's awnings and swung by its shakes (#1056, core/city/lanterns). */
export const LANTERN_ITEMS: readonly ItemRef[] = ['jsprops/lantern'];

/** Every item a role may take, of every character: for the tests. */
export function itemsOf(role: PropRole): ItemRef[] {
	return [...new Set(Object.values(NEW_PROPS[role]).flatMap((c) => c.map(([i]) => i)))];
}

/** The item for a role on a street of a character, from one draw of `rnd` (none if there is one choice). */
export function propFor(role: PropRole, character: StreetCharacter, rnd: () => number): ItemRef {
	const choices = NEW_PROPS[role][character];
	if (choices.length === 1) return choices[0]![0];
	const total = choices.reduce((n, [, w]) => n + w, 0);
	let r = rnd() * total;
	for (const [item, w] of choices) if ((r -= w) < 0) return item;
	return choices.at(-1)![0];
}

/** The stream every new street-prop choice draws from (#1045): its own, so nothing else moves. */
export const propStream = (layout: CityLayout): (() => number) => seeded(layout.seed * 41 + 1045);

/**
 * The accent trees (#1045, the spec's E5): sakura and a garden pine. The
 * pack's dark orange maple is out of the rotation (#1245, David: "I'm not a fan
 * of these dark orange trees"); its baked item stays in the kit, unplaced.
 */
const ACCENT_DROPPED: readonly (typeof JS_TREES)[number][] = ['maple'];
export const ACCENT_TREES: readonly ItemRef[] = JS_TREES.filter(
	(id) => !ACCENT_DROPPED.includes(id)
).map((id) => `jsprops/${id}` as const);

/** About one tree in this many on a shotengai street is an accent tree. Pacing guess. */
export const ACCENT_SHARE = 1 / 5;

/** A park's accent trees come in clusters: this share of its 40 m cells is one. Pacing guess. */
export const PARK_CLUSTER_SHARE = 0.3;
const PARK_CELL = 40;

/** Whether the park tree at x, z stands in one of the park's clusters of accent trees: a hash of its cell. */
export function inParkCluster(seed: number, x: number, z: number): boolean {
	const cx = Math.floor(x / PARK_CELL),
		cz = Math.floor(z / PARK_CELL);
	return seeded(seed * 7919 + cx * 104_729 + cz * 1_299_709 + 1045)() < PARK_CLUSTER_SHARE;
}

/** River City's landmarks, by name (core/city/landmarks). */
export const LANDMARK_ITEMS: readonly ItemRef[] = RC_LANDMARKS.map(
	(id) => `rcprops/${id}` as const
);
