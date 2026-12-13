/**
 * The city's rules built from data (#835 slice 4, the plan's 2c): its boxes,
 * graze, floor and occluders from the seed (core/city/simCity), and every city
 * rule that is the query's alone, and (#835 slice 5) the roam brain, the raids,
 * the supplies and the spare, from the run's supply seed and the city
 * intruder's table in the data. What the page still holds of the city (the
 * learned minds, on foot and what it reaches) it adds on top; those move here
 * next.
 *
 * Its own module, never imported by the boot: the page reaches it through the
 * city's chunk (render/city/biome `rules`), the server is handed it
 * (core/net/server `city`), as Guardian's code is.
 */
import { pickKitViewer } from '../city/kitViewer';
import { spareBays, supplyPlacer } from '../city/simSupplies';
import { supplyDraws } from '../city/supplies';
import { cityRoam } from '../guide/cityRoam';
import { pickSpare } from '../spare/spare';
import { pickRaids, pickTouchdown } from '../waves/raid';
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
 * The roam brain from the data's table (the page swaps in the AI editor's
 * live one and adds the learned minds, #627, whose net is a chunk), and the
 * raids, the supplies and the spare from the data's supply seed, drawn in
 * the page's order: the spare's bay pick at the build, then each run's
 * supplies and each raid's holes as the run asks.
 *
 * Not yet (the page adds them on top, main.ts `cityRules`): on foot and the
 * cassette, reach, repair, hand and beacon (the foot world and the street's
 * breakables). Null here, so a server built from this data plays the city's
 * rules without them.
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
	// The run's supply seeds (#443): the spare's bay pick first, at the build, as the page always drew
	// it; then each run's supplies and each raid's holes, in the order the run asks.
	const draw = supplyDraws(data.supplySeed);
	const place = supplyPlacer(sim, search);
	const death = pickDeath(search);
	// The parked Veritech and its spare (#451): with death on only.
	const spare = death ? pickSpare(search) : null;
	const spareSeed = spare ? draw() : 0;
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
		// ...and loose in it once the lead is over (#411); ?roam=off keeps it on its route.
		// The page adds its learned minds (#627) on top: a chunk the server does not load.
		roam: breach ? cityRoam(sim.roam, data.cityBehaviour, search) : null,
		// The waves (#447): the intruder you followed in is the first.
		waves: pickWaves(search),
		// Raids (#834, `?raids=off`): a fresh seed every raid; touchdown (#1033), `?landing=off` hovers.
		raid:
			breach && pickRaids(search)
				? { hall: sim.hall, seed: draw, landing: pickTouchdown(search) }
				: null,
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
		// The supplies that fill them (#443), new spots every run.
		supplies: pickMeters(search) ? { place: () => place(draw()) } : null,
		// On foot (#222) and what hangs off it: the page's for now.
		foot: null,
		death,
		cassette: null,
		reach: null,
		repair: null,
		hand: null,
		beacon: null,
		// The bays are worked out the first time one is lost.
		spare: spare
			? {
					tuning: spare,
					get bays() {
						return spareBays(sim, data.lowPower);
					},
					seed: spareSeed
				}
			: null
	};
}
