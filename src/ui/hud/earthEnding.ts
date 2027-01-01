/**
 * Coordinates Earth's ending flow (#3411):
 * - Beat wave 8 (#4358) -> Victory -> Finish -> Credits roll (silent, #3471) -> Earth scores -> Title.
 * - Die on Earth (before that, or in endless) or End run in endless -> Earth scores (no credits) -> Title.
 */
import type { InputDevice } from '../../core/input/intent';
import type { RunOver } from '../../core/run';
import type { Fetch } from '../settings/hiscores';
import { createCreditsRoll } from './creditsRoll';
import { createEarthScores } from './earthScores';

export type EarthEndingPhase = 'idle' | 'credits' | 'scores';

export interface EarthEndingOptions {
	readonly scoresUrl: string | null;
	readonly speedScoresUrl?: string | null;
	readonly fetch: Fetch;
	readonly fetchCredits: () => Promise<string | null>;
	readonly buildLabel: () => string;
	/** Called as the credits or scores open: releases the on-foot pointer lock (#3757). */
	readonly onOpen: () => void;
	readonly onSilence: () => void;
	readonly onTitle: () => void;
}

export function createEarthEnding(parent: HTMLElement, options: EarthEndingOptions) {
	let phase: EarthEndingPhase = 'idle';
	let pendingOver: RunOver | null = null;
	let pendingSpeedrun = false;

	const scores = createEarthScores(parent, {
		scoresUrl: options.scoresUrl,
		...(options.speedScoresUrl !== undefined && { speedScoresUrl: options.speedScoresUrl }),
		fetch: options.fetch,
		buildLabel: options.buildLabel,
		onTitle() {
			phase = 'idle';
			pendingOver = null;
			pendingSpeedrun = false;
			options.onTitle();
		}
	});

	const credits = createCreditsRoll(parent, {
		fetchCredits: options.fetchCredits,
		onDone() {
			const over = pendingOver;
			const speedrun = pendingSpeedrun;
			pendingOver = null;
			pendingSpeedrun = false;
			if (!over) {
				phase = 'idle';
				options.onTitle();
				return;
			}
			phase = 'scores';
			scores.show(over, { speedrun });
		}
	});

	return {
		/** Finish chosen on Earth's Victory screen: silence game audio, roll credits, then scores. */
		startFinish(over: RunOver, device: InputDevice, speedrun = false) {
			if (phase !== 'idle') return;
			pendingOver = over;
			pendingSpeedrun = speedrun;
			phase = 'credits';
			options.onOpen();
			options.onSilence();
			credits.show(device);
		},
		/** Died on Earth or ended an endless run: skip credits, open scores directly. */
		startOver(over: RunOver) {
			if (phase !== 'idle') return;
			pendingOver = null;
			pendingSpeedrun = false;
			phase = 'scores';
			options.onOpen();
			scores.show(over, { speedrun: false });
		},
		step(dtMs: number, device: InputDevice) {
			if (phase === 'credits') credits.step(dtMs, device);
		},
		pollPads(pads: readonly (Gamepad | null)[]) {
			// The scores first: still shut, they note the press that skips the credits as held,
			// so it is not also a fresh A on "Try again" (#3729).
			scores.pollPads(pads);
			credits.pollPads(pads);
		},
		close() {
			phase = 'idle';
			pendingOver = null;
			pendingSpeedrun = false;
			credits.close();
			scores.close();
		},
		get phase() {
			return phase;
		},
		get open() {
			return phase !== 'idle';
		}
	};
}
