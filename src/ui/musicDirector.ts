import type { MusicMomentId } from '../core/audio/customMusic';
import {
	finishMusicOneshot,
	hiveTakesOver,
	inBattle,
	MUSIC_MOMENT_IDLE,
	resolveMusicPlayback,
	stepMusicMoment,
	type MusicMomentContext
} from '../core/audio/musicMoment';
import type { CustomMusicController } from './customMusic';
import type { Music } from './music';

export interface MusicDirector {
	/** Every sim tick: picks the moment, and asks for its track when it changes. MIA fades it all out (#4287). */
	step(ctx: MusicMomentContext): void;
	/** The player picked, cleared or reconnected a file, or one would not play. */
	filesChanged(): void;
	/** A new run. */
	reset(): void;
	/** Whether battle is on, and whether its music should give way to the song at the hive (#4520). */
	hive(): { readonly battle: boolean; readonly takesOver: boolean };
}

/**
 * Turns the run's music moment (#3719) into requests on the soundtrack. A
 * request is an event: the moment changed, or battle began or ended (#4101).
 * A track ending, a one-shot with no file and time passing are not events.
 */
export function createMusicDirector(
	soundtrack: Pick<Music, 'request' | 'setOverride' | 'mia'>,
	files: Pick<CustomMusicController, 'urlFor' | 'reportUnplayable'>
): MusicDirector {
	let moment = MUSIC_MOMENT_IDLE;
	/** The file that fits the moment, whether or not it plays. */
	let fits: string | null = null;

	/** What fits now; a one-shot with no track is over at once. */
	function plan() {
		const playback = resolveMusicPlayback(moment, (id) => files.urlFor(id));
		if (playback.oneshotUnfilled) moment = finishMusicOneshot(moment);
		fits = playback.url;
		return playback;
	}
	function endOneshot() {
		moment = finishMusicOneshot(moment);
		plan();
	}
	const options = (id: MusicMomentId | null) => ({
		battle: inBattle(moment),
		...(id ? { onBroken: () => files.reportUnplayable(id) } : {}),
		onEnded: endOneshot
	});
	/** Plays what fits at once, if that is not what was asked for last. */
	function set() {
		const { url, momentId } = plan();
		soundtrack.setOverride(url, options(momentId));
	}

	return {
		step(ctx) {
			soundtrack.mia(ctx.run.death.mia !== null);
			const before = moment;
			moment = stepMusicMoment(before, ctx);
			const changed = () =>
				moment.active !== before.active || inBattle(moment) !== inBattle(before);
			if (before.clockMs < 0) {
				// The run's first tick picks its opening track; it does not change one.
				set();
				return;
			}
			if (!changed()) return;
			const { url, momentId } = plan();
			// A one-shot with no file changed nothing.
			if (!changed()) return;
			// One faded past or dropped is over: it must not wait for the silence to end.
			if (!soundtrack.request(url, options(momentId))) endOneshot();
		},
		filesChanged() {
			const was = fits;
			// Another slot's file is no reason to break a silence.
			if (plan().url !== was) set();
		},
		reset() {
			moment = MUSIC_MOMENT_IDLE;
			set();
		},
		hive: () => ({ battle: inBattle(moment), takesOver: hiveTakesOver(moment) })
	};
}
