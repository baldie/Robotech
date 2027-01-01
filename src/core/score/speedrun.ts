// Which runs the Fastest runs board takes (#3750). Apart from `board.ts` because the
// relay runs that one, and `EXPERIMENTS` needs Vite's `import.meta.glob`.
import { EARTH_WAVES } from '../earth/waveCounts';
import { EXPERIMENTS, type Experiment } from '../experiments';

/**
 * URL words allowed on a speedrun-eligible start (#3750): player control prefs,
 * Options > Graphics switches, and view-only board/HUD words. An Experimental
 * entry is not listed here: its own `tag` says (#4234). Any start, wave, seed, debug, or `sim` switch disqualifies the run.
 */
const SPEEDRUN_ALLOWED_PARAMS = new Set([
	'pitch',
	'wheel',
	'touch',
	'shadows',
	'cityshadows',
	'bloom',
	'cityfilm',
	'shafts',
	'scores',
	'fps',
	'meterbg',
	'glyphs',
	// Earth's old switch (#3413): links with it still go round, and it does nothing now.
	'toearth'
]);

/** True when `search` has no start, wave, debug, or `sim` switch (#3750). */
export function cleanSpeedrunLink(
	search: string,
	registry: readonly Experiment[] = EXPERIMENTS
): boolean {
	const viewOnly = new Set(registry.filter((e) => e.tag === 'view').map((e) => e.param));
	for (const [param] of new URLSearchParams(search)) {
		const word = param.trim().toLowerCase();
		if (!SPEEDRUN_ALLOWED_PARAMS.has(word) && !viewOnly.has(word)) return false;
	}
	return true;
}

/** True when a run over is eligible for the Fastest runs board (#3750). */
export function isSpeedrunEligible(input: {
	readonly fromNormalStart: boolean;
	readonly search: string;
	readonly multiplayer: boolean;
	readonly why: 'won' | 'mia' | 'quit';
	readonly endless: boolean;
	readonly wave: number;
	/** True when this run started with the last run's wreck in the Earth town (#4343). */
	readonly hasWreck?: boolean;
}): boolean {
	return (
		input.fromNormalStart &&
		!input.multiplayer &&
		!input.hasWreck &&
		input.why === 'won' &&
		!input.endless &&
		input.wave === EARTH_WAVES &&
		cleanSpeedrunLink(input.search)
	);
}
