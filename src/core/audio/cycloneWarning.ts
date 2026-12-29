/**
 * The Cyclone's two warnings (#3462, #3737): its tank nearly empty, and one
 * blow from its last. Each is said once, by core's word in the step
 * (`cells.low`, `armour.last`), which only comes with somebody riding it: never
 * on foot. Engine-free; src/ui/cycloneWarningAudio plays what this says.
 *
 * David brought no file for either and said to use the city's sounds
 * (#3480 A), so both are cut from his own:
 *
 * - Nearly empty (#3737): one pulse of his Veritech damage warning, pitched
 *   lower and played softer without the scrape, about 1.1 s. Replaced #3462's
 *   tram chime, which David rejected as sounding like a doorbell.
 * - Badly hurt: his car scrape, for something loose and grinding, with the first
 *   pulse of his Veritech damage warning in it.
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
	/** How much faster it is played, and higher with it. */
	readonly rate: number;
	/** Loudness of the shipped Ogg's stretch so played (LUFS, ffmpeg's ebur128), and where it lands. */
	readonly measured: number;
	readonly lufs: number;
	/** Seconds after the step it starts, and those it fades out over at its end. */
	readonly delayS: number;
	readonly fadeS: number;
}

export const CYCLONE_WARNING = {
	/**
	 * One pulse of the damage warning, lower (~a fifth down) and softer than
	 * `hurt`, clean of its scrape: about 1.1 s, still clear over the hum riding
	 * flat out (-17, ./cycloneHum).
	 */
	low: [
		{
			clip: 'veritech_damage_warning',
			from: 0,
			take: 0.75,
			rate: 0.68,
			measured: -7.7,
			lufs: -20,
			delayS: 0,
			fadeS: 0.22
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
