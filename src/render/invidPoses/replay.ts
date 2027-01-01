// A real replay for the Invid pose viewer (#4054): a start core already knows how to stage
// (`?shotswarm=`, `?shotsoldier=` and the like), played by core's own rules in a town and a
// run made here for nobody else, with nobody's hands on it. The game's run is never asked
// for, so there is nothing of it to change; the town is the same one by its seed, so what
// is played stands where the drawn town has it.
import { withColony } from '../../core/earth/colony';
import { withCuriosity } from '../../core/earth/colony/attend';
import { pickShotEnforcer } from '../../core/earth/enforcerPose';
import { herless } from '../../core/earth/regis';
import { pickShotRegis } from '../../core/earth/regisPose';
import { ROYAL_SIZE, SCOUT, SOLDIER_SIZE, TROOPER_SIZE } from '../../core/earth/scout';
import { ENFORCER } from '../../core/earth/enforcer';
import { shapesOf } from '../../core/earth/arrivals';
import { pickShotRoyal } from '../../core/earth/royalPose';
import { pickShotSky } from '../../core/earth/skyPose';
import { pickShotSoldier } from '../../core/earth/soldierPose';
import { pickShotColony } from '../../core/earth/colonyPose';
import { pickShotSwarm } from '../../core/earth/swarmPose';
import { pickShotTrooper } from '../../core/earth/trooperPose';
import { stepGuardian } from '../../core/guardian/guardian';
import { gunAim } from '../../core/guardian/view';
import { STEP_MS } from '../../core/loop';
import { buildCityRules } from '../../core/net/cityRules';
import { cityRulesData } from '../../core/net/rules';
import { startRun, type StartStage } from '../../core/net/start';
import * as onFoot from '../../core/onfoot';
import { stepRun, type Run, type RunInput, type RunRules } from '../../core/run';
import { COLONY_REPLAYS, colonyShow, colonyTape } from './colonyReplay';
import { CURIOUS_REPLAYS, curiousScene, curiousTape } from './curiousReplay';
import type { PoseMoment, PoseTape } from './poseTape';

/** Each stage by its word in `replay:<stage>:<args>`: core's own reading of the args, and the usual ones. */
const STAGES = {
	swarm: { pick: pickShotSwarm, usual: 'lure:5', high: SCOUT.size.y },
	colony: { pick: pickShotColony, usual: 'blast:5', high: SCOUT.size.y },
	soldier: { pick: pickShotSoldier, usual: '24', high: SOLDIER_SIZE.y },
	trooper: { pick: pickShotTrooper, usual: '20', high: TROOPER_SIZE.y },
	enforcer: { pick: pickShotEnforcer, usual: '40', high: ENFORCER.size.y },
	royal: { pick: pickShotRoyal, usual: '30', high: ROYAL_SIZE.y },
	sky: { pick: pickShotSky, usual: '4', high: SCOUT.size.y },
	regis: { pick: pickShotRegis, usual: 'soldier:14', high: SOLDIER_SIZE.y },
	/** The Soldier's and the Royal's again, all of them showing what they notice and are told (#4060). */
	orders: { pick: pickShotSoldier, usual: '24', high: SOLDIER_SIZE.y, as: 'soldier', minds: true },
	royalorders: { pick: pickShotRoyal, usual: '30', high: ROYAL_SIZE.y, as: 'royal', minds: true }
} as const satisfies Record<
	string,
	{
		readonly pick: (search: string) => StartStage | null;
		readonly usual: string;
		readonly high: number;
		/** Whose `?shot…=` word its args are. */
		readonly as?: string;
		readonly minds?: true;
	}
>;
type Stage = keyof typeof STAGES;
const isStage = (w: string | undefined): w is Stage => !!w && Object.hasOwn(STAGES, w);
/** What the viewer's list offers of them. */
export const REPLAYS: readonly string[] = [
	...Object.entries(STAGES).map(([word, { usual }]) => `replay:${word}:${usual}`),
	...CURIOUS_REPLAYS,
	...COLONY_REPLAYS
];

