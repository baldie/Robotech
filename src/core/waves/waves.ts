/**
 * The run's waves (#447, the roguelike loop; design note PR #429). A run
 * through Macross City is three waves: the intruder you followed in, then
 * two more that tear in through the ceiling breach, the third led by a Torrak siege walker (#2252).
 * Clear it and the run ends in victory (until the next biome exists).
 *
 *   fighting -> (every foe down) -> quiet -> rumble -> (the breach) -> fighting
 *   ... the last wave down -> won
 *
 * - A wave ends only when every Zentraedi in it is destroyed (David).
 * - The quiet after it is the breath: the time to scavenge, repair and lay
 *   traps. Then the hold rumbles (the warning), the doors high on the end
 *   wall open (#594, arrival/doors), and the next wave comes through them one
 *   foe after another, flying in level, then down until they level out over
 *   the roofs and take to the streets; the doors shut behind the last. With
 *   `?entry=ceiling` it is the ceiling's hole as before: explosions tear
 *   through it, and they fall through until they level out under it.
 * - The meters carry over between waves (David, "for now"): they live on the
 *   run, which this never resets.
 *
 * Who comes is data: `LINEUP`, a table of slots, wave by wave. David's lineup
 * and order are tactical battle pods first, then an officer's pod with two of
 * them, then the boss (the Female Power Armor the game uses today) with two
 * officer's pods. Each slot is today's intruder at its slot's damage tier,
 * and Battle pods (#448, core/foes/pods; standard, off with `?pods=off`) dress
 * the roles by its table: the tactical and officer's battlepods (Canon.md),
 * walking the streets, and the power armour for the boss.
 *
 * The first foe of the wave is `run.lead` (the one the marker, the lock and
 * its voice follow); the rest are `escorts`. When the lead falls with an
 * escort still up, that escort steps up to lead.
 *
 * Standard since David kept it (#545); `?waves=off` is the kill switch.
 * Engine-free; core/run.ts keeps the state and steps the foes. Taste call
 * (taste:pacing): every number in WAVES is a guess, not yet seen by David.
 */
