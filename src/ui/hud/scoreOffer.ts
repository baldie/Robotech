/**
 * The post-run high-score offer (#1589, #2088, #3939): asks the shared board
 * whether a run's score makes the top 100 and holds the retry / Fly again
 * prompt until that answer (or timeout) is settled and any qualifying name
 * entry has opened. Render only reads: it reacts to `RunStep.over` and never
 * mutates `Run`.
 */
import type { RunOver } from '../../core/run';
import { makesBoard } from '../../core/score/board';
import { fetchBoard, type Fetch } from '../settings/hiscores';

/** How long a score offer waits for the relay before opening the name entry anyway (#2088). */
export const OFFER_BOARD_TIMEOUT_MS = 2_000;

export interface ScoreOfferOptions {
	readonly scoresUrl: string | null;
	readonly fetch: Fetch;
	readonly timeoutMs?: number;
}

export interface ScoreOffer {
	/** Starts checking the board for a finished run's score (no-op if `over.score <= 0`). */
	ask(over: RunOver): void;
	/** Cancels any in-flight check and drops any queued offer (called on run reset). */
	clear(): void;
	/** Takes the queued qualifying run-over so the name entry can open, or null if none. */
	take(): RunOver | null;
	/** True while a board check is still in flight. */
	readonly checking: boolean;
	/** The qualifying run-over waiting to open the name entry, or null. */
	readonly pending: RunOver | null;
	/** True while retry must wait: either the board check is out or its entry has not opened yet. */
	readonly holding: boolean;
}

export function createScoreOffer(options: ScoreOfferOptions): ScoreOffer {
	const timeoutMs = options.timeoutMs ?? OFFER_BOARD_TIMEOUT_MS;
	let gen = 0;
	let checking = false;
	let pending: RunOver | null = null;

	return {
		ask(over) {
			const ask = ++gen;
			pending = null;
			if (!(over.score > 0) || !Number.isFinite(over.score)) {
				checking = false;
				return;
			}
			const finish = (ok: boolean) => {
				if (ask !== gen) return;
				checking = false;
				if (ok) pending = over;
			};
			if (!options.scoresUrl) {
				checking = false;
				pending = over;
				return;
			}
			checking = true;
			void fetchBoard(options.scoresUrl, options.fetch, timeoutMs).then(
				(view) => finish(makesBoard(over.score, view)),
				() => finish(true)
			);
		},
		clear() {
			gen++;
			checking = false;
			pending = null;
		},
		take() {
			const next = pending;
			pending = null;
			return next;
		},
		get checking() {
			return checking;
		},
		get pending() {
			return pending;
		},
		get holding() {
			return checking || pending !== null;
		}
	};
}

/** Whether the post-run stamp has landed and no overlay or co-op wait is up (#441, #447). */
export interface StampReadyState {
	readonly menuOpen: boolean;
	readonly entryOpen: boolean;
	readonly downed: boolean;
	readonly canGoAgain: boolean;
	readonly canRetry: boolean;
}

export function stampReady(state: StampReadyState): boolean {
	if (state.menuOpen || state.entryOpen || state.downed) return false;
	return state.canGoAgain || state.canRetry;
}

/** Whether the player may trigger retry or Fly again (#441, #447, #3939). */
export interface RetryDueState extends StampReadyState {
	/** A score-board check is still out or its qualifying entry has not opened yet. */
	readonly scoreHolding: boolean;
	/** Earth's post-run scores screen is queued to open on this stamp (#3411). */
	readonly earthPending: boolean;
}

export function isRetryDue(state: RetryDueState): boolean {
	return stampReady(state) && !state.scoreHolding && !state.earthPending;
}