/** How long one is, ms. */
export const REPLAY_MS = 20_000;
/** The page's words that change what the Invid do, which a replay takes too. */
const HEEDS = ['swarm', 'colony', 'bigger', 'wave', 'invidbleed'] as const;

/** Nobody's hands. */
const STILL: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL
};

/** `what` as a stage of core's; null where it is none. */
export function stageOf(what: string): { word: Stage; stage: StartStage } | null {
	const [kind, word, ...args] = what.split(':');
	if (kind !== 'replay' || !isStage(word)) return null;
	const {
		pick,
		usual,
		as = word
	}: (typeof STAGES)[Stage] & { readonly as?: string } = STAGES[word];
	const stage = pick(`?shot${as}=${args.join(':') || usual}`);
	return stage && { word, stage };
}

/** A town's rules of the viewer's own, afresh. */
function freshRules(search: string, seed: number): RunRules {
	const data = cityRulesData(search, { seed, lowPower: false, arrival: false });
	return buildCityRules(data, { core: { stepGuardian }, view: { gunAim }, foot: onFoot });
}
const rulesBy = new Map<string, RunRules>();
/** ...made the first time they are wanted. */
function rulesOf(search: string, seed: number): RunRules {
	const key = `${seed} ${search}`;
	let rules = rulesBy.get(key);
	if (!rules) rulesBy.set(key, (rules = freshRules(search, seed)));
	return rules;
}

const quarryOf = (run: Run) => {
	const { drive, foot } = run;
	return drive ? { x: drive.x, y: drive.y, z: drive.z } : (foot?.position ?? null);
};

/** `what` played in the town of `seed`; null where it is no stage. Played only as far as it is asked for. */
export function replayTape(what: string, search: string, seed: number): PoseTape | null {
	const curious = curiousScene(what);
	const colony = colonyShow(what);
	const at = stageOf(what);
	if (!at && !curious && !colony) return null;
	const asked = new URLSearchParams(search);
	const own = new URLSearchParams({ biome: 'earth', intro: '0', cityseed: `${seed}` });
	// Whoever they are after lives through it, or it is over in a few seconds.
	own.set('death', 'off');
	for (const word of HEEDS) if (asked.has(word)) own.set(word, asked.get(word)!);
	if (colony)
		// A town keeps what broke in it, and two of these are to be held against each other.
		return colonyTape(colony, seed, (more) => {
			const words = new URLSearchParams(own);
			for (const [word, value] of Object.entries(more))
				if (value === null) words.delete(word);
				else words.set(word, value);
			return herless(freshRules(`?${words}`, seed));
		});
	const whole = rulesOf(`?${own}`, seed);
	// The Regis (#4340) stops nobody but in the replay that is hers.
	const plain = at?.word === 'regis' ? whole : herless(whole);
	if (!at) return curiousTape(curious!, plain);
	const rules = 'minds' in STAGES[at.word] ? withCuriosity(withColony(plain)).rules : plain;
	const minds = !!rules.scouts?.colony?.curious;

	let run = startRun(rules, { from: 'deck', speed: 0, stages: [at.stage], opened: true });
	const momentOf = (now: Run, beams?: PoseMoment['beams']): PoseMoment => ({
		invid: shapesOf(now.scouts ?? []),
		discs: now.discs ?? [],
		swarm: now.swarm ?? [],
		beams: beams ?? [],
		line: now.regis?.speaks ?? null,
		quarry: quarryOf(now),
		...(minds && now.colony ? { mind: now.colony.tick } : {})
	});
	const played: PoseMoment[] = [momentOf(run)];
	const ticks = Math.round(REPLAY_MS / STEP_MS);
	return {
		label: `Replay: ${what.slice('replay:'.length)}`,
		ticks,
		high: STAGES[at.word].high,
		at(tick) {
			const t = Math.min(ticks, Math.max(0, tick));
			while (played.length <= t) {
				const step = stepRun(run, STILL, rules);
				run = step.run;
				played.push(momentOf(run, step.scouts?.beams));
			}
			return played[t]!;
		}
	};
}