import { throughWall, type CeilingBreach } from '../arrival/arrival';
import { DOORS } from '../arrival/doors';
import { seeded } from '../breach/random';
import { createHealth, isDown, TIERS, type Tier } from '../combat/damage';
import type { Drop, Lead } from '../guide/lead';
import type { ExtraLook } from '../foes/pods';
import { ROAM } from '../guide/roam';
import { clamp, decay, slerp, sub, type Quat, type Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import { aliveMost, crowded } from './crowd';
import { fallSpeed, foeFlight, stepFlight, turnToward } from './flight';

export type Role = 'tactical' | 'officer' | 'armour' | 'boss' | 'siege';

/** One enemy in a wave: what it stands for, and how many hits it takes. */
export interface Slot {
	readonly role: Role;
	readonly tier: Tier;
	/**
	 * The endless boss (#1831, spec §8.3): a Quadrono ace in the battalion's blue,
	 * not Miriya, who cannot die on wave 3 and again on wave 5. Render reads it.
	 */
	readonly ace?: true;
	/**
	 * The look it wears over its role's (#2047, `waveFoes`): the Male Power
	 * Armor on a tactical pod's slot, its hits and mind the pod's. Render and
	 * the body read it (core/foes/pods `foeModel`).
	 */
	readonly look?: ExtraLook;
	/**
	 * Its edge (#1824): how many endless waves past the cap and the
	 * all-officer mix it came, each a step sharper, better armed and, later,
	 * tougher (`HULL`; guide/skill `sharpen`). Absent or 0: as its tier is.
	 */
	readonly edge?: number;
	/**
	 * The endless boss's swarm bay (#1953, `bossBarrage`): salvos rippled out after
	 * one lock (core/foes/bossMoves). Absent: 1, as the boss of wave 3.
	 */
	readonly bay?: number;
}

/**
 * The slots by role. The boss keeps the leader tier; the pods take the grunt
 * tier or near it (David), the officer's pod the stronger of the two.
 */
export const SLOTS: Readonly<Record<Role, Slot>> = {
	tactical: { role: 'tactical', tier: 'grunt' },
	officer: { role: 'officer', tier: 'heavy' },
	// The green Queadluun-Rau (#1834): an officer's hits, a third of the boss's, three pods'.
	armour: { role: 'armour', tier: 'heavy' },
	boss: { role: 'boss', tier: 'leader' },
	// The Torrak siege walker (#1836): heavy HP (David), twice an officer's pod.
	siege: { role: 'siege', tier: 'siege' }
};

/**
 * The run's three waves (#447; since #2252 the gradual arrivals' first three,
 * `waveFoes`), wave by wave: the first slot of each is the wave's lead.
 */
export const LINEUP: readonly (readonly Slot[])[] = [
	[SLOTS.tactical],
	[SLOTS.officer, SLOTS.tactical, SLOTS.tactical],
	[SLOTS.siege, SLOTS.tactical, SLOTS.tactical]
];

/**
 * Wave `index`'s foes: gradual enemy arrivals (#2200, the only schedule since
 * #2252), one new enemy type every three waves from wave 3, everything in by wave 15,
 * red Miriya last. Spotlight waves (1, 2, 3, 6, 9, 12, 15) feature the newcomer;
 * waves between grow in count and mix up to `ENDLESS.cap` (8). Edge 1 starts at
 * wave 16, the first wave after red Miriya's arrival. Taste call (taste:pacing):
 * the waves and mixes are guesses, not yet seen by David.
 */
export function waveFoes(tuning: WaveTuning, index: number, waves: Waves): readonly Slot[] {
	const past = index - tuning.lineup.length + 1;
	if (past >= 1 && !waves.endless) return [];
	const siege: Slot = tuning.siege === false ? SLOTS.officer : SLOTS.siege;
	const rau: Slot = tuning.rau === false ? SLOTS.officer : SLOTS.armour;
	// The Male Power Armor (#2047, kept on by #2251): a tactical pod's role, hits and mind.
	const suit: Slot = { ...SLOTS.tactical, look: 'battlesuit' };
	const wave = index + 1;

	// Spotlight waves: unshuffled so the newcomer leads cleanly.
	if (wave === 1) return [SLOTS.tactical];
	if (wave === 2) return [SLOTS.officer, SLOTS.tactical, SLOTS.tactical];
	if (wave === 3) return [siege, SLOTS.tactical, SLOTS.tactical];
	if (wave === 6) return [suit, suit, suit, suit];
	if (wave === 9) return [rau, rau, rau];
	if (wave === 12) return [{ ...SLOTS.boss, ace: true }, SLOTS.tactical, SLOTS.tactical];

	const bay =
		wave >= 12 ? Math.min(ENDLESS.bayMost, 1 + Math.floor((wave - 12) / ENDLESS.bayEvery)) : 1;
	const miriya = wave >= 15 && (wave - 15) % 3 === 0;
	const bossSlot: Slot = {
		...SLOTS.boss,
		...(!miriya ? { ace: true as const } : {}),
		...(bay > 1 ? { bay } : {})
	};
	if (wave === 15) return [bossSlot, rau, rau];

	let lead: Slot;
	let escorts: Slot[];
	if (wave === 4) {
		lead = siege;
		escorts = [SLOTS.officer, SLOTS.tactical, SLOTS.tactical];
	} else if (wave === 5) {
		lead = siege;
		escorts = [SLOTS.officer, SLOTS.officer, SLOTS.tactical, SLOTS.tactical];
	} else if (wave === 7) {
		lead = siege;
		escorts = [SLOTS.officer, SLOTS.officer, SLOTS.tactical, suit, SLOTS.tactical];
	} else if (wave === 8) {
		lead = siege;
		escorts = [SLOTS.officer, SLOTS.officer, SLOTS.officer, SLOTS.tactical, suit, SLOTS.tactical];
	} else if (wave === 10) {
		lead = siege;
		escorts = [siege, SLOTS.officer, SLOTS.officer, rau, SLOTS.tactical, suit, SLOTS.tactical];
	} else if (wave === 11) {
		lead = siege;
		escorts = [siege, SLOTS.officer, SLOTS.officer, SLOTS.officer, rau, suit, SLOTS.tactical];
	} else if (wave === 13) {
		lead = bossSlot;
		escorts = [siege, siege, SLOTS.officer, SLOTS.officer, SLOTS.officer, rau, suit];
	} else if (wave === 14) {
		lead = bossSlot;
		escorts = [siege, siege, SLOTS.officer, SLOTS.officer, SLOTS.officer, SLOTS.officer, rau];
	} else {
		// Wave 16+: plateau and edge climb. 2 Torraks, 2 Raus (3 from wave 20), rest officers.
		lead = bossSlot;
		const sieges = tuning.siege === false ? 0 : 2;
		const raus = tuning.rau === false ? 0 : wave >= 20 ? 3 : 2;
		const officers = Math.max(0, ENDLESS.cap - 1 - sieges - raus);
		escorts = [
			...Array.from({ length: sieges }, () => siege),
			...Array.from({ length: raus }, () => rau),
			...Array.from({ length: officers }, () => SLOTS.officer)
		];
	}

	const seed = waves.endless?.seed ?? 0;
	const rnd = seeded((seed ^ Math.imul(index, 0x9e3779b1)) >>> 0);
	for (let i = escorts.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[escorts[i], escorts[j]] = [escorts[j]!, escorts[i]!];
	}
	const slots = [lead, ...escorts];
	const edge = wave >= 16 ? wave - 15 : 0;
	return edge > 0 ? slots.map((s) => ({ ...s, edge })) : slots;
}

/** `?rau=off` (#1834), `sim`: no green Queadluun-Rau in the waves. On otherwise. */
export function pickRau(search: string): boolean {
	const raw = new URLSearchParams(search).get('rau')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The waves with the green Queadluun-Rau's kill switch read (#1834): `rau: false` with `?rau=off`. */
export function withRauSwitch(tuning: WaveTuning | null, search: string): WaveTuning | null {
	return tuning && !pickRau(search) ? { ...tuning, rau: false } : tuning;
}

export const WAVES = {
	lineup: LINEUP,
	/** The quiet after a wave is cleared, before the ceiling starts to rumble, ms. */
	quietMs: 25000,
	/** The rumble, the warning, before the ceiling breaks, ms. */
	rumbleMs: 4000,
	/** Between one foe's fall through the hole and the next's, ms. */
	staggerMs: 700,
	/** They wait this far above the ceiling plate, out of sight, metres. */
	above: 30,
	/** Their fall through the hole, m/s, easing off over the last `ease` metres. */
	fall: 85,
	ease: 60,
	/** They level out at this height, just clear of every roof, and roam from there. */
	settle: ROAM.clear + 15,
	/** Their lines of fall stand this far from the hole's centre, metres. */
	spread: 0.5,
	/**
	 * Through the wall (#594): they wait `behind` metres behind it, fly level
	 * `through` metres into the hold, then down to `settle` `reach` metres
	 * out from the wall. `behind` is well inside the space diorama's box
	 * (#1398, core/arrival/diorama), so they come out of its depth.
	 * Taste call (taste:pacing): 150 a guess, not yet seen by David (was 30).
	 */
	wall: { behind: 150, through: 70, reach: 220 },
	/** After the boss falls the world goes on this long before the victory stamp freezes it, ms. */
	victoryMs: 1600,
	/** ...and a press goes again this long after that, ms. */
	promptMs: 900
} as const;

/**
 * A wave's touchdown (#1033): its foes come down out of their flight in onto
 * the street at their landing spot, stand there to end the cutscene, and lift
 * off when control returns. David: "the intruders should land on the ground
 * to complete the cut scene, right now they end by just floating in the air".
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
export const LANDING = {
	/** Coming down, it eases off over the last this many metres... */
	ease: 45,
	/** ...to this, m/s: the speed its feet meet the street at, a thud, not a crash. */
	touch: 12,
	/** It comes upright over its descent: its pitch closes by this time constant, s. */
	uprightS: 0.35,
	/** Lifting off, m/s up: quick, not a second cutscene. */
	lift: 30,
	/** ...this many metres up off the street before it takes to its roam. */
	rise: 18
} as const;

export type LandingTuning = typeof LANDING;

export type WaveTuning = Omit<typeof WAVES, 'lineup'> & {
	readonly lineup: readonly (readonly Slot[])[];
	/** False (`?rau=off`, #1834): no green Queadluun-Rau in the waves. Absent: they fly from wave 3. */
	readonly rau?: false;
	/**
	 * The wave a run opens on, 0 the first (capture and debug only, `?wave=3`):
	 * past the first, the run opens with the intruder down and the ceiling
	 * rumbling, so the wave breaks in a few seconds after the stick is yours.
	 */
	readonly start?: number;
	/** With `start` at the lineup's end, the run opens on the first endless wave (#1590, `?wave=endless`). */
	readonly endless?: boolean;
	/**
	 * The waves go on past the lineup by themselves (#3034, a shared world's): endless
	 * from the first, no Victory after the boss, and nobody's to choose or to end.
	 */
	readonly onward?: true;
	/** The run opens won, the boss just down (#1590, `?wave=won`): capture of the Victory choice. */
	readonly won?: boolean;
	/** False (`?siege=off`, #1836): no Torrak siege walker in the waves (an officer in its place). Absent: on. */
	readonly siege?: boolean;
};

/** A raid's break-in (#834): the hole blasted for the wave, its foes' entry, and the blast's wait. */
export interface RaidBreak {
	readonly breach: CeilingBreach;
	readonly entry: RaidEntry;
	readonly delayMs: number;
}

export type WavePhase = 'fighting' | 'quiet' | 'rumble' | 'won';

export interface Waves {
	/** The wave on now, or the one just cleared: 0 is the first. */
	readonly index: number;
	readonly phase: WavePhase;
	/** Ms in this phase. */
	readonly phaseMs: number;
	/** The wave's foes beyond its lead (core/run `lead`); down ones leave the list. */
	readonly escorts: readonly Lead[];
	/**
	 * Endless (#1590): chosen at the Victory screen, the waves go on past the
	 * lineup from `waveFoes`, its order drawn from `seed`. Absent: the
	 * three waves and victory.
	 */
	readonly endless?: Endless;
	/** On Earth (#3411): the run's wave seed, kept from wave 1 and handed to `goEndless`. */
	readonly seed?: number;
	/** On Earth (#3411): the run's clock as the last Invid of its last wave fell, ms: when a finished run ended. */
	readonly wonAt?: number;
	/** The rest of a wave too big to be in the city at once (#3034, ./crowd). Absent: all of it is in. */
	readonly reserve?: Reserve;
	/** What of an Earth wave waits in the sky to come down as others fall (#4360). Absent: all of it is in. */
	readonly invidReserve?: InvidReserve;
	/** Foes brought down this run (#1590, a score input for #1589); absent for none yet. */
	readonly kills?: number;
	/** How many of those were Invid Scouts (#3417): each scores less. Absent for none. */
	readonly scouts?: number;
	/** Those foes' hits to kill, summed (#1589): how tough they were, a score input; absent for none. */
	readonly worth?: number;
	/** The time the score came in with from the level before (#2907, core/continue), ms, its kills and worth in those above; absent for none. */
	readonly beforeMs?: number;
	/** The player ended the run from the ESC menu (#1590): `over` follows on the next step. */
	readonly quit?: true;
	/** The run is over (#1590): how. Set on the step that says so (core/run `RunOver`). */
	readonly over?: 'mia' | 'quit';
}

/** Foes still outside, in the order they come, and how many of the wave are in at once. */
export interface Reserve {
	readonly slots: readonly Slot[];
	readonly alive: number;
}

/** One Invid waiting in the sky to join an Earth wave (#4360). */
export type InvidEntry =
	'scout' | 'soldier' | 'shockTrooper' | 'enforcer' | 'pink' | 'green' | 'black';

/** Earth wave reinforcements waiting in the sky to come down as others fall (#4360). */
export interface InvidReserve {
	/** Next Invid to come down, in order. */
	readonly queue: readonly InvidEntry[];
	/** Max total non-guest wave Invid alive at once (16). */
	readonly alive: number;
	/** Max non-guest Royal Command Battloids alive at once (4 solo, up to 6 in co-op). */
	readonly royals: number;
	/** Reinforcements already dropped this wave (seeds deterministic landing spots). */
	readonly drops: number;
}

export interface Endless {
	readonly seed: number;
}

/** Who the waves are for (#3034), and the way in of one who waited outside its wave (null: the doors). */
export interface Party {
	readonly players: number;
	/** The wave is still coming in: nobody follows it yet, or its foes would stand waiting for them. */
	readonly busy?: boolean;
	readonly more?: (slot: Slot, left: number) => RaidBreak | null;
}
const ALONE: Party = { players: 1 };

/** What changed this step, for main.ts to draw and sound. */
export interface WaveEvents {
	/** The ceiling started to rumble: the next wave is coming. */
	readonly rumble: boolean;
	/** The ceiling broke: the wave that started (its index). */
	readonly breach: number | null;
	/** It tore a new hole in a wall (#2428): a raid's, the run's newest (`Raid.holes`). */
	readonly newHole?: true;
	/** A wave was cleared (its index). */
	readonly cleared: number | null;
	/** The last wave was cleared: the run is won. */
	readonly won: boolean;
}

export const NO_EVENTS: WaveEvents = { rumble: false, breach: null, cleared: null, won: false };

export function createWaves(tuning?: WaveTuning, seed = 0): Waves {
	if (tuning?.won)
		return { index: tuning.lineup.length - 1, phase: 'won', phaseMs: 0, escorts: [] };
	if (tuning?.endless) {
		return {
			index: tuning.lineup.length - 1,
			phase: 'rumble',
			phaseMs: 0,
			escorts: [],
			endless: { seed: seed >>> 0 }
		};
	}
	const onward = tuning?.onward ? { endless: { seed: seed >>> 0 } } : {};
	const start = Math.min(tuning?.start ?? 0, (tuning?.lineup.length ?? 1) - 1);
	if (start > 0) return { index: start - 1, phase: 'rumble', phaseMs: 0, escorts: [], ...onward };
	return { index: 0, phase: 'fighting', phaseMs: 0, escorts: [], ...onward };
}

/** The first wave's lead's tier: the intruder you follow in is its first slot. */
export function firstTier(tuning: WaveTuning): Tier {
	return tuning.lineup[0]?.[0]?.tier ?? 'leader';
}

/** Whether a foe is in the fight: up, and through the ceiling (not still waiting above it). */
export function engaged(lead: Lead | null): lead is Lead {
	return !!lead && !isDown(lead.health) && !(lead.drop && lead.drop.delayMs > 0);
}

/** Whether a foe still counts toward its wave: up, wherever it is. */
const standing = (lead: Lead | null): boolean => !!lead && !isDown(lead.health);

/**
 * Foe `k` of a wave, waiting above the hole to fall through after `delayMs`.
 * Its line of fall stands off the hole's centre so a wave does not stack.
 * Through the wall (#594): waiting behind it, then in level and down.
 */
export function dropFoe(
	slot: Slot,
	k: number,
	breach: CeilingBreach,
	delayMs: number,
	tuning: WaveTuning,
	raid?: RaidEntry
): Lead {
	if (throughWall(breach)) return wallFoe(slot, k, breach, delayMs, tuning, raid);
	const turn = k * 2.399963; // the golden angle: each next one round the hole from the last
	const r = k === 0 ? 0 : tuning.spread;
	const off = {
		x: Math.cos(turn) * r * breach.half.x,
		z: Math.sin(turn) * r * breach.half.z
	};
	const top = {
		x: breach.hole.x + off.x,
		y: breach.hole.y + tuning.above,
		z: breach.hole.z + off.z
	};
	// Leaving the hole along its heading, the way the arrival does.
	const h = breach.heading;
	const to = { x: top.x + h.x * 40, y: tuning.settle, z: top.z + h.z * 40 };
	return {
		travelled: 0,
		position: top,
		before: top,
		orientation: faceDown(h),
		moving: false,
		health: slotHealth(slot),
		role: slot.role,
		...(slot.ace ? { ace: true as const } : {}),
		...(slot.look ? { look: slot.look } : {}),
		...edgeOn(slot),
		...(slot.bay ? { bay: slot.bay } : {}),
		drop: { delayMs, to, speed: 0 }
	};
}

/**
 * A raid's way in (#834, core/waves/raid): the blasted hole's index among the
 * run's holes, where each foe lands (the lead first), and their pace.
 */
export interface RaidEntry {
	readonly hole: number;
	readonly to: readonly Vec3[];
	readonly pace: number;
	/**
	 * Where each comes down onto the street (#1033): its body's centre's
	 * height standing at its `to`, or null to level out there. Absent: none
	 * lands (`?landing=off`).
	 */
	readonly land?: readonly (number | null)[];
	/**
	 * Their smooth flight in (#1471, core/waves/flight), each foe's own drawn
	 * from this seed. Absent: the straight legs (`?raidflight=rigid`).
	 */
	readonly flight?: { readonly seed: number } | null;
}

/** Foe `k` of a wave, waiting behind the end wall's doors (#594), or a raid's hole (#834). */
function wallFoe(
	slot: Slot,
	k: number,
	breach: CeilingBreach,
	delayMs: number,
	tuning: WaveTuning,
	raid?: RaidEntry
): Lead {
	const turn = k * 2.399963;
	const r = k === 0 ? 0 : tuning.spread;
	const h = breach.heading;
	// Off the opening's centre in its own plane: across it (z) and up it (y).
	const across = Math.cos(turn) * r * breach.half.z;
	const up = Math.sin(turn) * r * (breach.half.y ?? 0);
	const at = (ahead: number, y: number) => ({
		x: breach.hole.x + h.x * ahead - h.z * across,
		y,
		z: breach.hole.z + h.z * ahead + h.x * across
	});
	const y = breach.hole.y + up;
	const behind = at(-tuning.wall.behind, y);
	// A raid's smooth flight (#1471): each foe its own bow, reach, pace and (an escort) delay.
	const own = raid?.flight
		? foeFlight(raid.flight.seed, k, slot.role === 'boss', delayMs, raid.pace)
		: null;
	return {
		travelled: 0,
		position: behind,
		before: behind,
		orientation: lookRotation(unit({ x: h.x, y: -0.12, z: h.z })),
		moving: false,
		health: slotHealth(slot),
		role: slot.role,
		...(slot.ace ? { ace: true as const } : {}),
		...(slot.look ? { look: slot.look } : {}),
		...edgeOn(slot),
		...(slot.bay ? { bay: slot.bay } : {}),
		drop: {
			delayMs: own?.delayMs ?? delayMs,
			via: at(tuning.wall.through, y),
			to: raid?.to[k] ?? at(tuning.wall.reach, tuning.settle),
			speed: 0,
			...(raid ? { hole: raid.hole, pace: own?.pace ?? raid.pace } : {}),
			...(raid?.land?.[k] != null ? { land: raid.land[k] } : {}),
			...(own ? { flight: own.flight } : {})
		}
	};
}

/** Nose down the fall, leaning out along `h`. */
function faceDown(h: Vec3): Quat {
	return lookRotation(unit({ x: h.x * 0.35, y: -1, z: h.z * 0.35 }));
}

const unit = (v: Vec3): Vec3 => {
	const n = Math.hypot(v.x, v.y, v.z);
	return n > 1e-9 ? { x: v.x / n, y: v.y / n, z: v.z / n } : { x: 0, y: 0, z: 1 };
};

/** `q` stood upright: its heading kept, its pitch and roll gone. */
function upright(q: Quat): Quat {
	const f = { x: 2 * (q.x * q.z + q.w * q.y), z: 1 - 2 * (q.x * q.x + q.y * q.y) };
	const psi = Math.hypot(f.x, f.z) < 1e-6 ? 0 : Math.atan2(f.x, f.z);
	return { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) };
}

