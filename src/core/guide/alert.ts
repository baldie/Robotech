/**
 * The Zentraedi hear you (#449). David, on the roguelike loop (PR #429): on
 * foot you are vulnerable but quiet; in the machine you are strong but loud.
 * Noise draws them, and they go through Metal Gear's alert states:
 *
 *   unaware -> heard (a ?, it turns to the sound and comes to look)
 *           -> spotted (a !, a sting, and it charges)
 *
 * Spotted, it keeps you while it can see you or hear you; out of sight long
 * enough, it is back to `heard` at the last place it had you, and searches
 * there; with nothing more for long enough, it goes back about its sweep.
 * Hit by the player's fire before it has spotted them, at any range, it is
 * `heard` at where the shot came from (#1486, `shotFrom`): no free kills
 * from beyond earshot.
 *
 * The enemy shows that it heard you; the HUD does not (David rejected a
 * ripple round the player). So nothing here draws: the state is read by
 * ui/hud/alertMark for the ? and ! over the intruder, and the step's `raised`
 * by the sting (ui/shieldAudio).
 *
 * What the player makes, by mode (`noises`), is an earshot in metres round
 * where it was made: the intruder hears it inside that. Every number in
 * ALERT is a guess (taste:pacing), not yet seen by David.
 *
 * Engine-free and deterministic. Standard since David kept it (#545); with
 * `?hear=off`, guide/roam steps none of this and the intruder is #411's.
 */
import { raycast } from '../collision/proxy';
import { dot, length, rotateVector, sub, type Quat, type Vec3 } from '../math';
import { acrossWindows, holds, intoWindow, roomBetween } from '../city/windowSight';
import { overFloor, ray } from '../world/occlusion';
import type { WorldBox } from '../world/world';
import { buildingsNear, isFallen, sheltered, type RoamWorld } from './roam';
import { heardWorld } from './worldNoise';

export const ALERT = {
	/**
	 * Earshot of what the player does, metres. On foot is quiet: footsteps make
	 * nothing, a hard landing a little. The machine is loud: idling on its legs,
	 * its footfalls, flying, and the afterburner loudest of all. Guns, missiles
	 * and what they break (glass, #363) carry far.
	 */
	hear: {
		footLanding: 60,
		stand: 150,
		stride: 260,
		fly: 320,
		boost: 850,
		slam: 500,
		gun: 700,
		impact: 260,
		missile: 650,
		burst: 600,
		/**
		 * A driven car (#810): a pilot signal, louder than feet, far quieter than
		 * the machine. Its engine idling, and as much again (`carTop`) at the top
		 * of the quickest car's speed (20 m/s); a bump into a wall or a wreck.
		 */
		carIdle: 70,
		carTop: 180,
		carCrash: 240
	},
	/** The car's speed (m/s) its engine is loudest at, and a bump this hard (m/s) is heard (#810). */
	carLoud: 20,
	carBump: 4,
	/** A landing this hard (m/s down) is a noise: on foot, and the machine on its legs. */
	footLandingSpeed: 7,
	slamSpeed: 6,
	/** It sees this far: a pilot on foot is small; the machine is not. Metres. */
	sight: { foot: 240, machine: 650 },
	/** Its eyes: either side of where it faces, degrees, and all round inside `near` metres. */
	cone: 65,
	near: 35,
	/** It looks this often, ms: a sight line through the city is not free. */
	lookMs: 100,
	/** Seeing you this long, ms, spots you: a glimpse at the edge does not. */
	spotMs: 300,
	/** Spotted and out of sight this long, ms, it has lost you: back to searching where it had you. */
	lostMs: 5000,
	/** Heard and nothing more this long, ms, it goes back about its sweep. */
	heardMs: 9000,
	/**
	 * How far it hears, as a share of each noise's earshot: 1, all of it. A
	 * grunt's is less (#909, guide/skill).
	 */
	ear: 1
} as const;

