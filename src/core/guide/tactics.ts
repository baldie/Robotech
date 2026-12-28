/**
 * Officer and boss tactics (#910, #898 part 3). David and Scout, 2026-12-11
 * (#898): every enemy runs the one Instinct mind (guide/roam) at its unit
 * type's skill (#909, guide/skill); these are what make the officer worth
 * hunting first and the boss relentless.
 *
 * Officer (the Glaug, role `officer`):
 * - **Ambush at the door you used.** It saw you go into a building: it hides
 *   nearby, against a wall or behind a car, with sight of the door you went in
 *   by, and waits (`ambushPost`). David: "hiding behind the exit you went in,
 *   that seems reasonable." Slip out another way and it is still waiting.
 * - **Callout.** When it spots you it calls the grunts near it over, after a
 *   breath (`callout.delayMs`, the Dec 9 "delay and a tell" on #193): kill it
 *   first and nobody hears. They come to look where it had you (a ?, a lead),
 *   and spot you with their own eyes.
 *
 * Boss (wave 3's fighter with its Glaug escorts, role `boss`):
 * - **Brings the building down** when it is fairly sure you are inside: it saw
 *   you go in, or heard something loud from inside, recently (`certainty`
 *   at or over `sure`). Never on a hunch: a quiet sound from a building is
 *   `quiet`, under `sure`. "He'll never get anywhere if he attempts to destroy
 *   all of them." It pours its guns and its impact cannon into the building;
 *   #454's ruins (core/city/ruin, wired in main.ts) take every hit as they take
 *   the player's, so the rumble and the fall follow on their own.
 * - **Smashes the cars** where it thinks you are, among cars, when it cannot
 *   see you: each car near where it had you or heard you, one burst and a
 *   cannon pair apiece (a car takes 12 of its rounds, core/city/carBlast).
 * - **Leads the sweep.** Searching (it heard you, or lost you), it goes down
 *   the street through where it thinks you are and its escorts take the
 *   parallel streets either side (`command`).
 *
 * These override two Dec 9 boss notes on #193: the boss now calls its escorts
 * (into the sweep), and when it is sure you are inside, bringing the building
 * down replaces sweeping its exits.
 *
 * How it sits in the mind: each officer and boss keeps a `Tactic` in its roam
 * state, stepped inside guide/roam stepRoam on the fixed step; while it has a
 * `Plan`, the plan says where it goes and what it shoots, and the brain's
 * pick waits. The callout and the sweep are orders between foes, given by
 * `command`, which core/run calls once a step after every foe has moved. All
 * of it is engine-free and deterministic: nothing here rolls, so a foe with
 * no plan rolls exactly as before.
 *
 * New to David: Options > Experimental, on by default (`?tactics=off` is its
 * off and the debug kill switch). Every number in TACTICS is a guess
 * (taste:pacing), not yet seen by David.
 */
import type { Rect } from '../city/layout';
import { edgeKey, openNode } from '../city/ways';
import { isDown } from '../combat/damage';
import type { Vec3 } from '../math';
import type { Role } from '../waves/waves';
import { clearLine, createAlert, heard, onPlayer, type Alert, type Noise } from './alert';
import type { Lead } from './lead';
import { buildingsNear, isFallen, shelterOf, type Quarry, type RoamWorld } from './roam';

export const TACTICS = {
	/**
	 * It saw you go in: its last sighting of you was this near the building's
	 * lot (m), this recently (ms), and you are under that roof now.
	 */
	door: 12,
	seenMs: 6000,
	/** A noise whose earshot is this or more (m) is loud: gunfire, a missile, a slam. */
	loud: 500,
	/**
	 * How sure, 0-1, each sign makes it that you are in a building: it saw you
	 * go in; it heard something loud from inside; something quiet (a hard
	 * landing on foot). It fades to nothing over `holdMs`.
	 */
	certainty: { saw: 1, loud: 0.85, quiet: 0.3 },
	holdMs: 60000,
	/** Sure enough to lie in wait (the officer) or bring the building down (the boss). */
	sure: 0.6,
	/**
	 * The officer's ambush: a post `near` to `far` metres from the door
	 * (`prefer` best), sampled every `step` m along the streets round it,
	 * with sight of the door from `eye` m up. In cover: against a building
	 * within `hug` m, or a car or a low wall within `low` m. It waits there
	 * `waitMs`, whatever it thinks of the door by then.
	 */
	ambush: { near: 25, far: 110, prefer: 50, step: 8, eye: 6, hug: 6, low: 5, waitMs: 40000 },
	/**
	 * The officer's callout: ms after it spots you before the call goes out (the
	 * tell; down in that time, no call), grunts within `reach` m hear it, and
	 * while it still sees you it calls again every `againMs`.
	 */
	callout: { delayMs: 1500, reach: 700, againMs: 6000 },
	/**
	 * The boss's siege: it holds within `stand` m of the building's lot, and
	 * flies `over` m above its roof (up to ROAM.clear) to shoot down into it.
	 */
	siege: { stand: 70, over: 20 },
	/** The boss's cars: those within `near` m of where it thinks you are; it holds within `stand` m of one. */
	smash: { near: 30, stand: 70 },
	/**
	 * The sweep: each street's goal is abreast of where it thinks you are, and
	 * `past` m on beyond, on a run of street a foe can walk (#2084). A foe gives
	 * its order up after `holdMs`, there or not.
	 */
	sweep: { past: 160, holdMs: 60000 }
} as const;