/**
 * One fixed step of a foe breaking in: waiting above the ceiling, then the
 * fall through the hole toward its `to`, easing off near it. Arrived, its
 * `drop` clears (core/run then starts it roaming). With a `land` (#1033) it
 * goes on down onto the street instead, stands while `hold` (the cutscene),
 * then lifts off, or, on legs, walks off, and its `drop` clears.
 */
export function stepDrop(
	lead: Lead,
	dtMs: number,
	tuning: WaveTuning,
	hold = false,
	landing: LandingTuning = LANDING
): Lead {
	const drop = lead.drop;
	if (!drop || isDown(lead.health)) return { ...lead, before: lead.position, moving: false };
	if (drop.stage) return stepLanding(lead, drop, dtMs, hold, drop.pace ?? tuning.fall, landing);
	if (drop.delayMs > 0) {
		return {
			...lead,
			before: lead.position,
			moving: false,
			drop: { ...drop, delayMs: Math.max(0, drop.delayMs - dtMs) }
		};
	}
	const dt = dtMs / 1000;
	// A raid's foes (#834) fly in at their own pace.
	const fall = drop.pace ?? tuning.fall;
	// ...smoothly (#1471): one curve, eased speed, a nose that turns.
	if (drop.flight) return stepFlight(lead, dtMs, fall);
	// Through the wall (#594): level through the opening to `via` first, at full speed.
	if (drop.via) {
		const v = sub(drop.via, lead.position);
		const gap = Math.hypot(v.x, v.y, v.z);
		const move = fall * dt;
		if (move >= gap) {
			// Through: nose down the way it now goes, down to the streets.
			return {
				...lead,
				before: lead.position,
				position: { ...drop.via },
				orientation: lookRotation(unit(sub(drop.to, drop.via))),
				moving: true,
				drop: { ...drop, via: null, speed: fall }
			};
		}
		const k = move / gap;
		return {
			...lead,
			before: lead.position,
			position: {
				x: lead.position.x + v.x * k,
				y: lead.position.y + v.y * k,
				z: lead.position.z + v.z * k
			},
			moving: true,
			drop: { ...drop, speed: fall }
		};
	}
	const d = {
		x: drop.to.x - lead.position.x,
		y: drop.to.y - lead.position.y,
		z: drop.to.z - lead.position.z
	};
	const left = Math.hypot(d.x, d.y, d.z);
	// Landing (#1033), it keeps its pace over `to`: it eases off on the way down instead.
	const lands = drop.land != null;
	const speed = lands ? fall : Math.max(8, fall * clamp(left / tuning.ease, 0, 1));
	const move = Math.min(left, speed * dt);
	if (left < 1 || move >= left) {
		if (lands)
			return {
				...lead,
				before: lead.position,
				position: { ...drop.to },
				moving: true,
				drop: { ...drop, stage: 'down', speed }
			};
		return {
			...lead,
			before: lead.position,
			position: { ...drop.to },
			moving: true,
			drop: null
		};
	}
	const k = move / left;
	return {
		...lead,
		before: lead.position,
		position: {
			x: lead.position.x + d.x * k,
			y: lead.position.y + d.y * k,
			z: lead.position.z + d.z * k
		},
		moving: true,
		drop: { ...drop, speed }
	};
}

