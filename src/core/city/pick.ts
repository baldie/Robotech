import type { RunRules } from '../run';
import { floorIndex } from '../collision/floor';
import { floorNear, nearBoxes } from '../collision/near';
import type { Box } from '../collision/proxy';
import { spaceHull } from '../deckGear';
import { pickGear } from '../gear/gear';
import { pickArrival } from '../arrival/arrival';
import { pickGravity } from '../flight/gravity';
import { pickAutopilot } from '../mission/autopilot';
import { defaultMissionTuning, pickMissionStart } from '../mission/sequencer';

/**
 * Which biome a page opens in. Every page opens on the space run, and the run
 * reaches Macross City through the arrival (#215, #302). `?biome=city` (#216)
 * is a debug start that opens in the city, and so does looking inside a
 * building (#217, its Experimental switch): the interior is in the city, as
 * is the debug kit viewer (#436, `?kit=<id>`). Its
 * own small module: main.ts reads it on every boot, and the city itself
 * (layout, collision, rendering) loads only when it is reached.
 */
export const BIOMES = ['space', 'city', 'earth'] as const;
export type Biome = (typeof BIOMES)[number];

/** Whether a biome has streets, gravity and a pilot on foot: every one but space. */
export const onGround = (biome: Biome): boolean => biome !== 'space';

export function pickBiome(search: string): Biome {
	const value = new URLSearchParams(search).get('biome')?.trim().toLowerCase();
	// The Earth town (#2889). Its word comes first, so `?interior=` looks into its houses, not the city's.
	if (value === 'earth') return 'earth';
	return value === 'city' || wantsInterior(search) || wantsChase(search) || wantsKitViewer(search)
		? 'city'
		: 'space';
}

/**
 * The city's seed: `?cityseed=<n>` pins one, for a screenshot or a bug report;
 * otherwise `fallback` (each visit a new city).
 */
export function pickCitySeed(search: string, fallback: () => number): number {
	const value = new URLSearchParams(search).get('cityseed')?.trim();
	const n = value ? Number(value) : NaN;
	return Number.isInteger(n) ? n : fallback();
}

/**
 * The road's own surfaces (#1046, core/city/roadMarks): crossings as the kit
 * draws them, the stop word, kerb strips, grates, manholes and a shopping
 * street's pavers. Standard, and the only road since David kept it (#1176):
 * the old road and its `?roads=old` are gone. `?roads=grid` (a `view` debug
 * switch, for #1046's paving card): the new road, the sidewalks' old 2 m grid.
 */
export function pickRoads(search: string): 'new' | 'grid' {
	const raw = new URLSearchParams(search).get('roads')?.trim().toLowerCase();
	return raw === 'grid' ? 'grid' : 'new';
}

/**
 * Does the URL ask for the kit viewer (#436, `?kit=<id>`)? Only that it names
 * one: core/city/kitViewer pickKitViewer checks the kit exists, in the city's
 * chunk. Debug only, for models no run draws yet.
 */
export function wantsKitViewer(search: string): boolean {
	return !!new URLSearchParams(search).get('kit')?.trim();
}

/**
 * Does the URL ask to look inside a building (#217)? `?interior=<building>`,
 * `?at=inside`, or `?at=bunkerstair` (#1306: a depot bunker's room, up at its well). Cheap on purpose: the interior code is its own chunk, fetched
 * only when this says yes (render/city/biome.ts). Debug aliases; the Options
 * toggle (#255) is the way in for players.
 */
export function wantsInterior(search: string): boolean {
	const params = new URLSearchParams(search);
	const at = params.get('at')?.trim().toLowerCase();
	return !!params.get('interior')?.trim() || at === 'inside' || at === 'bunkerstair';
}

/**
 * Does the URL ask to open in the city with the chase already running (#392)?
 * `?at=chase`: the arrival's end state, the intruder ahead. A debug word, link only.
 */
export function wantsChase(search: string): boolean {
	return new URLSearchParams(search).get('at')?.trim().toLowerCase() === 'chase';
}

/**
 * `?at=doors` (#594, capture and debug only): the chase start, but the
 * fighter held still over the roofs and turned back to the doors high on the
 * end wall, to watch a wave come in through them (with `?wave=2`).
 */
export function wantsDoors(search: string): boolean {
	return new URLSearchParams(search).get('at')?.trim().toLowerCase() === 'doors';
}

