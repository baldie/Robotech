import type { UseOffer } from '../../core/run';

/**
 * The on-screen Get out / Get in button (#222): a tap gets the pilot out of
 * Guardian or Battloid standing still, or back in from beside it, as G and
 * the pad's B do. On foot it is the one context button: beside Minmei's
 * cassette it takes it, beside the stereo it plays it (#450). Like the thumb column's other buttons (#324) it never takes
 * focus (the game clears its input when focus leaves the canvas), brings up
 * no callout, keeps its pointer, and lets it go when hidden.
 *
 * It sits one slot above the highest button showing in the column, and at
 * its foot on foot, where the rest are gone (`--thumb-slot`).
 */
export interface ExitPresses {
	pressExit(): void;
	/** Held down, or let go (#446: hold to repair); absent, a press is all it is. */
	holdExit?(on: boolean): void;
}

/** What the Use does now (core/run `useOffer`, #222, #1175), or null. */
export type ExitOffer = UseOffer;

const LABEL: Record<NonNullable<ExitOffer>, string> = {
	out: 'Get out',
	in: 'Get in',
	take: 'Take disc',
	play: 'Play disc',
	kit: 'Take repair kit',
	repair: 'Hold: repair',
	// The side box is `?usekey=old`'s (#920), where no tap gets in: the hold alone.
	inRepair: 'Hold: repair',
	// Battloid reaches in (#701), David's words for it.
	reach: 'Reach in',
	// Battloid's grapple (#2313): grab the foe in front, then mash the Use to overpower and throw it.
	grab: 'Grab',
	wrestle: 'Mash to throw',
	// The car (#2356).
	lift: 'Lift car',
	carry: 'Set down',
	// The pilot's hand (#918): one item at a time.
	pick: 'Pick up',
	// The tram (#932).
	board: 'Board tram',
	alight: 'Get off',
	// The targeting beacon (#927).
	beacon: 'Take beacon',
	plant: 'Hold: plant beacon',
	roof: 'Beacon: needs a rooftop',
	// The U.N. Spacy hangar's lift (#1258).
	lower: 'Hold: lower lift',
	raise: 'Hold: raise lift',
	// A mine in hand (#2901).
	mine: 'Hold: plant mine',
	dropMine: 'Hold: drop mine',
	// The side box is `?usekey=old`'s, where nothing is thrown (#2900).
	throw: 'Hold: throw',
	pickThrow: 'Hold: throw',
	// A ripe Flower of Life (#3227).
	pull: 'Hold: pull',
	pickPull: 'Hold: pull',
	// The Cyclone's tank (#2897).
	fill: 'Hold: fill tank',
	pickFill: 'Hold: fill tank',
	// A shining part (#3438).
	salvage: 'Hold: salvage',
	pickSalvage: 'Hold: salvage',
	uncover: 'Hold: pull the cloth',
	mendAlpha: 'Hold: repair',
	pickUncover: 'Hold: pull the cloth',
	pickMend: 'Hold: repair',
	mendShort: 'Needs scrap',
	upgrade: 'Get in · Hold: upgrade',
	pickUpgrade: 'Hold: upgrade',
	takeCan: 'Hold: take canister',
	pickTakeCan: 'Hold: take canister',
	pileIs: 'Canisters stored',
	// The Alpha Fighter over its hangar (#4473).
	landAlpha: 'Hold: land',
	// In a Shock Trooper's claw (#4073).
	struggle: 'Press repeatedly to break free'
};
/** The thumb column below it, in order (index.html). */
const COLUMN = ['transform', 'battloid', 'fire', 'hop', 'crouch'];

/**
 * A press and a hold on `button`, as the key's (#222, #446): it never takes
 * focus or a callout and keeps its pointer. The Use prompt on touch (#920)
 * is pressed the same way. Returns `release`, to let go of a pointer it holds.
 */
export function bindExitPresses(button: HTMLElement, input: ExitPresses) {
	const cancel = (event: Event) => event.preventDefault();
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		// The press first (#1474): a refused capture (a pointer lock held) never eats it.
		input.pressExit();
		input.holdExit?.(true);
		try {
			button.setPointerCapture?.(event.pointerId);
		} catch {
			// Not capturable now: the press stands, and the release still lets go.
		}
	});
	const release = (event: Event) => {
		input.holdExit?.(false);
		const id = (event as PointerEvent).pointerId;
		if (id !== undefined && button.hasPointerCapture?.(id)) button.releasePointerCapture?.(id);
	};
	button.addEventListener('pointerup', release);
	button.addEventListener('pointercancel', release);
	button.addEventListener('mousedown', cancel);
	button.addEventListener('contextmenu', cancel);
	button.addEventListener('touchstart', cancel, { passive: false });
	button.addEventListener('selectstart', cancel);
	button.addEventListener('dragstart', cancel);
	let pointer: number | null = null;
	button.addEventListener('gotpointercapture', (event) => {
		pointer = (event as PointerEvent).pointerId;
	});
	button.addEventListener('lostpointercapture', () => {
		pointer = null;
		input.holdExit?.(false);
	});
	return {
		/** Lets go: the hold ends, and a pointer held is released. */
		release() {
			input.holdExit?.(false);
			if (pointer !== null) {
				button.releasePointerCapture?.(pointer);
				pointer = null;
			}
		}
	};
}

export function bindExitButton(button: HTMLElement, input: ExitPresses) {
	const presses = bindExitPresses(button, input);
	let shown: ExitOffer = null;
	let slot = -1;
	return {
		/** Shows it as Get out or Get in, or hides it (letting go of its pointer). */
		show(offer: ExitOffer) {
			if (offer !== shown) {
				shown = offer;
				button.hidden = !offer;
				if (offer) button.textContent = LABEL[offer];
				if (!offer) presses.release();
			}
			if (!offer) return;
			const doc = button.ownerDocument;
			const under = COLUMN.filter((id) => doc?.getElementById(id)?.hidden === false).length;
			if (under !== slot) {
				slot = under;
				button.style?.setProperty('--thumb-slot', String(under));
			}
		}
	};
}
