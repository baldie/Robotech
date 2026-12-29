/**
 * The chat field's hush (#2239, spec section 7.3): while the field is open,
 * game keys go to the field and the stick lets go. The page's `RunInput`
 * wrapped so `sampleInput` reads no hands from it: every press is still
 * drained from its device (a key pressed while typing never fires later) and
 * read as none, the stick's axes and buttons are let go, the throttle lever
 * stays where it was, and the sight's point passes untouched.
 *
 * Kept outside `core/net/mp/` so single player's boot chunk never loads
 * multiplayer code (#1559): with nothing open it is the input as it was.
 */
import type { InputIntent } from '../input/intent';
import type { FootIntent } from '../onfoot';
import type { RunInput } from '../run';

/** The stick let go: the axes and buttons to rest, the throttle lever and the derived wake kept. */
function letGo(intent: InputIntent): InputIntent {
	return {
		...intent,
		pitch: 0,
		yaw: 0,
		roll: 0,
		boost: false,
		...(intent.ground ? { ground: { turn: 0, strafe: 0 } } : {}),
		...(intent.hop === undefined ? {} : { hop: false }),
		...(intent.crouch === undefined ? {} : { crouch: false })
	};
}

/** The pilot's hands let go. */
function standStill(foot: FootIntent): FootIntent {
	return {
		...foot,
		forward: 0,
		right: 0,
		turn: 0,
		tilt: 0,
		sprint: false,
		jump: false,
		up: false,
		crouch: false,
		use: false,
		radar: false,
		gas: false
	};
}

/**
 * `source` while `hushed()` is false; while it is true, the same devices read
 * (so their latches drain) and no hands passed on.
 */
export function hushInput(source: RunInput, hushed: () => boolean): RunInput {
	/** A press read from the device, and dropped while hushed. */
	const press = (read: (() => boolean) | undefined) => read && (() => (read() ? !hushed() : false));
	const held = <T>(read: (() => T) | undefined, rest: T) =>
		read && (() => (hushed() ? (read(), rest) : read()));
	const out: RunInput = {
		launch: () => (source.launch() ? !hushed() : false),
		intent: () => {
			const intent = source.intent();
			return hushed() ? letGo(intent) : intent;
		}
	};
	const presses = {
		transform: press(source.transform?.bind(source)),
		transformDown: held(source.transformDown?.bind(source), false),
		transformUp: press(source.transformUp?.bind(source)),
		battloid: press(source.battloid?.bind(source)),
		missile: press(source.missile?.bind(source)),
		shoot: press(source.shoot?.bind(source)),
		exit: press(source.exit?.bind(source)),
		drop: press(source.drop?.bind(source)),
		exitUp: press(source.exitUp?.bind(source)),
		skip: press(source.skip?.bind(source)),
		ready: press(source.ready?.bind(source)),
		fire: held(source.fire?.bind(source), false),
		exitDown: held(source.exitDown?.bind(source), false),
		look: held(source.look?.bind(source), 0),
		// Where the sight sits is not a hand on a control: kept, so nothing snaps when the field closes.
		aim: source.aim?.bind(source),
		// ...nor is where the camera stands (#3396).
		zoom: source.zoom?.bind(source)
	};
	for (const [key, read] of Object.entries(presses))
		if (read) (out as unknown as Record<string, unknown>)[key] = read;
	if (source.buy) {
		const buy = source.buy.bind(source);
		out.buy = (item) => (buy(item) ? !hushed() : false);
	}
	if (source.foot) {
		const foot = source.foot.bind(source);
		out.foot = () => {
			const intent = foot();
			return hushed() ? standStill(intent) : intent;
		};
	}
	return out;
}
