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

/**
 * A city with a White Dragon (#1318): city 6's, whose scenes were shot before
 * #1705 gave city 5 back its own (a repair depot had taken its building).
 */
const DRAGON_CITY = 'biome=city&cityseed=6&intro=0';
/** A city with every walk-in pre-built building in it (#1381): the shops row, the flats and city hall among them. */
const WALKIN_CITY = 'biome=city&cityseed=10&intro=0';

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
	/** False shoots the canvas alone (default: no HUD, so the moment fills the frame). */
	hud?: boolean;
}

/**
 * Hull then shield in one row (#1823): `name` in the air over the city, on a
 * desktop and on a phone held sideways (the compact HUD, #687), a finger
 * landed and lifted there so the HUD draws for touch.
 */
function hullRow(name: string, what: string, extra: string): Record<string, Scenario> {
	const query = `${SHOT_CITY}&at=chase${extra}`;
	return {
		[name]: { about: `Hull and shield row (#1823): ${what}`, query, frame: 30, hud: true },
		[`${name}-phone`]: {
			about: `Hull and shield row on a phone held sideways (#1823, #687): ${what}`,
			query,
			frame: 30,
			hud: true,
			device: 'phone-landscape',
			steps: LIFT
		}
	};
}

/** The steer finger lands mid-screen once the run is up, and drags up (#1472). */
const PHONE_UP: Step[] = [
	{ frame: 30, touch: { x: 0.5, y: 0.5 } },
	{ frame: 32, touch: { x: 0.5, y: 0.42 } },
	{ frame: 34, touch: { x: 0.5, y: 0.34 } }
];

/**
 * Input prompts (#1480, #1593 C): the same three moments on a desktop and a phone
 * (`glyphs=pad` draws a pad's glyphs). On a phone a finger lands
 * and lifts first, so the HUD draws for touch.
 */
const PROMPT_MOMENTS: Record<string, { about: string; query: string }> = {
	repair: {
		about: 'On foot beside the damaged Veritech with a repair kit: Get in, and the hold to repair',
		query: `${SHOT_CITY}&at=chase&repairpose=1`
	},
	fighter: {
		about: "The fighter over the city: the right column's Missiles, Fire and Transform",
		query: `${SHOT_CITY}&at=chase`
	},
	battloid: {
		about: "Battloid on the street: Get out, Fire and Transform's tap and hold",
		query: `${SHOT_CITY}&at=backtohull`
	}
};
/** The throttle held down from the start to near idle (0.5 a second): the landing scenarios (#1513). */
const GEAR_THROTTLE: Step[] = [
	{ frame: 1, down: ['ArrowDown'] },
	{ frame: 46, up: ['ArrowDown'] }
];
const LIFT: Step[] = [
	{ frame: 12, touch: { x: 0.2, y: 0.25 } },
	{ frame: 13, touch: 'up' }
];
/** LIFT low on an upright screen, clear of the store's list over the Use cap (#1822). */
const LIFT_LOW: Step[] = [
	{ frame: 12, touch: { x: 0.3, y: 0.86 } },
	{ frame: 13, touch: 'up' }
];
const promptScenarios = (): Record<string, Scenario> =>
	Object.fromEntries(
		Object.entries(PROMPT_MOMENTS).flatMap(([name, m]) => [
			[
				`prompts-${name}`,
				{ about: `Input prompts (#1480): ${m.about}`, query: m.query, frame: 20, hud: true }
			],
			[
				`prompts-${name}-phone`,
				{
					about: `Input prompts (#1480) on a phone: ${m.about}`,
					query: m.query,
					frame: 20,
					hud: true,
					device: 'phone',
					steps: LIFT
				}
			]
		])
	);

/**
 * The damage upgrade's rounds (#1822): the fighter's gun pod held on in the
 * countdown, at each level 0 to 3, from beside the craft so the tracers'
 * colour reads: amber, gold, green, electric blue.
 */
const damageRoundScenarios = (): Record<string, Scenario> =>
	Object.fromEntries(
		[0, 1, 2, 3].map((k) => [
			`damage-rounds-${k}`,
			{
				about: `The damage upgrade's rounds at level ${k} (#1822, Experimental > Endless economy): the fighter firing in the countdown, its tracers in level ${k}'s colour`,
				query: `${SHOT_CITY}&at=chase&economy=on&death=off&shotstore=40:0:00${k}0`,
				frame: 30,
				steps: [{ frame: 10, down: ['KeyQ'] }],
				camera: 'craft,45,~60,-4'
			}
		])
	);

/**
 * The U.N. Spacy hangar's floor (#1647, #1726): from the pilot's eyes on foot in
 * the hall, and from the lift riding down the shaft, looking down into the hall.
 */