export type TacticsTuning = typeof TACTICS;

/** `?tactics=off` (debug kill switch; kept by David 2026-12-12, #1027): the officer and the boss as before. On otherwise. */
export function tacticsEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('tactics')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** Which building it thinks you are in, by what door, how sure, and how long ago. */
export interface Hunch {
	readonly building: number;
	readonly door: Vec3;
	readonly certainty: number;
	readonly ms: number;
}

/** What it shoots on a plan: a building it brings down, or a car it smashes (index into `RoamWorld.cars`). */
export type Mark =
	| { readonly kind: 'building'; readonly building: number }
	| { readonly kind: 'car'; readonly car: number };

/** One foe's tactics, kept in its roam state. */
export interface Tactic {
	/** Where it last saw you, and ms since (null: never, #1979: JSON-safe). */
	readonly seen: Vec3 | null;
	readonly seenMs: number | null;
	readonly hunch: Hunch | null;
	/** The officer: its ambush post and the door it watches, and ms it has had them. */
	readonly post: Vec3 | null;
	readonly door: Vec3 | null;
	readonly postMs: number;
	/** The officer: ms to its callout going out, null for none coming. */
	readonly callMs: number | null;
	/** ...ms since the last went out; null before any. */
	readonly sinceCall: number | null;
	/** Set on the step its callout goes out: where it had you. `command` passes it on and clears it. */
	readonly calling: Vec3 | null;
	/** The boss: the cars it has smashed, and the spot its sweep was laid out for. */
	readonly smashed: readonly number[];
	readonly swept: Vec3 | null;
	/** A sweep order (from the boss, `command`): where it goes. Null for none. */
	readonly order: Vec3 | null;
	/** ...ms it has had it (#2084): it gives it up at `sweep.holdMs`. */
	readonly orderMs: number;
	/** Its last step's line of fire on its mark was blocked: it moves on rather than hold. */
	readonly blocked: boolean;
	/** The action it acted on last step, its plan's or its brain's. */
	readonly last: string;
}

export function createTactic(): Tactic {
	return {
		seen: null,
		seenMs: null,
		hunch: null,
		post: null,
		door: null,
		postMs: 0,
		callMs: null,
		sinceCall: null,
		calling: null,
		smashed: [],
		swept: null,
		order: null,
		orderMs: 0,
		blocked: false,
		last: 'wander'
	};
}

/** What a tactic has it do this step: where it goes, where it holds, what it faces and shoots. */
export interface Plan {
	readonly goal: Vec3;
	/** It holds once within this of `goal` (or of `lot`, given), metres. */
	readonly stand: number;
	readonly lot?: Rect;
	/** What it faces while it holds. */
	readonly face: Vec3;
	readonly mark: Mark | null;
	/** How high it flies (a flyer, not a walker), metres; absent for its usual. */
	readonly height?: number;
}

/** Whether this unit type has tactics of its own (orders reach any). */
export const tactical = (role: Role | undefined): boolean => role === 'officer' || role === 'boss';

/** How sure the hunch is now, faded with time. */
export function certaintyOf(h: Hunch | null, t: TacticsTuning = TACTICS): number {
	return h ? Math.max(0, h.certainty * (1 - h.ms / t.holdMs)) : 0;
}

/** Metres from `p` to the rect, flat; 0 inside. */
export function toRect(r: Rect, p: { x: number; z: number }): number {
	const dx = Math.max(r.x0 - p.x, 0, p.x - r.x1);
	const dz = Math.max(r.z0 - p.z, 0, p.z - r.z1);
	return Math.hypot(dx, dz);
}

