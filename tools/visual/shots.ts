import type { Shot } from './capture.ts';

/** The city every city shot is of: a new seed would be a new city, not a regression. */
const CITY_SEED = 5;

export interface VisualShot extends Shot {
	/** Measured CI seconds, used only to balance the parallel runners (shard.ts). */
	seconds: number;
}

/**
 * The fixed shots (#107). Few on purpose: each costs about a second a frame
 * under SwiftShader, and each baseline is one more file to refresh when a
 * deliberate visual change lands. Add a shot when something broke that none
 * of these would have shown.
 *
 * `seconds` is what the shot took on a GitHub runner (CI run 48138368006,
 * 2026-12-08). It only balances the parallel CI runners (shard.ts); a rough
 * guess is fine for a new shot.
 */
export const SHOTS: VisualShot[] = [
	{
		name: 'title',
		seconds: 23,
		about: "The title screen a friend's link opens on",
		query: '',
		frame: 10
	},
	{
		name: 'spawn',
		seconds: 26,
		about:
			'Free flight at the spawn pose: Veritech, the SDF-1 (the sealed CGTrader model), stars, HUD',
		query: 'intro=0',
		frame: 30
	},
	{
		name: 'boost',
		seconds: 39,
		about: 'The afterburner plume at boost',
		query: 'intro=0',
		steps: [{ frame: 5, down: ['ShiftLeft'] }],
		frame: 50
	},
	{
		name: 'menu',
		seconds: 27,
		about: 'The settings menu (#128) over the paused flight: toggles, mute, controls, credits',
		query: 'intro=0',
		steps: [{ frame: 20, press: ['Escape'] }],
		frame: 30
	},
	{
		name: 'deck',
		seconds: 60,
		about:
			'The deck shot after the launch press: the fighter on the Prometheus beside the SDF-1, the battle above its arm',
		query: '',
		// 48 ms frames (#287): the slowest shot by far at 60 frames of 16 ms
		// (87-174 s on CI). The launch press still lands at frame 5, after the
		// breach has settled; the shot is 864 ms after it, as before to a frame.
		frameMs: 48,
		steps: [{ frame: 5, press: ['Space'] }],
		frame: 23
	},
	// Macross City (#216, `?biome=city`), one pinned city (#244). Three poses,
	// because each shows what the others cannot: the roofs and the hold's
	// ceiling, the street-level facades and clutter, and the window wall with
	// the battle through it. Frame 12: the city is built before the first frame,
	// so more frames only cost CI time.
	{
		name: 'city-roofs',
		seconds: 14,
		about:
			'Macross City from its spawn over the roofs: buildings, roof clutter, the hold and its girders',
		query: `biome=city&cityseed=${CITY_SEED}`,
		frame: 12
	},
	{
		name: 'city-street',
		seconds: 14,
		about:
			'Macross City down the boulevard at Guardian height: facades, shopfronts, kerb clutter, cars',
		query: `biome=city&cityseed=${CITY_SEED}&at=street`,
		frame: 12
	},
	{
		name: 'city-window',
		seconds: 11,
		about: "Macross City's window wall, with the battle and the Earth through the glass",
		query: `biome=city&cityseed=${CITY_SEED}&at=window`,
		frame: 12
	},
	{
		name: 'city-guardian',
		seconds: 15,
		about:
			"A Guardian stood in the boulevard, the mouse's reticle on its backpack (#983): the brackets the craft is nearer than are hidden, the rest show over the street",
		query: `biome=city&cityseed=${CITY_SEED}&at=guardianstreet`,
		steps: [{ frame: 8, mouse: { x: 0.53, y: 0.6 } }],
		frame: 14
	},
	{
		name: 'city-shotengai',
		seconds: 15,
		about:
			'A Guardian stood down a shopping street toward a crossing (#1046): the kerb strips, the stop word, the stop line, the zebra, the small pavers',
		query: `biome=city&cityseed=${CITY_SEED}&at=shotengai`,
		frame: 12
	},
	{
		name: 'city-towers',
		seconds: 15,
		about:
			'A Guardian stood down the street whose towers wear the most relief (#1052): fins, spandrel bands, the podium canopy and the crowns on our painted walls, the glass unchanged',
		query: `biome=city&cityseed=${CITY_SEED}&at=towers`,
		frame: 12
	},
	{
		name: 'city-checkpoint',
		seconds: 14,
		about:
			"Low toward a UN Spacy checkpoint in front of a street's closed door in the end wall (#1211): the booth, boom gate, chain-link gate, barriers, sign and floodlight",
		query: `biome=city&cityseed=${CITY_SEED}&at=checkpoint`,
		frame: 12
	},
	{
		name: 'city-depot',
		seconds: 15,
		about:
			"A UN Spacy depot from the air (#1213): the blockhouse and its roundels, the stores along the apron's edges, the landing room clear",
		query: `biome=city&cityseed=${CITY_SEED}&at=depotair`,
		frame: 12
	},
	{
		name: 'city-bunkerstair',
		seconds: 15,
		about:
			"Down in a depot bunker's room by the stair's foot, up at the well's side (#1306): the lip from the street's level to the landing, one face, nothing fighting it",
		query: `biome=city&cityseed=${CITY_SEED}&at=bunkerstair`,
		frame: 5
	},
	{
		name: 'city-hullseat',
		seconds: 14,
		about:
			"A Battloid with its back to the hold's +z wall (#954): the seat stays inside the SDF-1, only city in frame",
		query: `biome=city&cityseed=${CITY_SEED}&at=backtohull`,
		frame: 12
	},
	// The phone (#1430): a Pixel 7 held upright, touch on, DPR 2.625
	// (tools/release/devices.ts). David plays every merge on his phone; these
	// catch the touch HUD, its thumb buttons and the small-screen layout, and
	// each fails too if a shown touch control leaves the screen or overlaps
	// another (touchLayout.ts). No foe in frame in any of them.
	{
		name: 'phone-menu',
		seconds: 25,
		about: 'The settings menu on a phone, opened by a tap on the Menu plate over the paused flight',
		query: 'intro=0',
		device: 'phone',
		steps: [{ frame: 8, tap: '#menu' }],
		frame: 14
	},
	{
		name: 'phone-flight',
		seconds: 20,
		about:
			"The phone's HUD in flight over Macross City's roofs: instruments, the touch hint, the thumb column (Transform, Missiles)",
		query: `biome=city&cityseed=${CITY_SEED}`,
		device: 'phone',
		frame: 12
	},
	{
		name: 'phone-foot',
		seconds: 20,
		about:
			"The phone's HUD on foot: the pilot down a depot bunker's stair (core/net/start's `?shotpilot=`), its thumb buttons, the touch hint",
		// Mid-chase, as `npm run shot`'s bunker-stair: the pilot staged underground, no foe in view.
		query: `biome=city&cityseed=${CITY_SEED}&intro=0&at=chase&death=off&shotpilot=bunker:stair`,
		device: 'phone',
		frame: 12
	},
	{
		name: 'phone-car',
		seconds: 25,
		about:
			"The phone's HUD in a car (#1474): the pilot gets in on a tap of the Use's Get in, and sits at the wheel with Get out and the thumb hint",
		// `npm run shot`'s car-in-driver: sedan 17 of city 5, the pilot by its open driver's door.
		query: `biome=city&cityseed=${CITY_SEED}&intro=0&at=chase&death=off&shotpilot=-10.49:0:-559.28:244.4`,
		device: 'phone',
		frameMs: 48,
		steps: [{ frame: 8, tap: '#drive' }],
		frame: 30
	}
];

/**
 * The shots a `npm run visual` takes (#1430): every desktop shot, plus the
 * `phone-*` ones only when the phone checks are on (PHONE_CHECKS=1 or
 * `--phone`; off by default, so CI never runs them).
 */
export function shotSet(phone: boolean): VisualShot[] {
	return SHOTS.filter((s) => phone || s.device !== 'phone');
}
