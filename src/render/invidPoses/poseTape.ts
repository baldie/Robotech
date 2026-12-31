// What the Invid pose viewer plays (#4054): a tape, one moment a tick, of core records made
// for the viewer alone. The same tick of the same tape is always the same moment, so it can
// be scrubbed, slowed and shot again. A clip (`PoseClip`) says what a body's record holds as
// time goes; the game's own views (./poseStage) make a pose of that, easing and all, so what
// is seen here is what a player sees. ./replay makes the other kind of tape, from core itself.
//
// To add a pose: one more entry in its caste's file in ./clips. Nothing else lists them.
import { expressionOf, type Expression } from '../../core/earth/colony/expression';
import type { Disc } from '../../core/earth/invidDiscs';
import type { RegisLine } from '../../core/earth/regis';
import type { SwarmMissile } from '../../core/earth/royalSwarm';
import type { Scout } from '../../core/earth/scout';
import { createHealth } from '../../core/combat/damage';
import { createAlert } from '../../core/guide/alert';
import { STEP_MS } from '../../core/loop';
import type { Vec3 } from '../../core/math';
import type { SoldierBeam } from '../../core/run';

/** What is on one Scout's mind (#4061), as the game's views are told it (../city/scoutMien `Minds`). */
export interface PoseMind {
	readonly expression: Expression | null;
	readonly tick: number;
	/** Open ground (m) between it and what it minds; absent, all there is. */
	readonly room?: number;
}
/** All there is to draw at one tick. */
export interface PoseMoment {
	readonly invid: readonly Scout[];
	readonly discs?: readonly Disc[];
	readonly swarm?: readonly SwarmMissile[];
	/** Lasers let go on this very tick, and on no other. */
	readonly beams?: readonly SoldierBeam[];
	readonly line?: RegisLine | null;
	/** Whoever they are after, drawn as a plain post: the soles. */
	readonly quarry?: Vec3 | null;
	/** By id, of the Scouts whose minds are shown (#4061), each by its own tick; absent, all by `mind`. */
	readonly scoutMinds?: ReadonlyMap<number, PoseMind>;
	/** The colony's tick, where they show what they notice and are told (#4060). */
	readonly mind?: number;
	/** The one of them the eye keeps to, by id; absent, it takes in all there are. */
	readonly follow?: number;
}
export interface PoseTape {
	readonly label: string;
	/** Its last tick: 0 to this can be asked for. */
	readonly ticks: number;
	/** Metres its bodies stand high, for how far off the eye is. */
	readonly high: number;
	at(tick: number): PoseMoment;
}

/** One pose: what a body does and holds, `ms` into it. Every function here is of `ms` alone. */
export interface PoseClip {
	/** Its word in the link, after its caste's. */
	readonly word: string;
	readonly label: string;
	readonly ms: number;
	/** m/s along its heading, radians a second to its left, and m its feet are over the ground. */
	readonly speed?: (ms: number) => number;
	readonly turn?: (ms: number) => number;
	readonly high?: (ms: number) => number;
	/** `body`, stood where it is by then and knowing nothing, given what makes the pose. */
	readonly put: (body: Scout, ms: number) => Scout;
	/** Where whoever it is after (or has hold of) is, if that is to be seen. */
	readonly quarry?: (body: Scout, ms: number) => Vec3 | null;
	/** It keeps evidence (#4059): what `put` leaves on its mind is shown, by core's own `expressionOf`. */
	readonly minded?: true;
	/** Open ground before it (m), for a claw put out. */
	readonly room?: number;
	readonly discs?: (body: Scout, ms: number) => readonly Disc[];
	/** It shows what it notices and is told (#4060), as the game does with `?colony=reference`. */
	readonly minds?: true;
	/** On the one tick it fires alone. */
	readonly beams?: (body: Scout, ms: number) => readonly SoldierBeam[];
}
export interface PoseCaste {
	readonly word: string;
	readonly label: string;
	/** Metres high, and how far apart two of them stand. */
	readonly high: number;
	readonly apart: number;
	/** `body` made one of them, at its ease. */
	readonly make: (body: Scout) => Scout;
	readonly clips: readonly PoseClip[];
}

/** Where a tape's bodies stand, and as which ids. */
export interface PosePlace {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly heading: number;
	/** Added to each id, so two tapes never share one. Even, so each keeps the claw it strikes with. */
	readonly ids: number;
	readonly count: number;
	/** False: it walks where it stands. */
	readonly walks: boolean;
}

/** In a crowd each begins this long after the one before, ms, so they are not in step. */
export const LAG_MS = 130;
const ROW = 4;

/** `ms` as the step it falls in of `parts`, one after another: its name, ms into it and how far through. */
export function part<K extends string>(
	ms: number,
	parts: readonly (readonly [K, number])[]
): { readonly name: K; readonly ms: number; readonly k: number } {
	let left = ms;
	for (const [name, long] of parts) {
		if (left < long) return { name, ms: left, k: left / long };
		left -= long;
	}
	const [name, long] = parts.at(-1)!;
	return { name, ms: long, k: 1 };
}

