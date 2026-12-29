/**
 * The Cyclone's badly-hurt warning (#3462): one blow from its last. Said once, by
 * core's word in the step (`armour.last`), which only comes with somebody riding
 * it: never on foot. Engine-free; src/ui/cycloneWarningAudio plays what this says.
 *
 * A tank running low makes no sound: David had that warning removed (#3737).
 *
 * David brought no file for it and said to use the city's sounds (#3480 A), so it
 * is cut from his own: his car scrape, for something loose and grinding, with the
 * first pulse of his Veritech damage warning in it.
 *
 * Taste call (taste:audio): which sounds, how they are cut and how loud are
 * guesses, not yet heard by David.
 */
import type { RunStep } from '../run';

export type WarningClip = 'veritech_damage_warning' | 'car_scrape_1';

/** One piece of a warning: a stretch of a clip, and how it is played. */
export interface WarningPart {
	readonly clip: WarningClip;
	/** Where in the clip it starts, and how much of it is played (s of the clip). */
	readonly from: number;
	readonly take: number;
	/** Loudness of the shipped Ogg's stretch (LUFS, ffmpeg's ebur128), and where it lands. */
	readonly measured: number;
	readonly lufs: number;
	/** Seconds after the step it starts, and those it fades out over at its end. */
	readonly delayS: number;
	readonly fadeS: number;
}

export const CYCLONE_WARNING = {
	/** After the blow's own thump. */
	hurt: [
		{
			clip: 'car_scrape_1',
			from: 0,
			take: 0.93,
			measured: -18.4,
			lufs: -18,
			delayS: 0.12,
			fadeS: 0.05
		},
		{
			clip: 'veritech_damage_warning',
			from: 0,
			take: 1,
			measured: -7,
			lufs: -18,
			delayS: 0.12,
			fadeS: 0.2
		}
	]
} as const satisfies Record<string, readonly WarningPart[]>;

/** The linear gain that lands a part at its `lufs`. */
export const warningGain = ({ lufs, measured }: WarningPart): number =>
	10 ** ((lufs - measured) / 20);

/** What this step's word asks to be played: nothing, nearly always. */
export function warningParts({ armour }: Pick<RunStep, 'armour'>): readonly WarningPart[] {
	return armour?.last ? CYCLONE_WARNING.hurt : [];
}