/**
 * A step of a foe's landing (#1033): straight down from over its spot onto
 * the street, easing off to `touch` and coming upright; then standing while
 * `hold`; then up off the street and loose (its `drop` cleared), or, on its
 * legs (core/run gave it them at touchdown), loose at once, walking.
 */
function stepLanding(
	lead: Lead,
	drop: Drop,
	dtMs: number,
	hold: boolean,
	fall: number,
	t: LandingTuning
): Lead {
	const before = lead.position;
	const floor = drop.land ?? before.y;
	// Smooth (#1471): it quickens as it falls and brakes to its touchdown, coming upright at the turn cap.
	const smooth = !!drop.flight;
	if (drop.stage === 'down') {
		const left = before.y - floor;
		const speed = smooth
			? fallSpeed(drop.speed, left, fall, t.touch, dtMs)
			: Math.max(t.touch, fall * clamp(left / t.ease, 0, 1));
		const move = (speed * dtMs) / 1000;
		const stand = upright(lead.orientation);
		if (move >= left) {
			return {
				...lead,
				before,
				position: { ...before, y: floor },
				orientation: smooth ? turnToward(lead.orientation, stand, dtMs) : stand,
				moving: false,
				drop: { ...drop, stage: 'landed', speed, landedMs: 0 }
			};
		}
		return {
			...lead,
			before,
			position: { ...before, y: before.y - move },
			orientation: smooth
				? turnToward(lead.orientation, stand, dtMs)
				: slerp(lead.orientation, stand, 1 - decay(dtMs, t.uprightS)),
			moving: true,
			drop: { ...drop, speed }
		};
	}
	if (drop.stage === 'landed') {
		if (hold)
			return {
				...lead,
				before,
				moving: false,
				// Smooth (#1471): any last of its turn upright, at the cap.
				...(smooth
					? { orientation: turnToward(lead.orientation, upright(lead.orientation), dtMs) }
					: {}),
				drop: { ...drop, speed: 0, landedMs: (drop.landedMs ?? 0) + dtMs }
			};
		// On its legs, it walks off; else it lifts off, starting this step.
		if (lead.walker) return { ...lead, before, moving: false, drop: null };
	}
	const top = floor + t.rise;
	const y = Math.min(top, before.y + (t.lift * dtMs) / 1000);
	const position = { ...before, y };
	if (y >= top) return { ...lead, before, position, moving: true, drop: null };
	return {
		...lead,
		before,
		position,
		moving: true,
		drop: { ...drop, stage: 'lift', speed: t.lift }
	};
}

