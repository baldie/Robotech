// Which Earth maps the game fetches. Shared with the pipeline that writes them
// (tools/assets/earth.ts), so a renamed file fails a test rather than a load.

/** Under public/assets, beside the models. */
export const EARTH_DIR = 'earth';

/** Day and cloud map widths the pipeline writes; each is twice its height. */
export const EARTH_SIZES = [2048, 1024] as const;
export type EarthSize = (typeof EARTH_SIZES)[number];

export interface EarthFiles {
	readonly day: string;
	readonly clouds: string;
	/** R night lights, G ocean mask. */
	readonly lights: string;
}

/**
 * The URLs for one device. A low-power device (devices/phone.ts isLowPower)
 * gets the 1K maps: a quarter of the texture memory, and a third of the bytes.
 */
export function earthFiles(lowPower: boolean, base = '/assets/'): EarthFiles {
	const size: EarthSize = lowPower ? 1024 : 2048;
	const dir = `${base}${EARTH_DIR}/`;
	return {
		day: `${dir}day-${size}.webp`,
		clouds: `${dir}clouds-${size}.webp`,
		lights: `${dir}lights-1024.webp`
	};
}
