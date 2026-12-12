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

/**
 * `take` and `play`: Minmei's cassette (#450), on the same slot on foot.
 * `kit` and `repair`: a depot's repair kit (#620's word), and the hold that repairs (#446).
 * `cover` and `rise`: Battloid takes cover behind what it faces, and leaves it (#689).
 * `flip`: Battloid flips the car it faces onto its side, for cover (#704).
 * `reach`: Battloid reaches in through a window, a door or into rubble for a pickup (#701).
 * `pick` and `full`: the pilot's hand (#918): pick up what lies at their feet;
 * or, the hand already full beside something, nothing: drop first.
 */
export type ExitOffer =
	| 'out'
	| 'in'
	| 'take'
	| 'play'
	| 'kit'
	| 'repair'
	| 'cover'
	| 'rise'
	| 'flip'
	| 'reach'
	| 'pick'
	| 'full'
	| null;

const LABEL: Record<NonNullable<ExitOffer>, string> = {
	out: 'Get out',
	in: 'Get in',
	take: 'Take tape',
	play: 'Play tape',
	kit: 'Take repair kit',
	repair: 'Hold: repair',
	// Battloid's cover (#689), David's words for it.
	cover: 'Take cover',
	rise: 'Leave cover',
	// #704, David's words for it on #689.
	flip: 'Flip car',
	// Battloid reaches in (#701), David's words for it.
	reach: 'Reach in',
	// The pilot's hand (#918): one item at a time.
	pick: 'Pick up',
	full: 'Hands full: drop first'
};
/** The thumb column below it, in order (index.html). */
const COLUMN = ['transform', 'battloid', 'fire', 'hop'];

export function bindExitButton(button: HTMLElement, input: ExitPresses) {
	const cancel = (event: Event) => event.preventDefault();
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		button.setPointerCapture?.(event.pointerId);
		input.pressExit();
		input.holdExit?.(true);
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
	let shown: ExitOffer = null;
	let slot = -1;
	return {
		/** Shows it as Get out or Get in, or hides it (letting go of its pointer). */
		show(offer: ExitOffer) {
			if (offer !== shown) {
				shown = offer;
				button.hidden = !offer;
				if (offer) button.textContent = LABEL[offer];
				if (!offer) input.holdExit?.(false);
				if (!offer && pointer !== null) {
					button.releasePointerCapture?.(pointer);
					pointer = null;
				}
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
