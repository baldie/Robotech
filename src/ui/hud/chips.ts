/**
 * One language for "what you can press right now" (#1480, #1593 C). David, 2026-12-14: "it should be the same
 * button that is shown when you're pressing the F key or the X button on the
 * gamepad. That should be the same button that you press on a touchscreen to
 * either tap or hold it for it to do its thing."
 *
 * Every input the HUD offers is one control chip: the repair radial's round
 * keycap (#754) with the device's glyph in it (none on touch, where the cap is
 * the button), and the action's word beside it in paper white. A hold has its
 * ring drawn from the start, ghost green, filling as it is held: the ring is
 * what says "hold me" before the first press. A key that both taps and holds
 * shows two chips, the tap on top and the hold under it, each with its word.
 *
 * Where (#942 stands): the centre is for what the thing in front of you just
 * made possible (Get in, the repair, a pickup, getting into a car you stand
 * beside); the right-hand column for what your mode always allows (Fire,
 * Missiles, Transform, Get out, Drop, Jump, Crouch). Same chip in both.
 *
 * View only: the chips read the run's offers (core/run `useOffer`,
 * `driveOffer`) and press the same input calls as the keys, so every press
 * still reaches the run as one of `PRESSES` (core/net/messages).
 *
 * Each word sits on a dark plate (#1593 C, David's verdict); `?usekey=old`
 * keeps the old look.
 */
import type { InputDevice } from '../../core/input/intent';
import { driveLabel, type DriveOffer } from './driveButton';
import type { ExitOffer } from './exitButton';
import type { RadialView } from './repairRadial';
import {
	buttonKey,
	mashWord,
	mendWord,
	partWord,
	pileWord,
	useGlyph,
	useLabel,
	type PileSays
} from './usePrompt';

/**
 * `?glyphs=keys|pad|touch` (`view`, capture and debug only): the glyphs drawn
 * as if that device were in hand, so a headless shot shows a pad's. Absent,
 * the device in hand.
 */
export function glyphDevice(search: string, device: InputDevice): InputDevice {
	const raw = new URLSearchParams(search).get('glyphs')?.trim().toLowerCase();
	if (raw === 'pad') return 'gamepad';
	if (raw === 'touch') return 'touch';
	if (raw === 'keys') return 'mouse';
	return device;
}

/**
 * How a chip takes a press: `press` as the key (down presses, held while
 * down), `tap` only on release (its key also holds, so the tap waits), `hold`
 * only held (let go early, nothing), `none` dimmed.
 */
/**
 * `pressHold` (#1868): a hold timed from the press, the beacon's plant: down is
 * a press as well as a hold (core arms the plant on the press), drawn as a hold chip.
 */
export type ChipRole = 'press' | 'tap' | 'hold' | 'pressHold' | 'none';

export interface ChipView {
	readonly word: string;
	/** The glyph in the cap, or null on touch. */
	readonly key: string | null;
	/** A hold chip: its ring is drawn from the start. */
	readonly hold: boolean;
	/** 0 to 1: how far round the ring is (a hold chip's only). */
	readonly fill: number;
	/** The key is held and the ring filling. */
	readonly held: boolean;
	/** Can't yet: glyph and word dimmed, a press does nothing. */
	readonly dim: boolean;
	readonly role: ChipRole;
}

/** A tap and a hold on one key (#920 item 4, #1258): the tap's word over the hold's. */
const SPLIT: Partial<Record<NonNullable<ExitOffer>, readonly [string | null, string]>> = {
	inRepair: ['Get in', 'Repair'],
	repair: [null, 'Repair'],
	lower: ['Get out', 'Lower lift'],
	// Parked down in the hall (#1490): a tap gets out there too.
	raise: ['Get out', 'Raise lift']
};

/**
 * The centre's chips for this frame, top first: the Use's offer, else the
 * car's Get in beside a parked car (finding 2: getting in is a context
 * action; Get out of a car stays on the side). `held` and `fill` are the
 * hold's (core/run `activeHold`, the shared hold: the repair's or the lift's).
 */