/** The point on the lot's edge nearest `p`, pushed `out` m out from it: the door you used. */
export function doorOf(lot: Rect, p: Vec3, out = 1): Vec3 {
	let x = Math.min(Math.max(p.x, lot.x0), lot.x1);
	let z = Math.min(Math.max(p.z, lot.z0), lot.z1);
	const edges = [x - lot.x0, lot.x1 - x, z - lot.z0, lot.z1 - z];
	const k = edges.indexOf(Math.min(...edges));
	if (k === 0) x = lot.x0 - out;
	else if (k === 1) x = lot.x1 + out;
	else if (k === 2) z = lot.z0 - out;
	else z = lot.z1 + out;
	return { x, y: p.y, z };
}

const inLot = (w: RoamWorld, x: number, z: number): boolean =>
	buildingsNear(w, x, z).some((k) => {
		const { lot } = w.buildings[k]!;
		return x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1;
	});

/**
 * The officer's post (#910): a spot on the streets round `door`, `near` to
 * `far` metres off, with a clear line from its eyes to the door, and in cover
 * if it can be: hard against a building, or by a car or a low wall. Best is
 * in cover and about `prefer` off. Null if no street spot sees the door.
 */
export function ambushPost(w: RoamWorld, door: Vec3, t: TacticsTuning = TACTICS): Vec3 | null {
	const a = t.ambush;
	const lo = { x: w.xs[0]!, z: w.zs[0]! };
	const hi = { x: w.xs[w.xs.length - 1]!, z: w.zs[w.zs.length - 1]! };
	let best: Vec3 | null = null;
	let top = -Infinity;
	const consider = (x: number, z: number) => {
		if (x < lo.x || x > hi.x || z < lo.z || z > hi.z) return;
		const d = Math.hypot(x - door.x, z - door.z);
		if (d < a.near || d > a.far) return;
		if (inLot(w, x, z)) return;
		let cover = 0;
		for (const k of buildingsNear(w, x, z))
			if (!isFallen(w, k) && toRect(w.buildings[k]!.lot, { x, z }) <= a.hug) {
				cover = 1;
				break;
			}
		if (w.lows)
			for (const r of w.lows.rects)
				if (toRect(r, { x, z }) <= a.low) {
					cover += 0.5;
					break;
				}
		const score = cover - Math.abs(d - a.prefer) / a.prefer;
		if (score <= top) return;
		const eye = { x, y: door.y + a.eye, z };
		if (!clearLine(w, eye, { x: door.x, y: door.y + 1.4, z: door.z })) return;
		top = score;
		best = { x, y: door.y, z };
	};
	const along = (at: readonly number[], widths: readonly number[], axis: 'x' | 'z') => {
		at.forEach((s, i) => {
			const across = axis === 'x' ? door.z : door.x;
			if (Math.abs(s - across) > a.far) return;
			const half = Math.max(0, widths[i]! / 2 - 2);
			const centre = axis === 'x' ? door.x : door.z;
			for (const lat of [-half, 0, half])
				for (let u = centre - a.far; u <= centre + a.far; u += a.step)
					if (axis === 'x') consider(u, s + lat);
					else consider(s + lat, u);
		});
	};
	// Streets along x stand at each z in `zs`; along z, at each x in `xs`.
	along(w.zs, w.zw, 'x');
	along(w.xs, w.xw, 'z');
	return best;
}

/** What one step of a foe's tactics reads. */
export interface TacticInput {
	readonly role: Role | undefined;
	readonly world: RoamWorld;
	readonly eye: Vec3;
	readonly quarry: Quarry;
	/** Its awareness after this step's look (guide/alert), and whether it went up a state. */
	readonly alert: Alert | undefined;
	readonly raised: 'heard' | 'spotted' | null;
	/** How far it hears, as a share of each earshot (#909 `ear`). */
	readonly ear: number;
	readonly dtMs: number;
	/**
	 * It sees you in through a window, and fires (#1391, guide/roam
	 * firesThroughGlass): the officer has you, and waits at no door. Absent: no.
	 */
	readonly inView?: boolean;
}

