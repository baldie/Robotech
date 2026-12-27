/**
 * The city intruder's roam brain as the rules carry it (#411, #835 slice 5):
 * the table it roams with and the query's switches, so the page (main.ts, with
 * the AI editor's live table) and a server's rules
 * (core/net/cityRules, from the table in the data) make the same brain.
 */
import { pickDeath, deadlyRoam } from '../death/death';
import type { CityAction } from '../ai/behaviour';
import type { Behaviour } from '../ai/utility';
import { ALERT, alertEnabled } from './alert';
import { cornersEnabled } from './corner';
import { fallbackEnabled } from './fallback';
import { flankEnabled } from './flank';
import { footworkEnabled } from './footwork';
import { highGroundEnabled } from './highground';
import {
	faceFireEnabled,
	foeGlassEnabled,
	roamEnabled,
	roamRules,
	roamWhim,
	type LearnedRules,
	type RoamRules,
	type RoamWorld
} from './roam';
import { experimentOf, loadGeneration, pickGeneration } from './regultLab';
import { retellEnabled } from './retell';
import { searchEnabled } from './search';
import { climbEnabled, skillEnabled } from './skill';
import { spacingEnabled } from './spacing';
import { tacticsEnabled } from './tactics';
import { routesEnabled } from './wayfind';
import { worldNoiseEnabled } from './worldNoise';
import { NO_ALARMS, type AlarmList } from '../mind/cityLearned';
import { pickPods } from '../foes/pods';

/**
 * The roam brain over `world` with `behaviour`, as the query sets it; null
 * with `?roam=off`, which keeps the intruder on its route. `learned` (#627):
 * the learned minds (core/mind/cityLearned), once their chunk is in. `alarms`:
 * where the street's car alarms sound now, which a Regult goes to look at.
 */
export function cityRoam(
	world: RoamWorld,
	behaviour: Behaviour<CityAction>,
	search: string,
	learned: LearnedRules | null = null,
	alarms: AlarmList = NO_ALARMS
): RoamRules | null {
	if (!roamEnabled(search)) return null;
	// The Zentraedi hear you (#449, standard since #545, `?hear=off`): off, #411's, who always knows.
	const made = roamRules(world, behaviour, roamWhim(search), alertEnabled(search) ? ALERT : null);
	// High ground (#1150, standard; `?highground=off`, sim): the boss climbs, the Glaug pops up.
	const grounded = highGroundEnabled(search) ? made : { ...made, highground: null };
	// Instinct skill levels (#909, standard): ?skill=off gives every unit the officer's kit.
	const plain = skillEnabled(search) ? grounded : { ...grounded, skill: null };
	// The endless climb's speed step (#1953, standard; `?climb=off`, sim): edge foes never quicken.
	const climbed = climbEnabled(search) ? plain : { ...plain, climb: false as const };
	// Officer and boss tactics (#910, standard since #1027; `?tactics=off`, sim).
	const tactical = tacticsEnabled(search) ? climbed : { ...climbed, tactics: null };
	// Footwork (#1150, standard; `?footwork=off`, sim).
	const footed = footworkEnabled(search) ? tactical : { ...tactical, footwork: null };
	// Falling back on low shields (#1150, standard; `?fallback=off`, sim).
	const fallen = fallbackEnabled(search) ? footed : { ...footed, fallback: null };
	// Street routes (#1150, standard; `?foepath=off`, sim).
	const routed = routesEnabled(search) ? fallen : { ...fallen, routes: false };
	// World noise (#1150, standard; `?worldnoise=off`, sim): foes hear the other foes' fight too.
	const heard = worldNoiseEnabled(search) ? routed : { ...routed, worldNoise: null };
	// The flank (#1150, standard; `?flank=off`, sim): a Glaug behind another foe goes round.
	const flanked = flankEnabled(search) ? heard : { ...heard, flank: null };
	// The corner (#1150, standard; `?corners=off`, sim): a Glaug fires from a corner, steps behind it.
	const cornered = cornersEnabled(search) ? flanked : { ...flanked, corners: null };
	// The second look (#1150, standard; `?retell=off`, sim): a foe that fired lately stands a telegraph share.
	const told = retellEnabled(search) ? cornered : { ...cornered, retell: null };
	// Spacing (#1150, standard; `?spacing=off`, sim): two foes down one street take both sides of it.
	const spaced = spacingEnabled(search) ? told : { ...told, spacing: null };
	// The search (#1150, standard; `?search=off`, sim): lost you, a foe looks round the next corners.
	const searched = searchEnabled(search) ? spaced : { ...spaced, search: null };
	// Fire only when faced (#1241, standard; `?facefire=off`, sim): no round while its torso still turns.
	const faced = faceFireEnabled(search) ? searched : { ...searched, faceFire: null };
	// Foes and glass (#1391, standard; `?foeglass=off`, sim): the officer fires in through a window
	// it sees you through, rounds fly in through broken glass, and only the boss shoots up a building.
	const base = foeGlassEnabled(search) ? faced : { ...faced, foeGlass: false };
	// The pods (#448, `?pods=off`), as the run's own rules pick them: each foe's guns are on
	// the model it wears (#1466).
	const dressed = { ...base, pods: pickPods(search) };
	// Hops only for a reason (#1394, decided always in #1485): set here, the one brain the
	// page and a server both build, so the browser game's foes get it too (#2068).
	const reasoned = { ...dressed, reasonedHops: true };
	// Every Regult decides by Patient Gen 2 (#3290; `?regultlab=off`, sim, the plain rules): a pod's
	// own record is all it reads, and the street's alarms.
	const trial = loadGeneration(pickGeneration(search));
	const tabled = trial ? { ...reasoned, lab: experimentOf(trial, alarms) } : reasoned;
	const rules = learned ? { ...tabled, learned } : tabled;
	// With death on (#441) its hunt walks all the way onto a pilot in the open.
	return pickDeath(search) ? deadlyRoam(rules) : rules;
}