/**
 * The waves after a step, once every foe has moved and every shot landed:
 * the lead handed on if it fell, a cleared wave noticed, the quiet and the
 * rumble counted down, and the next wave dropped in at the breach. Returns
 * the new lead too, since a breach or a hand-on replaces it. With more than one
 * in the `party` a wave is bigger (#3034, ./crowd), and what of it is not in at
 * once comes in by `Waves.reserve`, one for each foe down.
 */
export function stepWaves(
	waves: Waves,
	lead: Lead | null,
	breach: CeilingBreach,
	dtMs: number,
	tuning: WaveTuning,
	raid?: (index: number, count: number) => RaidBreak | null,
	party: Party = ALONE
): { waves: Waves; lead: Lead | null; events: WaveEvents } {
	const phaseMs = waves.phaseMs + dtMs;
	if (waves.phase === 'won') return { waves: { ...waves, phaseMs }, lead, events: NO_EVENTS };
	if (waves.phase === 'fighting') {
		// Every foe brought down counts once (#1590): marked on its own record as it is counted.
		// Each adds its hits to kill to the run's worth (#1589): tougher foes score more.
		// Its shield is carved out of `health.max`, so an armed foe's whole is `toKill` (#2709).
		let kills = waves.kills ?? 0;
		let worth = waves.worth ?? 0;
		const tally = (foe: Lead): Lead => {
			if (!isDown(foe.health) || foe.tallied) return foe;
			kills++;
			worth += foe.toKill ?? foe.health.max;
			return { ...foe, tallied: true };
		};
		if (lead) lead = tally(lead);
		// Down foes leave the list; a fallen lead hands on to an escort in the fight.
		let escorts = waves.escorts.map(tally).filter(standing);
		if (!standing(lead)) {
			const next = escorts.findIndex(engaged);
			if (next >= 0) {
				const promoted = escorts[next]!;
				escorts = escorts.filter((_, i) => i !== next);
				lead = promoted;
			}
		}
		const counted = kills === (waves.kills ?? 0) ? waves : { ...waves, kills, worth };
		const tidy = escorts.length === waves.escorts.length ? counted : { ...counted, escorts };
		if (tidy.reserve) {
			const more = called(tidy, lead, breach, tuning, party);
			return { waves: { ...more, phaseMs }, lead, events: NO_EVENTS };
		}
		if (standing(lead) || escorts.length) {
			return { waves: { ...tidy, phaseMs }, lead, events: NO_EVENTS };
		}
		// Endless (#1590) has no last wave.
		const last = !waves.endless && waves.index >= tuning.lineup.length - 1;
		return {
			waves: { ...tidy, escorts: [], phase: last ? 'won' : 'quiet', phaseMs: 0 },
			lead,
			events: { ...NO_EVENTS, cleared: waves.index, won: last }
		};
	}
	if (waves.phase === 'quiet') {
		if (phaseMs < tuning.quietMs) return { waves: { ...waves, phaseMs }, lead, events: NO_EVENTS };
		return {
			waves: { ...waves, phase: 'rumble', phaseMs: 0 },
			lead,
			events: { ...NO_EVENTS, rumble: true }
		};
	}
	// The rumble: then the ceiling breaks and the next wave falls through.
	if (phaseMs < tuning.rumbleMs) return { waves: { ...waves, phaseMs }, lead, events: NO_EVENTS };
	const index = waves.index + 1;
	const wave = waveFoes(tuning, index, waves);
	const all = crowded(wave, party.players);
	const alive = aliveMost(wave, party.players);
	const slots = all.slice(0, alive);
	const reserve = all.length > alive ? { slots: all.slice(alive), alive } : null;
	// A raid (#834): a new hole blasted elsewhere, the first through once the blast has cleared.
	const blast = raid?.(index, slots.length) ?? null;
	const way = blast?.breach ?? breach;
	// Through the wall (#594) the first waits for the doors to open.
	const doors = blast ? blast.delayMs : throughWall(breach) ? DOORS.openMs : 0;
	const foes = slots.map((slot, k) =>
		dropFoe(slot, k, way, doors + k * tuning.staggerMs, tuning, blast?.entry)
	);
	return {
		waves: {
			...waves,
			index,
			phase: 'fighting',
			phaseMs: 0,
			escorts: foes.slice(1),
			...(reserve ? { reserve } : {})
		},
		lead: foes[0] ?? null,
		events: { ...NO_EVENTS, breach: index }
	};
}