/** The hunch from this step's signs: a sighting at a door, a noise from inside. */
function hunchOf(
	was: Tactic,
	seen: Vec3 | null,
	seenMs: number | null,
	i: TacticInput,
	t: TacticsTuning
) {
	const w = i.world;
	let hunch =
		was.hunch && !isFallen(w, was.hunch.building)
			? { ...was.hunch, ms: was.hunch.ms + i.dtMs }
			: null;
	const q = i.quarry;
	const inside = q.afoot ? shelterOf(w, q.position) : -1;
	const sees = !!i.alert?.sees && i.alert.state === 'spotted';
	// It has you in the open: no guessing.
	if (sees && inside < 0) return null;
	// It saw you go in: last had you at its door, and you are under that roof.
	if (inside >= 0 && seen && seenMs !== null && seenMs <= t.seenMs) {
		const { lot } = w.buildings[inside]!;
		if (toRect(lot, seen) <= t.door)
			hunch = {
				building: inside,
				door:
					hunch?.building === inside && hunch.certainty >= t.certainty.saw
						? hunch.door
						: doorOf(lot, seen),
				certainty: t.certainty.saw,
				ms: 0
			};
	}
	// It heard you from inside a building: loud is a strong sign, quiet a hunch.
	// Your racket, not where your fire lands (#2069): a burst on a roof is no one inside.
	const noise: Noise | null = heard(
		i.eye,
		q.noise?.filter((n) => !n.fire),
		i.ear
	);
	if (noise) {
		const k = shelterOf(w, noise.at);
		if (k >= 0) {
			const c = noise.reach >= t.loud ? t.certainty.loud : t.certainty.quiet;
			if (c >= certaintyOf(hunch, t))
				hunch = {
					building: k,
					door: hunch?.building === k ? hunch.door : doorOf(w.buildings[k]!.lot, i.eye),
					certainty: c,
					ms: 0
				};
		}
	}
	return hunch && certaintyOf(hunch, t) > 0 ? hunch : null;
}

/** One fixed step of a foe's tactics: its state, and its plan if it has one. */
export function stepTactic(
	was: Tactic,
	i: TacticInput,
	t: TacticsTuning = TACTICS
): { tactic: Tactic; plan: Plan | null } {
	const w = i.world;
	const alert = i.alert;
	const sees = !!alert?.sees && alert.state === 'spotted';
	const seen = sees ? i.quarry.position : was.seen;
	const seenMs = sees ? 0 : was.seenMs === null ? null : was.seenMs + i.dtMs;
	const hunch = tactical(i.role) ? hunchOf(was, seen, seenMs, i, t) : null;
	let tactic: Tactic = { ...was, seen, seenMs, hunch, calling: null };
	const exposed = sees && (!i.quarry.afoot || shelterOf(w, i.quarry.position) < 0);
	// It has you with its own eyes: an order is done with.
	if (exposed && tactic.order) tactic = { ...tactic, order: null, orderMs: 0 };

	if (i.role === 'officer') {
		// The callout: on spotting you, and again while it still sees you.
		// `sinceCall` resets in `command` only when a grunt actually hears it (#2105).
		let { callMs, sinceCall } = tactic;
		if (sinceCall !== null) sinceCall += i.dtMs;
		if (
			callMs === null &&
			(i.raised === 'spotted' || (sees && (sinceCall === null || sinceCall >= t.callout.againMs)))
		)
			callMs = t.callout.delayMs;
		let calling: Vec3 | null = null;
		if (callMs !== null) {
			callMs -= i.dtMs;
			if (callMs <= 0) {
				calling = alert?.at ?? seen;
				callMs = null;
			}
		}
		tactic = { ...tactic, callMs, sinceCall, calling };
		// The ambush: it saw you go in; it takes a post with sight of that door.
		let { post, door, postMs } = tactic;
		let kept = hunch;
		const collapsed = !!was.hunch && isFallen(w, was.hunch.building);
		if (exposed || i.inView || collapsed) post = door = null;
		else if (!post && hunch && certaintyOf(hunch, t) >= t.sure) {
			post = ambushPost(w, hunch.door, t);
			door = post && hunch.door;
			postMs = 0;
		} else if (post) {
			postMs += i.dtMs;
			// It has waited its fill: it gives that door up, and the hunch with it.
			if (postMs >= t.ambush.waitMs) {
				post = door = null;
				kept = null;
			}
		}
		tactic = { ...tactic, post, door, postMs, hunch: kept };
		if (post && door) return { tactic, plan: { goal: post, stand: 2, face: door, mark: null } };
	}

	if (i.role === 'boss') {
		// Sure you are inside: it brings the building down. Never a depot (#1955): a bunker, nor one already down (#3634).
		const siege =
			hunch && !w.buildings[hunch.building]?.bunker && !isFallen(w, hunch.building) ? hunch : null;
		if (siege && certaintyOf(siege, t) >= t.sure) {
			const b = w.buildings[siege.building]!;
			const goal = {
				x: (b.lot.x0 + b.lot.x1) / 2,
				y: b.top / 2,
				z: (b.lot.z0 + b.lot.z1) / 2
			};
			return {
				tactic: { ...tactic, order: null, orderMs: 0 },
				plan: {
					goal,
					stand: t.siege.stand,
					lot: b.lot,
					face: goal,
					mark: { kind: 'building', building: siege.building },
					height: b.top + t.siege.over
				}
			};
		}
		// It thinks you are among cars and cannot see you: it smashes them.
		const at = alert && alert.state !== 'unaware' && !alert.sees ? alert.at : null;
		if (at && w.cars) {
			let car = -1;
			let near: number = t.smash.near;
			w.cars.forEach((c, k) => {
				const d = Math.hypot(c.x - at.x, c.z - at.z);
				if (d < near && Math.abs(c.y - at.y) < 8 && !tactic.smashed.includes(k)) {
					near = d;
					car = k;
				}
			});
			if (car >= 0) {
				const c = w.cars[car]!;
				return {
					tactic,
					plan: { goal: c, stand: t.smash.stand, face: c, mark: { kind: 'car', car } }
				};
			}
		}
		// No longer searching: its sweep is over.
		if (!at && tactic.swept) tactic = { ...tactic, swept: null };
	}

	// A sweep order (the boss's, `command`): it goes there, eyes open.
	const order = tactic.order;
	if (order) {
		// There, or long enough on its way (#2084: a spot it cannot reach): done with.
		const orderMs = (tactic.orderMs ?? 0) + i.dtMs;
		if (Math.hypot(i.eye.x - order.x, i.eye.z - order.z) < 8 || orderMs >= t.sweep.holdMs)
			tactic = { ...tactic, order: null, orderMs: 0 };
		else {
			tactic = { ...tactic, orderMs };
			return { tactic, plan: { goal: order, stand: 4, face: order, mark: null } };
		}
	}
	return { tactic, plan: null };
}

