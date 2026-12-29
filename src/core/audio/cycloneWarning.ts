/**
 * The Cyclone's two warnings (#3462): its tank nearly empty, and one blow from
 * its last. Each is said once, by core's word in the step (`cells.low`,
 * `armour.last`), which only comes with somebody riding it: never on foot.
 * Engine-free; src/ui/cycloneWarningAudio plays what this says.
 *
 * David brought no file for either and said to use the city's sounds
 * (#3480 A), so both are cut from his own:
 *
 * - Nearly empty: the two falling notes of his tram chime, without the station
 *   under them and quicker, so they are about a second.
 * - Badly hurt: his car scrape, for something loose and grinding, with the first
 *   pulse of his Veritech damage warning in it.
 *
 * Taste call (taste:audio): which sounds, how they are cut and how loud are
 * guesses, not yet heard by David.
 */
import type { RunStep } from '../run';

export type WarningClip =
	'arrival_and_departure_chime' | 'veritech_damage_warning' | 'car_scrape_1';

/** One piece of a warning: a stretch of a clip, and how it is played. */
export interface WarningPart {
	readonly clip: WarningClip;
	/** Where in the clip it starts, and how much of it is played (s of the clip). */
	readonly from: number;
	readonly take: number;
	/** How much faster it is played, and higher with it. */
	readonly rate: number;
	/** Nothing below this (Hz). Absent: all of it. */
	readonly above?: number;
	/** Loudness of the shipped Ogg's stretch so played (LUFS, ffmpeg's ebur128), and where it lands. */
	readonly measured: number;
	readonly lufs: number;
	/** Seconds after the step it starts, and those it fades out over at its end. */
	readonly delayS: number;
	readonly fadeS: number;
}

export const CYCLONE_WARNING = {
	/** Over the hum riding flat out (-17, ./cycloneHum), and above its note. */
	low: [
		{
			clip: 'arrival_and_departure_chime',
			from: 0.3,
			take: 1.65,
			rate: 1.5,
			above: 500,
			measured: -30.6,
			lufs: -16,
			delayS: 0,
			fadeS: 0.25
		}
	],
	/** After the blow's own thump. */
	hurt: [
		{
			clip: 'car_scrape_1',
			from: 0,
			take: 0.93,
			rate: 1,
			measured: -18.4,
			lufs: -18,
			delayS: 0.12,
			fadeS: 0.05
		},
		{
			clip: 'veritech_damage_warning',
			from: 0,
			take: 1,
			rate: 1,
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

/** How long a part sounds (s). */
export const warningSeconds = ({ take, rate }: WarningPart): number => take / rate;

/** What this step's word asks to be played: nothing, nearly always. */
export function warningParts({
	cells,
	armour
}: Pick<RunStep, 'cells' | 'armour'>): readonly WarningPart[] {
	return [
		...(armour?.last ? CYCLONE_WARNING.hurt : []),
		...(cells?.low ? CYCLONE_WARNING.low : [])
	];
}