/** `waves` with as many of its reserve on their way in as there is room for (#3034), and no reserve once all are. */
function called(
	{ reserve, ...waves }: Waves,
	lead: Lead | null,
	breach: CeilingBreach,
	tuning: WaveTuning,
	party: Party
): Waves {
	const { slots, alive } = reserve!;
	const room = alive - waves.escorts.length - (standing(lead) ? 1 : 0);
	const coming = slots.slice(0, Math.max(0, room));
	if (party.busy || !coming.length) return { ...waves, reserve: reserve! };
	const foes = coming.map((slot, k) => {
		const way = party.more?.(slot, slots.length - k) ?? null;
		const wait = way ? way.delayMs : throughWall(breach) ? DOORS.openMs : 0;
		const by = way?.breach ?? breach;
		return dropFoe(slot, 0, by, wait + k * tuning.staggerMs, tuning, way?.entry);
	});
	const rest = slots.slice(coming.length);
	return {
		...waves,
		escorts: [...waves.escorts, ...foes],
		...(rest.length ? { reserve: { slots: rest, alive } } : {})
	};
}

/** The victory stamp is down: the world holds still under it. */
export function victorious(waves: Waves | null, tuning: WaveTuning | null | undefined): boolean {
	return !!waves && !!tuning && waves.phase === 'won' && waves.phaseMs >= tuning.victoryMs;
}

