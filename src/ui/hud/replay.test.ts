import { describe, expect, it } from 'vitest';
import { createPadReplay, replayPrompt } from './replay';

const pad = (pressed: number[]) =>
	({
		buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i) }))
	}) as unknown as Gamepad;

describe('createPadReplay', () => {
	it('fires once on a fresh press of A or Start', () => {
		for (const button of [0, 9]) {
			const replay = createPadReplay();
			expect(replay.pressed([pad([])])).toBe(false);
			expect(replay.pressed([pad([button])])).toBe(true);
			expect(replay.pressed([pad([button])])).toBe(false);
		}
	});
	it('does not fire again for A held from boosting into the breach', () => {
		const replay = createPadReplay();
		expect(replay.pressed([pad([])])).toBe(false);
		// Boost pressed mid-flight: an edge main.ts ignores (the run has not ended).
		expect(replay.pressed([pad([0])])).toBe(true);
		// Still held through the breach and the cut: no new press.
		expect(replay.pressed([pad([0])])).toBe(false);
		expect(replay.pressed([pad([0])])).toBe(false);
		expect(replay.pressed([pad([])])).toBe(false);
		expect(replay.pressed([pad([0])])).toBe(true);
	});
	it('ignores empty slots and other buttons', () => {
		const replay = createPadReplay();
		replay.pressed([null, pad([])]);
		expect(replay.pressed([null, pad([1, 2, 3])])).toBe(false);
	});
});

describe('replayPrompt', () => {
	it('names the control the player is holding', () => {
		expect(replayPrompt('gamepad')).toContain('Press A');
		expect(replayPrompt('mouse')).toContain('Press R');
		// A phone has no R key; the Restart pass button is on screen.
		expect(replayPrompt('touch')).toBe('Tap Restart pass to fly again');
	});
});

describe('replayPrompt after a city that could not load (#904)', () => {
	it('says what happened, then how to fly again', () => {
		for (const device of ['mouse', 'gamepad', 'touch'] as const) {
			const said = replayPrompt(device, true);
			expect(said.startsWith("The city couldn't load.")).toBe(true);
			expect(said).toContain(replayPrompt(device));
		}
		expect(replayPrompt('mouse')).not.toContain('city');
	});
});
