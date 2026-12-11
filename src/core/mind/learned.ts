/**
 * Learned enemies in the game (#627, Options > Experimental > Learned
 * enemies, off by default): a Regult on its legs in Macross City is driven by
 * its learned mind (core/mind/net, trained headless by tools/mind/train.ts)
 * through its hand-built body (core/mind/regult), instead of the rules AI
 * (core/ai, guide/roam). Anything else, a Glaug, the boss, a pod still
 * flying, or the mind not loaded yet, keeps today's AI: it is the default
 * and the fallback.
 *
 * guide/roam asks `LearnedRules.step` first and goes on with its own rules
 * when it answers null. main.ts loads this module, and the weights with it,
 * only with the toggle on, so it costs a run with it off nothing.
 *
 * What the mind does not own, the game keeps: its health (the gun and the
 * missiles wear it down as before), the ? and ! over it (guide/alert, from
 * where its pod looks), and what its rounds hit (core/run reckon).
 * Engine-free.
 */
import type { CityLayout } from '../city/layout';
import { healthFraction } from '../combat/damage';
import { createAlert, stepAlert, type Noise } from '../guide/alert';
import { CREAK_IDLE, stepCreak, turnRate } from '../guide/creak';
import type { Lead } from '../guide/lead';
import {
	through,
	type LearnedRules,
	type Quarry,
	type RoamRules,
	type RoamShot,
	type RoamStep
} from '../guide/roam';
import { length, rotateVector, sub, type Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import { netFromFile, type Net, type NetFile } from './net';
import {
	createBody,
	createScratch,
	decide,
	headingOf,
	move,
	muzzleOf,
	onTarget,
	REGULT,
	type Actor,
	type RegultBody,
	type Sound
} from './regult';
import { mindWorld, type MindWorld } from './world';

/** A learned foe's own state, on its roam: its body, and ms since its guns last spoke. */
export interface MindState {
	readonly body: RegultBody;
	readonly quietMs: number;
}

/** The committed mind (src/core/mind/regult-mind.json), fetched as its own chunk. */
export async function loadRegultMind(): Promise<Net> {
	const file = (await import('./regult-mind.json')).default as NetFile;
	return netFromFile(file);
}

/** Its guns speak again (a new burst's sound) after this long quiet, ms. */
const BURST_GAP = 250;
/** Rounds not on the quarry land this far ahead on the street, metres; any round flies this far past its aim. */
const AHEAD = 140;
const PAST = 300;
/** How far a car alarm carries to its ears, metres (core/audio/carAlarm fades to nothing at 600). */
export const ALARM_REACH = 450;

/** What it sees of the player: the pilot on foot (and the parked Veritech), or the machine. */
export function actorsOf(q: Quarry): Actor[] {
	if (q.afoot) {
		const out: Actor[] = [
			{
				x: q.position.x,
				y: q.position.y,
				z: q.position.z,
				height: 1.8,
				radius: 1,
				category: 'pilot'
			}
		];
		if (q.parked)
			out.push({
				x: q.parked.x,
				y: q.parked.y - 2,
				z: q.parked.z,
				height: 12,
				radius: 4,
				category: 'veritech'
			});
		return out;
	}
	const p = q.position;
	return [{ x: p.x, y: p.y - 6, z: p.z, height: 12, radius: 4, category: 'veritech' }];
}

const soundOf = (n: Noise, kind: Sound['kind']): Sound => ({
	x: n.at.x,
	y: n.at.y,
	z: n.at.z,
	reach: n.reach,
	kind
});

/**
 * The learned minds for one city: its world as their senses read it, built
 * once, and `alarms`, where the car alarms sound now (render's CarAlarms).
 */
export function createLearned(
	net: Net,
	layout: CityLayout,
	alarms: () => readonly { readonly at: Vec3 }[]
): LearnedRules {
	const world = mindWorld(layout);
	const scratch = createScratch();
	return {
		step: (lead, rules, quarry, dtMs) =>
			stepLearned(lead, rules, quarry, dtMs, net, world, scratch, alarms)
	};
}

/** One fixed step of a Regult by its learned mind; null for any foe it does not drive. */
export function stepLearned(
	lead: Lead,
	rules: RoamRules,
	quarry: Quarry,
	dtMs: number,
	net: Net,
	world: MindWorld,
	scratch: ReturnType<typeof createScratch>,
	alarms: () => readonly { readonly at: Vec3 }[]
): RoamStep | null {
	const roam = lead.roam;
	if (!roam || !lead.walker || (lead.role ?? 'tactical') !== 'tactical') return null;
	const f = rotateVector(lead.orientation, { x: 0, y: 0, z: 1 });
	const was: MindState = roam.mind ?? {
		body: createBody(lead.position.x, lead.position.y, lead.position.z, Math.atan2(f.x, f.z)),
		quietMs: Infinity
	};
	const actors = actorsOf(quarry);
	let body = was.body;
	if (body.decideMs <= 0) {
		const sounds: Sound[] = (quarry.noise ?? []).map((n) => soundOf(n, 'player'));
		for (const a of alarms()) sounds.push(soundOf({ at: a.at, reach: ALARM_REACH }, 'alarm'));
		body = decide(body, net, world, actors, sounds, healthFraction(lead.health), scratch).body;
	}
	const moved = move(body, world, dtMs);
	body = moved.body;
	const heading = headingOf(body);
	const position = { x: body.x, y: body.y, z: body.z };
	// Drawn facing where its pod looks: the glance shows.
	const orientation = lookRotation({ x: Math.sin(heading), y: 0, z: Math.cos(heading) });
	const shots: RoamShot[] = [];
	let quietMs = was.quietMs + dtMs;
	if (moved.fired) {
		const muzzle = muzzleOf(body);
		const on = actors.find((a) => onTarget(body, world, a));
		const aim = on
			? { x: on.x, y: on.y + on.height * 0.5, z: on.z }
			: { x: muzzle.x + Math.sin(heading) * AHEAD, y: 1, z: muzzle.z + Math.cos(heading) * AHEAD };
		const to = through(rules.world, muzzle, aim, PAST);
		shots.push({
			from: muzzle,
			to,
			travelMs: (length(sub(to, muzzle)) / 1100) * 1000,
			lands: 'world',
			kind: 'pulse',
			...(quietMs > BURST_GAP ? { opens: true } : {})
		});
		quietMs = 0;
	}
	// The ? and the ! (guide/alert) from where its pod looks, for the HUD and the sting.
	const eye = { x: body.x, y: body.y + REGULT.eye, z: body.z };
	const aware = rules.alert
		? stepAlert(
				roam.alert ?? createAlert(),
				rules.world,
				eye,
				orientation,
				quarry,
				dtMs,
				rules.alert
			)
		: null;
	const creak = stepCreak(
		roam.creak ?? CREAK_IDLE,
		turnRate(lead.orientation, orientation, dtMs),
		dtMs
	);
	return {
		lead: {
			...lead,
			before: lead.position,
			position,
			orientation,
			moving: !body.grounded,
			walker: { ...lead.walker, grounded: body.grounded, stride: body.stride, hopMs: 0 },
			roam: {
				...roam,
				velocity: {
					x: Math.sin(body.yaw) * body.speed,
					y: body.vy,
					z: Math.cos(body.yaw) * body.speed
				},
				creak: creak.creak,
				...(aware ? { alert: aware.alert } : {}),
				mind: { body, quietMs }
			}
		},
		shots,
		blasts: [],
		...(aware?.raised ? { raised: aware.raised } : {}),
		...(creak.sounds ? { creaked: true } : {}),
		...(moved.stepped ? { stepped: moved.stepped } : {})
	};
}
