/**
 * The Use prompt (#920), in the centre of the screen where #754's repair
 * radial is, and drawn by it (ui/hud/repairRadial). David: "instead of a box
 * off to the side that says 'get in' it should be right in front of the
 * veritech similar to the repair ... immediately to the right of the button we
 * now show in the center of the screen it should say what the action will do
 * when pressed."
 *
 * The cap holds the Use's glyph for the device in use: F on a keyboard, the
 * pad's B, and on touch a plain cap, the prompt itself being the button. To
 * its right, what a press does here and now; where a hold does something else
 * it says so too ("Get in · Hold: Repair"). The ring round the cap is drawn
 * only while a hold is filling. Up only when the Use does something.
 *
 * Also here: the key each thumb button on the right stands for (#920 item 7,
 * David: "show the key that performs the action in the button"), "Transform
 * (X)", for the keyboard or the pad; none on touch, where the button is it.
 * The Drop button (#924) is one of them: "Drop (G)", or the pad's Y.
 *
 * Not every Use is centred (#942). David: "The center screen button treatment
 * is reserved for those moments where its not an 'always on' kind of
 * interaction." The centre is for an action the thing in front of you has
 * just made possible (Get in beside the Veritech, a pickup, the repair); Get
 * out, there whenever the Veritech stands still, is a side button with the
 * others, "Get out (F)". `pickUse` splits them.
 *
 * `?usekey=old` (core/input/bindings `pickUseKey`) is the kill switch: G, the
 * side box (ui/hud/exitButton) and the plain thumb buttons.
 */
import { keyOf, padOf } from '../../core/input/bindings';
import type { InputDevice } from '../../core/input/intent';
import type { PartOffer } from '../../core/earth/alphaPile';
import type { ExitOffer } from './exitButton';
import type { RadialView } from './repairRadial';

/** The glyph in the cap: the Use key on a keyboard, the pad's button, none on touch. */
export function useGlyph(device: InputDevice): string | null {
	if (device === 'gamepad') return padOf('exit');
	if (device === 'touch') return null;
	return keyOf('exit');
}

/** What the Use does, in David's words where he gave them, to the right of the glyph. */
const LABEL: Record<NonNullable<ExitOffer>, string> = {
	out: 'Get out',
	in: 'Get in',
	take: 'Take disc',
	play: 'Play disc',
	kit: 'Take repair kit',
	// Beside the damaged Veritech with a kit, out of reach of its seat: the hold alone.
	repair: 'Hold: Repair',
	// Within reach: a press gets in, a hold repairs (#920 item 4).
	inRepair: 'Get in · Hold: Repair',
	reach: 'Reach in',
	// Battloid's grapple (#2313): grab the foe in front, then mash the Use to overpower and throw it.
	grab: 'Grab',
	wrestle: 'Mash to throw',
	// The car (#2356): lift the one in front; carrying it, the press sets it down and Fire hurls it.
	lift: 'Lift car',
	carry: 'Set down · Fire: Throw',
	// The pilot's hand (#918): one item at a time; full, the press swaps (#1254).
	pick: 'Pick up',
	// The tram (#932): beside the waiting train, and riding it at a stop.
	board: 'Board tram',
	alight: 'Get off',
	// The targeting beacon (#927): planted only on a rooftop; anywhere else, the prompt says so.
	beacon: 'Take beacon',
	// A short hold plants it (#1868), so a stray press never does.
	plant: 'Hold: Plant beacon',
	roof: 'Beacon: needs a rooftop',
	// The U.N. Spacy hangar's lift (#1258): David's "press to get out, or hold to lower".
	lower: 'Get out · Hold: Lower lift',
	// Parked down in the hall (#1490): a tap gets out, a hold rides back up.
	raise: 'Get out · Hold: Raise lift',
	// A mine in hand (#2901): the beacon's short hold.
	mine: 'Hold: Plant mine',
	// ...and off the back of the Cyclone (#4017).
	dropMine: 'Hold: Drop mine',
	// A canister to throw (#2900), the same; a tap picks up what lies at the pilot's feet.
	throw: 'Hold: Throw',
	pickThrow: 'Pick up · Hold: Throw',
	// A ripe Flower of Life (#3227): a longer hold, and the tap as above.
	pull: 'Hold: Pull',
	pickPull: 'Pick up · Hold: Pull',
	// The Cyclone's tank (#3436): a hold pours in what the pilot carries.
	fill: 'Hold: Fill tank',
	pickFill: 'Pick up · Hold: Fill tank',
	// A shining part (#3438): a hold takes the scrap in it.
	salvage: 'Hold: Salvage',
	pickSalvage: 'Pick up · Hold: Salvage',
	// The Alpha Fighter in its hangar (#4362): its cloth, then its repair, its price from `mendWord`.
	uncover: 'Hold: Pull the cloth',
	mendAlpha: 'Hold: Repair',
	pickUncover: 'Pick up · Hold: Pull the cloth',
	pickMend: 'Pick up · Hold: Repair',
	mendShort: 'Needs scrap',
	// Its parts made better (#4368), and the Protoculture stored for it, their words from `partWord` and `pileWord`.
	upgrade: 'Get in · Hold: Upgrade',
	pickUpgrade: 'Pick up · Hold: Upgrade',
	takeCan: 'Hold: Take canister',
	pickTakeCan: 'Pick up · Hold: Take canister',
	pileIs: 'Canisters stored',
	// The Alpha Fighter over its hangar (#4473).
	landAlpha: 'Hold: Land',
	// In a Shock Trooper's claw (#4073).
	struggle: 'Press repeatedly to break free'
};

