// Which Earth maps the game fetches. Shared with the pipeline that writes them
// (tools/assets/earth.ts), so a renamed file or a moved window fails a test
// rather than a load.
//
// Map resolution is a taste call on its own card (#170), behind `?earthres=`:
//   2k  the whole globe at 2048 x 1024: the game before #170.
//   4k  the whole globe at 4096 x 2048.
//   8k  the 8K source, cut to the window the look can ever show. Earth's
//       orientation is fixed (looks.ts earthFrame), so from low orbit only a
//       cap 28 degrees round the facing point is ever on screen: the day map
//       ships just that. The clouds drift in longitude, so they ship the cap's
//       band of latitude, all the way round.
// A low-power device (devices/phone.ts isLowPower) gets the 1K globe whatever
// the switch says.
import { horizonArc, type EarthId, type EarthLook } from './looks';

/** Under public/assets, beside the models. */
export const EARTH_DIR = 'earth';

/** Whole-globe day and cloud map widths the pipeline writes; each is twice its height. */
export const EARTH_SIZES = [4096, 2048, 1024] as const;
export type EarthSize = (typeof EARTH_SIZES)[number];

/** The width of the source the windows are cut from. */
export const WINDOW_SOURCE_WIDTH = 8192;
/** Looks the pipeline cuts an 8K window for. `b` sees half the globe, so a window saves little. */
export const WINDOWED_LOOKS: readonly EarthId[] = ['a'];
/** Degrees past the horizon a window reaches, so filtering never samples its edge. */
export const WINDOW_MARGIN = 2;

export type EarthRes = '2k' | '4k' | '8k';
export const EARTH_RES: readonly EarthRes[] = ['2k', '4k', '8k'];
/** The guess that ships until David answers the card (#170). */
export const DEFAULT_EARTH_RES: EarthRes = '8k';

/** Reads `earthres=` from a URL query string; unknown or missing values fall back to the default. */
export function pickEarthRes(search: string): EarthRes {
	const value = new URLSearchParams(search).get('earthres')?.trim().toLowerCase() ?? '';
	return (EARTH_RES as readonly string[]).includes(value) ? (value as EarthRes) : DEFAULT_EARTH_RES;
}

/** A rectangle of an equirectangular map, in pixels from its top left. */
export interface MapWindow {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

/**
 * The part of a map `mapWidth` wide that a look can ever show: its horizon cap
 * plus WINDOW_MARGIN, snapped outward to whole pixels. Null when the cap takes
 * in a pole or crosses the date line, where a window would not be a rectangle.
 */
export function mapWindow(look: EarthLook, mapWidth: number): MapWindow | null {
	const DEG = Math.PI / 180;
	const arc = horizonArc(look) + WINDOW_MARGIN;
	const north = look.lat + arc,
		south = look.lat - arc;
	if (north >= 90 || south <= -90) return null;
	// How far the cap reaches in longitude, at the latitude where it is widest.
	const reach = Math.sin(arc * DEG) / Math.cos(look.lat * DEG);
	if (reach >= 1) return null;
	const spread = Math.asin(reach) / DEG;
	const perDegree = mapWidth / 360;
	const x0 = Math.floor((look.lon - spread + 180) * perDegree);
	const x1 = Math.ceil((look.lon + spread + 180) * perDegree);
	if (x0 < 0 || x1 > mapWidth) return null;
	const y0 = Math.floor((90 - north) * perDegree);
	const y1 = Math.ceil((90 - south) * perDegree);
	return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * A window as the shader reads it: u0, v0, du, dv of the whole map, v from the
 * bottom (south), since Babylon's default invertY puts the image's top at v = 1.
 */
export function windowRect(w: MapWindow, mapWidth: number): [number, number, number, number] {
	const mapHeight = mapWidth / 2;
	return [
		w.x / mapWidth,
		1 - (w.y + w.height) / mapHeight,
		w.width / mapWidth,
		w.height / mapHeight
	];
}

export interface EarthFiles {
	readonly day: string;
	readonly clouds: string;
	/** R night lights, G ocean mask. Always the whole globe. */
	readonly lights: string;
	/** Where the day map sits on the globe: u0, v0, du, dv. The whole globe is 0, 0, 1, 1. */
	readonly dayRect: readonly [number, number, number, number];
	/** Where the cloud map sits in latitude: v0, dv. It always runs the whole way round. */
	readonly cloudBand: readonly [number, number];
}

const WHOLE = [0, 0, 1, 1] as const;

/** The URLs, and where each map sits on the globe, for one device, resolution and look. */
export function earthFiles(
	lowPower: boolean,
	res: EarthRes = DEFAULT_EARTH_RES,
	look: EarthLook | null = null,
	base = '/assets/'
): EarthFiles {
	const dir = `${base}${EARTH_DIR}/`;
	const lights = `${dir}lights-1024.webp`;
	const globe = (size: EarthSize): EarthFiles => ({
		day: `${dir}day-${size}.webp`,
		clouds: `${dir}clouds-${size}.webp`,
		lights,
		dayRect: WHOLE,
		cloudBand: [0, 1]
	});
	if (lowPower) return globe(1024);
	if (res === '2k') return globe(2048);
	const window =
		look && WINDOWED_LOOKS.includes(look.id) ? mapWindow(look, WINDOW_SOURCE_WIDTH) : null;
	if (res === '4k' || !look || !window) return globe(4096);
	const rect = windowRect(window, WINDOW_SOURCE_WIDTH);
	return {
		day: `${dir}day-8k-${look.id}.webp`,
		clouds: `${dir}clouds-8k-${look.id}.webp`,
		lights,
		dayRect: rect,
		cloudBand: [rect[1], rect[3]]
	};
}
