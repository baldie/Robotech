// What every shot scenario file (`*.scenario.ts`, #1810) shares: the cities
// they are of, the `Scenario` shape, and the input runs several use.
import type { Scores, Servers } from '../../release/relay.ts';
import type { Step } from '../../visual/capture.ts';

/** The city every scenario is of, as the visual check's (tools/visual/shots.ts). */
export const SHOT_CITY = 'biome=city&cityseed=5&intro=0';

/**
 * A city with a White Dragon (#1318): city 6's, whose scenes were shot before
 * #1705 gave city 5 back its own (a repair depot had taken its building).
 */
export const DRAGON_CITY = 'biome=city&cityseed=6&intro=0';
/** A city with every walk-in pre-built building in it (#1381): the shops row, the flats and city hall among them. */
export const WALKIN_CITY = 'biome=city&cityseed=10&intro=0';

/** The Earth town all its scenarios are of (#2889). */
export const EARTH = 'biome=earth&cityseed=5&intro=0';

export interface Scenario {
	/** What it shows, for `--list` and the report. */
	about: string;
	/** Query string after `?`, without `shotcam=`. */
	query: string;
	/** The frame the shot is taken on. */
	frame: number;
	/** Fake ms a frame (capture.ts `frameMs`): longer jumps the core ahead in fewer frames. */
	frameMs?: number;
	steps?: Step[];
	/** The default `?shotcam=` value; absent draws the game's own eye. */
	camera?: string;
	/** The device it is shot as (#1430; sideways, #1768): the desktop window if unset. */
	device?: 'phone' | 'phone-landscape';
	/** Another page size than the device's (#4229: a phone upright with its browser's bars). */
	viewport?: { width: number; height: number };
	/** False shoots the canvas alone (default: no HUD, so the moment fills the frame). */
	hud?: boolean;
	/** Shoots the page as it loads, once this element holds words (#4202); `frame` counts for nothing. */
	loading?: string;
	/** What the title's server list is told (#4495): no servers by default. */
	servers?: Servers;
	/** What the title's Top scores panel is told (#4496): sample rows by default. */
	scores?: Scores;
	/** True drops the reduced-motion preference, for effects it turns off (wingtip trails, #2277). */
	motion?: boolean;
}

/** The steer finger lands mid-screen once the run is up, and drags up (#1472). */
export const PHONE_UP: Step[] = [
	{ frame: 30, touch: { x: 0.5, y: 0.5 } },
	{ frame: 32, touch: { x: 0.5, y: 0.42 } },
	{ frame: 34, touch: { x: 0.5, y: 0.34 } }
];

/** The throttle held down from the start to near idle (0.5 a second): the landing scenarios (#1513). */
export const GEAR_THROTTLE: Step[] = [
	{ frame: 1, down: ['ArrowDown'] },
	{ frame: 46, up: ['ArrowDown'] }
];
export const LIFT: Step[] = [
	{ frame: 12, touch: { x: 0.2, y: 0.25 } },
	{ frame: 13, touch: 'up' }
];