export function useChips(
	offer: ExitOffer,
	drive: DriveOffer,
	device: InputDevice,
	held: boolean,
	fill: number,
	mash: number | null = null,
	/** What `drive` offers is a bike (#2894). */
	bike = false,
	/** What the Alpha Fighter's repair still asks for, in scrap (#4362). */
	price: number | null = null,
	/** ...and what its hangar has to say (#4368). */
	pile: PileSays | null = null
): ChipView[] {
	const key = useGlyph(device);
	const chip = (word: string, role: ChipRole, extra: Partial<ChipView> = {}): ChipView => ({
		word,
		key,
		hold: role === 'hold' || role === 'pressHold',
		fill: 0,
		held: false,
		dim: false,
		role,
		...extra
	});
	// The beacon off a roof takes no press, nor the Alpha with no scrap (#4437) or its bench (#4368): the car beside you may have the Use.
	const hint = !offer || offer === 'roof' || offer === 'mendShort' || offer === 'pileIs';
	if (hint && (drive === 'in' || drive === 'dead')) return [chip(driveLabel(drive, bike), 'press')];
	if (!offer) return [];
	if (offer === 'roof') return [chip('Needs a rooftop', 'none', { dim: true })];
	// The grapple's mash (#2418): each press fills the ring round the cap, the foe drains it.
	// ...and a Shock Trooper's claw (#4073) the same.
	const mashes = mashWord(offer, device);
	if (mashes && mash !== null) {
		return [chip(mashes, 'press', { hold: true, fill: mash, held: true })];
	}
	// The beacon on a roof (#1868): a short hold from the press plants it; a tap does nothing.
	if (offer === 'plant') return [chip('Plant beacon', 'pressHold', { fill, held })];
	// A mine in hand (#2901), the same.
	if (offer === 'mine') return [chip('Plant mine', 'pressHold', { fill, held })];
	// ...and dropped off the back of the Cyclone (#4017), under Get off's own button.
	if (offer === 'dropMine') return [chip('Drop mine', 'pressHold', { fill, held })];
	// The car beside a hold that leaves the tap over (#3343): a dead one is got into too.
	const ride = drive === 'in' || drive === 'dead' ? [chip(driveLabel(drive, bike), 'tap')] : [];
	// A canister to throw (#2900), the same, under a tap's pick-up when something lies there, or the car's.
	const thrown = chip('Throw', 'pressHold', { fill, held });
	if (offer === 'throw') return [...ride, thrown];
	if (offer === 'pickThrow') return [chip('Pick up', 'tap'), thrown];
	// A ripe Flower of Life (#3227): held longer, under a tap for what lies there, or for the bike beside it.
	if (offer === 'pull' || offer === 'pickPull') {
		const pull = chip('Pull', 'pressHold', { fill, held });
		if (offer === 'pickPull') return [chip('Pick up', 'tap'), pull];
		return [...ride, pull];
	}
	// A shining part (#3438), over all of them: a tap is still for what lies there, or the bike.
	if (offer === 'salvage' || offer === 'pickSalvage') {
		const salvage = chip('Salvage', 'pressHold', { fill, held });
		return offer === 'pickSalvage' ? [chip('Pick up', 'tap'), salvage] : [...ride, salvage];
	}
	// The Alpha Fighter in its hangar (#4362): its cloth, then its repair, for what is still to pay.
	if (offer === 'mendShort') return [chip(mendWord(offer, price), 'none', { dim: true })];
	if (offer === 'uncover' || offer === 'mendAlpha')
		return [...ride, chip(mendWord(offer, price), 'pressHold', { fill, held })];
	if (offer === 'pickUncover' || offer === 'pickMend') {
		const hold = mendWord(offer === 'pickMend' ? 'mendAlpha' : 'uncover', price);
		return [chip('Pick up', 'tap'), chip(hold, 'pressHold', { fill, held })];
	}
	// The canisters stored by it, and its parts made better (#4368): a hold, over a tap that gets in or picks up.
	const stored = pile?.stored ?? 0;
	if (offer === 'pileIs') return [chip(pileWord(stored, false), 'none', { dim: true })];
	if (offer === 'takeCan' || offer === 'pickTakeCan') {
		const take = chip(pileWord(stored, true), 'pressHold', { fill, held });
		return offer === 'pickTakeCan' ? [chip('Pick up', 'tap'), take] : [...ride, take];
	}
	if (offer === 'upgrade' || offer === 'pickUpgrade') {
		const word = pile?.part ? partWord(pile.part, stored) : 'Upgrade';
		const tap = chip(offer === 'upgrade' ? 'Get in' : 'Pick up', 'tap');
		return [tap, chip(word, 'pressHold', { fill, held })];
	}
	// ...and with too little for one, what it would take.
	if (offer === 'in' && pile?.part)
		return [chip('Get in', 'press'), chip(partWord(pile.part, stored), 'none', { dim: true })];
	// The Alpha Fighter over its hangar (#4473), for as long as it is held.
	if (offer === 'landAlpha') return [chip('Land', 'hold', { fill, held })];
	// Beside the Cyclone with something to pour (#3436): a tap gets on, or picks up what lies there.
	if (offer === 'fill' || offer === 'pickFill') {
		const pour = chip('Fill tank', 'hold', { fill, held });
		return offer === 'pickFill' ? [chip('Pick up', 'tap'), pour] : [...ride, pour];
	}
	const split = SPLIT[offer];
	if (split) {
		const [tap, hold] = split;
		const ring = chip(hold, 'hold', { fill, held });
		if (tap) return [chip(tap, 'tap'), ring];
		return offer === 'repair' ? [...ride, ring] : [ring];
	}
	const word = useLabel(offer);
	return word ? [chip(word, 'press')] : [];
}