/** ALERT, its skill levers (#909, guide/skill) widened to numbers. */
export type AlertTuning = Omit<
	typeof ALERT,
	'spotMs' | 'sight' | 'cone' | 'near' | 'lookMs' | 'lostMs' | 'heardMs' | 'ear'
> & {
	/** 0: every step, so it never goes on knowing where you are for a moment after it stopped seeing you (#2895). */
	readonly lookMs: number;
	readonly spotMs: number;
	readonly sight: { readonly foot: number; readonly machine: number };
	readonly cone: number;
	readonly near: number;
	readonly lostMs: number;
	readonly heardMs: number;
	readonly ear: number;
};

export type Awareness = 'unaware' | 'heard' | 'spotted';

/**
 * Who caused a sound (#1253): the player and what the player did, or the
 * intruders themselves. Only the player's raise an alert.
 */
export type Cause = 'player' | 'foe';

/** A sound the player did not make directly (#1150, guide/worldNoise). */
export type WorldSound = 'guns' | 'blast' | 'death' | 'strike';

/** A sound: where, and how far it carries. The player's, unless `world` says otherwise. */
export interface Noise {
	readonly at: Vec3;
	readonly reach: number;
	/**
	 * Where the player's fire landed (#1486): a round's impact or a missile's
	 * burst, not the player's own racket. A lead from a shot (`Alert.shot`)
	 * is not moved by it. Absent: the player's racket, or the world's.
	 */
	readonly fire?: true;
	/**
	 * A sound of the world (#1150, guide/worldNoise): what it was, the foe
	 * that made it (its id, #1540: body/foes `idOf`), who does not hear it, and who
	 * caused it (#1253): `foe` for the intruders' own guns and shells, which
	 * raise no alert. Absent: the player's.
	 */
	readonly world?: {
		readonly kind: WorldSound;
		readonly foe?: number;
		readonly by: Cause;
	};
}

export interface Alert {
	readonly state: Awareness;
	/** Heard: where the sound was. Spotted: where it last had you. Null when unaware. */
	readonly at: Vec3 | null;
	/** Ms in this state. */
	readonly ms: number;
	/** Spotted: ms since it last saw you. */
	readonly unseenMs: number;
	/** Ms it has seen you without a break. */
	readonly seeMs: number;
	/** Ms to its next look. */
	readonly lookMs: number;
	/** What its last look found. */
	readonly sees: boolean;
	/** It sees you only through a building's glass (#2353, `glimpse`): in at a window, or across and out. */
	readonly glass?: true;
	/** Heard, and what it heard was a sound of the world, not the player (#1150, guide/worldNoise). */
	readonly world?: true;
	/**
	 * Heard, and what it heard was a shot that hit it (#1486, `shotFrom`): its
	 * point is where the shot came from, and the sound of the fire landing
	 * round it (`Noise.fire`) does not move it there.
	 */
	readonly shot?: true;
}

/** `alert` as a lead on the player (#1150): whatever it heard before, this is not a world sound. */
export function onPlayer(alert: Alert): Alert {
	if (!alert.world) return alert;
	const out: { -readonly [K in keyof Alert]?: Alert[K] } = { ...alert };
	delete out.world;
	return out as Alert;
}

/**
 * Shot from out of sight (#1486): the player's fire hit it, so it turns to
 * where the shot came from, at any range. Unaware or `heard`, it is `heard`
 * (the ?) with its point at `from`, the shooter's position when the shot was
 * fired, and searches there as for a sound; a lead it already had moves
 * there. A hit says where the shot came from, not that it sees you: spotted,
 * it carries on as it was.
 */
export function shotFrom(alert: Alert, from: Vec3): Alert {
	if (alert.state === 'spotted') return alert;
	return { ...onPlayer(alert), state: 'heard', at: from, ms: 0, unseenMs: 0, shot: true };
}

export function createAlert(): Alert {
	return { state: 'unaware', at: null, ms: 0, unseenMs: 0, seeMs: 0, lookMs: 0, sees: false };
}

