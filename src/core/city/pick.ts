import type { RunRules } from '../run';
import type { Box } from '../collision/proxy';
import { sdf1Proxies, sdf1SealedProxies } from '../collision/sdf1';
import { pickGear } from '../gear/gear';
import { pickArrival } from '../arrival/arrival';
import { pickGravity } from '../flight/gravity';
import { pickAutopilot } from '../mission/autopilot';
import { defaultMissionTuning, pickMissionStart } from '../mission/sequencer';

/**
 * Which biome a page opens in. Every page opens on the space run, and the run
 * reaches Macross City through the arrival (#215, #302). `?biome=city` (#216)
 * is a debug start that opens in the city, and so does looking inside a
 * building (#217, its Experimental switch): the interior is in the city. Its
 * own small module: main.ts reads it on every boot, and the city itself
 * (layout, collision, rendering) loads only when it is reached.
 */
export type Biome = 'space' | 'city';

export function pickBiome(search: string): Biome {
	const value = new URLSearchParams(search).get('biome')?.trim().toLowerCase();
	return value === 'city' || wantsInterior(search) || wantsChase(search) ? 'city' : 'space';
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
 * Office interiors (#317): the buildings furnished from David's office pack
 * instead of the living-room pieces. Options > Experimental > Office interiors
 * is the way in; `?office=on` is its debug word (capture, tests).
 */
export function pickOffices(search: string): boolean {
	const raw = new URLSearchParams(search).get('office')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * Cast shadows and contact shading in Macross City (#334). Options >
 * Experimental > City shadows is the way in; `?cityshadows=on` is its debug
 * word (capture, tests).
 */
export function pickCityShadows(search: string): boolean {
	const raw = new URLSearchParams(search).get('cityshadows')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * Plated hold walls (#359): the walls round Macross City in framed, bolted
 * panels. Options > Experimental > Plated hold walls is the way in;
 * `?plated=on` is its debug word (capture, tests).
 */
export function pickPlatedHold(search: string): boolean {
	const raw = new URLSearchParams(search).get('plated')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * Car colours (#358): a body tint per parked car. Options > Experimental > Car
 * colours is the way in; `?carcolours=on` is its debug word (capture, tests).
 */
export function pickCarPaint(search: string): boolean {
	const raw = new URLSearchParams(search).get('carcolours')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * Signs of the evacuation (#336): smoke columns, jams, things left behind.
 * Options > Experimental > Evacuation signs is the way in; `?evacuation=on` is
 * its debug word (capture, tests).
 */
export function pickEvacuation(search: string): boolean {
	const raw = new URLSearchParams(search).get('evacuation')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * On foot (#222): the pilot gets out of Guardian or Battloid in the city.
 * Options > Experimental > On foot is the way in; `?foot=on` is its debug word.
 */
export function pickFoot(search: string): boolean {
	const raw = new URLSearchParams(search).get('foot')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * Protoculture pickups inside Macross City's buildings (#361), for the pilot
 * on foot: only with On foot also on. Options > Experimental > Protoculture is
 * the way in; `?protoculture=on` is its debug word.
 */
export function pickProtoculture(search: string): boolean {
	const raw = new URLSearchParams(search).get('protoculture')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * Breaking glass (#363): Macross City's windows shatter when a mech comes
 * close. Options > Experimental > Breaking glass is the way in; `?glass=on`
 * is its debug word (capture, tests).
 */
export function pickGlass(search: string): boolean {
	const raw = new URLSearchParams(search).get('glass')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * City breakables (#224): Macross City's cars crumple and its poles, signs and
 * trees topple when a mech comes close. Options > Experimental > City
 * breakables is the way in; `?breakables=on` is its debug word (capture, tests).
 */
export function pickBreakables(search: string): boolean {
	const raw = new URLSearchParams(search).get('breakables')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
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
	const ground = cityBoxes
		? { sealed: cityBoxes, open: cityBoxes }
		: { sealed: sdf1SealedProxies, open: sdf1Proxies };
	return { tuning, ground };
}
