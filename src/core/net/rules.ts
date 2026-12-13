/**
 * The rules built from data (#835 slice 3, the plan's first slice 2
 * prerequisite). `RunRules` is code (the flight model, the hull's graze, the
 * occluders, Guardian's step), so it never crosses the wire: the client sends
 * the data the rules are made of and each side builds the same rules from it.
 *
 * The space run first: everything in its rules follows from the page's query
 * string and four tunings, all plain data. Then the city's (#835 slice 4): its
 * boxes, graze, floor and occluders from the seed (core/city/simCity), and every
 * city rule that is the query's alone. What the page still holds of the city
 * (the roam brain and its learned minds, the raids, supplies and spare, on foot
 * and what it reaches) it adds on top; those move here next.
 *
 * main.ts builds its space rules here too, so the page and a server built from
 * the same data play by the same rules.
 */
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning, type FlightTuning } from '../flight/model';
import { createGraze, defaultGrazeTuning, type GrazeTuning } from '../collision/graze';
import { hullProxies } from '../collision/sdf1b';
import { pickFighterShape } from '../collision/fighterShape';
import {
	defaultShieldTuning,
	oldShieldTuning,
	pickShield,
	pickShieldRegen,
	type ShieldTuning
} from '../collision/shield';
import { RAM } from '../collision/ram';
import { pickSpawn } from '../sdf1';
import {
	gearRules,
	missionRules,
	pickBiome,
	wantsDoors,
	wantsInterior,
	wantsSong
} from '../city/pick';
import { pickKitViewer } from '../city/kitViewer';
import { citySim, type CitySim } from '../city/simCity';
import { pickFoeShields } from '../combat/foeShield';
import { pickDeath } from '../death/death';
import { pickLookAround } from '../foes/lookAround';
import { pickPods } from '../foes/pods';
import { pickUnstick } from '../foes/unstick';
import { pickMeters } from '../meters/meters';
import { pickWaves } from '../waves/waves';
import { introEnabled, pickIntroTuning } from '../intro/launch';
import { NEW_SDF1_LAYOUT } from '../mission/breach';
import { pickIntruderAi, type IntruderAi } from '../mission/tactics';
import { SLIPSTREAM } from '../mission/slipstream';
import { occluders, pickOcclusion } from '../world/occlusion';
import { spaceWorld } from '../world/space';
import { pickContact } from '../world/contact';
import { fighterAim, GUN, pickAimHelp, withAimHelp } from '../gun/gun';
import { pickMouseFire } from '../gun/aim';
import { pickGuardian, type GuardianTuning } from '../guardian/mode';
import { pickSpaceTransform, SPACE_THRUST, spaceTuning } from '../guardian/space';
import { LOOK, pickLookTilt } from '../guardian/look';
import type { stepGuardian } from '../guardian/guardian';
import type { gunAim } from '../guardian/view';
import type { RunRules } from '../run';

/**
 * What the space run's rules are made of: plain data, safe through
 * `structuredClone` and JSON. The tunings are the client's own (the dev panel
 * edits them in place): in one thread the rules read them live, across a
 * worker they are the copy sent.
 */
export interface SpaceRulesData {
	readonly world: 'space';
	/** The page's query string, kill switches and debug starts included. */
	readonly search: string;
	readonly flight: FlightTuning;
	readonly graze: GrazeTuning;
	readonly shield: ShieldTuning;
	/** The space intruder's mind (#192), its behaviour as the AI editor left it; null with `?enemy=off`. */
	readonly intruderAi: IntruderAi | null;
}

/** The rules' data, each tuning as the page starts with it unless given. */
export function spaceRulesData(
	search: string,
	given: Partial<Omit<SpaceRulesData, 'world' | 'search'>> = {}
): SpaceRulesData {
	return {
		world: 'space',
		search,
		// The camera's lag rides along on the page's (main.ts); the sim reads none of it.
		flight: given.flight ?? { ...defaultTuning },
		graze: given.graze ?? { ...defaultGrazeTuning },
		// The shield comes back out of the fight (#692, standard): `?shieldregen=old` is #235's.
		shield:
			given.shield ??
			(pickShieldRegen(search) === 'old' ? { ...oldShieldTuning } : { ...defaultShieldTuning }),
		intruderAi: given.intruderAi !== undefined ? given.intruderAi : pickIntruderAi(search)
	};
}

/**
 * Guardian's code (#218), its own chunk on the page: the space run's
 * transform (#905) needs its step and its gun's aim. Without it the space
 * craft is a fighter only, as on a page that has not loaded it.
 */
export interface GuardianCode {
	readonly core: { readonly stepGuardian: typeof stepGuardian };
	readonly view: { readonly gunAim: typeof gunAim };
}

