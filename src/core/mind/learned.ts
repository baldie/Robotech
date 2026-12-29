/**
 * Learned enemies in the game (#627; standard from #733 until #898, now only
 * with `?regultai=off`, core/mind/enabled): a Regult on its legs in Macross City is driven by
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
 *
 * **A mix, by hand (#697).** The mind drives while it has something to go
 * on: it saw the pilot or the Veritech, or heard the player, in the last
 * `MIND_HOLDS_MS`. With nothing, the rules' roam (guide/roam) walks the pod
 * from street to street, and its eyes and ears keep reading the city every
 * decision, so the mind takes back over the moment it senses something.
 * Trained with no one to find, the mind learned to hold its fire but not to
 * leave its block: it camped. Hand-coded only where it games (#627's line).
 * Engine-free.
 */
import type { CityLayout } from '../city/layout';
import { healthFraction } from '../combat/damage';
import { createAlert, stepAlert, type Noise } from '../guide/alert';
import { CREAK_IDLE, stepCreak, turnRate } from '../guide/creak';
import type { Lead } from '../guide/lead';
import {
	faces,
	startRoam,
	stepRoam,
	throughEnd,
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
	cued,
	headingOf,
	JOINT_AT_REST,
	move,
	muzzleOf,
	onTarget,
	REGULT,
	type Actor,
	type RegultBody,
	type Sound
} from './regult';
import { mindWorld, type MindWorld } from './world';
import { playerCaused } from '../guide/worldNoise';

/** A learned foe's own state, on its roam: its body, and ms since its guns last spoke. */
export interface MindState {
	readonly body: RegultBody;
	/** Null: its guns have not spoken yet (#1979: JSON-safe). */
	readonly quietMs: number | null;
	/** The rules walked it last step (#697): its body follows the lead, not the other way. */
	readonly ruled?: boolean;
}

/**
 * The mind drives while it saw the pilot or the Veritech, or heard the
 * player (not a car alarm), this recently, ms (#697); the rules roam it otherwise.
 */
export const MIND_HOLDS_MS = 20000;

/** Whether it has something to go on, for the mind to drive (#697, hand-coded). */
export function sensing(b: RegultBody): boolean {
	const s = MIND_HOLDS_MS / 1000;
	return (
		cued(b) ||
		(b.seen !== null && b.seen.age <= s) ||
		(b.heard !== null && !b.heard.alarm && b.heard.age <= s)
	);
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
	if (q.nobody) return [];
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
 * `windows`: its eyes see in through windows (#731); false with `?windowsight=off`.
 */
export function createLearned(
	net: Net,
	layout: CityLayout,
	alarms: () => readonly { readonly at: Vec3 }[],
	windows = true
): LearnedRules {
	const world = mindWorld(layout, windows);
	const scratch = createScratch();
	return {
		step: (lead, rules, quarry, dtMs) =>
			stepLearned(lead, rules, quarry, dtMs, net, world, scratch, alarms)
	};
}

/** The street the rules take it up from where the mind left it: the nearest intersection's. */
function rejoin(lead: Lead, rules: RoamRules) {
	const fresh = startRoam(lead, rules).roam!;
	return { node: fresh.node, from: fresh.from, joined: false };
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
		quietMs: null
	};
	const actors = actorsOf(quarry);
	let body = was.body;
	// Something else moved it since the mind last did (#749): Minmei's song
	// drew it to the stereo's shop (core/cassette), and its body stayed where
	// the mind left it. Its body follows the lead, or waking, it snaps back.
	const displaced =
		!was.ruled &&
		Math.hypot(lead.position.x - body.x, lead.position.y - body.y, lead.position.z - body.z) > 1e-6;
	if (was.ruled || displaced) {
		// The rules or the song moved it: its body stands where the lead does, facing where it faces.
		const v = roam.velocity;
		body = {
			...body,
			x: lead.position.x,
			y: lead.position.y,
			z: lead.position.z,
			yaw: Math.atan2(f.x, f.z),
			head: 0,
			hips: JOINT_AT_REST,
			neck: JOINT_AT_REST,
			gaze: JOINT_AT_REST,
			speed: displaced ? 0 : Math.hypot(v.x, v.z),
			vy: 0,
			grounded: lead.walker.grounded,
			stride: lead.walker.stride
		};
	}
	if (body.decideMs <= 0) {
		// Only the player's doing (#1253): the intruders' own guns and shells are not heard.
		const sounds: Sound[] = (quarry.noise ?? [])
			.filter(playerCaused)
			.map((n) => soundOf(n, 'player'));
		for (const a of alarms()) sounds.push(soundOf({ at: a.at, reach: ALARM_REACH }, 'alarm'));
		body = decide(body, net, world, actors, sounds, healthFraction(lead.health), scratch).body;
	}
	if (!sensing(body)) {
		// Nothing to go on (#697): the rules roam it, from the street it is on.
		const street = was.ruled ? roam : { ...roam, ...rejoin(lead, rules) };
		return stepRoam(
			{
				...lead,
				roam: {
					...street,
					mind: {
						body: { ...body, decideMs: body.decideMs - dtMs },
						quietMs: was.quietMs === null ? null : was.quietMs + dtMs,
						ruled: true
					}
				}
			},
			{ ...rules, learned: null },
			quarry,
			dtMs
		);
	}
	const moved = move(body, world, dtMs);
	body = moved.body;
	const heading = headingOf(body);
	const position = { x: body.x, y: body.y, z: body.z };
	// Drawn facing where its pod looks: the glance shows.
	const orientation = lookRotation({ x: Math.sin(heading), y: 0, z: Math.cos(heading) });
	const shots: RoamShot[] = [];
	let quietMs = was.quietMs === null ? null : was.quietMs + dtMs;
	if (moved.fired) {
		const muzzle = muzzleOf(body);
		const on = actors.find((a) => onTarget(body, world, a));
		const at = on && { x: on.x, y: on.y + on.height * 0.5, z: on.z };
		// Fire only when faced (#1241): a target off its torso's line gets the round straight ahead.
		const faced =
			at && (rules.faceFire == null || faces(position, orientation, at, rules.faceFire));
		const aim = faced
			? at
			: { x: muzzle.x + Math.sin(heading) * AHEAD, y: 1, z: muzzle.z + Math.cos(heading) * AHEAD };
		const end = throughEnd(rules.world, muzzle, aim, PAST);
		const to = end.point;
		shots.push({
			from: muzzle,
			to,
			travelMs: (length(sub(to, muzzle)) / 1100) * 1000,
			lands: end.lands,
			kind: 'pulse',
			...(quietMs === null || quietMs > BURST_GAP ? { opens: true } : {})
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
			walker: {
				...lead.walker,
				grounded: body.grounded,
				stride: body.stride,
				hopMs: 0,
				aloft: false
			},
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
		...(creak.sounds ? { creaked: true } : {})
	};
}