/** Ms since the victory stamp froze the world, or null before it. */
export function msSinceVictory(
	waves: Waves | null,
	tuning: WaveTuning | null | undefined
): number | null {
	if (!victorious(waves, tuning)) return null;
	return waves!.phaseMs - tuning!.victoryMs;
}

/** One press goes again once the stamp has landed, or (#1590) End run's screen is up. */
export function canGoAgain(waves: Waves | null, tuning: WaveTuning | null | undefined): boolean {
	if (waves?.over === 'quit' && tuning) return waves.phaseMs >= tuning.promptMs;
	const ms = msSinceVictory(waves, tuning);
	return ms !== null && ms >= tuning!.promptMs;
}

/**
 * Endless waves (#1590, David's answer to #1554): after Victory the player may
 * go for a high score, and the waves keep coming, each a step tougher, until
 * death or the ESC menu's End run. Multiplayer's phase 6 (spec §8.4) reuses
 * this generator: it knows nothing of the player, only the wave's number and
 * a seed, and the foes find their targets as ever (they take them as arguments).
 *
 * The waves (since #2252, `waveFoes`) bring one new enemy type every three
 * waves through wave 15, then (#1824, David: "Keep climbing") every wave past
 * it is a level of edge sharper, tougher later (`HULL`), with no ceiling, so
 * even a maxed-out run ends. Taste call (taste:pacing): every number is a
 * guess, not yet seen by David.
 */
