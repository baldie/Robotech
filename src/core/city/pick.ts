import type { RunRules } from '../run';
import type { Box } from '../collision/proxy';
import { hullProxies } from '../collision/sdf1b';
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
export type Biome = 'space' | 'city';

export function pickBiome(search: string): Biome {
	const value = new URLSearchParams(search).get('biome')?.trim().toLowerCase();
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
 * Does the URL ask to look inside a building (#217)? `?interior=<building>` or
 * `?at=inside`. Cheap on purpose: the interior code is its own chunk, fetched
 * only when this says yes (render/city/biome.ts). Debug aliases; the Options
 * toggle (#255) is the way in for players.
 */
export function wantsInterior(search: string): boolean {
	const params = new URLSearchParams(search);
	return !!params.get('interior')?.trim() || params.get('at')?.trim().toLowerCase() === 'inside';
}

/**
 * Does the URL ask to open in the city with the chase already running (#392)?
 * `?at=chase`: the arrival's end state, the intruder ahead. Options > Start in
 * > City chase is the way in for players; this is its debug word.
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
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Slanted roofs built honestly (#714, core/city/layout Slope): standard, David
 * asked for it (2026-12-10). `?slantroof=old` is the debug kill switch: the
 * old shortcut, a one-sided roof over a top floor with a flat ceiling.
 */
export function pickSlantRoof(search: string): 'honest' | 'old' {
	const raw = new URLSearchParams(search).get('slantroof')?.trim().toLowerCase();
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
 * The street's props (#1045): the EH98 packs' by each street's character,
 * standard; `old` the kits before them (`?props=old`, Options >
 * Experimental), until David decides.
 */
export function pickProps(search: string): 'packs' | 'old' {
	const raw = new URLSearchParams(search).get('props')?.trim().toLowerCase();
	return raw === 'old' ? 'old' : 'packs';
}

/**
 * The depot bunker's room dressed as a room inside a warship (#1214, the city
 * upgrade's slice N5, core/city/bunkerDress): standard; `off` the bare room
 * #1074 built (`?bunkerdress=off`, Options > Experimental), until David
 * decides. Sim: its rack and power gear are solid to the pilot.
 */
export function pickBunkerDress(search: string): 'kit' | 'off' {
	const raw = new URLSearchParams(search).get('bunkerdress')?.trim().toLowerCase();
	return raw === 'off' ? 'off' : 'kit';
}

/**
 * The homes (#1290, the city upgrade's slice 7, core/city/rooms): standard,
 * low buildings off the boulevard have furnished flats on their upper floors
 * (living rooms, kitchens, bedrooms); `old` every upper floor is offices, as
 * before (`?rooms=old`, Options > Experimental), until David decides.
 * Sim: the furniture is solid to the pilot.
 */
export function pickRooms(search: string): 'kit' | 'old' {
	const raw = new URLSearchParams(search).get('rooms')?.trim().toLowerCase();
	return raw === 'old' ? 'old' : 'kit';
}

/**
 * The shop units' floor fixtures by shop kind (#1218, the city upgrade's slice
 * N9, core/city/shopFit): standard; `off` the units with the office pack's
 * pieces only (`?shopfit=off`, Options > Experimental), until David decides.
 * Sim: the fixtures are solid to the pilot.
 */
export function pickShopFit(search: string): 'kit' | 'off' {
	const raw = new URLSearchParams(search).get('shopfit')?.trim().toLowerCase();
	return raw === 'off' ? 'off' : 'kit';
}

/**
 * What the evacuation left on the pavements (#1212, the city upgrade's slice
 * N3, core/city/evacuationGoods): `shops` adds carts, baskets, hand trucks and
 * boxes outside the shops, standard; `old` the five kinds of before
 * (`?evacthings=old`, Options > Experimental), until David decides. Sim: a
 * thing's kind is in the evacuation record and a cart topples as a street prop
 * does.
 */
export function pickEvacThings(search: string): 'shops' | 'old' {
	const raw = new URLSearchParams(search).get('evacthings')?.trim().toLowerCase();
	return raw === 'old' ? 'old' : 'shops';
}

/**
 * Props that break into a drawn heap (#1210, the city upgrade's slice N1): the
 * street's crates, cartons and pallets, standard; `old` the PolyOne boxes that
 * stand whatever hits them (`?breakprops=old`, Options > Experimental), until
 * David decides. Sim: it changes what breaks and what a mover runs into.
 */
export function pickBreakProps(search: string): 'pieces' | 'old' {
	const raw = new URLSearchParams(search).get('breakprops')?.trim().toLowerCase();
	return raw === 'old' ? 'old' : 'pieces';
}

/**
 * Kit relief on the low-rise streets' walls (#1051, the city upgrade's slice 4,
 * core/city/relief): standard; `old` the walls as they were (`?relief=old`,
 * Options > Experimental), until David decides.
 */
export function pickRelief(search: string): 'kit' | 'old' {
	const raw = new URLSearchParams(search).get('relief')?.trim().toLowerCase();
	return raw === 'old' ? 'old' : 'kit';
}

/**
 * The facade relief reacts to damage (#1291, the city upgrade's slice 6,
 * core/city/reliefRuin): standard, its pieces char, hang, rattle and sink with
 * their building, a torn shopfront swapped for its rags, a few pieces on the
 * rubble; `off` (`?reliefdamage=off`, Options > Experimental) they stand clean
 * until the building falls and go with it, as before. View: relief has no
 * collision, so it changes no rule. Under `?relief=old` there is nothing to damage.
 */
export function pickReliefDamage(search: string): boolean {
	const raw = new URLSearchParams(search).get('reliefdamage')?.trim().toLowerCase();
	return !(raw === 'off' || raw === 'old' || raw === '0' || raw === 'false');
}

/**
 * The UN Spacy depots' stores on their aprons (#1213, the city upgrade's N4,
 * core/city/depotStores): standard; `?depotstores=off` (Options >
 * Experimental) the bare aprons, until David decides. `sim`: the big ones are
 * solid to the pilot on foot.
 */
export function pickDepotStores(search: string): boolean {
	const raw = new URLSearchParams(search).get('depotstores')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Relief on the towers and downtown (#1052, the city upgrade's slice 5,
 * core/city/towerRelief): standard; `old` their walls as they were
 * (`?towers=old`, Options > Experimental), until David decides. View: it
 * changes no rule, only what the walls wear.
 */
export function pickTowers(search: string): 'kit' | 'old' {
	const raw = new URLSearchParams(search).get('towers')?.trim().toLowerCase();
	return raw === 'old' ? 'old' : 'kit';
}

/**
 * The rooftop plant (#1215, the city upgrade's slice N6, core/city/roofPlant):
 * standard, duct runs, turbine vents and cabinets from the Utilities & Grime
 * pack; `old` the roofs' boxes as they were (`?roofplant=old`, Options >
 * Experimental), until David decides. View: the roof props keep their places
 * and their boxes in the world, only what is drawn changes.
 */
export function pickRoofPlant(search: string): 'kit' | 'old' {
	const raw = new URLSearchParams(search).get('roofplant')?.trim().toLowerCase();
	return raw === 'old' ? 'old' : 'kit';
}

/**
 * Double-height ground floors in some buildings (#633, core/city/tallLobby):
 * standard, David asked for them (2026-12-10). `?atrium=off` is a debug kill
 * switch: every ground floor one storey, its facade glazed as its storeys above.
 */
export function pickTallLobbies(search: string): boolean {
	const raw = new URLSearchParams(search).get('atrium')?.trim().toLowerCase();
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
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The road tunnel under the city (#671, core/city/tunnel). Standard: David
 * kept it (2026-12-12, #1027). `?tunnel=off` is the debug kill switch: the
 * city with no tunnel.
 */
export function pickTunnel(search: string): boolean {
	const raw = new URLSearchParams(search).get('tunnel')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Lifts in the buildings 28 m and up (#465): their doors on every floor and
 * the roof, a panel at them, a ride. Standard: David asked for them
 * (2026-12-09). `?elevators=off` is a debug kill switch: the cores as #409 left them.
 */
export function pickLifts(search: string): boolean {
	const raw = new URLSearchParams(search).get('elevators')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The lift in real time (#634): the pilot hidden in the car, the camera at
 * their eyes so the buttons show, and the car carrying them up or down the
 * shaft. Standard: David asked for it (2026-12-10). `?liftride=off` is a
 * debug kill switch: #465's dip to black, the camera over the shoulder.
 */
export function pickLiftRide(search: string): boolean {
	const raw = new URLSearchParams(search).get('liftride')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Cast shadows and contact shading in Macross City (#334): standard since
 * David kept them (2026-12-09). `?cityshadows=off` is a debug kill switch,
 * for a phone's frame time or a bug report.
 */
export function pickCityShadows(search: string): boolean {
	const raw = new URLSearchParams(search).get('cityshadows')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * On foot (#222): the pilot gets out of Guardian or Battloid in the city.
 * Standard since David kept it (2026-12-09). `?foot=off` is a debug kill
 * switch. An old stored `foot=on` from the menu is harmless.
 */
export function pickFoot(search: string): boolean {
	const raw = new URLSearchParams(search).get('foot')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The Miss Macross billboard (#271): a pageant board on the boulevard and a few
 * posters of it at street level. Standard since David kept it (2026-12-09).
 * `?billboard=off` is a debug kill switch (capture, tests).
 */
export function pickBillboard(search: string): boolean {
	const raw = new URLSearchParams(search).get('billboard')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Protoculture pickups inside Macross City's buildings (#361), for the pilot
 * on foot, and the radar that finds them (#415). Standard since David kept it
 * (2026-12-09). `?protoculture=off` is a debug kill switch (capture, tests).
 */
export function pickProtoculture(search: string): boolean {
	const raw = new URLSearchParams(search).get('protoculture')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Breaking glass (#363): Macross City's windows shatter when a mech comes
 * close. Standard since David kept it (2026-12-09). `?glass=off` is a debug
 * kill switch (capture, tests).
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
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Shot trees (#480): a tree the gun pod's rounds wear down falls and burns, and
 * one a missile fells burns too. Standard; `?treefire=off` is a debug kill
 * switch (capture, tests): rounds pass by the trees and nothing burns.
 */
export function pickTreeFire(search: string): boolean {
	const raw = new URLSearchParams(search).get('treefire')?.trim().toLowerCase();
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
	if (biome === 'city') {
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
	const ground = cityBoxes ? { sealed: cityBoxes, open: cityBoxes } : hullProxies();
	return { tuning, ground };
}

/**
 * Every building's street doors seen from the Veritech (#923, core/city/farDoors):
 * standard, David asked for it (2026-12-11). `?fardoors=off` is the debug kill
 * switch: doors drawn only near a pilot on foot, as #420 left them.
 */
export function pickFarDoors(search: string): boolean {
	const raw = new URLSearchParams(search).get('fardoors')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The tram (#932, #1016): standard, `walk`, its cars are moving solids the
 * pilot walks into and out of (core/city/trams). `?tramride=classic` is
 * #932's ride, boarded and left on the Use key (core/onfoot/tram);
 * `?tramride=off` the kill switch: the trains run, nothing meets them.
 */
export function pickTramRide(search: string): 'walk' | 'classic' | 'off' {
	const raw = new URLSearchParams(search).get('tramride')?.trim().toLowerCase();
	if (raw === 'off' || raw === '0' || raw === 'false') return 'off';
	return raw === 'classic' ? 'classic' : 'walk';
}

/**
 * The hold's wall base and its end doors in plated, vented, piped detail
 * (#1217, the city upgrade's slice N8, core/city/holdJoin): standard; `off`
 * the plain wall #670 and #863 built (`?holdjoin=off`, Options >
 * Experimental), until David decides. View: nothing of it is solid.
 */
export function pickHoldJoin(search: string): 'kit' | 'off' {
	const raw = new URLSearchParams(search).get('holdjoin')?.trim().toLowerCase();
	return raw === 'off' ? 'off' : 'kit';
}
