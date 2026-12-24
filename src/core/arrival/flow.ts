/**
 * The handoff from the space run to the arrival in the city (#215), frame by
 * frame: fetch the city's code as the craft crosses the breach, build the city
 * once the doors' black is all the way down, then enter it. main.ts supplies
 * the engine-side steps; the order, and what happens when one of them fails,
 * live here where a test can run them.
 *
 * - Nothing happens while the menu is open: the build is half a second of
 *   main-thread work, and must not land under the menu.
 * - A fetch that fails, one that has not come back by `ARRIVAL_STALL_MS`, or
 *   a build that throws, never strands the player in the black: the run drops
 *   its arrival and the replay prompt shows, saying the city could not load
 *   (`failed`). A slow load is not a failure (#904): until the stall time
 *   the black holds and the city still comes. The next run fetches again.
 * - Only an arrival is undone by a replay: a city the page opened in
 *   (`?biome=city`) stays.
 */
import { arrivalStalled } from '../mission/sequencer';
import { arrivalDue, msSinceEnd, type Run } from '../run';
import { strandRun } from '../net/acts';

export interface ArrivalFlowDeps<Module, City, R extends Run = Run> {
	/** Fetches the city's code (a lazy chunk). */
	load(): Promise<Module>;
	/** Builds the city, hidden. Slow, and may throw. */
	build(module: Module): City;
	/** Hides space, shows the city, takes its rules: the arrival run to play now. */
	enter(city: City, from: R): R;
	/** Puts space back and hides the city: a replay after an arrival. */
	leave(city: City): void;
	/**
	 * The run with its arrival dropped, when the city cannot come (#835: an
	 * act, so the server drops it too). Absent: core/net/acts `strandRun`.
	 */
	strand?(run: R): R;
	log(message: string, error: unknown): void;
	/**
	 * Frames the loading screen is drawn before the build starts (#3015): the build
	 * blocks the page, so the screen must be on the glass first. Absent: none.
	 */
	paintFrames?: number;
}

export interface ArrivalFlowFrame<R extends Run = Run> {
	/** The run to play on with: the same one, the arrival's, or one that gave up on it. */
	readonly run: R;
	/** A slow step ran this frame (the build, the switch): the frame's time should not be flown. */
	readonly slow: boolean;
	/** The run went into the city this frame: a biome entry, which raises the biome card (#2006). */
	readonly entered: boolean;
	/** The doors' black is down and the city is not in yet (#3015): the page shows its loading screen. */
	readonly loading?: boolean;
}

export function createArrivalFlow<Module, City, R extends Run = Run>(
	deps: ArrivalFlowDeps<Module, City, R>
) {
	let module: Module | null = null;
	let fetching: Promise<unknown> | null = null;
	let city: City | null = null;
	let failed = false;
	let arrived = false;
	/** Frames the run has been due with nothing built, for the loading screen to be drawn (#3015). */
	let waited = 0;
	const giveUp = (run: R): ArrivalFlowFrame<R> => ({
		run: (deps.strand ?? strandRun)(run),
		slow: false,
		entered: false
	});
	return {
		/** Whether the run went into the city, so a replay must come back out. */
		get arrived() {
			return arrived;
		},
		/** Whether the city could not load or be built: the replay prompt says so (#904). */
		get failed() {
			return failed;
		},
		frame(run: R, paused: boolean): ArrivalFlowFrame<R> {
			const still = { run, slow: false, entered: false };
			if (paused || !run.arrives || msSinceEnd(run) === null) return still;
			if (failed) return giveUp(run);
			if (!fetching) {
				const attempt: Promise<unknown> = deps.load().then(
					(loaded) => (module = loaded),
					(error: unknown) => {
						deps.log('The city could not load; the replay stays.', error);
						// A fetch a stalled run gave up on fails no later run.
						if (fetching === attempt) failed = true;
					}
				);
				fetching = attempt;
			}
			if (!module && arrivalStalled(msSinceEnd(run)!, run.doors)) {
				deps.log('The city took too long to load; the replay stays.', null);
				failed = true;
				return giveUp(run);
			}
			if (!arrivalDue(run)) return still;
			if (!city && !(module && waited >= (deps.paintFrames ?? 0))) {
				waited++;
				return { ...still, loading: true };
			}
			if (!module) return still;
			if (!city) {
				try {
					city = deps.build(module);
				} catch (error) {
					deps.log('The city could not be built; the replay stays.', error);
					failed = true;
					return giveUp(run);
				}
				return { run, slow: true, entered: false, loading: true };
			}
			waited = 0;
			arrived = true;
			return { run: deps.enter(city, run), slow: true, entered: true };
		},
		/** A replay: back out of the city if the run arrived in it, and try again next time. */
		reset() {
			if (failed) {
				failed = false;
				if (!module) fetching = null;
			}
			if (arrived && city) deps.leave(city);
			arrived = false;
			waited = 0;
		}
	};
}