/** The drop's glyph (#924): G on a keyboard, the pad's Y, none on touch (the Drop button is it). */
export function dropGlyph(device: InputDevice): string | null {
	if (device === 'gamepad') return padOf('drop');
	if (device === 'touch') return null;
	return keyOf('drop');
}

/**
 * The words for an offer: null when the Use does nothing. A full hand needs
 * no words of its own (#1254): the take swaps.
 */
export function useLabel(offer: ExitOffer): string | null {
	return offer ? LABEL[offer] : null;
}

/**
 * Where this frame's Use shows (#942): `centre`, the prompt in front of you,
 * for what the thing you are near offers; `side`, the Get out button among the
 * thumb buttons, for what your state always allows. One of them, or neither.
 * What the state always allows is the player mode's `side` row (#971 S5,
 * core/playerMode MODE_CAPS): Get out.
 * Absent, Get out alone.
 */
export function pickUse(
	offer: ExitOffer,
	side: readonly NonNullable<ExitOffer>[] = ['out']
): { centre: ExitOffer; side: ExitOffer } {
	return offer && side.includes(offer)
		? { centre: null, side: offer }
		: { centre: offer, side: null };
}

/** The offers whose hold does something (the repair, #446; the lift, #1730; the beacon's plant, #1868; a mine's, #2901; a throw's, #2900; a pull's, #3227; the tank's, #3436; a part's scrap, #3438): the ring is theirs. */
export const holdOffer = (offer: ExitOffer) =>
	offer === 'repair' ||
	offer === 'inRepair' ||
	offer === 'lower' ||
	offer === 'raise' ||
	offer === 'plant' ||
	offer === 'mine' ||
	offer === 'dropMine' ||
	offer === 'throw' ||
	offer === 'pickThrow' ||
	offer === 'pull' ||
	offer === 'pickPull' ||
	offer === 'fill' ||
	offer === 'pickFill' ||
	offer === 'salvage' ||
	offer === 'pickSalvage' ||
	offer === 'uncover' ||
	offer === 'mendAlpha' ||
	offer === 'pickUncover' ||
	offer === 'pickMend' ||
	offer === 'upgrade' ||
	offer === 'pickUpgrade' ||
	offer === 'takeCan' ||
	offer === 'pickTakeCan' ||
	offer === 'landAlpha';

/**
 * The offers that move the prompt out of the screen's centre (#3820): a canister
 * to throw covered the aiming reticle there. Its cap, ring and word go together
 * to the bottom right, as does the Alpha Fighter's landing (#4473), which covered the jet; every other offer stays in the centre.
 */
export const cornerOffer = (offer: ExitOffer) =>
	offer === 'throw' || offer === 'pickThrow' || offer === 'landAlpha';

/** What the Use does at the Alpha Fighter (#4362), without the hold's own word: `price` is the scrap still to pay. */
export function mendWord(offer: 'uncover' | 'mendAlpha' | 'mendShort', price: number | null) {
	if (offer === 'uncover') return 'Pull the cloth';
	const scrap = price === null ? 'scrap' : `${price} scrap`;
	return offer === 'mendAlpha' ? `Repair · ${scrap}` : `Needs ${scrap}`;
}
const mendLabel = (offer: ExitOffer, price: number | null) => {
	if (offer === 'mendAlpha') return `Hold: ${mendWord(offer, price)}`;
	if (offer === 'pickMend') return `Pick up · Hold: ${mendWord('mendAlpha', price)}`;
	return offer === 'mendShort' ? mendWord(offer, price) : null;
};

/** What the hangar has to say (#4368): how many canisters are stored in it, and what the part of the jet beside the pilot would cost. */
export interface PileSays {
	readonly stored: number;
	readonly part: PartOffer | null;
}
const cans = (n: number) => `${n} canister${n === 1 ? '' : 's'}`;
/** What making that part better costs: an offer, or what it needs and how much of that there is. */
export function partWord({ part, cans: n, scrap, short }: PartOffer, stored: number): string {
	const price = `${cans(n)}${scrap ? ` + ${scrap} scrap` : ''}`;
	if (!short) return `Upgrade ${part} · ${price}`;
	return `Upgrade ${part}: needs ${price}${stored < n ? ` (${stored} stored)` : ''}`;
}
/** What is on the bench, at it: with nothing there, what it is for. */
export const pileWord = (stored: number, takes: boolean): string => {
	if (takes) return `Take canister · ${stored} stored`;
	return stored ? `${cans(stored)} stored` : 'Bring Protoculture here';
};
function pileLabel(offer: ExitOffer, { stored, part }: PileSays): string | null {
	if (offer === 'pileIs') return pileWord(stored, false);
	if (offer === 'takeCan') return `Hold: ${pileWord(stored, true)}`;
	if (offer === 'pickTakeCan') return `Pick up · Hold: ${pileWord(stored, true)}`;
	if (!part) return null;
	if (offer === 'in') return `Get in · ${partWord(part, stored)}`;
	if (offer === 'upgrade') return `Get in · Hold: ${partWord(part, stored)}`;
	return offer === 'pickUpgrade' ? `Pick up · Hold: ${partWord(part, stored)}` : null;
}