/**
 * `?at=song` (#786, capture and debug only): the chase start, but Minmei's
 * song already playing, the fighter held still over the street beside the
 * stereo's shop, and the foes high over it (core/run stageSong): to watch the
 * held come down onto their feet before the shop.
 */
export function wantsSong(search: string): boolean {
	return new URLSearchParams(search).get('at')?.trim().toLowerCase() === 'song';
}

/**
 * Office interiors (#317): the buildings furnished from David's office pack.
 * Standard since David kept them (2026-12-09). `?office=off` is a debug kill
 * switch (capture, tests).
 */
export function pickOffices(search: string): boolean {
	const raw = new URLSearchParams(search).get('office')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * More buildings to walk into (#410): the insides streamed round the pilot,
 * built ahead of need and let go at range, and the street doors of the
 * buildings near them standing open onto their lobbies. Standard: David asked
 * for it (2026-12-09). `?interiors=off` is a debug kill switch: an inside
 * built only at its door, one door open at a time, as before.
 */
export function pickInteriors(search: string): boolean {
	const raw = new URLSearchParams(search).get('interiors')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Every building's inside (#629): the insides streamed well beyond the pilot,
 * on foot and from the Veritech, each drawn whole and seen through its windows.
 * Standard since David kept it (#919, 2026-12-11). `?interiors=off` is the debug
 * kill switch (no stream at all, as `pickInteriors`); `?interiors=near` keeps
 * #410's stream round the pilot without the far insides. `?interiors=all`, the
 * old Experimental word, still means on.
 */
export function pickAllInteriors(search: string): boolean {
	const raw = new URLSearchParams(search).get('interiors')?.trim().toLowerCase();
	return pickInteriors(search) && raw !== 'near';
}

/**
 * Glazed walls closed at both corners (#933): a face's glass stops its
 * pattern's solid lead short of its far end, as it always did at its start.
 * Standard; `?glassfix=off` is the debug kill switch, the old open far ends.
 */
export function pickGlassFix(search: string): boolean {
	const raw = new URLSearchParams(search).get('glassfix')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Sci-fi shutters in the street doors (#420), shut until a pilot on foot comes
 * to them. Standard: David asked for them (2026-12-09). `?shutters=off` is a
 * debug kill switch: the doorways as #410 left them. (`doors` already names
 * the mission's breach doors, run.doors, so the word is the shutters'.)
 */
export function pickShutters(search: string): boolean {
	const raw = new URLSearchParams(search).get('shutters')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Slanted roofs built honestly (#714, core/city/layout Slope): standard, David
 * asked for it (2026-12-10). `?slantroof=old` is the debug kill switch: the
 * old shortcut, a one-sided roof over a top floor with a flat ceiling.
 */
export function pickSlantRoof(search: string): 'honest' | 'old' {
	const raw = new URLSearchParams(search).get('slantroof')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return raw === 'old' || raw === 'off' ? 'old' : 'honest';
}

/**
 * No dead-end buildings on foot (#1065, core/city/interior): back and side
 * doors and party-wall doorways, standard. `?deadends=on` is the debug kill
 * switch: street doors only, as before.
 */
export function pickDeadEnds(search: string): boolean {
	const raw = new URLSearchParams(search).get('deadends')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * Shop signs off the windows (#1386, core/city/signBands): standard, every
 * shopfront sign takes its height from its wall's glass, clear of the first
 * floor's windows where the wall has room. `?signband=off` is the debug kill
 * switch: every sign at its old seeded height, for before-and-after shots.
 * Sim: the signs keep the AC units off them, and those can be shot.
 */
export function pickSignBands(search: string): boolean {
	const raw = new URLSearchParams(search).get('signband')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Double-height ground floors in some buildings (#633, core/city/tallLobby):
 * standard, David asked for them (2026-12-10). `?atrium=off` is a debug kill
 * switch: every ground floor one storey, its facade glazed as its storeys above.
 */
export function pickTallLobbies(search: string): boolean {
	const raw = new URLSearchParams(search).get('atrium')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The hull at the city's edges (#672, core/city/hull): rounded corners and
 * bulges, the perimeter street bent round them. Standard: David agreed to the
 * curved streets (2026-12-10) and kept the shapes (2026-12-12, #984).
 * `?hulledge=off` stays as the debug kill switch: the walls of before.
 */
export function pickHullEdge(search: string): boolean {
	const raw = new URLSearchParams(search).get('hulledge')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The road tunnel under the city (#671, core/city/tunnel). Standard: David
 * kept it (2026-12-12, #1027). `?tunnel=off` is the debug kill switch: the
 * city with no tunnel.
 */
export function pickTunnel(search: string): boolean {
	const raw = new URLSearchParams(search).get('tunnel')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Lifts in the buildings 28 m and up (#465): their doors on every floor and
 * the roof, a panel at them, a ride. Standard: David asked for them
 * (2026-12-09). `?elevators=off` is a debug kill switch (`sim`, #2430): the cores as #409 left them.
 */
export function pickLifts(search: string): boolean {
	const raw = new URLSearchParams(search).get('elevators')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Cast shadows and contact shading in Macross City (#334): standard since
 * David kept them (2026-12-09). `?cityshadows=off` is a debug kill switch,
 * for a phone's frame time or a bug report.
 */
export function pickCityShadows(search: string): boolean {
	const raw = new URLSearchParams(search).get('cityshadows')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** Whether `param` is anything but switched off: the Graphics section's own words (#2445), and City outlines' debug word. */
function notOff(search: string, param: string): boolean {
	// `view`: each of the four below only looks.
	return new URLSearchParams(search).get(param)?.trim().toLowerCase() !== 'off';
}

/** City outlines, always on for players (#2769); `?cityink=off` is only a debug kill switch: `view`. The ink round the city's faces; the foes and the pilot keep theirs. */
export const pickCityInk = (search: string): boolean => notOff(search, 'cityink');

/** Glints on glass and car roofs (#2415), `?glints=off` (#2445, Options > Graphics): `view`. */
export const pickGlints = (search: string): boolean => notOff(search, 'glints');

/** Ceiling light shafts, the lamps' glow and the street fog (#2248), `?shafts=off` (#2445, Options > Graphics): `view`. */
export const pickShafts = (search: string): boolean => notOff(search, 'shafts');

/** City air's film contrast pass (#2441) where it would draw, `?cityfilm=off` (#2445, Options > Graphics): `view`. */
export const pickFilmPass = (search: string): boolean => notOff(search, 'cityfilm');

/**
 * On foot (#222): the pilot gets out of Guardian or Battloid in the city.
 * Standard since David kept it (2026-12-09). `?foot=off` is a debug kill
 * switch. An old stored `foot=on` from the menu is harmless.
 */
export function pickFoot(search: string): boolean {
	const raw = new URLSearchParams(search).get('foot')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The Miss Macross billboard (#271): a pageant board on the boulevard and a few
 * posters of it at street level. Standard since David kept it (2026-12-09).
 * `?billboard=off` is a debug kill switch (capture, tests).
 */
export function pickBillboard(search: string): boolean {
	const raw = new URLSearchParams(search).get('billboard')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Protoculture pickups inside Macross City's buildings (#361), for the pilot
 * on foot, and the radar that finds them (#415). Standard since David kept it
 * (2026-12-09). `?protoculture=off` is a debug kill switch (capture, tests).
 */
export function pickProtoculture(search: string): boolean {
	const raw = new URLSearchParams(search).get('protoculture')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Breaking glass (#363): Macross City's windows shatter when a mech comes
 * close. Standard since David kept it (2026-12-09). `?glass=off` is a debug
 * kill switch (capture, tests): `sim`, since only a round breaks a pane with it.
 */
export function pickGlass(search: string): boolean {
	const raw = new URLSearchParams(search).get('glass')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * How a broken pane looks (#565): cracked into irregular shards, standard.
 * `?panes=round` is the kill switch: #363's star-shaped hole.
 */
export function pickPanes(search: string): 'shards' | 'round' {
	const raw = new URLSearchParams(search).get('panes')?.trim().toLowerCase();
	return raw === 'round' ? 'round' : 'shards';
}

/**
 * City breakables (#224): Macross City's cars crumple and its poles, signs and
 * trees topple when a mech comes close. Standard since David kept them
 * (2026-12-09). `?breakables=off` is a debug kill switch (capture, tests).
 */
export function pickBreakables(search: string): boolean {
	const raw = new URLSearchParams(search).get('breakables')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Shot trees (#480): a tree the gun pod's rounds wear down falls and burns, and
 * one a missile fells burns too. Standard; `?treefire=off` is a debug kill
 * switch (capture, tests): rounds pass by the trees and nothing burns.
 */
export function pickTreeFire(search: string): boolean {
	const raw = new URLSearchParams(search).get('treefire')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The mission rules for a biome. The city has no mission yet: it stays in
 * free flight for good, and `?mission=entry` and the autopilot (#200), which
 * aim at the SDF-1's breach, are ignored there; an entry-phase run in the city
 * could never end. The city has gravity (#215, `?gravity=off` for none)
 * however the player got there; space has none, and its run goes on into the
 * city through the arrival (#302; `?arrival=off` for #200's cut to black).
 */
export function missionRules(
	biome: Biome,
	search: string
): Pick<RunRules, 'mission' | 'autopilot' | 'missionStart' | 'gravity' | 'arrives'> {
	if (onGround(biome)) {
		return {
			mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
			autopilot: null,
			missionStart: 'free-flight',
			gravity: pickGravity(search),
			arrives: false
		};
	}
	return {
		mission: { ...defaultMissionTuning },
		autopilot: pickAutopilot(search),
		missionStart: pickMissionStart(search),
		gravity: null,
		arrives: pickArrival(search)
	};
}

/** How far down (m) the gear looks for the SDF-1's hull: past the height it retracts at (gear/gear, 60 m), with room. */
const GEAR_LOOKS = 150;

/**
 * The landing gear's rules (#229): what it measures height over. In space,
 * the SDF-1's hull as the run collides with it; in the city (`cityBoxes`),
 * the city's own boxes, so it comes down over streets and roofs and never
 * over the hidden ship. Null with `?gear=off`.
 */
export function gearRules(
	search: string,
	cityBoxes: readonly Box[] | null
): NonNullable<RunRules['gear']> | null {
	const tuning = pickGear(search);
	if (!tuning) return null;
	if (cityBoxes) {
		return {
			tuning,
			ground: { sealed: cityBoxes, open: cityBoxes },
			index: floorIndex(cityBoxes)
		};
	}
	const ground = spaceHull();
	return {
		tuning,
		ground,
		index: {
			sealed: floorNear(nearBoxes(ground.sealed), GEAR_LOOKS),
			open: floorNear(nearBoxes(ground.open), GEAR_LOOKS)
		}
	};
}

/**
 * Every building's street doors seen from the Veritech (#923, core/city/farDoors):
 * standard, David asked for it (2026-12-11). `?fardoors=off` is the debug kill
 * switch: doors drawn only near a pilot on foot, as #420 left them.
 */
export function pickFarDoors(search: string): boolean {
	const raw = new URLSearchParams(search).get('fardoors')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The tram (#932, #1016): standard, `walk`, its cars are moving solids the
 * pilot walks into and out of (core/city/trams). `?tramride=classic` is
 * #932's ride, boarded and left on the Use key (core/onfoot/tram);
 * `?tramride=off` the kill switch: the trains run, nothing meets them.
 */
/**
 * Drivable cars (#810): the pilot on foot gets into a parked car and drives
 * it. Standard, David's verdict (#1385). `?drive=off` stays as the debug kill
 * switch, `sim`: it changes the rules (no car takes the pilot, and the
 * checkpoints close the tunnel's mouths again, #1246).
 */
export function pickDrive(search: string): boolean {
	const raw = new URLSearchParams(search).get('drive')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** Cars catch air off the end of a slope (#3267). Standard; `?carair=off` is the debug kill switch, `sim`: they keep to the ground. */
export function pickCarAir(search: string): boolean {
	const raw = new URLSearchParams(search).get('carair')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * A held button accelerates what the pilot drives (#3294, David). Standard;
 * `?gasbutton=off` is the debug kill switch, `sim`: pushing up drives, and the sprint floors it.
 */
export function pickGasButton(search: string): boolean {
	const raw = new URLSearchParams(search).get('gasbutton')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Accelerate held through the Cyclone's fold from armour pulls away at once (#4577, David).
 * Standard; `?foldgas=off` is the debug kill switch, `sim`: needs a fresh press, as #3294 had it.
 */
export function pickFoldGas(search: string): boolean {
	const raw = new URLSearchParams(search).get('foldgas')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * A dead car keeps its steering and brake while it rolls (#4575). Standard;
 * `?deadbrake=off` is the debug kill switch, `sim`: it ignores both and coasts straight.
 */
export function pickDeadBrake(search: string): boolean {
	const raw = new URLSearchParams(search).get('deadbrake')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

export function pickTramRide(search: string): 'walk' | 'classic' | 'off' {
	const raw = new URLSearchParams(search).get('tramride')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	if (raw === 'off' || raw === '0' || raw === 'false') return 'off';
	return raw === 'classic' ? 'classic' : 'walk';
}