/** The space run's rules, from their data alone (and Guardian's code, where it is loaded). */
export function buildSpaceRules(data: SpaceRulesData, code: GuardianCode | null): RunRules {
	const { search } = data;
	const hull = hullProxies();
	// Transforming in space (#905): Guardian and Battloid with no gravity and no
	// ground, their own gun and aim; `?spacetransform=off` has none. It rides on
	// the city's Guardian tuning, and a page that opens in the city has none.
	const transform = pickBiome(search) !== 'city' && pickSpaceTransform(search);
	const guardianTuning = transform ? pickGuardian(search, 'city') : null;
	return {
		fly: createArcadeModel(data.flight),
		// The SDF-1 (#282, standard since #595): its hull, breach and way in go together.
		ship: NEW_SDF1_LAYOUT,
		hull: {
			sealed: createGraze(hull.sealed, data.graze),
			open: createGraze(hull.open, data.graze)
		},
		flight: data.flight,
		graze: data.graze,
		// The fighter in its own shape (#721); `?fighterbox=old`, the 7 m sphere again.
		fighterShape: pickFighterShape(search),
		shield: pickShield(search) ? data.shield : null,
		// ?run=<metres> moves the start along the Prometheus deck (#93).
		intro: introEnabled(search) ? pickIntroTuning(search) : null,
		// ?at=breach starts ?intro=0 in front of the breach, to look at the hull (#144).
		spawn: pickSpawn(search),
		// The mission, the autopilot and arrival (#200, #215; the default since #302,
		// ?arrival=off and ?autopilot=off for debug) and ?mission=entry.
		...missionRules('space', search),
		// The tactical intruder (#192; the default since #302, ?enemy=off for the old
		// route-running one). It flies the space run's chase; the city has no chase.
		intruderAi: data.intruderAi,
		// The landing gear comes and goes on its own (#229); ?gear=off leaves it as modelled.
		gear: gearRules(search, null),
		// The fighter's missiles (#221), and the gun: in space the SDF-1's hull stops them (#971 S2).
		missiles: true,
		occluders: occluders(spaceWorld(), { legacy: !pickOcclusion(search) }),
		// The Fighter's gun pod (#855), down the nose; `?mousefire=off` has none.
		spaceGun: pickMouseFire(search) ? fighterAim : null,
		// No aim help (#1032): a round hits only what its line crosses; `?aimhelp=on` (debug) the old cones.
		...(pickAimHelp(search) ? { gun: withAimHelp(GUN) } : {}),
		// Riding the intruder's wake in the chase (#267, kept by David 2026-12-09).
		slipstream: SLIPSTREAM,
		guardian:
			guardianTuning && code
				? {
						tuning: spaceTuning(guardianTuning),
						ground: [],
						step: code.core.stepGuardian,
						aim: code.view.gunAim,
						look: pickLookTilt(search) ? LOOK : null,
						space: SPACE_THRUST
					}
				: null,
		// The craft and the intruder hit and bounce off each other (#903).
		ram: RAM,
		// Every body meets the world and every other body by one table (#971 S3);
		// `?contact=off` is the kill switch: the pairs as they met before.
		contact: pickContact(search)
	};
}

/**
 * What the city's rules are made of (#835 slice 4): plain data, as the space
 * run's. The seed is the city's (the page rolls one unless `?cityseed=` pins
 * it), so both sides lay out the same city.
 */
export interface CityRulesData {
	readonly world: 'city';
	readonly search: string;
	/** The city's seed: its layout, its dressing, its jams. */
	readonly seed: number;
	/** Low power leaves the pavement's small things out (#318), and with them their boxes. */
	readonly lowPower: boolean;
	/**
	 * The run comes in through the breach and follows the intruder on (#215,
	 * #226); false is a city visit with no arrival (`?biome=city`).
	 */
	readonly arrival: boolean;
	readonly flight: FlightTuning;
	readonly graze: GrazeTuning;
	readonly shield: ShieldTuning;
	readonly intruderAi: IntruderAi | null;
	/** Guardian's tuning (#218), the city's own; null with `?guardian=off`. */
	readonly guardian: GuardianTuning | null;
}

/** The city's rules' data, each tuning as the page starts with it unless given. */
export function cityRulesData(
	search: string,
	city: { readonly seed: number; readonly lowPower: boolean; readonly arrival: boolean },
	given: Partial<Omit<CityRulesData, 'world' | 'search' | 'seed' | 'lowPower' | 'arrival'>> = {}
): CityRulesData {
	const { flight, graze, shield, intruderAi } = spaceRulesData(search, given);
	return {
		world: 'city',
		search,
		seed: city.seed,
		lowPower: city.lowPower,
		arrival: city.arrival,
		flight,
		graze,
		shield,
		intruderAi,
		guardian: given.guardian !== undefined ? given.guardian : pickGuardian(search, 'city')
	};
}

/** The space rules' data inside the city's: what the city's rules start from. */
function spaceOf(data: CityRulesData): SpaceRulesData {
	const { search, flight, graze, shield, intruderAi } = data;
	return { world: 'space', search, flight, graze, shield, intruderAi };
}

/** What the page has built already, handed in so nothing is built twice. */
export interface CityBuilt {
	/** The city's sim side, the page's city's own (render/city/biome `sim`). */
	readonly sim?: CitySim;
	/** The space run's rules the city's start from. */
	readonly base?: RunRules;
}