/**
 * The lanes of a sweep from `boss` toward `at`: the street through `at` that
 * runs the way the boss must go, for the boss, then the parallel streets
 * either side, nearest first, for its escorts: each a goal abreast of `at`
 * and `past` m beyond it. Each goal is on a run of street a foe can walk
 * (#2084): never in the hull, a superblock or past the city's edge; a street
 * with no open run goes to the next one out.
 */
export function sweepLanes(
	w: RoamWorld,
	boss: Vec3,
	at: Vec3,
	count: number,
	t: TacticsTuning = TACTICS
): Vec3[] {
	const alongX = Math.abs(at.x - boss.x) >= Math.abs(at.z - boss.z);
	// Going along x, the lanes are the streets that run along x: one per z in `zs`.
	const lines = alongX ? w.zs : w.xs;
	const across = alongX ? at.z : at.x;
	let j0 = 0;
	for (let k = 1; k < lines.length; k++)
		if (Math.abs(lines[k]! - across) < Math.abs(lines[j0]! - across)) j0 = k;
	const order = [j0];
	for (let s = 1; s < lines.length; s++) {
		if (j0 - s >= 0) order.push(j0 - s);
		if (j0 + s < lines.length) order.push(j0 + s);
	}
	const range = alongX ? w.xs : w.zs;
	const from = alongX ? boss.x : boss.z;
	const to = alongX ? at.x : at.z;
	const end = Math.min(
		Math.max(to + Math.sign(to - from || 1) * t.sweep.past, range[0]!),
		range[range.length - 1]!
	);
	const out: Vec3[] = [];
	for (const j of order) {
		if (out.length >= count) break;
		const v = onRun(w, alongX, j, end);
		if (v !== null)
			out.push(alongX ? { x: v, y: at.y, z: lines[j]! } : { x: lines[j]!, y: at.y, z: v });
	}
	return out;
}

/**
 * The point on street `j` (along x if `alongX`: `w.zs[j]`, else `w.xs[j]`)
 * nearest `v` on an open run, one whose intersections both have a street
 * out (#2084): its coordinate along the street, null if it has none.
 */