/** The Zentraedi hear and spot you (#449): standard since #545. `?hear=off` is the kill switch. */
export function alertEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('hear')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** What the player did in one step, as the noise reads it. */
export interface Racket {
	/** The machine, or the pilot on foot. */
	readonly position: Vec3;
	/** Where the machine stands while the pilot is out; null in it. */
	readonly afoot: boolean;
	/** Fighter in the air (or transforming), or on its legs (Guardian or Battloid). */
	readonly legs: boolean;
	/** Boost (afterburner) held, in the machine. */
	readonly boost: boolean;
	/** A footfall of Guardian or Battloid. */
	readonly stride: boolean;
	/** How hard the machine landed on its legs, m/s; null for none. */
	readonly landed: number | null;
	/** How hard the pilot landed on foot, m/s; null for none. */
	readonly footLanded: number | null;
	/** Where the gun pod's rounds landed this step. */
	readonly rounds: readonly Vec3[];
	/** Missiles that left their rails. */
	readonly launched: number;
	/** Where missiles burst. */
	readonly bursts: readonly Vec3[];
	/**
	 * The car the pilot drives (#810): its speed (m/s), whether its engine
	 * runs, and how hard it hit something this step (m/s; absent for nothing).
	 * Absent or null: not driving.
	 */
	readonly car?: { readonly speed: number; readonly runs: boolean; readonly bump?: number } | null;
}

/**
 * The noises a step made. A parked Veritech makes none (David): the pilot
 * out, only the pilot's own sounds count.
 */
export function noises(r: Racket, t: AlertTuning = ALERT): Noise[] {
	const out: Noise[] = [];
	const at = r.position;
	if (r.afoot) {
		if (r.footLanded !== null && r.footLanded >= t.footLandingSpeed)
			out.push({ at, reach: t.hear.footLanding });
	} else {
		let reach: number = r.legs ? t.hear.stand : t.hear.fly;
		if (r.boost) reach = Math.max(reach, t.hear.boost);
		if (r.stride) reach = Math.max(reach, t.hear.stride);
		if (r.landed !== null && r.landed >= t.slamSpeed) reach = Math.max(reach, t.hear.slam);
		if (r.rounds.length) reach = Math.max(reach, t.hear.gun);
		if (r.launched > 0) reach = Math.max(reach, t.hear.missile);
		out.push({ at, reach });
	}
	// A driven car (#810): its engine, louder as it goes, and what it runs into.
	const car = r.car;
	if (car) {
		let reach = 0;
		if (car.runs)
			reach = t.hear.carIdle + t.hear.carTop * Math.min(1, Math.abs(car.speed) / t.carLoud);
		if (car.bump !== undefined && car.bump >= t.carBump) reach = Math.max(reach, t.hear.carCrash);
		if (reach > 0) out.push({ at, reach });
	}
	// What the rounds break where they land: one is enough to place it.
	if (r.rounds.length)
		out.push({ at: r.rounds[r.rounds.length - 1]!, reach: t.hear.impact, fire: true });
	for (const b of r.bursts) out.push({ at: b, reach: t.hear.burst, fire: true });
	return out;
}

/**
 * The player's noise it hears from `ear`, the nearest of those whose earshot
 * reaches it; null for none. `share` of each earshot reaches it (#909: a
 * grunt's ear). The world's sounds (#1150) are guide/worldNoise `heardWorld`'s.
 */
export function heard(ear: Vec3, all: readonly Noise[] | undefined, share = 1): Noise | null {
	if (!all) return null;
	let best: Noise | null = null;
	let gap = Infinity;
	for (const n of all) {
		if (n.world) continue;
		const d = length(sub(n.at, ear));
		if (d <= n.reach * share && d < gap) {
			gap = d;
			best = n;
		}
	}
	return best;
}

