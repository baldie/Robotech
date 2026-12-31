/**
 * What ./colony.bench builds into one file and runs, in Node and in a slowed browser (#4066):
 * built as the game is, because `tsx` wraps every inner function in a call of its own, which
 * more than doubled what sensing a flood took. `./colony.bench.scene` has what is measured.
 */
import { loadInBabylon } from '../../assets/babylon';
import { withReference } from '../../../src/core/earth/colonyOption';
import { timePage, type Files, type PageTiming } from './colony.bench.page';
import {
	busy,
	countScene,
	LASTS,
	open,
	timeScene,
	townRules,
	type BenchScene,
	type Counts,
	type Timing
} from './colony.bench.scene';

export { countScene, timePage, timeScene };
export type { Counts, Files, PageTiming, Timing };

/** Node's Babylon reads this one, and any after it. */
export const ready = (file: string) => loadInBabylon(file);

/** KB: made in each of the scene's busy ticks, and still kept at the end of what was not there before them. */
export interface Heap {
	readonly perTickKb: number;
	readonly keptKb: number;
}
/** Needs Node with `--expose-gc`. */
export function heapOf(scene: BenchScene, units: number, arm: 'directed' | 'reference'): Heap {
	const { gc } = globalThis as { gc?: () => void };
	if (!gc) throw new Error('Run it with --expose-gc');
	const used = () => process.memoryUsage().heapUsed / 1024;
	const play = open({ scene, units, arm });
	const made: number[] = [];
	let from: number | null = null;
	for (let t = 0; t < LASTS; t++) {
		play.ready(t);
		const on = busy(scene, t);
		if (on && from === null) {
			gc();
			from = used();
		}
		const was = on ? used() : 0;
		play.next(t);
		// A tick the collector came by in says nothing.
		const now = on ? used() : 0;
		if (now > was) made.push(now - was);
	}
	gc();
	return { perTickKb: made.reduce((a, b) => a + b, 0) / made.length, keptKb: used() - from! };
}

/** What putting the setting on takes as a run's rules are made (ms, the middle of `times`), beside making them. */
export function bootOf(times = 200): { readonly rulesMs: number; readonly colonyMs: number } {
	const middle = (all: number[]) => all.sort((a, b) => a - b)[Math.floor(all.length / 2)]!;
	const clocked = (f: () => unknown) => {
		const from = performance.now();
		f();
		return performance.now() - from;
	};
	const made = townRules('');
	return {
		rulesMs: middle(Array.from({ length: 5 }, () => clocked(() => townRules('')))),
		colonyMs: middle(Array.from({ length: times }, () => clocked(() => withReference(made))))
	};
}
