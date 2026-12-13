/**
 * The city's rules built from data (#835 slice 4, the plan's 2c): its boxes,
 * graze, floor and occluders from the seed (core/city/simCity), and every city
 * rule that is the query's alone. What the page still holds of the city (the
 * roam brain and its learned minds, the raids, supplies and spare, on foot and
 * what it reaches) it adds on top; those move here next.
 *
 * Its own module, never imported by the boot: the page reaches it through the
 * city's chunk (render/city/biome `rules`), the server is handed it
 * (core/net/server `city`), as Guardian's code is.
 */
import { pickKitViewer } from '../city/kitViewer';
import { gearRules, missionRules, wantsDoors, wantsInterior, wantsSong } from '../city/pick';
import { citySim, type CitySim } from '../city/simCity';
import { pickFoeShields } from '../combat/foeShield';
import { pickDeath } from '../death/death';
import { pickLookAround } from '../foes/lookAround';
import { pickPods } from '../foes/pods';
import { pickUnstick } from '../foes/unstick';
import { LOOK, pickLookTilt } from '../guardian/look';
import { fighterAim } from '../gun/gun';
import { pickMeters } from '../meters/meters';
import type { RunRules } from '../run';
import { pickWaves } from '../waves/waves';
import {
	buildSpaceRules,
	type CityRulesData,
	type GuardianCode,
	type SpaceRulesData
} from './rules';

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