/**
 * Whether nothing stands between `from` and `to` (#971 S2, core/world/occlusion):
 * for `use` 'enemySight' (its eyes, the default) every built thing, decks
 * (#934), the hold's dressing; 'enemyRound' adds the cars. Short of the far
 * end, so a pilot at a wall's foot is not hidden by it.
 */
export function clearLine(
	w: RoamWorld,
	from: Vec3,
	to: Vec3,
	use: 'enemySight' | 'enemyRound' = 'enemySight'
): boolean {
	return !ray(w.occluders, from, to, use, { short: 0.5 });
}

/**
 * What its eyes make of the line from `from` to `to` (#731, #2353): `blocked`,
 * `clear`, `window` (in through a window of the building `to` stands in), or
 * `across` (out in the open, but seen through a building's glass, in one window
 * and out another). Rounds and cover (#689) keep `clearLine`, where every
 * building is a solid box.
 *
 * `clearLine`, but for a building `to` is inside: there each part it is inside
 * must be entered through glass on its storey (city/windowSight), and every
 * other part missed; and any other building in the way must be crossed through
 * glass, in and out on one storey, part by part (`acrossWindows`). Either way no
 * wall between two rooms may be in the way (`RoamWorld.rooms`, #4293). Without the
 * city's glazing (`?windowsight=off`) it is `clearLine`.
 */
export function sightLine(
	w: RoamWorld,
	from: Vec3,
	to: Vec3
): 'blocked' | 'clear' | 'window' | 'across' {
	const glazing = w.glazing;
	if (!glazing) return clearLine(w, from, to) ? 'clear' : 'blocked';
	const line = sub(to, from);
	const reach = length(line);
	if (reach < 1e-6) return 'clear';
	const dir = { x: line.x / reach, y: line.y / reach, z: line.z / reach };
	// The building `to` stands in, if any: looked up once, so every other line costs what it did.
	let home = -1;
	for (const b of buildingsNear(w, to.x, to.z)) {
		if (isFallen(w, b)) continue;
		for (const g of glazing[b] ?? []) if (holds(g, to.x, to.y, to.z)) home = b;
	}
	// Buildings it sees across (#2353), and the next thing in its way, the home building aside (#971 S2).
	const crossed: number[] = [];
	const skip = (e: WorldBox) =>
		e.building !== undefined && (e.building === home || crossed.includes(e.building));
	for (;;) {
		const hit = ray(w.occluders, from, to, 'enemySight', { short: 0.5, skip });
		if (!hit) break;
		const b = hit.entry?.building;
		if (b === undefined || crossed.length >= ACROSS_MOST) return 'blocked';
		if (!acrossBuilding(w, b, from, to, dir, reach) || hasRoom(w, b, from, to)) return 'blocked';
		crossed.push(b);
	}
	if (home < 0) return crossed.length ? 'across' : 'clear';
	if (hasRoom(w, home, from, to)) return 'blocked';
	const building = w.buildings[home]!;
	const parts = glazing[home] ?? [];
	for (let j = 0; j < parts.length; j++) {
		const g = parts[j]!;
		if (holds(g, to.x, to.y, to.z)) {
			if (!intoWindow(g, from.x, from.y, from.z, to.x, to.y, to.z)) return 'blocked';
		} else {
			const box = building.boxes[j];
			if (box && raycast([box], from, dir, reach - 0.5) !== null) return 'blocked';
		}
	}
	return 'window';
}

/** Whether a wall between two of building `b`'s rooms is in the way (#4293), where the world has them. */
const hasRoom = (w: RoamWorld, b: number, from: Vec3, to: Vec3): boolean =>
	!!w.rooms && roomBetween(w.rooms(b), from, to);

/** Buildings one look sees across (#2353): a street of glass towers is not a window to the far side of the city. */
const ACROSS_MOST = 2;

/**
 * Whether the line from `from` to `to` crosses building `b` through its glass
 * (#2353): every part the line meets, in a window and out another on one
 * storey, and no part of any building just past either crossing.
 */