const hangarFloorScenarios = (): Record<string, Scenario> => ({
	'hangar-floor': {
		about:
			"The hangar's floor (#1647) from the pilot's eyes, on foot on the walkway facing a Destroid's bay",
		// On the walkway in front of the middle Destroid's bay in seed 5's hangar, facing it.
		query: `${SHOT_CITY}&at=chase&unhangar=on&death=off&shotpilot=-962:-32:-151:180`,
		frame: 30,
		camera: 'pilot,0,~0,-16'
	},
	'hangar-floor-shaft': {
		about: "The hangar's floor (#1647) from the lift on the way down, looking down into the hall",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=0.8&death=off`,
		frame: 20,
		camera: 'craft,0,~0,-45,3'
	}
});

export const SCENARIOS: Record<string, Scenario> = {
	'hangar-no-fire': {
		about:
			'No shooting in the U.N. Spacy hangar (#1731, #1763): Guardian parked on the lift in the hall, on a phone; no Fire button, no reticle',
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off`,
		frame: 60,
		hud: true,
		device: 'phone',
		steps: LIFT
	},
	'hangar-no-fire-street': {
		about:
			'The same Guardian back up on the street (#1731), on a phone, for comparison: Fire shows again',
		query: `${SHOT_CITY}&at=backtohull&unhangar=on&death=off`,
		frame: 60,
		hud: true,
		device: 'phone',
		steps: LIFT
	},
	'biome-card-city': {
		about:
			'The biome card (#1756, Options > Experimental): opening in the city, black with City Section 2 on it. --at 140 is the first frame after the fade',
		query: `${SHOT_CITY}&biomecard=on`,
		frame: 30,
		hud: true
	},
	'biome-card-space': {
		about:
			'The biome card (#1756, Options > Experimental): the title, the launch press, then black with Prometheus Deck on it. --at 60 is the deck after the fade',
		query: 'biomecard=on',
		// 48 ms frames, as the visual check's deck shot (#287): the title is slow to step.
		frameMs: 48,
		frame: 20,
		steps: [{ frame: 5, press: ['Space'] }],
		hud: true
	},
	'window-glint': {
		about:
			'Window dolls (#1483, Options > Experimental): from the cockpit of a Guardian stood across the street from the first window doll, its glint in the second-floor window. window-glint-fly is the fighter low there',
		query: `${SHOT_CITY}&windowdolls=on&at=windowdollfar`,
		frame: 40,
		// From the cockpit: the chase seat puts Guardian's back over the glint.
		camera: 'craft,0,~0,-3,2'
	},
	'window-glint-fly': {
		about:
			'Window dolls (#1483): from the cockpit of the fighter low across the street from the glinting window',
		query: `${SHOT_CITY}&windowdolls=on&at=windowdollfly`,
		frame: 12,
		// From the cockpit: the chase seat puts the fighter over the glint.
		camera: 'craft,0,~0,-14,1'
	},
	'window-punch': {
		about:
			"Window dolls (#1483): a Battloid stood before a window doll presses Use; the punch-in cut from inside the room, behind the doll, about 1.4 s in, the doll on its way out to the fist. Add --frames for the cut's strip",
		query: `${SHOT_CITY}&windowdolls=on&at=windowdoll`,
		steps: [{ frame: 40, press: ['KeyF'] }],
		frame: 130
	},
	'window-rubble': {
		about:
			"Window dolls (#1619): the first window doll's building (539 in city 5) brought down; its doll thrown onto the pile (a loot beam there), no glint left over the rubble",
		query: `${SHOT_CITY}&windowdolls=on&at=windowdollfar&shotruin=539:rubble`,
		// 250 ms frames (the most a frame feeds the core): 25 s on, the dust cleared off the pile.
		frameMs: 250,
		frame: 100,
		camera: 'building:539,40,~0,-35'
	},
	...promptScenarios(),
	...hangarFloorScenarios(),
	'phone-look-up': {
		about:
			'A Battloid on a phone (#1472): the steer finger dragged up and held; the reticle high on the screen. phone-look-down is the same finger brought back down',
		query: `${SHOT_CITY}&at=backtohull`,
		device: 'phone',
		frameMs: 100,
		steps: PHONE_UP,
		frame: 40,
		hud: true
	},
	'phone-look-down': {
		about:
			"A Battloid on a phone (#1472): the steer finger dragged up, then down past where it landed; the reticle follows it below mid-screen, past the thumb column's top",
		query: `${SHOT_CITY}&at=backtohull`,
		device: 'phone',
		frameMs: 100,
		steps: [
			...PHONE_UP,
			{ frame: 42, touch: { x: 0.5, y: 0.5 } },
			{ frame: 44, touch: { x: 0.5, y: 0.58 } },
			{ frame: 46, touch: { x: 0.5, y: 0.66 } }
		],
		frame: 56,
		hud: true
	},
	'phone-foot': {
		about:
			'On foot on a phone (#1477): the touch HUD with the radar small, top left, no finger on it. phone-radar is the same moment with a finger on it',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		device: 'phone',
		frameMs: 48,
		frame: 40,
		hud: true
	},
	'phone-radar': {
		about:
			'On foot on a phone (#1477): a finger down on the radar itself holds it enlarged; the right half stays the camera',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		device: 'phone',
		frameMs: 48,
		steps: [{ frame: 28, touch: { at: '#radar' } }],
		frame: 40,
		hud: true
	},
	spawn: {
		about: 'Free flight at the spawn pose, as the visual check: the cheapest smoke test',
		query: 'intro=0',
		frame: 20,
		hud: true
	},
	'menu-crash': {
		about:
			"The menu with an error stored on the device (#1429, `?crashtest=run` throws one): its quiet 'Something broke. Report it' line on top",
		query: 'intro=0&crashtest=run',
		steps: [{ frame: 10, press: ['Escape'] }],
		frame: 16,
		hud: true
	},
	'menu-lock': {
		about:
			"The menu tabbed down past the Experimental section's end, 'Lock this device' in view (#1597); with --locked, a friend's menu with no Experimental section",
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 12, press: Array.from({ length: 23 }, () => 'Tab') }
		],
		frame: 18,
		hud: true
	},
	'breach-doors': {
		about:
			"The fighter's arrival through the end wall's doors (#1398): it flies in out of the space diorama's depth, from inside the hold looking up at the doorway",
		query: `${SHOT_CITY}&at=arrival`,
		frame: 60,
		// City 5's doors: their centre on the -x end wall, from 170 m down the hold, a little below.
		camera: '-1200:402:-57,170,-90,8'
	},
	'breach-raid': {
		about:
			"A raid's hole already blasted (#1398, `?shotholes=1`): the space diorama behind it, seen at a slant from inside the hold, its shutter just starting down",
		query: `${SHOT_CITY}&at=chase&shotholes=1`,
		frame: 3,
		// City 5's first raid hole, on the +z wall, from 120 m off at 40 degrees.
		camera: '-748:406:700,120,40,4'
	},
	// The fighter lands on its gear (#1513): `?at=landing` puts it low and slow down a
	// boulevard lane, the gear down; the throttle held down to idle-ish, it sinks onto
	// the street, rolls out to a taxi, and the stick turns it on the wide taxi radius.
	'landing-approach': {
		about: 'The fighter on approach down a boulevard lane, low and slow, its gear down (#1513)',
		query: `${SHOT_CITY}&at=landing`,
		frame: 100,
		steps: GEAR_THROTTLE,
		camera: 'craft,26,~150,8'
	},
	'landing-touchdown': {
		about: 'The fighter touching down on its gear on the boulevard: no hit, the screech (#1513)',
		query: `${SHOT_CITY}&at=landing`,
		frame: 121,
		steps: GEAR_THROTTLE,
		camera: 'craft,24,~120,4'
	},
	'landing-taxi': {
		about: 'The fighter taxiing on the boulevard after landing, slow, turning wide (#1513)',
		query: `${SHOT_CITY}&at=landing`,
		frame: 360,
		steps: [...GEAR_THROTTLE, { frame: 300, down: ['KeyA'] }],
		camera: 'craft,26,~120,6'
	},
	// Landed and stopped, the game's own eye (#1841): the throttle held shut, it brakes to
	// a stop on the boulevard; the chase seat must be behind and above it, not on its pivot.
	'fighter-landed': {
		about:
			"The fighter landed and stopped on the boulevard, the game's own chase seat behind it (#1841)",
		query: `${SHOT_CITY}&at=landing`,
		frame: 420,
		steps: [{ frame: 1, down: ['ArrowDown'] }],
		hud: true
	},
	'fighter-landed-phone': {
		about:
			"The fighter landed and stopped on the boulevard on a phone, the game's own chase seat behind it (#1841)",
		query: `${SHOT_CITY}&at=landing`,
		frame: 420,
		steps: [{ frame: 1, down: ['ArrowDown'] }],
		hud: true,
		device: 'phone'
	},
	// A roof landing (#1630 review): `?at=landingroof` puts it slow just over a helipad
	// roof's edge; it sets down on the roof, taxis on, and at the far edge drops off into
	// flight under gravity rather than rolling on in mid-air at roof height.
	'landing-roof': {
		about:
			'The fighter set down on a helipad roof on its gear, taxiing toward the far edge (#1630 review)',
		query: `${SHOT_CITY}&at=landingroof`,
		frame: 30,
		steps: [GEAR_THROTTLE[0]!],
		camera: 'craft,35,~150,-30'
	},
	'landing-roof-edge': {
		about:
			"Taxiing off the helipad roof's far edge: it drops into flight, never rolling on in mid-air (#1630 review)",
		query: `${SHOT_CITY}&at=landingroof`,
		frame: 104,
		steps: GEAR_THROTTLE,
		camera: 'craft,45,~150,-35'
	},
	'window-landing': {
		about:
			'Coming down toward the window wall (#1511): the fighter at 40 m flies down the boulevard and turns Guardian short of the glass, dropping to the esplanade, the eye riding it and looking out through the glass; a strip shows the battle holding still as the eye falls',
		query: `${SHOT_CITY}&at=window`,
		frame: 200,
		steps: [{ frame: 60, press: ['KeyX'] }],
		// The craft's own eyes, looking down +x at the glass, a little up.
		camera: 'craft,0,90,10'
	},
	'window-landing-reseat': {
		about:
			'Coming down toward the window wall (#1511): the fighter at 40 m flies down the boulevard and turns Guardian short of the glass, dropping to the esplanade, the eye riding it and looking out through the glass; with option A of card #1532 as shipped (re-seating), the twin of window-landing',
		query: `${SHOT_CITY}&at=window`,
		frame: 200,
		steps: [{ frame: 60, press: ['KeyX'] }],
		// The craft's own eyes, looking down +x at the glass, a little up.
		camera: 'craft,0,90,10'
	},
	'raid-blast': {
		about:
			"A raid's blast (#834, #1476): wave 2 (`?wave=2`) rumbles 4 s, then tears a new hole high in a wall; a strip shows the wall whole, the explosion, then the hole open under it",
		query: `${SHOT_CITY}&at=chase&wave=2`,
		// 50 ms frames: the rumble ends 4 s in, about frame 80; the hole opens about 0.4 s after (RAID.openMs).
		frameMs: 50,
		frame: 96,
		// The same hole as breach-raid's (city 5's first raid hole, on the +z wall), from 160 m off at 40 degrees.
		camera: '-748:406:700,160,40,4'
	},
	'wake-grounded': {
		about:
			"The intruder's wake (#1475): the first wave's lead come down through the hole and walking the streets on its legs; laid only in flight, the wake tails off behind it",
		query: `${SHOT_CITY}&at=chase&death=off`,
		// 250 ms frames: it is down by about 15 s and walking at 22.5 s (frame 90); from its side, so a wake behind it would show.
		frameMs: 250,
		frame: 90,
		camera: 'foe,110,~90,-25'
	},
	'destroid-volley': {
		about:
			'The beacon planted, three pods on the street marked, the Destroid at its post as its volley leaves the barrels (#927, #1282): stepRun marks the foes and fires on them',
		// `death=off`: the pods see the pilot on the roof, and one hit kills on foot; MIA would freeze the moment.
		query: `${SHOT_CITY}&at=chase&beaconpose=strike&beaconfire=1400&shotfoes=3&death=off`,
		// 48 ms frames: the volley leaves 1.4 s in, about frame 29; its rounds 240 ms apart.
		frameMs: 48,
		frame: 44,
		// Behind it and over its shoulder, down its line of fire to the marked pods.
		camera: 'destroid,40,~-25,-14'
	},
	'barrage-ring': {
		about:
			"The barrage's warning (#1618): the beacon planted, the Destroid on its way, a red ring round its strike zone seen from high over the beacon's roof",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off`,
		frameMs: 48,
		frame: 30,
		camera: 'beacon,520,~200,-38'
	},
	'barrage-street': {
		about:
			"The barrage's red ring from the street (#1618): the pilot on foot by the Destroid's post, the ring's band of red light across the street",
		query: `${SHOT_CITY}&at=chase&beaconpose=street&death=off`,
		frameMs: 48,
		frame: 30,
		camera: 'pilot,9,~180,-8'
	},
	'barrage-indoors': {
		about:
			"The barrage's alert indoors in the zone (#1618, #1727): the beacon planted, the pilot inside a building in the red ring, who cannot see it; the HUD's alert red, an arrow out",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off&shotpilot=-840:0:-117:0`,
		frameMs: 48,
		frame: 30,
		hud: true
	},
	'barrage-alert-out': {
		about:
			"The barrage's alert out of the zone (#1727): the beacon planted, the pilot on the street past the red ring; every pilot sees the countdown, in amber",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off&shotpilot=-719.4:0:124.3:250`,
		frameMs: 48,
		frame: 30,
		hud: true
	},
	'barrage-alert-in': {
		about:
			"The barrage's alert outdoors in the zone (#1727): the beacon planted, the pilot on the street inside the red ring; the alert red, an arrow out",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off&shotpilot=-924:0:-114:0`,
		frameMs: 48,
		frame: 30,
		hud: true
	},
	'barrage-alert-out-phone': {
		about: "The barrage's alert out of the zone on a phone (#1727): amber, the countdown only",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off&shotpilot=-719.4:0:124.3:250`,
		frameMs: 48,
		frame: 30,
		hud: true,
		device: 'phone'
	},
	'barrage-alert-in-phone': {
		about: "The barrage's alert indoors in the zone on a phone (#1727): red, an arrow out",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&death=off&shotpilot=-840:0:-117:0`,
		frameMs: 48,
		frame: 30,
		hud: true,
		device: 'phone'
	},
	'veritech-radar': {
		about:
			"On foot a block from the parked Veritech (#1507): the radar shows the machine the pilot got out of with the spare's airplane mark, the HUD in frame",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:124.3:250`,
		frameMs: 48,
		frame: 40,
		hud: true
	},
	'car-dead': {
		about:
			"A driven car that died under the pilot (#810): the street's dented car, the pilot still at the wheel",
		query: `${SHOT_CITY}&at=chase&shotdrive=dying&death=off`,
		frame: 30,
		camera: 'pilot,10,~140,-25'
	},
	'car-hit': {
		about:
			'A driven car one hit in (#1497): a thin pale wisp from under its bonnet, the pilot at the wheel',
		query: `${SHOT_CITY}&at=chase&shotdrive=hit&death=off`,
		// 48 ms frames: two seconds of smoke built up.
		frameMs: 48,
		frame: 42,
		camera: 'pilot,10,~140,-25'
	},
	'car-last-hit': {
		about:
			'A driven car on its last hit (#1497): thick grey smoke from under its bonnet, the pilot at the wheel',
		query: `${SHOT_CITY}&at=chase&shotdrive=last&death=off`,
		frameMs: 48,
		frame: 42,
		camera: 'pilot,10,~140,-25'
	},
	'car-dead-smoke': {
		about:
			'A driven car that died under the pilot (#1497): the dented wreck keeps pouring dark smoke from its bonnet',
		query: `${SHOT_CITY}&at=chase&shotdrive=dying&death=off`,
		frameMs: 48,
		frame: 42,
		camera: 'pilot,10,~140,-25'
	},
	'hangar-ride': {
		about:
			"Riding the U.N. Spacy hangar's lift down (#1258, #1478, `?shotlift=`): the Guardian on the deck a third of the way, the game's own eye in the shaft and the hall",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=0.35&death=off`,
		frame: 20,
		hud: true
	},
	'hangar-hall': {
		about:
			"At the bottom of the U.N. Spacy hangar's lift (#1258, #1478): the Guardian on the hall's floor, the game's own eye behind it in the hall, not out past its wall",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off`,
		frame: 30,
		hud: true
	},
	'hangar-parked': {
		about:
			"Parked on the U.N. Spacy hangar's lift in the hall (#1490), no Zentradi near so the lights are green: the prompt's tap F gets out, hold F raises the lift",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off&waves=off&roam=off`,
		frame: 30,
		hud: true
	},
	'hangar-raise-hold': {
		about:
			"Parked on the U.N. Spacy hangar's lift in the hall, F held about 2 s (#1730): the Raise lift chip's ring part-filled toward the ride, the Use's normal hold",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off&waves=off&roam=off`,
		steps: [{ frame: 30, down: ['KeyF'] }],
		frame: 30 + Math.round(2350 / 48),
		frameMs: 48,
		hud: true
	},
	'repair-hold': {
		about:
			"On foot beside the damaged Veritech with a repair kit, F held about 2 s (#1764): the Repair chip's ring part-filled, the shared hold's",
		query: `${SHOT_CITY}&at=chase&repairpose=1`,
		steps: [{ frame: 30, down: ['KeyF'] }],
		frame: 30 + Math.round(2350 / 48),
		frameMs: 48,
		hud: true
	},
	'hangar-out': {
		about:
			"Out of the Veritech parked on the U.N. Spacy hangar's lift in the hall (#1490): a tap of F got out, the pilot on foot on the hall's floor beside it",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off`,
		steps: [{ frame: 30, press: ['KeyF'] }],
		frame: 60,
		camera: 'pilot,16,~150,-12',
		hud: true
	},
	'hangar-room': {
		about:
			"The U.N. Spacy hangar depot's bunker room by the repair kit, on foot (#1516): its walls, ceiling and floor drawn, not space and the street's underside",
		query: `biome=city&cityseed=9&intro=0&at=chase&unhangar=on&death=off&shotpilot=-965:-4.5:-579:180`,
		frame: 30,
		hud: true
	},
	'victory-choice': {
		about:
			'The Victory choice (#1590): the boss down (`?wave=won`), the stamp, then Go for high score (Endless wave) or Fly again',
		query: `${SHOT_CITY}&at=chase&wave=won`,
		// 50 ms frames: the stamp lands at 1.6 s, the choice 0.9 s after (WAVES.victoryMs, promptMs).
		frameMs: 50,
		frame: 70,
		hud: true
	},
	'store-depot': {
		about:
			"The depot's store (#1616, Experimental > Endless economy; centred, #1723; seven lines, #1822): on foot at the first depot's rack in the countdown, 24 Protoculture, rate of fire 2/3, capacity 1/3, damage maxed, armour 0/3: each line's level and next price under the rack's Take",
		query: `${SHOT_CITY}&at=chase&economy=on&repairpose=rack&shotstore=32:24:2130&death=off`,
		frame: 30,
		hud: true
	},
	'store-phone': {
		about:
			"The depot's store on a phone (#1723): store-depot's moment with a finger landed and lifted, so the HUD draws for touch; the list over the rack's Take",
		query: `${SHOT_CITY}&at=chase&economy=on&repairpose=rack&shotstore=32:24:2130&death=off`,
		frame: 30,
		hud: true,
		device: 'phone',
		steps: LIFT_LOW
	},
	...hullRow(
		'hull-full',
		'a whole machine: three solid hull ticks, then five blue shield outlines',
		''
	),
	...hullRow(
		'hull-hit',
		'one hull hit in with the shield back to full: two lit hull ticks, one dark, the shield whole',
		'&shothull=1'
	),
	...hullRow(
		'hull-last',
		'one hull hit left: the last hull tick and the label flash red, beside the alarm',
		'&shothull=2'
	),
	'store-phone-landscape': {
		about:
			"The depot's store on a phone held sideways (#1768): store-phone's moment at 863×360, the list clear of the rack's Take and the thumb column",
		query: `${SHOT_CITY}&at=chase&economy=on&repairpose=rack&shotstore=32:24:2130&death=off`,
		frame: 30,
		hud: true,
		device: 'phone-landscape',
		steps: LIFT
	},
	'store-pad': {
		about:
			"The depot's store on a gamepad (#1687, #1822): store-depot's moment, the cursor ringed on the first line with the d-pad's right to buy it, and Back on Ready",
		query: `${SHOT_CITY}&at=chase&economy=on&repairpose=rack&shotstore=32:24:2130&death=off&glyphs=pad`,
		frame: 30,
		hud: true
	},
	...damageRoundScenarios(),
	'doll-roof': {
		about:
			"A rooftop doll (#1822, Experimental > Endless economy): worth 4, half again as tall, glinting, in the apron before building 259's headhouse door in city 5, from the pilot's eyes 3 m off. doll-indoor is a worth-2 one from as far",
		query: `${SHOT_CITY}&at=chase&economy=on&death=off&shotpilot=-151.7:28:-623.4:0`,
		frame: 30,
		camera: 'pilot,0,~180,-25'
	},
	'doll-indoor': {
		about:
			"An indoor doll (#1822, Experimental > Endless economy): worth 2, today's size, on building 490's ground floor in city 5, from the pilot's eyes 3 m off: doll-roof's twin",
		query: `${SHOT_CITY}&at=chase&economy=on&death=off&shotpilot=498.2:0.3:306.9:0`,
		frame: 30,
		camera: 'pilot,0,~90,-25'
	},
	'doll-roof-glint': {
		about:
			"Rooftop dolls glint (#1822): from the fighter's chase over city 5 at the start of a run with the Endless economy, the six rooftop dolls out shown by their round aqua glints",
		query: `${SHOT_CITY}&at=chase&economy=on&death=off`,
		frame: 30,
		hud: true
	},
	'store-countdown': {
		about:
			'The countdown between waves (#1616): the first wave cleared, "Next wave 0:41" under the pips, Ready, and the Protoculture held',
		query: `${SHOT_CITY}&at=chase&economy=on&shotstore=41:4&death=off`,
		frame: 30,
		hud: true
	},
	'endless-wave': {
		about:
			'An endless wave (#1590, `?wave=endless`): the fourth wave breaking in, the counter "Wave 4" in the pips\' place',
		query: `${SHOT_CITY}&at=chase&wave=endless&death=off`,
		// 100 ms frames: the rumble ends 4 s in, and the raid's cutscene is over by about 20 s.
		frameMs: 100,
		frame: 240,
		hud: true
	},
	'rau-wave': {
		about:
			'The green Queadluun-Rau in a wave (#1834, `?wave=3`): wave 3 breaks in, Miriya, a Glaug and the green Rau, the eye on the Rau (foe 2)',
		query: `${SHOT_CITY}&at=chase&wave=3&death=off&shotcam=foe:2,45,~150,8`,
		// 100 ms frames: the rumble ends 4 s in, and the raid's cutscene is over by about 20 s.
		frameMs: 100,
		frame: 240,
		hud: true
	},
	'car-lost': {
		about:
			'The pilot lost with the car (#1404): the car destroyed with the pilot in it, MIA on that step, the HUD gone under the stamp',
		query: `${SHOT_CITY}&at=chase&shotdrive=dying`,
		// 48 ms frames: the car dies on the first step; the stamp has landed (MIA_TIMELINE) by about 1.5 s.
		frameMs: 48,
		frame: 45,
		camera: 'pilot,10,~140,-25'
	},
	'destroid-cut': {
		about: "The Destroid strike's cutscene at its fire shot (#1030), the game's own eye",
		query: `${SHOT_CITY}&at=chase&beaconpose=cut&beaconcut=fire`,
		frame: 30
	},
	'hull-bulge': {
		about:
			"A fighter low beside a hull bulge (#1401), the chase seat swung toward its face: the game's own eye stays in front of it",
		query: `${SHOT_CITY}&at=hullbulge`,
		frame: 30
	},
	'ruin-wounded': {
		about:
			'A low block of flats over shops, wounded: glass gone, smoke from the windows, its balconies hanging and its awning (#454, #1311), close up',
		// Building 39 of city 5: the nearest with balconies and a shopfront awning.
		query: `${SHOT_CITY}&at=towers&shotruin=39:wounded`,
		// 100 ms frames: 3 s on, the glass coming down.
		frameMs: 100,
		frame: 30,
		camera: 'building:39,24,180,-6'
	},
	'ruin-light': {
		about:
			'The same block of flats at its light damage stage (#1632): light smoke from its top windows, from the street',
		query: `${SHOT_CITY}&at=towers&shotruin=39:light`,
		// 100 ms frames: 4 s on, the smoke risen.
		frameMs: 100,
		frame: 40,
		camera: 'building:39,40,180,-12'
	},
	'ruin-light-inside': {
		about: "A flat's kitchen, its block at the light damage stage (#1632), from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:kitchen&shotruin=near:light`,
		frameMs: 100,
		frame: 40
	},
	'ruin-medium': {
		about:
			'The same block of flats at its medium damage stage (#1632): heavy smoke from its top windows, from the street',
		query: `${SHOT_CITY}&at=towers&shotruin=39:medium`,
		// 100 ms frames: 4 s on, the smoke risen.
		frameMs: 100,
		frame: 40,
		camera: 'building:39,40,180,-12'
	},
	'ruin-medium-inside': {
		about: "A flat's kitchen, its block at the medium damage stage (#1632), from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:kitchen&shotruin=near:medium`,
		frameMs: 100,
		frame: 40
	},
	'ruin-heavy': {
		about:
			'The same block of flats at its heavy damage stage (#1632): fire and smoke from a few windows, from the street',
		query: `${SHOT_CITY}&at=towers&shotruin=39:heavy`,
		// 100 ms frames: 4 s on, the smoke risen.
		frameMs: 100,
		frame: 40,
		camera: 'building:39,40,180,-12'
	},
	'ruin-heavy-inside': {
		about:
			"A flat's living room, its block at the heavy damage stage (#1632): heavy smoke and dust under the ceiling (#1709), from the pilot's eyes, looking up a little",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:living&shotruin=near:heavy`,
		frameMs: 100,
		frame: 40,
		camera: 'pilot,0,~0,10'
	},
	'ruin-lastleg': {
		about:
			'The same block of flats at its lastleg damage stage (#1632): its last leg: every window gone, fire on every floor, from the street',
		query: `${SHOT_CITY}&at=towers&shotruin=39:lastleg`,
		// 100 ms frames: 4 s on, the smoke risen.
		frameMs: 100,
		frame: 40,
		camera: 'building:39,40,180,-12'
	},
	'ruin-lastleg-inside': {
		about:
			"A flat's living room, its block at the lastleg damage stage (#1632): heavy smoke and dust under the ceiling, fire on the floor (#1709), from the pilot's eyes, looking up a little",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:living&shotruin=near:lastleg`,
		frameMs: 100,
		frame: 40,
		camera: 'pilot,0,~35,4'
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
		// 200 ms frames, so the run's clock is 6 s on: the 4 s rumble, then 2 s into the sink.
		frameMs: 200,
		frame: 30,
		camera: 'building:near,70,~0,-10'
	},
	'ruin-rubble': {
		about: 'The same building come down: the burning pile on its footprint',
		query: `${SHOT_CITY}&at=towers&shotruin=near:rubble`,
		// 250 ms frames (the most a frame feeds the core, core/loop MAX_FRAME_MS): 9 s on, settled.
		frameMs: 250,
		frame: 36,
		camera: 'building:near,60,~0,-18'
	},
	'mast-marks': {
		about:
			"Rounds up city 5's first depot's comms mast (#1748, #1762): the marks on it, the depot standing",
		query: `${SHOT_CITY}&shotmastmarks`,
		frameMs: 100,
		frame: 30,
		camera: '-963.3:24:-98,40,180,-4'
	},
	'mast-marks-fallen': {
		about:
			'The same depot brought down (#1748, #1762): its mast gone, and the marks on it with it, none left in the air',
		query: `${SHOT_CITY}&shotmastmarks&shotruin=49:rubble`,
		// 250 ms frames: 9 s on, settled, well inside the marks' 30 s life.
		frameMs: 250,
		frame: 36,
		camera: '-963.3:24:-98,40,180,-4'
	},
	'ruin-aftermath': {
		about:
			'The same building 35 s after it came down (#1632): the pile burning, its heavy column of smoke',
		query: `${SHOT_CITY}&at=towers&shotruin=near:rubble`,
		// 250 ms frames (the most a frame feeds the core): 35 s on, the burst long gone.
		frameMs: 250,
		frame: 140,
		camera: 'building:near,70,~0,-14'
	},
	'collapse-mia': {
		about:
			'MIA in a collapsing building (#1518): the pilot in a flat as its block is finished off; it rumbles, falls on them, and the camera watches from the street, then the MIA screen',
		// The kitchen's block brought to its rumble on the first step: it falls 4 s on, the shot
		// holds 4 s on it coming down, then the MIA screen's slow blow, ink and stamp.
		query: `${SHOT_CITY}&at=chase&shotpilot=room:kitchen&shotruin=near:rumbling`,
		// 250 ms frames (the most a frame feeds the core): 11 s on, the stamp landed.
		frameMs: 250,
		frame: 44,
		hud: true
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
	'venue-lobby': {
		about:
			"A lobby's lounge from the venue kit (#1313): two velvet sofas across a marble table, planters, from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=venue:lobby`,
		frame: 24,
		camera: 'pilot,0,~0,-14'
	},
	'venue-cafe': {
		about: "A cafe's bistro sets from the venue kit (#1313), from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=venue:cafe`,
		frame: 24,
		camera: 'pilot,0,~0,-16'
	},
	'venue-desk': {
		about: "A lobby's curved front desk from the venue kit (#1313), from a visitor's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=venue:desk`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	},
	'venue-counter': {
		about: "Cafe Rosa's counter and cup shelf from the venue kit (#1313), from a customer's eyes",
		// City 1: city 5 has no cafe whose back wall has room for the cup shelf.
		query: `${SHOT_CITY.replace('cityseed=5', 'cityseed=1')}&at=chase&shotpilot=venue:counter`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	},
	'venue-bar': {
		about: "A diner's bar and stools from the venue kit (#1313), from a customer's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=venue:bar`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	},
	'venue-bakery': {
		about: "A bakery's display counter from the venue kit (#1313), from a customer's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=venue:bakery`,
		frame: 24,
		camera: 'pilot,0,~0,-12'
	},
	'bunker-stair': {
		about:
			"The stair down into a depot's bunker, looking up at the ground-level edge (#1306), the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&repair=on&shotpilot=bunker:stair`,
		frame: 24,
		camera: 'pilot,0,~0,0'
	},
	'hangar-doors': {
		about:
			"The U.N. Spacy hangar's lift door sliding open under a Guardian (#1479, `?unhangar=on`): the deck and the shaft's walls show in the opening, not the street",
		query: `${SHOT_CITY}&unhangar=on&at=hangar`,
		frame: 40,
		frameMs: 48,
		// City 5's lift: its middle on the street, seen from over the street side, looking down.
		camera: '-966.2:0:-137.2,30,200,-55'
	},
	'hangar-lift': {
		about:
			"The hangar's lift going down with the Guardian on it (#1479, `?unhangar=on`): the use held once the door is open, the deck sinking down the shaft",
		query: `${SHOT_CITY}&unhangar=on&at=hangar`,
		steps: [{ frame: 45, down: ['KeyF'] }],
		frame: 110,
		frameMs: 48,
		camera: '-966.2:0:-137.2,30,200,-55'
	},
	'prefab-roof': {
		about:
			"The pilot on foot on a prefab's roof (#1380): a sealed building with no floors, where the office view once crashed the game",
		query: `${SHOT_CITY}&at=chase&shotpilot=sealed:roof`,
		frame: 24,
		camera: 'pilot,6,~180,-20'
	},
	'baked-garage-ramp': {
		about:
			"Baked collision (#1525): the pilot walks up the parking garage's ramp from its ground floor to deck 2 (city 5's garage), on the wedges baked from its model. Add --frames for the climb",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-225.46:0.25:549.6:0`,
		frameMs: 100,
		steps: [{ frame: 6, down: ['KeyW'] }],
		frame: 70,
		camera: 'pilot,5,~150,-18'
	},
	'baked-garage-deck': {
		about:
			"Baked collision (#1525): the pilot stood on the parking garage's deck 2, among its columns, beside the ramp lane's handrail (city 5's garage)",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-229.5:3.55:566:90`,
		frame: 24,
		camera: 'pilot,6,~200,-15'
	},
	'baked-bank-roof': {
		about:
			"Baked collision (#1525): the pilot on the bank's roof, inside its parapet, at the roof's drawn height (city 5's bank; the hand-made box stood him on the parapet's top)",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-391.5:8.27:-317.8:0`,
		frame: 24,
		camera: 'pilot,6,~160,-25'
	},
	'walkin-bank-street': {
		about:
			'The walk-in bank from across the pavement (#1381, Options > Experimental > Pre-built doors): its street door, and rooms seen through its glass',
		query: `${SHOT_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:bank:street`,
		frame: 24,
		camera: 'pilot,4,~0,-2'
	},
	'walkin-bank-upper': {
		about:
			"Upstairs in the walk-in bank (#1381): the city's offices inside the model's walls, the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:bank:upper`,
		frame: 24,
		camera: 'pilot,0,~0,-8'
	},
	'walkin-bank-back': {
		about:
			"The walk-in bank's back door (#1706): one of the model's own doorways opened, so it is no dead end, the pilot's eyes 3 m out",
		query: `${SHOT_CITY}&at=chase&shotpilot=walkin:bank:back`,
		frame: 24,
		camera: 'pilot,0,~0,-5'
	},
	'walkin-cafe-back': {
		about:
			"The walk-in cafe pavilion's side door (#1706): opened as its back door, so it is no dead end, the pilot's eyes 3 m out",
		query: `${SHOT_CITY}&at=chase&shotpilot=walkin:cafe_pavilion:back`,
		frame: 24,
		camera: 'pilot,0,~0,-5'
	},
	'walkin-cafe-street': {
		about:
			'The walk-in cafe pavilion from the pavement (#1381): its door at our 2.4 m rule, the lobby through its glass',
		query: `${SHOT_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:cafe_pavilion:street`,
		frame: 24,
		camera: 'pilot,4,~0,-2'
	},
	'walkin-shops-street': {
		about:
			'The walk-in shops row from across the pavement (#1381, Options > Experimental > Pre-built doors): its street door cut to our 2.4 m rule, rooms seen through its glass',
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:shops_row:street`,
		frame: 24,
		camera: 'pilot,4,~0,-2'
	},
	'walkin-shops-door': {
		about: "At the walk-in shops row's street door (#1381): walking in, over the pilot's shoulder",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:shops_row:door`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 20,
		camera: 'pilot,3,~0,-6'
	},
	'walkin-shops-out': {
		about:
			"Inside the walk-in shops row's ground floor (#1381), looking out to the street through its door and glass",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:shops_row:ground`,
		frame: 24,
		camera: 'pilot,0,~180,-4'
	},
	'walkin-shops-upper': {
		about:
			"The walk-in shops row's top floor (#1381): the city's rooms inside the model's walls, out through its windows",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:shops_row:upper`,
		frame: 24,
		camera: 'pilot,0,~0,-6'
	},
	'walkin-flats-street': {
		about:
			'The walk-in flats from across the pavement (#1381, Options > Experimental > Pre-built doors): its street door cut to our 2.4 m rule, rooms seen through its glass',
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:apartments:street`,
		frame: 24,
		camera: 'pilot,4,~0,-2'
	},
	'walkin-flats-door': {
		about: "At the walk-in flats's street door (#1381): walking in, over the pilot's shoulder",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:apartments:door`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 20,
		camera: 'pilot,3,~0,-6'
	},
	'walkin-flats-out': {
		about:
			"Inside the walk-in flats's ground floor (#1381), looking out to the street through its door and glass",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:apartments:ground`,
		frame: 24,
		camera: 'pilot,0,~180,-4'
	},
	'walkin-flats-upper': {
		about:
			"The walk-in flats's top floor (#1381): the city's rooms inside the model's walls, out through its windows",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:apartments:upper`,
		frame: 24,
		camera: 'pilot,0,~0,-6'
	},
	'walkin-hall-street': {
		about:
			'The walk-in city hall from across the pavement (#1381, Options > Experimental > Pre-built doors): its street door cut to our 2.4 m rule, rooms seen through its glass',
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:city_hall:street`,
		frame: 24,
		camera: 'pilot,4,~0,-2'
	},
	'walkin-hall-door': {
		about: "At the walk-in city hall's street door (#1381): walking in, over the pilot's shoulder",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:city_hall:door`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 20,
		camera: 'pilot,3,~0,-6'
	},
	'walkin-hall-out': {
		about:
			"Inside the walk-in city hall's ground floor (#1381), looking out to the street through its door and glass",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:city_hall:ground`,
		frame: 24,
		camera: 'pilot,0,~180,-4'
	},
	'walkin-hall-upper': {
		about:
			"The walk-in city hall's top floor (#1381): the city's rooms inside the model's walls, out through its windows",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:city_hall:upper`,
		frame: 24,
		camera: 'pilot,0,~0,-6'
	},
	'walkin-shops-walk': {
		about:
			"Walking in the walk-in shops row (#1381): across its first shop's floor, through where its party wall stood; the model's own inside walls are cut away at bake",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:shops_row:walk`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 40,
		camera: 'pilot,2,~0,-5'
	},
	'walkin-hall-walk': {
		about:
			"Walking in the walk-in city hall (#1381): across its ground floor, through where its stair core stood; the model's own inside walls are cut away at bake",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:city_hall:walk`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 40,
		camera: 'pilot,2,~0,-5'
	},
	'walkin-flats-walk': {
		about:
			"Walking in the walk-in flats (#1381): along its top floor behind the corridor, through where its cross wall stood; the model's own inside walls are cut away at bake",
		query: `${WALKIN_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:apartments:walk`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 40,
		camera: 'pilot,2,~0,-5'
	},
	'walkin-bank-walk': {
		about:
			"Walking in the walk-in bank (#1381): across its ground floor, through where its partition stood; the model's own inside walls are cut away at bake",
		query: `${SHOT_CITY}&at=chase&prefabdoors=open&shotpilot=walkin:bank:walk`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 26,
		camera: 'pilot,5,~0,-10'
	},
	'dragon-door': {
		about:
			"The White Dragon's street door from the pavement (#1318): the pilot walks in under its sign",
		query: `${DRAGON_CITY}&at=chase&shotpilot=dragon:door`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 20,
		camera: 'pilot,0,~0,-6'
	},
	'dragon-room': {
		about:
			"Inside the White Dragon (#1318): lanterns over tables left mid-meal, the till by the door, the kitchen pass at the back, from the pilot's eyes",
		query: `${DRAGON_CITY}&at=chase&shotpilot=dragon:room`,
		frame: 24,
		camera: 'pilot,0,~-35,6'
	},
	'drive-lawn': {
		about:
			'A van driven at a park (#810, Drivable cars): the pilot gets in on the Use (F, #1383) and floors it at the lawn; the car stops at its kerb, streets and sidewalks only',
		// Van 145 of city 5, parked facing a park's lawn about 35 m off; the pilot beside its driver's door.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['KeyW'] }
		],
		frame: 110,
		// From over the lawn, back at the car on its kerb.
		camera: 'pilot,14,~160,-28'
	},
	'car-in-driver': {
		about:
			"Into a car on the driver's side (#1333): its door left open, the pilot gets in on the Use (F, #1383), the door shuts and they sit at the wheel, the key turned",
		// Sedan 17 of city 5, its driver's door open; the pilot beside that door, facing the car's way.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-10.49:0:-559.28:244.4`,
		frameMs: 48,
		steps: [{ frame: 6, press: ['KeyF'] }],
		frame: 28,
		// Over the car's roof from its right, down through the glass to the seats.
		camera: 'pilot,5,~150,-50'
	},
	'car-in-passenger': {
		about:
			"Into the same car on the passenger's side (#1333): the open door shuts, the pilot sits in the passenger's seat, no key turned; W does nothing",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-11.91:0:-556.32:244.4`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['KeyW'] }
		],
		frame: 28,
		camera: 'pilot,5,~150,-50'
	},
	'drive-stairs': {
		about:
			'A hatchback driven at a flight of stairs up to a terrace (#810): the stairs would take it under the kerb step; the fence stops it at their foot',
		// Hatch 343 of city 5, nose at the stairs about 15 m off.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-918.1:0:337.4:2`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['KeyW'] }
		],
		frame: 80,
		camera: 'pilot,26,~200,-40'
	},
	'car-parked': {
		about: 'A parked van beside the pilot on foot, whole: the before of car-crushed (#1335)',
		// Van 145 of city 5, as drive-lawn; the pilot beside its driver's door.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		frameMs: 48,
		frame: 24,
		camera: 'pilot,9,~150,-22'
	},
	'car-crushed': {
		about:
			'The same van crushed by a stomp at the pilot’s feet (#1335): its shape kept, glass broken, wheels gone, body charcoal',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250&shotcrush=near`,
		frameMs: 48,
		frame: 24,
		camera: 'pilot,9,~150,-22'
	},
	'exhaust-car': {
		about:
			"A hatchback pulling away (#1334): light exhaust from its tailpipe while the throttle gains speed, and the car's shadow on the street",
		// Hatch 343 of city 5, as drive-stairs: in on the Use, floored, shot 0.6 s on.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-918.1:0:337.4:2`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['KeyW'] }
		],
		frame: 22,
		// Behind it and off its right, low: the pipe and its trail.
		camera: 'pilot,7,~-35,-14'
	},
	'exhaust-van': {
		about:
			"A van pulling away (#1334): heavier, darker exhaust than a car's while the throttle gains speed, and its shadow on the street",
		// Van 145 of city 5, as drive-lawn: in on the Use, floored, shot 1 s on.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['KeyW'] }
		],
		frame: 30,
		camera: 'pilot,8,~-35,-14'
	},
	'drive-smash': {
		about:
			'A classic car floored into a mailbox on the pavement (#1343, Drivable cars): at 20 m/s it knocks it over and drives on through, a little slower; a tree or a lamp post would have stopped it',
		// Classic 260 of city 5, nose up the street; the mailbox at 611.3, 540.2 about 26 m on.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=586.8:0:534.4:70`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['KeyW'] }
		],
		frame: 70,
		// Over the mailbox's spot, back down the street at the car coming through it.
		camera: '611.3:0.5:540.2,12,-110,-22'
	},
	'drive-shove': {
		about:
			'A sedan floored into the parked taxi ahead of it (#1343, Drivable cars): the taxi gives way, shoved on and turned a little, a spark where they met; it is no immovable block',
		// Sedan 292 of city 5; the taxi (565) about 9 m ahead, struck about 1.4 s after the throttle.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=886.1:0:517.2:287`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['KeyW'] }
		],
		frame: 44,
		// From the pavement side, level with where they meet.
		camera: '876.7:0.7:520.6,11,200,-18'
	},
	'drive-veritech': {
		about:
			'A van floored into the parked Guardian across its way (#1510): it stops against the leg, never through it and never shoving it; a spark where they met, the shield flaring as both take the ram',
		// The car nearest the craft (`?shotdrive=ram`), the Guardian's near leg 30 m off its nose.
		query: `${SHOT_CITY}&at=chase&death=off&shotdrive=ram`,
		frameMs: 48,
		steps: [{ frame: 2, down: ['KeyW'] }],
		frame: 84,
		// The Guardian from in front, the car against its leg.
		camera: 'craft,26,~180,-12'
	},
	'drive-turn': {
		about:
			'A hatchback flung round a right turn (#1342, Drivable cars): the body rolls out of the turn on its springs, wheels on the road',
		// Hatch 343 of city 5 (as drive-stairs), pulled away, then the wheel thrown right.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-918.1:0:337.4:2`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['KeyW'] },
			{ frame: 30, down: ['KeyD'] }
		],
		frame: 40,
		// From ahead of it, low, looking back at its nose: the roll reads across the windscreen.
		camera: 'pilot,9,~180,-6'
	},
	'drive-look-side': {
		about:
			"Driving with the look turned to the side (#1496): the hatchback pulled away, the look turned right with the arrow key and let go, then two seconds more at the wheel; the free look stays off the car's nose, as on foot",
		// Hatch 343 of city 5 (as drive-turn). → held ~0.5 s at 3 rad/s turns the look ~90°.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-918.1:0:337.4:2`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['KeyW'] },
			{ frame: 12, down: ['ArrowRight'] },
			{ frame: 23, up: ['ArrowRight'] }
		],
		// About two seconds after the look was let go, still driving.
		frame: 66
	},
	'car-get-in': {
		about:
			'Beside a parked van on foot, Drivable cars on (#1383): the car\'s prompt reads "Get in (F)", the Use\'s glyph, never Drive',
		// Van 145 of city 5, as drive-lawn; the pilot beside its driver's door.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		frameMs: 48,
		frame: 8,
		hud: true
	},
	'car-slow-down': {
		about:
			'At the wheel of the same van, floored (#1383, #1344): too fast to get out, no car button and no words (#1473)',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['KeyW'] }
		],
		frame: 40,
		hud: true
	}
};
