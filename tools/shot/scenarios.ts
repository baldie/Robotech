// The named moments `npm run shot` (#1315) can put the game into. Each is a
// URL (the capture poses core/net/start stages on a new run, so the run is
// built in core and stepped by `stepRun` on the fixed tick, never edited), the
// frame to shoot on, the fake-clock frame length, any input on the way, and a
// default `?shotcam=` aim (core/camera/shotCam). Pass `--camera` to aim
// elsewhere, or a raw query (`npm run shot -- "biome=city&at=street"`) for a
// moment not listed.
import type { Step } from '../visual/capture.ts';

/** The city every scenario is of, as the visual check's (tools/visual/shots.ts). */
export const SHOT_CITY = 'biome=city&cityseed=5&intro=0';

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
	/** False shoots the canvas alone (default: no HUD, so the moment fills the frame). */
	hud?: boolean;
}

export const SCENARIOS: Record<string, Scenario> = {
	spawn: {
		about: 'Free flight at the spawn pose, as the visual check: the cheapest smoke test',
		query: 'intro=0',
		frame: 20,
		hud: true
	},
	'destroid-volley': {
		about:
			'The beacon planted, three pods on the street marked, the Destroid at its post as its volley leaves the barrels (#927, #1282): stepRun marks the foes and fires on them',
		query: `${SHOT_CITY}&at=chase&beaconpose=strike&beaconfire=1400&shotfoes=3`,
		// 48 ms frames: the volley leaves 1.4 s in, about frame 29.
		frameMs: 48,
		frame: 31,
		camera: 'destroid,34,~150,-6'
	},
	'destroid-cut': {
		about: "The Destroid strike's cutscene at its fire shot (#1030), the game's own eye",
		query: `${SHOT_CITY}&at=chase&beaconpose=cut&beaconcut=fire`,
		frame: 30
	},
	'ruin-wounded': {
		about:
			'The nearest building down the relief street wounded: glass gone, smoke from the windows, the relief damage (#454, #1311), close up',
		query: `${SHOT_CITY}&at=towers&shotruin=near:wounded`,
		frame: 24,
		camera: 'building:near,22,~0,-4'
	},
	'ruin-rumbling': {
		about: 'The same building finished off: rumbling, shedding dust (#581)',
		query: `${SHOT_CITY}&at=towers&shotruin=near:rumbling`,
		frame: 24,
		camera: 'building:near,60,~0,-10'
	},
	'ruin-falling': {
		about: 'The same building sinking under its dust burst (#581)',
		query: `${SHOT_CITY}&at=towers&shotruin=near:falling`,
		frameMs: 48,
		frame: 30,
		camera: 'building:near,70,~0,-10'
	},
	'ruin-rubble': {
		about: 'The same building come down: the burning pile on its footprint',
		query: `${SHOT_CITY}&at=towers&shotruin=near:rubble`,
		frameMs: 48,
		frame: 30,
		camera: 'building:near,60,~0,-18'
	},
	'flat-kitchen': {
		about: "A furnished flat's kitchen (#1290) from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:kitchen`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	},
	'flat-living': {
		about: "A furnished flat's living room (#1290) from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:living`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	},
	'bunker-stair': {
		about:
			"The stair down into a depot's bunker, looking up at the ground-level edge (#1306), the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&repair=on&shotpilot=bunker:stair`,
		frame: 24,
		camera: 'pilot,0,~0,25'
	}
};