/** `ahead` m before `s` and `up` over its feet. */
export const before = (s: Scout, ahead: number, up = 0): Vec3 => ({
	x: s.position.x + Math.sin(s.heading) * ahead,
	y: s.position.y + up,
	z: s.position.z + Math.cos(s.heading) * ahead
});

/** `far` m from `s`, `round` radians to its right of straight ahead. */
export const beside = (s: Scout, far: number, round: number): Vec3 =>
	before({ ...s, heading: s.heading + round }, far);

/** Its state of mind about a quarry `at` there. */
export const aware = (s: Scout, state: 'heard' | 'spotted', at: Vec3, sees = false): Scout => ({
	...s,
	alert: { ...s.alert, state, at, sees }
});

/** `s` with its mind on what it noticed `ticks` later: one further back in a crowd. */
function later(s: Scout, ticks: number): Scout {
	const { focus } = s.attention ?? {};
	if (!focus || !ticks) return s;
	const [onset, since, last] = [focus.onset + ticks, focus.since + ticks, focus.last + ticks];
	return { ...s, attention: { ...s.attention!, focus: { ...focus, onset, since, last } } };
}

/** `s` with `share` of its health left. */
export const left = (s: Scout, share: number): Scout => ({
	...s,
	health: { ...s.health, left: s.health.max * share }
});

/** An Invid as core has one that has just begun its rounds, in no town (core/earth/scout `scoutAt` wants one). */
function plain(id: number): Omit<Scout, 'position' | 'heading' | 'before' | 'speed' | 'walked'> {
	return {
		id,
		health: createHealth('grunt'),
		alert: createAlert(),
		claw: null,
		mind: {
			fled: null,
			looked: [],
			place: null,
			been: [],
			next: 0,
			dwellMs: 0,
			ms: 0,
			way: [],
			thinkMs: 0
		}
	};
}

/** `clip` as `count` of `caste` do it, from `place`. */
export function clipTape(caste: PoseCaste, clip: PoseClip, place: PosePlace): PoseTape {
	const own = Math.ceil(clip.ms / STEP_MS);
	const lag = Math.round(LAG_MS / STEP_MS);
	const { count, heading: faces } = place;
	const [sin, cos] = [Math.sin(faces), Math.cos(faces)];
	const inRow = Math.min(count, ROW);

	/** One body's records, by its own tick. */
	const played = (n: number): readonly Scout[] => {
		const across = ((n % ROW) - (inRow - 1) / 2) * caste.apart;
		const behind = Math.floor(n / ROW) * caste.apart;
		const id = place.ids + n + 1;
		const all: Scout[] = [];
		let heading = faces;
		let walked = 0;
		let x = place.x + cos * across - sin * behind;
		let z = place.z - sin * across - cos * behind;
		let was = { position: { x, y: place.y + (clip.high?.(0) ?? 0), z }, heading };
		for (let t = 0; t <= own; t++) {
			const ms = t * STEP_MS;
			const speed = clip.speed?.(ms) ?? 0;
			if (t > 0) {
				const by = (speed * STEP_MS) / 1000;
				heading += ((clip.turn?.(ms) ?? 0) * STEP_MS) / 1000;
				walked += by;
				if (place.walks) {
					x += Math.sin(heading) * by;
					z += Math.cos(heading) * by;
				}
			}
			const now = { position: { x, y: place.y + (clip.high?.(ms) ?? 0), z }, heading };
			const base = plain(id);
			const body = caste.make({
				...base,
				...now,
				before: was,
				speed,
				walked,
				mind: { ...base.mind, ms, dwellMs: ms }
			});
			all.push(later(clip.put(body, ms), lag * n));
			was = now;
		}
		return all;
	};
	const bodies = Array.from({ length: count }, (_, n) => played(n));
	return {
		label: `${caste.label}: ${clip.label}`,
		ticks: own + lag * (count - 1),
		high: caste.high,
		at(tick) {
			const now = bodies.map((all, n) => {
				const t = Math.min(own, Math.max(0, tick - lag * n));
				return { body: all[t]!, ms: t * STEP_MS, moving: tick - lag * n >= 0 };
			});
			const all = <T>(of: ((body: Scout, ms: number) => readonly T[]) | undefined) =>
				of ? now.flatMap(({ body, ms, moving }) => (moving ? of(body, ms) : [])) : [];
			const first = now[0]!;
			return {
				// One that waits its turn, or has done, stands still between ticks too.
				invid: now.map(({ body, moving }, n) =>
					moving && tick - lag * n <= own
						? body
						: { ...body, before: { position: body.position, heading: body.heading } }
				),
				discs: all(clip.discs),
				beams: all(clip.beams),
				quarry: clip.quarry?.(first.body, first.ms) ?? null,
				...(clip.minded
					? {
							scoutMinds: new Map(
								now.map(({ body, ms }) => {
									const at = Math.round(ms / STEP_MS);
									const room = clip.room === undefined ? {} : { room: clip.room };
									return [body.id, { expression: expressionOf(body, at), tick: at, ...room }];
								})
							)
						}
					: {}),
				...(clip.minds ? { mind: tick } : {})
			};
		}
	};
}