function acrossBuilding(
	w: RoamWorld,
	b: number,
	from: Vec3,
	to: Vec3,
	dir: Vec3,
	reach: number
): boolean {
	if (isFallen(w, b)) return false;
	const parts = w.glazing?.[b];
	const building = w.buildings[b];
	if (!parts || !building) return false;
	// A part, of this building or the one abutting it, just past a crossing: a seam, not a window.
	const solid = (x: number, y: number, z: number) =>
		buildingsNear(w, x, z).some(
			(k) => !isFallen(w, k) && w.glazing?.[k]?.some((g) => holds(g, x, y, z))
		);
	let met = false;
	for (let j = 0; j < parts.length; j++) {
		const box = building.boxes[j];
		if (!box || raycast([box], from, dir, reach - 0.5) === null) continue;
		met = true;
		const g = parts[j]!;
		if (!acrossWindows(g, from.x, from.y, from.z, to.x, to.y, to.z, solid)) return false;
	}
	return met;
}

/** The player, as its eyes and ears read them. */
export interface Seen {
	readonly position: Vec3;
	readonly afoot: boolean;
	readonly noise?: readonly Noise[];
	/** Nobody its eyes can find (#3031, guide/roam `Quarry.nobody`). */
	readonly nobody?: true;
}

/** Whether, from `eye` facing `orientation`, it sees the player. */
export function sees(
	w: RoamWorld,
	eye: Vec3,
	orientation: Quat,
	quarry: Seen,
	t: AlertTuning = ALERT
): boolean {
	return glimpse(w, eye, orientation, quarry, t) !== null;
}

/**
 * How, from `eye` facing `orientation`, it sees the player (#2353): `open`, in
 * plain view; `glass`, only through a building's glass (in at a window, or
 * across a building and out the far side); null, not at all. What it does
 * with a sighting through glass is its own (guide/roam `aimsAcrossGlass`).
 */
export function glimpse(
	w: RoamWorld,
	eye: Vec3,
	orientation: Quat,
	quarry: Seen,
	t: AlertTuning = ALERT
): 'open' | 'glass' | null {
	if (quarry.nobody) return null;
	// The pilot's chest, or the machine.
	const target = overFloor(
		w.occluders,
		quarry.afoot
			? { x: quarry.position.x, y: quarry.position.y + 1.4, z: quarry.position.z }
			: quarry.position
	);
	const toward = sub(target, eye);
	const d = length(toward);
	if (d > (quarry.afoot ? t.sight.foot : t.sight.machine)) return null;
	// Under a roof, only a window shows it (#731); with `?windowsight=off`, nothing does.
	const under = quarry.afoot && sheltered(w, quarry.position);
	if (under && !w.glazing) return null;
	if (d > t.near) {
		const forward = rotateVector(orientation, { x: 0, y: 0, z: 1 });
		// Its eyes sweep level: how far round, not how far down.
		const flat = Math.hypot(toward.x, toward.z);
		const fl = Math.hypot(forward.x, forward.z);
		if (flat > 1e-6 && fl > 1e-6) {
			const cos = (forward.x * toward.x + forward.z * toward.z) / (flat * fl);
			if (cos < Math.cos((t.cone * Math.PI) / 180)) return null;
		} else if (dot(forward, toward) < 0) return null;
	}
	const line = sightLine(w, eye, target);
	if (under ? line !== 'window' : line === 'blocked') return null;
	return line === 'window' || line === 'across' ? 'glass' : 'open';
}

export interface AlertStep {
	readonly alert: Alert;
	/** It went up a state this step: to `heard` (the ?) or to `spotted` (the ! and the sting). */
	readonly raised: 'heard' | 'spotted' | null;
}

/**
 * One fixed step of its awareness, from where it is and faces. `heeds`: the
 * world's sounds it comes to look at (#1150, guide/worldNoise); absent or
 * null, it hears only the player. `look` is what its eyes make of the player
 * instead of `glimpse`, for one that sees by something else (#3237).
 */