function onRun(w: RoamWorld, alongX: boolean, j: number, v: number): number | null {
	const range = alongX ? w.xs : w.zs;
	let best: number | null = null;
	for (let k = 0; k + 1 < range.length; k++) {
		const [a, b, a2, b2] = alongX ? [k, j, k + 1, j] : [j, k, j, k + 1];
		if (w.closed?.has(edgeKey(a, b, a2, b2))) continue;
		if (!openNode(w.closed, w.xs, w.zs, a, b) || !openNode(w.closed, w.xs, w.zs, a2, b2)) continue;
		const c = Math.min(Math.max(v, range[k]!), range[k + 1]!);
		if (best === null || Math.abs(c - v) < Math.abs(best - v)) best = c;
	}
	return best;
}

const alive = (f: Lead | null): f is Lead => !!f && !isDown(f.health) && !!f.roam && !f.drop;

/**
 * The orders between foes (#910), once a step after they have all moved:
 * an officer's callout brings the grunts near it to look where it had you,
 * and a searching boss lays out its sweep, itself down one street and its
 * escorts the parallel ones. `foes` is the lead then the wave's escorts, as
 * core/run keeps them; the same list comes back, changed where ordered.
 */
export function command(
	foes: readonly (Lead | null)[],
	w: RoamWorld,
	t: TacticsTuning = TACTICS
): (Lead | null)[] {
	const out = [...foes];
	const set = (k: number, roam: NonNullable<Lead['roam']>) => {
		out[k] = { ...out[k]!, roam };
	};
	out.forEach((foe, k) => {
		const call = foe?.roam?.tactic?.calling;
		if (!foe || !call) return;
		// The call is out: it goes to the grunts in earshot of it.
		let alerted = 0;
		if (alive(foe))
			out.forEach((g, m) => {
				if (!alive(g) || g.role !== 'tactical') return;
				if (
					Math.hypot(g.position.x - foe.position.x, g.position.z - foe.position.z) > t.callout.reach
				)
					return;
				// After somebody else (#3031), it is told where this one is, and makes up its own mind.
				const caller = foe.hunt?.after;
				if (g.hunt && caller && g.hunt.after !== caller) {
					const knew = g.hunt.minds[caller] ?? createAlert();
					if (knew.state === 'spotted') return;
					const told: Alert = { ...onPlayer(knew), state: 'heard', at: call, ms: 0, unseenMs: 0 };
					out[m] = { ...g, hunt: { ...g.hunt, minds: { ...g.hunt.minds, [caller]: told } } };
					alerted++;
					return;
				}
				const a = g.roam!.alert;
				if (!a || a.state === 'spotted') return;
				// The officer saw you: a lead on the player, whatever the grunt was looking into (#1150).
				set(m, {
					...g.roam!,
					alert: { ...onPlayer(a), state: 'heard', at: call, ms: 0, unseenMs: 0 }
				});
				alerted++;
			});
		set(k, {
			...out[k]!.roam!,
			tactic: {
				...out[k]!.roam!.tactic!,
				calling: null,
				...(alerted > 0 ? { sinceCall: 0 } : {})
			}
		});
	});
	out.forEach((boss, k) => {
		if (!alive(boss) || boss.role !== 'boss') return;
		const tactic = boss.roam!.tactic;
		const a = boss.roam!.alert;
		const searching = !!a && !!a.at && !a.sees && a.state !== 'unaware';
		if (!tactic || !searching || certaintyOf(tactic.hunch, t) >= t.sure) return;
		const at = a.at!;
		if (tactic.swept && Math.hypot(tactic.swept.x - at.x, tactic.swept.z - at.z) < 20) return;
		const escorts = out
			.map((f, m) => ({ f, m }))
			.filter(({ f, m }) => m !== k && alive(f) && f.roam!.alert?.state !== 'spotted')
			// One with a lead on somebody else (#3031) follows that.
			.filter(
				({ f }) =>
					f!.hunt?.after === boss.hunt?.after || (f!.roam!.alert?.state ?? 'unaware') === 'unaware'
			);
		const lanes = sweepLanes(w, boss.position, at, escorts.length + 1, t);
		set(k, { ...boss.roam!, tactic: { ...tactic, swept: at, order: lanes[0]!, orderMs: 0 } });
		escorts.forEach(({ f, m }, n) => {
			const lane = lanes[n + 1];
			if (!lane) return;
			set(m, {
				...f!.roam!,
				tactic: { ...(f!.roam!.tactic ?? createTactic()), order: lane, orderMs: 0 }
			});
		});
	});
	return out;
}