export const ENDLESS = {
	/** The most foes in one wave: past this it only gets tougher, never bigger (phones). */
	cap: 8,
	/**
	 * The endless boss's swarm (#1953, core/foes/bossMoves): its barrage grows
	 * by one salvo every `bayEvery` waves from wave 12 (wave 15, 18, 21), up to
	 * `bayMost`; the lock warning stays its length. Taste call (taste:pacing).
	 */
	bayEvery: 3,
	bayMost: 4
} as const;

/**
 * The foes' hulls past the plateau (#1824): from edge level `from` on, each
 * level adds `step` of their tier's hits, without a ceiling. After their
 * minds and guns (guide/skill `EDGE`): Scout's lean, smarter before tougher.
 * Taste call (taste:pacing): guesses, not yet seen by David.
 */
export const HULL = { from: 6, step: 0.08 } as const;

/** A slot's hits to kill: its tier's, raised by its edge's hull (#1824). */
export function slotHits(slot: Slot): number {
	const past = Math.max(0, Math.floor(slot.edge ?? 0) - HULL.from + 1);
	return past > 0 ? Math.round(TIERS[slot.tier] * (1 + HULL.step * past)) : TIERS[slot.tier];
}

/** A foe's health for its slot (#1824): its tier's, tougher past the plateau. */
function slotHealth(slot: Slot) {
	const hits = slotHits(slot);
	return hits === TIERS[slot.tier] ? createHealth(slot.tier) : { max: hits, left: hits };
}

/** The slot's edge for the foe's record (#1824), only when it has one. */
const edgeOn = (slot: Slot): { edge?: number } => (slot.edge ? { edge: slot.edge } : {});

/** The Victory screen may offer Endless (#1590): the stamp is down and a press goes. */
export function canGoEndless(waves: Waves | null, tuning: WaveTuning | null | undefined): boolean {
	return canGoAgain(waves, tuning) && !waves!.endless && !waves!.over;
}

/**
 * The waves gone endless (#1590): the quiet after the boss, as after any
 * wave, then the next breaks in. Null unless the run was won.
 */
export function goEndless(waves: Waves, seed: number): Waves | null {
	if (waves.phase !== 'won' || waves.endless || waves.over) return null;
	return { ...waves, phase: 'quiet', phaseMs: 0, endless: { seed: seed >>> 0 } };
}

/** The waves (#447, standard since #545): the tuning; null with `?waves=off` (one intruder, as before). */
export function pickWaves(search: string): WaveTuning | null {
	const params = new URLSearchParams(search);
	const raw = params.get('waves')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	if (raw === 'off' || raw === '0' || raw === 'false') return null;
	const tuning = pickWave(params);
	// `?siege=off` (#1836), sim: no Torrak siege walker in the waves.
	const siege = params.get('siege')?.trim().toLowerCase();
	const sieged =
		siege === 'off' || siege === '0' || siege === 'false' ? { ...tuning, siege: false } : tuning;
	return sieged;
}

/** The waves' tuning for the `?wave=` word (capture and debug). */
function pickWave(params: URLSearchParams): WaveTuning {
	// `?wave=endless` (#1590) opens on the first endless wave, for capture and debug.
	const word = params.get('wave')?.trim().toLowerCase();
	if (word === 'endless') return { ...WAVES, start: WAVES.lineup.length, endless: true };
	// `?wave=won` opens with the boss just down: the Victory stamp, then its choice.
	if (word === 'won') return { ...WAVES, start: WAVES.lineup.length - 1, won: true };
	// `?wave=2` or `3` opens on that wave, for capture and debug.
	const wave = Math.floor(Number(params.get('wave')));
	return wave >= 2 && wave <= WAVES.lineup.length ? { ...WAVES, start: wave - 1 } : WAVES;
}