export function stepAlert(
	alert: Alert,
	w: RoamWorld,
	eye: Vec3,
	orientation: Quat,
	quarry: Seen,
	dtMs: number,
	t: AlertTuning = ALERT,
	heeds: readonly WorldSound[] | null = null,
	look: () => ReturnType<typeof glimpse> = () => glimpse(w, eye, orientation, quarry, t)
): AlertStep {
	let { lookMs, sees: seeing } = alert;
	let glass = !!alert.glass;
	lookMs -= dtMs;
	if (lookMs <= 0) {
		const got = look();
		seeing = got !== null;
		glass = got === 'glass';
		lookMs += t.lookMs;
		if (lookMs <= 0) lookMs = t.lookMs;
	}
	const seeMs = seeing ? alert.seeMs + dtMs : 0;
	// A lead from a shot (#1486) keeps to where the shot came from, not where its fire lands.
	const ears =
		alert.state === 'heard' && alert.shot ? quarry.noise?.filter((n) => !n.fire) : quarry.noise;
	const noise = heard(eye, ears, t.ear);
	const base = {
		lookMs,
		sees: seeing,
		seeMs,
		...(seeing && glass ? { glass: true as const } : {})
	};

	// Already spotted, seeing you again keeps it on you at once without waiting
	// out `spotMs` (#2094); otherwise a glimpse does not spot you until `spotMs`.
	if (seeing && (alert.state === 'spotted' || seeMs >= t.spotMs)) {
		return {
			alert: {
				...base,
				state: 'spotted',
				at: quarry.position,
				ms: alert.state === 'spotted' ? alert.ms + dtMs : 0,
				unseenMs: 0
			},
			raised: alert.state === 'spotted' ? null : 'spotted'
		};
	}
	if (alert.state === 'spotted') {
		const unseenMs = alert.unseenMs + dtMs;
		// It still hears you: the sound keeps it on you. Your own racket, not
		// where your fire lands (#2069): that is not where you are.
		const own = heard(
			eye,
			quarry.noise?.filter((n) => !n.fire),
			t.ear
		);
		const at = own ? own.at : alert.at;
		if (unseenMs < t.lostMs || own)
			return {
				alert: {
					...base,
					state: 'spotted',
					at,
					ms: alert.ms + dtMs,
					unseenMs: own ? 0 : unseenMs
				},
				raised: null
			};
		return { alert: { ...base, state: 'heard', at, ms: 0, unseenMs: 0 }, raised: null };
	}
	if (noise) {
		return {
			alert: { ...base, state: 'heard', at: noise.at, ms: 0, unseenMs: 0 },
			raised: alert.state === 'unaware' ? 'heard' : null
		};
	}
	// A sound of the world (#1150): it raises a foe that knows nothing, or moves
	// a lead that was one too. A lead on the player it never takes.
	const far =
		heeds && (alert.state === 'unaware' || alert.world)
			? heardWorld(eye, quarry.noise, t.ear, heeds)
			: null;
	if (far) {
		return {
			alert: { ...base, state: 'heard', at: far.at, ms: 0, unseenMs: 0, world: true },
			raised: alert.state === 'unaware' ? 'heard' : null
		};
	}
	if (alert.state === 'heard') {
		const ms = alert.ms + dtMs;
		if (ms < t.heardMs) {
			const held: Alert = { ...base, state: 'heard', at: alert.at, ms, unseenMs: 0 };
			const kept: Alert = alert.world
				? { ...held, world: true }
				: alert.shot
					? { ...held, shot: true }
					: held;
			return { alert: kept, raised: null };
		}
	}
	return {
		alert: {
			...base,
			state: 'unaware',
			at: null,
			ms: alert.state === 'unaware' ? alert.ms + dtMs : 0,
			unseenMs: 0
		},
		raised: null
	};
}
