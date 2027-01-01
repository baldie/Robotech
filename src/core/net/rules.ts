/**
 * The rules built from data (#835 slice 3, the plan's first slice 2
 * prerequisite). `RunRules` is code (the flight model, the hull's graze, the
 * occluders, Guardian's step), so it never crosses the wire: the client sends
 * the data the rules are made of and each side builds the same rules from it.
 *
 * The space run first: everything in its rules follows from the page's query
 * string and four tunings, all plain data. The city's data is here too (#835
 * slice 4); its rules are built in core/net/cityRules, its own module so the
 * space boot never downloads the city.
 *
 * main.ts builds its space rules here too, so the page and a server built from
 * the same data play by the same rules.
 */
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning, type FlightTuning } from '../flight/model';
import { createGraze, defaultGrazeTuning, type GrazeTuning } from '../collision/graze';
import { spaceHull } from '../deckGear';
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
import { pickDeath } from '../death/death';
import { pickMeters } from '../meters/meters';
import { gearRules, missionRules, pickBiome } from '../city/pick';
import { introEnabled, pickIntroTuning } from '../intro/launch';
import { NEW_SDF1_LAYOUT } from '../mission/breach';
import { pickIntruderAi, type IntruderAi } from '../mission/tactics';
import { SLIPSTREAM } from '../mission/slipstream';
import { pickMissionText } from '../nudge/lines';
import { occluders, pickOcclusion } from '../world/occlusion';
import { spaceWorld } from '../world/space';
import { pickContact } from '../world/contact';
import { fighterAim, GUN, pickAimHelp, withAimHelp } from '../gun/gun';
import { pickMouseFire } from '../gun/aim';
import { pickGuardian, type GuardianTuning } from '../guardian/mode';
import { pickSpaceTransform, SPACE_THRUST, spaceTuning } from '../guardian/space';
import { LOOK, pickLookTilt } from '../guardian/look';
import { pickCityBehaviour } from '../ai/behaviourEdit';
import type { CityAction } from '../ai/behaviour';
import type { Behaviour } from '../ai/utility';
import { supplySeedStart } from '../city/supplies';
import type { stepGuardian } from '../guardian/guardian';
import type { gunAim } from '../guardian/view';
import type { RunRules } from '../run';
import type * as OnFootCode from '../onfoot';

/**
 * What the space run's rules are made of: plain data, safe through
 * `structuredClone` and JSON. The tunings are the client's own (the dev panel
 * edits them in place): in one thread the rules read them live, across a
 * wire they are the copy sent.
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
	/** On foot's code (#222, core/onfoot), loaded with Guardian's when on foot is on; absent or null keeps the pilot in. */
	readonly foot?: typeof OnFootCode | null;
}

/** The space run's rules, from their data alone (and Guardian's code, where it is loaded). */
export function buildSpaceRules(data: SpaceRulesData, code: GuardianCode | null): RunRules {
	const { search } = data;
	const hull = spaceHull();
	// Transforming in space (#905): Guardian and Battloid with no gravity and no
	// ground, their own gun and aim; `?spacetransform=off` has none. It rides on
	// the city's Guardian tuning, and a page that opens in the city has none.
	const transform = pickBiome(search) === 'space' && pickSpaceTransform(search);
	const guardianTuning = transform ? pickGuardian(search, 'city') : null;
	return {
		fly: createArcadeModel(data.flight),
		// The SDF-1 (#282, standard since #595): its hull, breach and way in go together.
		ship: NEW_SDF1_LAYOUT,
		hull: {
			sealed: createGraze(hull.sealed, data.graze),
			open: createGraze(hull.open, data.graze)
		},
		// The wreckage out of the breach is solid (#2456).
		wreck: true,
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
		// Mission text (#3829), on every run (#4103); `?missiontext=off` has none.
		nudge: pickMissionText(search),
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
		// The city's own stakes (#2611, David on #2607): a hard enough crash is MIA (#441), and the
		// salvos and the gun's charge are counted (#442). What is left goes on into the city
		// (net/start `handoffStart`).
		death: pickDeath(search),
		meters: pickMeters(search),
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
	/**
	 * Where the run's supply seeds start (#443, #835 slice 5): the spare's bay
	 * pick, each run's supplies and each raid's holes draw from it in turn.
	 */
	readonly supplySeed: number;
	/** The city intruder's table (#411), as the AI editor (#286) left it: the roam brain's. */
	readonly cityBehaviour: Behaviour<CityAction>;
}

/** The city's rules' data, each tuning as the page starts with it unless given. */
export function cityRulesData(
	search: string,
	city: {
		readonly seed: number;
		readonly lowPower: boolean;
		readonly arrival: boolean;
		/** The supply seeds' start: the page's for this visit, else the query's (a fresh one unpinned). */
		readonly supplySeed?: number;
	},
	given: Partial<
		Omit<CityRulesData, 'world' | 'search' | 'seed' | 'lowPower' | 'arrival' | 'supplySeed'>
	> = {}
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
		guardian: given.guardian !== undefined ? given.guardian : pickGuardian(search, 'city'),
		supplySeed: city.supplySeed ?? supplySeedStart(search),
		cityBehaviour: given.cityBehaviour ?? pickCityBehaviour(search, null)
	};
}

/** The rules the server builds from data: the space run's or the city's. */
export type RulesData = SpaceRulesData | CityRulesData;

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
		(d['guardian'] === null || isObject(d['guardian'])) &&
		typeof d['supplySeed'] === 'number' &&
		Number.isFinite(d['supplySeed']) &&
		isObject(d['cityBehaviour'])
	);
}
