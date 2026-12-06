import type { InputDevice } from '../../core/input/intent';
/**
 * Instant replay from a gamepad (PR #56 review): a fresh press of A or Start.
 * Polled every frame, so a button already held (A is boost, often held through
 * the breach) has to be released and pressed again.
 */
const REPLAY_BUTTONS = [0, 9];

export function createPadReplay() {
	let held = false;
	return {
		pressed(pads: readonly (Gamepad | null)[]): boolean {
			const down = pads.some((pad) =>
				REPLAY_BUTTONS.some((i) => pad?.buttons[i]?.pressed ?? false)
			);
			const fresh = down && !held;
			held = down;
			return fresh;
		}
	};
}

export function replayPrompt(device: InputDevice): string {
	if (device === 'touch') return 'Tap Restart pass to fly again';
	return device === 'gamepad'
		? 'Press A or Restart pass to fly again'
		: 'Press R or Restart pass to fly again';
}