/**
 * The city's rules from their data alone (and Guardian's code, where it is
 * loaded): the city's ground, its graze and its occluders, the arrival and
 * the lead, the waves, the pods and Guardian on the city's boxes.
 *
 * Not yet (the page adds them on top, main.ts `cityRules`): the roam brain
 * (its live behaviour table and learned minds, and the alarm list it hears,
 * render state today), the raids, the supplies and the spare (the run's
 * supply seed), on foot and the cassette, reach, repair, hand and beacon
 * (the foot world and the street's breakables). Null here, so a server built
 * from this data plays the city's rules without them.
 */
export function buildCityRules(
	data: CityRulesData,
	code: GuardianCode | null,
	built: CityBuilt = {}
): RunRules {
	const { search } = data;
	const sim =
		built.sim ?? citySim(search, data.seed, { lowPower: data.lowPower, graze: data.graze });
	const base = built.base ?? buildSpaceRules(spaceOf(data), code);
	// Looking round a building's inside (#217), the kit viewer (#436) and `?at=doors` (#594):
	// the fighter waits where it spawned, and must not sink while the eye looks round.
	const still =
		wantsInterior(search) || !!pickKitViewer(search) || wantsDoors(search) || wantsSong(search);
	const breach = data.arrival ? sim.breach : null;
	return {
		...base,
		fly: still ? (state) => state : base.fly,
		hull: { sealed: sim.collider.graze, open: sim.collider.graze },
		intro: null,
		spawn: sim.spawn,
		...missionRules('city', search),
		...(still ? { gravity: null } : {}),
		gear: gearRules(search, sim.solid),
		// The missiles (#221) burst on the city's boxes, and every round, blast,
		// lock and look stops on them (#971 S2): the one index the roam brain reads too.
		missiles: true,
		occluders: sim.roam.occluders,
		// The city's gun is Guardian's (#220), which knows its boxes; never space's (#855).
		spaceGun: null,
		arrival: breach,
		// The intruder leading the arrival on through the city (#226), every run.
		lead: breach ? sim.route : null,
		// The roam brain (#411): the page's for now.
		roam: null,
		// The waves (#447): the intruder you followed in is the first.
		waves: pickWaves(search),
		// Raids (#834): the page's for now (the run's supply seed).
		raid: null,
		pods: pickPods(search),
		lookAround: pickLookAround(search),
		// The foes' shields (#796).
		foeShields: pickFoeShields(search),
		// ...and they get themselves unstuck from the city (#1104, standard): `?unstick=off` the kill switch.
		unstick: pickUnstick(search),
		// Guardian mode (#218) stands on the city's boxes. The gun pod (#220) fires
		// down the street seat's line; in Fighter (#547) down the nose, unless `?fightergun=off`.
		guardian:
			data.guardian && code
				? {
						tuning: data.guardian,
						ground: sim.solid,
						// The street (#902): nothing that stands ends up under it; the tunnel's road and ramps (#671).
						floor: sim.floor,
						step: code.core.stepGuardian,
						aim: code.view.gunAim,
						fighterAim: new URLSearchParams(search).get('fightergun') !== 'off' ? fighterAim : null,
						// Looking up and down (#546): the view and the gun's line tilt.
						look: pickLookTilt(search) ? LOOK : null
					}
				: null,
		// The run's meters (#442): the loop lives in the city.
		meters: pickMeters(search),
		// The supplies (#443), on foot (#222) and what hangs off it: the page's for now.
		supplies: null,
		foot: null,
		death: pickDeath(search),
		cassette: null,
		reach: null,
		repair: null,
		hand: null,
		beacon: null,
		spare: null
	};
}

/** The rules the server builds from data: the space run's or the city's. */
export type RulesData = SpaceRulesData | CityRulesData;

/** The rules `data` describes, built (core/net/server's `world`). */
export function buildRules(data: RulesData, code: GuardianCode | null): RunRules {
	return data.world === 'city' ? buildCityRules(data, code) : buildSpaceRules(data, code);
}

/** True when `x` looks like rules data the server can build from (checked at the wire). */
export function isRulesData(x: unknown): x is RulesData {
	if (typeof x !== 'object' || x === null) return false;
	const d = x as Record<string, unknown>;
	const isObject = (v: unknown) => typeof v === 'object' && v !== null;
	const common =
		typeof d['search'] === 'string' &&
		isObject(d['flight']) &&
		isObject(d['graze']) &&
		isObject(d['shield']) &&
		(d['intruderAi'] === null || isObject(d['intruderAi']));
	if (d['world'] === 'space') return common;
	return (
		d['world'] === 'city' &&
		common &&
		typeof d['seed'] === 'number' &&
		Number.isFinite(d['seed']) &&
		typeof d['lowPower'] === 'boolean' &&
		typeof d['arrival'] === 'boolean' &&
		(d['guardian'] === null || isObject(d['guardian']))
	);
}
