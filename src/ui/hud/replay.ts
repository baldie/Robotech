import { keyOf, PAD, padOf } from '../../core/input/bindings';
import type { InputDevice } from '../../core/input/intent';
/**
 * Instant replay from a gamepad (PR #56 review): a fresh press of A or Start.
 * Polled every frame, so a button already held (A is boost, often held through
 * the breach) has to be released and pressed again.
 */
export function createPadReplay(buttons: readonly number[] = PAD.replay) {
	let held = false;
	return {
		pressed(pads: readonly (Gamepad | null)[]): boolean {
			const down = pads.some((pad) => buttons.some((i) => pad?.buttons[i]?.pressed ?? false));
			const fresh = down && !held;
			held = down;
			return fresh;
		}
	};
}

/** What a fresh press of the replay key (Use, #3683) or pad replay button does (#3756). */
export type ReplayAction = 'replay' | 'retry' | 'next' | null;

export interface ReplayState {
	/** Fresh press (not a key repeat, not a held pad button). */
	readonly pressed: boolean;
	readonly menuUp: boolean;
	/** The high score's name entry (#1589) or Earth's credits and scores (#3411) are up. */
	readonly entryOpen: boolean;
	/** Victory or End run's "Run over" screen is up (or due): its buttons own the input (#3756). */
	readonly choosing: boolean;
	/** Space ending's replay prompt is due (`canReplay`). */
	readonly canReplay: boolean;
	/** MIA retry is due (`retryDue`). */
	readonly retryDue: boolean;
}

/**
 * Decides what a fresh replay press does, shared by keyboard and gamepad (#3756),
 * so neither bypasses the Victory / Run over choice screen, the name entry or Earth's ending.
 */
export function replayAction(state: ReplayState): ReplayAction {
	if (!state.pressed || state.menuUp || state.entryOpen || state.choosing) return null;
	if (state.canReplay) return 'replay';
	if (state.retryDue) return 'retry';
	return 'next';
}

/** The replay prompt; `cityFailed`: the arrival's city could not load, and it says so first (#904). */
export function replayPrompt(device: InputDevice, cityFailed = false): string {
	const how = howToReplay(device);
	return cityFailed ? `The city couldn't load. ${how}` : how;
}

function howToReplay(device: InputDevice): string {
	if (device === 'touch') return 'Tap Restart pass to fly again';
	return device === 'gamepad'
		? `Press ${padOf('replay')} or Restart pass to fly again`
		: `Press ${keyOf('replay')} or Restart pass to fly again`;
}