/** The mash's words on touch (#2355), where the prompt itself is tapped. */
export const TAP_TO_THROW = 'Tap fast to throw';
export const TAP_TO_FREE = 'Tap fast to break free';

/**
 * The words for an offer that is a mash: the grapple's (#2313), and the way out of a
 * Shock Trooper's claw (#4073). Null for any other.
 */
export function mashWord(offer: ExitOffer, device: InputDevice): string | null {
	if (offer !== 'wrestle' && offer !== 'struggle') return null;
	if (device !== 'touch') return useLabel(offer);
	return offer === 'wrestle' ? TAP_TO_THROW : TAP_TO_FREE;
}

/**
 * The prompt for this frame, or null (hidden): the glyph, the words, and the
 * ring round the cap while a hold fills (`held`, past a tap) to `fill`. In a
 * grapple (#2418) the ring is the mash's meter: `mash` (core's `Grip.fill`),
 * drawn the whole grip, filling with each press and draining between them.
 */
export function useView(
	offer: ExitOffer,
	device: InputDevice,
	held: boolean,
	fill: number,
	mash: number | null = null,
	/** What the Alpha Fighter's repair still asks for, in scrap (#4362). */
	price: number | null = null,
	/** ...and what its hangar has to say (#4368). */
	pile: PileSays | null = null
): RadialView | null {
	// On touch the prompt is the button (#2355): no key to mash, so it says tap.
	const mashes = mashWord(offer, device);
	const label =
		mashes ?? mendLabel(offer, price) ?? (pile && pileLabel(offer, pile)) ?? useLabel(offer);
	if (!label) return null;
	if (mashes && mash !== null)
		return { fill: mash, held: true, key: useGlyph(device), label, ring: true };
	const filling = held && holdOffer(offer);
	return { fill: filling ? fill : 0, held: filling, key: useGlyph(device), label, ring: filling };
}

/**
 * The thumb buttons on the right that a key or a pad button presses (#920
 * item 7), and the Drop button (#924) and Get out (#942) with them.
 */
export type ThumbButton =
	'transform' | 'battloid' | 'fire' | 'missile' | 'hop' | 'drop' | 'exit' | 'drive';

/**
 * The key a thumb button stands for on this device, or null on touch.
 * `fighter`: the pad fires the Fighter's gun with B (#547), the walker's with RT.
 * `armour`: in the Cyclone's armour the pad's missiles are RB (#4245).
 */
export function buttonKey(
	id: ThumbButton,
	device: InputDevice,
	fighter = false,
	armour = false
): string | null {
	if (device === 'touch') return null;
	const pad = device === 'gamepad';
	switch (id) {
		// Transform, and its hold chip (#1480): the same key, held.
		case 'transform':
		case 'battloid':
			return pad ? padOf('transform') : keyOf('transform');
		case 'fire':
			return pad ? padOf(fighter ? 'fighterFire' : 'fire') : keyOf('fire');
		case 'missile':
			// In the Cyclone's armour the pad's missiles are RB (#3299), for X jumps there.
			return pad ? padOf(armour ? 'armourMissile' : 'missile') : keyOf('missile');
		case 'hop':
			return pad ? padOf('jump') : keyOf('jump');
		case 'drop':
			return dropGlyph(device);
		// Get out (#942): the Use key, F, or the pad's B.
		case 'exit':
			return useGlyph(device);
		// Into a car and out (#810): the Use (#1383), as Get out.
		case 'drive':
			return useGlyph(device);
	}
}

/** As much of a button as the key label writes to. */
export interface KeyedElement {
	getAttribute(name: string): string | null;
	setAttribute(name: string, value: string): void;
	removeAttribute(name: string): void;
}

/**
 * Writes each button's key into its `data-key` (the CSS shows it after the
 * name, "Transform (X)"), or takes it away on touch. Writes only what changed.
 */
export function labelThumbButtons(
	buttons: Partial<Record<ThumbButton, KeyedElement | null>>,
	device: InputDevice,
	fighter: boolean,
	armour = false
) {
	for (const [id, el] of Object.entries(buttons) as [ThumbButton, KeyedElement | null][]) {
		if (!el) continue;
		const key = buttonKey(id, device, fighter, armour);
		if (key === el.getAttribute('data-key')) continue;
		if (key) el.setAttribute('data-key', key);
		else el.removeAttribute('data-key');
	}
}