export type Form = 'fighter' | 'guardian' | 'battloid';

const TAP_TO: Record<Form, string> = {
	fighter: 'Guardian',
	guardian: 'Fighter',
	battloid: 'Guardian'
};
const HOLD_TO: Record<Form, string> = {
	fighter: 'Battloid',
	guardian: 'Battloid',
	battloid: 'Fighter'
};

/**
 * Transform's chips (#315): where a tap takes you (core/guardian/mode
 * `tapForm`) and, with the hold there, where a hold does (`holdForm`), the
 * hold's ring at `fill` (the run's own timer, core/input/tapHold).
 */
export function transformChips(
	form: Form,
	hold: boolean,
	device: InputDevice,
	fill: number
): {
	tap: { word: string; key: string | null };
	hold: { word: string; key: string | null; fill: number } | null;
} {
	const key = buttonKey('transform', device);
	return {
		tap: { word: TAP_TO[form], key },
		hold: hold ? { word: HOLD_TO[form], key, fill } : null
	};
}

export type ChipAction = 'press' | 'holdOn' | 'holdOff';

/** What a pointer going down or up on a chip does, as the key would. */
export function chipActions(role: ChipRole, phase: 'down' | 'up'): ChipAction[] {
	switch (role) {
		case 'press':
		case 'pressHold':
			return phase === 'down' ? ['press', 'holdOn'] : ['holdOff'];
		// A whole tap at once on release: it never stays down long enough to hold.
		case 'tap':
			return phase === 'down' ? [] : ['press', 'holdOn', 'holdOff'];
		case 'hold':
			return phase === 'down' ? ['holdOn'] : ['holdOff'];
		case 'none':
			return [];
	}
}

/** The input calls a chip makes. */
export interface ChipPresses {
	press(): void;
	hold(on: boolean): void;
}

/**
 * A chip's pointer presses on `el`, its role read at the press (the centre's
 * chips change role with the offer). Like the thumb buttons (#324) it never
 * takes focus, brings up no callout and keeps its pointer; Enter or Space on
 * a focused button (a click with no pointer) is a press and release.
 */
export function bindChipPresses(
	el: HTMLElement,
	role: () => ChipRole,
	input: ChipPresses,
	refocus: () => void = () => {}
) {
	const run = (actions: readonly ChipAction[]) => {
		for (const a of actions) {
			if (a === 'press') input.press();
			else input.hold(a === 'holdOn');
		}
	};
	let down: ChipRole | null = null;
	let pointer: number | null = null;
	const cancel = (event: Event) => event.preventDefault();
	el.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		down = role();
		run(chipActions(down, 'down'));
		try {
			el.setPointerCapture?.(event.pointerId);
			pointer = event.pointerId;
		} catch {
			// Not capturable now (a pointer lock): the press stands, the release still comes.
		}
	});
	const up = (fires: boolean) => {
		if (down === null) return;
		const was = down;
		down = null;
		// A cancelled press lets go of a hold, and fires no tap.
		run(fires ? chipActions(was, 'up') : chipActions(was, 'up').filter((a) => a === 'holdOff'));
		if (pointer !== null && el.hasPointerCapture?.(pointer)) el.releasePointerCapture?.(pointer);
		pointer = null;
		refocus();
	};
	el.addEventListener('pointerup', () => up(true));
	el.addEventListener('pointercancel', () => up(false));
	el.addEventListener('lostpointercapture', () => up(false));
	el.addEventListener('click', (event) => {
		if ((event as MouseEvent).detail !== 0) return;
		const r = role();
		run([...chipActions(r, 'down'), ...chipActions(r, 'up')]);
		refocus();
	});
	el.addEventListener('mousedown', cancel);
	el.addEventListener('contextmenu', cancel);
	el.addEventListener('touchstart', cancel, { passive: false });
	el.addEventListener('selectstart', cancel);
	el.addEventListener('dragstart', cancel);
	return {
		/** Lets go, as a cancel: shown no more, it holds nothing. */
		release() {
			up(false);
		}
	};
}

/** A centre chip as the radial draws it (ui/hud/repairRadial): the ring only on a hold. */
export function chipRadial(chip: ChipView): RadialView {
	return {
		fill: chip.fill,
		held: chip.held,
		key: chip.key,
		label: chip.word,
		ring: chip.hold,
		dim: chip.dim
	};
}
