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
