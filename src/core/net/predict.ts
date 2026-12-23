/** Stub (#2432): the client's prediction. It predicts nothing and corrects nothing. */
import type { Quat, Vec3 } from '../math';
import type { WorldEvent } from '../players/events';
import { SOLO, type PlayerId } from '../players/id';
import type { RunRules } from '../run';
import type { RunAct } from './acts';
import type { InputRecord } from './messages';
import type { PoseError } from './own';
import type { View } from './view';

export const REPLAY_PER_STEP = 6;
export const EASE_STEPS = 6;
export const EASE_MOST = 5;

export interface Drift {
	readonly snaps: number;
	readonly desyncs: number;
	readonly worst: PoseError;
	readonly hashes: number;
	readonly hashMisses: number;
	readonly corrections: number;
	readonly replayed: number;
	readonly cuts: number;
}
export interface Ease {
	readonly body: 'craft' | 'foot' | 'car';
	readonly offset: Vec3;
	readonly turn: Quat;
	readonly facing: number;
}
export interface Truth {
	readonly through: { readonly tick: number } | { readonly seq: number };
	readonly view: View;
	readonly hash?: string;
}
export interface Predictor {
	readonly run: View;
	readonly unacked: number;
	readonly drift: Drift;
	begin(view: View, rules: RunRules): number;
	step(
		record: InputRecord,
		rules: RunRules
	): { readonly run: View; readonly held?: 'card'; readonly events: readonly WorldEvent[] };
	act(act: RunAct, rules: RunRules): number;
	clear(): void;
	take(truth: Truth): void;
	settle(): void;
	ease(alpha: number): Ease | null;
}

export function createPredictor(_me: PlayerId = SOLO): Predictor {
	let run = {} as View;
	const zero = { metres: 0, radians: 0 };
	return {
		get run() {
			return run;
		},
		unacked: 0,
		drift: {
			snaps: 0,
			desyncs: 0,
			worst: zero,
			hashes: 0,
			hashMisses: 0,
			corrections: 0,
			replayed: 0,
			cuts: 0
		},
		begin(view) {
			run = view;
			return 0;
		},
		step: () => ({ run, events: [] }),
		act: () => 0,
		clear() {},
		take() {},
		settle() {},
		ease: () => null
	};
}
