import { describe, expect, it } from 'vitest';
import { KEYS, setUseKeyScheme } from '../../core/input/bindings';
import { canGoAgain, canGoEndless, WAVES, type Waves } from '../../core/waves/waves';
import { createPadReplay, replayAction, replayPrompt, type ReplayState } from './replay';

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
		expect(replayPrompt('mouse')).toContain('Press F');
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

describe('replayAction (#3756)', () => {
	const base: ReplayState = {
		pressed: true,
		menuUp: false,
		nameEntryOpen: false,
		choosing: false,
		canReplay: false,
		retryDue: false
	};
	const wonAtChoice: Waves = {
		index: WAVES.lineup.length - 1,
		phase: 'won',
		phaseMs: WAVES.victoryMs + WAVES.promptMs,
		escorts: []
	};
	const quitAtChoice: Waves = {
		index: 4,
		phase: 'fighting',
		phaseMs: WAVES.promptMs,
		escorts: [],
		endless: { seed: 1 },
		over: 'quit'
	};

	it('does nothing while the Victory choice is up, even though retryDue is true', () => {
		expect(canGoAgain(wonAtChoice, WAVES)).toBe(true);
		expect(canGoEndless(wonAtChoice, WAVES)).toBe(true);
		// Repro: pressing the replay key (Use: F, or G under ?usekey=old) on Victory must not reset.
		for (const scheme of ['new', 'old'] as const) {
			setUseKeyScheme(scheme);
			try {
				const code = KEYS.replay[0]!;
				expect(
					replayAction({
						...base,
						pressed: (KEYS.replay as readonly string[]).includes(code),
						choosing: canGoAgain(wonAtChoice, WAVES),
						retryDue: true
					})
				).toBeNull();
			} finally {
				setUseKeyScheme('new');
			}
		}
	});

	it('does nothing while End run’s Run over choice screen is up, matching gamepad', () => {
		expect(canGoAgain(quitAtChoice, WAVES)).toBe(true);
		expect(canGoEndless(quitAtChoice, WAVES)).toBe(false);
		expect(
			replayAction({ ...base, choosing: canGoAgain(quitAtChoice, WAVES), retryDue: true })
		).toBeNull();
	});

	it('retries on the MIA screen (#3683), replays at space ending, and cycles downed teammates', () => {
		expect(replayAction({ ...base, retryDue: true })).toBe('retry');
		expect(replayAction({ ...base, canReplay: true })).toBe('replay');
		expect(replayAction({ ...base, canReplay: true, retryDue: true })).toBe('replay');
		expect(replayAction(base)).toBe('next');
	});

	it('ignores repeats/unpressed keys and presses while the menu or name entry is up', () => {
		expect(replayAction({ ...base, pressed: false, retryDue: true })).toBeNull();
		expect(replayAction({ ...base, menuUp: true, retryDue: true })).toBeNull();
		expect(replayAction({ ...base, nameEntryOpen: true, retryDue: true })).toBeNull();
		expect(replayAction({ ...base, choosing: true, canReplay: true })).toBeNull();
	});
});
