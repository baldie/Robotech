/**
 * Death and the MIA stamp (#441, the roguelike loop's tracer bullet; design
 * note PR #429). With the shield down the hull takes the hits, and a few of
 * them destroy the Veritech; on foot almost any enemy hit kills the pilot.
 * The run then freezes on the killing blow (a second of slow motion first,
 * #460), the MIA screen shows, and one press goes straight back in through
 * the ceiling breach at base bars.
 *
 * The hull shows on the HUD (#1823, David reversing his earlier "no hull bar"):
 * solid ticks, one per hull hit left (`hullBar`), ahead of the shield's in its
 * row. The cockpit alarm, sparks and the smoke trail still warn as before
 * (main.ts reads `hullWarning`). Repair is #446.
 *
 * Standard since David kept it (#619); `?death=off` is the kill switch. It
 * applies in Macross City and, since #2611, in the space chase before it.
 *
 * Engine-free. core/run.ts keeps a `DeathState` on the run and calls
 * `hullStruck` and `fireOn`; every number is a starting guess, tuned by feel.
 */
import { dot, length, sub, type Vec3 } from '../math';
import type { RoamRules, RoamShot } from '../guide/roam';
import { bodyTarget, exposure, pilotTarget, ray, type Occluders } from '../world/occlusion';

export interface DeathTuning {
	/** Shield-down hits that destroy the Veritech (David: "a few"). */
	readonly hullHits: number;
	/** Hull hits closer together than this count once, ms: one burst is not three hits. */
	readonly hullGapMs: number;
	/** An enemy round passing this close to the machine's centre hits it, metres. */
	readonly craftRadius: number;
	/** What one such round drains from the shield, in full hits (a fifth of it is 1). */
	readonly roundDamage: number;
	/** An impact-cannon shell bursting this close to the machine hits it, metres. */
	readonly blastRadius: number;
	/** A round landing this close to the pilot kills them, metres (David: almost any hit). */
	readonly footRadius: number;
	/** A shell bursting this close to the pilot kills them, metres. */
	readonly footBlastRadius: number;
	/** From the killing blow until a press retries, ms: the stamp has landed. */
	readonly promptMs: number;
}

export const DEATH: DeathTuning = {
	hullHits: 3,
	hullGapMs: 400,
	craftRadius: 7,
	roundDamage: 0.35,
	blastRadius: 12,
	footRadius: 1.6,
	footBlastRadius: 8,
	// After the stamp (MIA_TIMELINE.stampMs) has landed and settled: 1.85 s,
	// as #460 shipped it in real time when the sim still slowed (#1604).
	promptMs: 1850
};

/**
 * The MIA screen's moment (#460, David's verdict B), in ms of the run's clock
 * since the killing blow: about a second of slow motion on the blow, then the
 * frame freezes and drains to an inked sepia comic panel, then the stencil
 * stamp lands. The run itself is frozen from the blow (`stepRun`).
 *
 * The slow motion is the screen's only (#1604, card #1553 B): the sim's clock
 * runs at full rate under it, so these are real ms too. What slows is the
 * effects: the bursts and booms, the sparks, tracers and smoke run at
 * `slowScale` on the effects' clock (`miaFxClock`) and the frame's own delta
 * (`miaFxScale`). The destructible city does not: core steps its glass, props
 * and ruins on the fixed tick whatever the screen does (#2425), so the page
 * shows them at full speed through the slow blow, and holds its picture of
 * them at the freeze (main.ts `stepCity`), as it holds its effects.
 */
export interface MiaTimeline {
	/** Ms of slow motion on screen, on the sim clock at full rate. */
	readonly slowMs: number;
	/** How fast what is on screen runs in it. */
	readonly slowScale: number;
	/** From the freeze, ms the frame takes to drain to the inked panel. */
	readonly drainMs: number;
	/** When the stamp lands, ms after the blow. */
	readonly stampMs: number;
}

export const MIA_TIMELINE: MiaTimeline = {
	// The felt timing #460 shipped, in real ms: a second of the blow at a quarter speed.
	slowMs: 1000,
	slowScale: 0.25,
	drainMs: 450,
	stampMs: 1500
};

/** How fast what is on screen moves: slowed, then the freeze frame holds it. */
export function miaFxScale(ms: number | null, t: MiaTimeline = MIA_TIMELINE): number {
	if (ms === null) return 1;
	return ms < t.slowMs ? t.slowScale : 0;
}

/**
 * The clock the effects read: the run's alive; once MIA, the blow's moment
 * played at `slowScale` through the slow motion, then held at the freeze. A
 * collapse shot (#1518, `shot`: it plays) runs the world on through it at
 * full speed, the building sinking and its dust, and the slow blow and the
 * freeze come with the MIA screen.
 */
export function miaFxClock(
	death: DeathState,
	clock: number,
	t: MiaTimeline = MIA_TIMELINE,
	shot = false
): number {
	const m = death.mia;
	if (!m) return clock;
	const from = m.atMs + collapseShotMs(m, shot);
	if (clock <= from) return clock;
	return from + Math.min(clock - from, t.slowMs) * t.slowScale;
}

/**
 * The collapse shot (#1518, David 2026-12-14: "when the building you're in
 * comes down, show it from outside coming down and the MIA"). Killed by the
 * building they were in coming down, the camera cuts outside and holds on it
 * for `holdMs` of the run's clock, its whole fall (RUIN.sinkS, 3.5 s) and a
 * beat, before the MIA screen starts. A pacing guess, not yet seen by David
 * (Taste.md). The death itself is at the fall, as before: only what is seen
 * between it and the MIA screen waits.
 */
export const COLLAPSE_SHOT = { holdMs: 4000 } as const;

/** Run ms the collapse shot holds before the MIA screen: 0 for any other death, or with no shot. */
export function collapseShotMs(mia: Mia | null, shot: boolean): number {
	return shot && mia?.building !== undefined ? COLLAPSE_SHOT.holdMs : 0;
}

/** The building the collapse shot is watching at `clock`; null for none (alive, another death, past it). */
export function collapseShotOf(death: DeathState, clock: number, shot: boolean): number | null {
	const m = death.mia;
	if (!m || m.building === undefined || clock - m.atMs >= collapseShotMs(m, shot)) return null;
	return m.building;
}

/**
 * Ms into the MIA screen (#460): `msSinceMia` less the collapse shot before
 * it (#1518); null alive, and while the shot holds. Everything the MIA screen
 * drives (the slow blow, the ink, the stamp, the hush, the retry) reads this.
 */
export function msIntoMia(death: DeathState, clock: number, shot: boolean): number | null {
	const m = death.mia;
	if (!m) return null;
	const ms = clock - m.atMs - collapseShotMs(m, shot);
	return ms < 0 ? null : ms;
}

/** How far the frame has drained to the inked panel, 0 to 1. */
export function miaInk(ms: number | null, t: MiaTimeline = MIA_TIMELINE): number {
	if (ms === null || ms <= t.slowMs) return 0;
	const k = Math.min(1, (ms - t.slowMs) / t.drainMs);
	return k * k * (3 - 2 * k);
}

/** Where the MIA screen is: the slow blow, the panel, the stamp; null alive. */
export function miaPhase(
	ms: number | null,
	t: MiaTimeline = MIA_TIMELINE
): 'slow' | 'panel' | 'stamped' | null {
	if (ms === null) return null;
	if (ms < t.slowMs) return 'slow';
	return ms < t.stampMs ? 'panel' : 'stamped';
}

/** Killed in action: where and when the run froze, and whether the pilot was on foot. */
export interface Mia {
	/** The run's clock at the killing blow, ms. */
	readonly atMs: number;
	readonly afoot: boolean;
	/** The machine, or the pilot, when it happened. */
	readonly at: Vec3;
	/**
	 * Where the intruder was when its shot landed the killing blow (#771), for
	 * the MIA camera to turn toward; null when nothing of the intruder's did it.
	 */
	readonly from: Vec3 | null;
	/**
	 * The building whose collapse killed the pilot inside it (#1518), for the
	 * camera to watch it come down from outside before the MIA screen; absent
	 * for every other death.
	 */
	readonly building?: number;
	/** In a world of several (#2424): the wave they were lost in, and are out for (`Waves.index`). */
	readonly wave?: number;
	/**
	 * In a world of several (#3648): whoever was still up has gone, not died, so
	 * nobody is left to end that wave. They are due back at once. Absent: they wait for its end.
	 */
	readonly deserted?: true;
}

export interface DeathState {
	/** Hull hits taken: never more than `hullMax`. Only repair (#446) or a new run clears them. */
	readonly hits: number;
	/** When the last one landed, ms; null before any (#1979: JSON-safe). */
	readonly hitAt: number | null;
	/** Set once, by the killing blow; the run stops there. */
	readonly mia: Mia | null;
}

export function createDeath(): DeathState {
	return { hits: 0, hitAt: null, mia: null };
}

/**
 * The hull hits that destroy the Veritech: the one place the hull's maximum is
 * read (#1823), so armour plating (#1822) that raises it changes only this.
 * Today it is the tuning's `hullHits`.
 */
export function hullMax(_death: DeathState, tuning: DeathTuning): number {
	return tuning.hullHits;
}

/** The hull as HUD ticks (#1823): hits left of `hullMax`. A plain `Bar` (core/meters). */
export function hullBar(
	death: DeathState,
	tuning: DeathTuning
): { readonly level: number; readonly max: number } {
	const max = hullMax(death, tuning);
	return { level: Math.max(0, max - death.hits), max };
}

/**
 * A hit on the bare hull at `clock` (`at`: where the machine is). Inside the
 * gap after the last one it counts as that one; the last of `hullMax` is MIA.
 */
export function hullStruck(
	death: DeathState,
	clock: number,
	at: Vec3,
	tuning: DeathTuning,
	from: Vec3 | null = null
): DeathState {
	if (death.mia || clock - (death.hitAt ?? -Infinity) < tuning.hullGapMs - 1e-6) return death;
	const max = hullMax(death, tuning);
	const hits = Math.min(max, death.hits + 1);
	return {
		hits,
		hitAt: clock,
		mia:
			hits >= max ? { atMs: clock, afoot: false, at: { ...at }, from: from && { ...from } } : null
	};
}

/** The pilot is hit on foot at `clock`: MIA at once. `building`: brought down on them (#1518). */
export function pilotKilled(
	death: DeathState,
	clock: number,
	at: Vec3,
	from: Vec3 | null = null,
	building?: number
): DeathState {
	if (death.mia) return death;
	const mia: Mia = { atMs: clock, afoot: true, at: { ...at }, from: from && { ...from } };
	return { ...death, mia: building === undefined ? mia : { ...mia, building } };
}

/** Shortest distance from `p` to the segment `a`-`b`. */
export function segmentDistance(a: Vec3, b: Vec3, p: Vec3): number {
	const ab = sub(b, a);
	const len2 = dot(ab, ab);
	const t = len2 > 1e-12 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / len2)) : 0;
	return length(sub(p, { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t }));
}

/** What the intruder's fire this step did to whoever is at `at`. */
export interface FireOn {
	/** Shield hits' worth of damage, summed. 0 for none. */
	readonly damage: number;
	/** Unit direction from `at` toward where it came from (the first that landed). */
	readonly from: Vec3 | null;
	/** How far off the nearest of them came from, metres (#692: a stray from afar); Infinity for none. */
	readonly range: number;
	/** Where the first round that landed was fired from (#771); null for none, or for a shell (its gun is not in it). */
	readonly source: Vec3 | null;
}

/**
 * The machine down on its knee in cover (#689, guardian/cover): `clear` says
 * whether nothing solid stands between a point and it.
 */
export interface Kneeling {
	clear(from: Vec3): boolean;
}

/**
 * Whether a round's line stops short of its nearest pass by `at`: it hit
 * something on the way in (the cover) rather than flying on past.
 */
export function stoppedShort(from: Vec3, to: Vec3, at: Vec3): boolean {
	const ab = sub(to, from);
	const len2 = dot(ab, ab);
	return len2 <= 1e-12 || dot(sub(at, from), ab) / len2 >= 1;
}

/**
 * How far short of the machine's middle a round's line may meet something
 * and still be on it, metres: the machine's own reach, so what it stands
 * against is no cover from the front.
 */
const MACHINE_SHORT = 3;

/** The machine as a shell's blast reads it (#971 S2): a few metres about its middle. */
const MACHINE_REACH = 3;

/**
 * The city intruder's rounds and shells this step (#411) against the machine
 * at `at`: a round whose line passes within `craftRadius`, a shell that bursts
 * within `blastRadius`. Kneeling in cover (#689), a round that stopped short
 * on the way in, on the cover, misses, and so does a shell bursting on its
 * far side. Through the world (#971 S2, `occluders`): a round whose gun has no
 * line on the machine misses, and a shell does `exposure` of its hit, so a
 * wall or a deck (#934) between them shields it. A pacing guess, in Taste.md.
 */
export function fireOnMachine(
	shots: readonly RoamShot[],
	blasts: readonly Vec3[],
	at: Vec3,
	tuning: DeathTuning,
	kneeling?: Kneeling | null,
	occluders?: Occluders | null
): FireOn {
	let damage = 0;
	let from: Vec3 | null = null;
	let source: Vec3 | null = null;
	let range = Infinity;
	for (const shot of shots) {
		if (shot.kind !== 'pulse' || segmentDistance(shot.from, shot.to, at) > tuning.craftRadius)
			continue;
		if (kneeling && stoppedShort(shot.from, shot.to, at)) continue;
		if (occluders && ray(occluders, shot.from, at, 'enemyRound', { short: MACHINE_SHORT }))
			continue;
		// A battle pod's rounds weigh less (#1390, guide/skill `roundWeight`).
		damage += tuning.roundDamage * (shot.weight ?? 1);
		from ??= toward(at, shot.from);
		source ??= shot.from;
		range = Math.min(range, length(sub(shot.from, at)));
	}
	for (const blast of blasts) {
		if (length(sub(blast, at)) > tuning.blastRadius) continue;
		if (kneeling && !kneeling.clear(blast)) continue;
		const share = occluders ? exposure(occluders, blast, bodyTarget(at, MACHINE_REACH)) : 1;
		if (share <= 0) continue;
		damage += share;
		from ??= toward(at, blast);
		range = Math.min(range, length(sub(blast, at)));
	}
	return { damage, from, range, source };
}

/**
 * Whether the intruder's fire this step kills the pilot standing at `soles`:
 * a round landing within `footRadius` of their middle, or a shell within
 * `footBlastRadius`.
 */
export function fireKillsPilot(
	shots: readonly RoamShot[],
	blasts: readonly Vec3[],
	soles: Vec3,
	tuning: DeathTuning,
	occluders?: Occluders | null
): boolean {
	return pilotKiller(shots, blasts, soles, tuning, occluders) !== null;
}

/**
 * What killed the pilot (#771): null when nothing did; else `from`, where the
 * round that did it was fired (null for a shell: only where it burst is known).
 * Through the world (#971 S2): a round whose gun has no line on their middle
 * or head misses, and a shell none of whose blast reaches them (`exposure`
 * 0: a wall, a floor, a deck between) does not kill.
 */
export function pilotKiller(
	shots: readonly RoamShot[],
	blasts: readonly Vec3[],
	soles: Vec3,
	tuning: DeathTuning,
	occluders?: Occluders | null
): { readonly from: Vec3 | null } | null {
	const middle = { x: soles.x, y: soles.y + 0.9, z: soles.z };
	const head = { x: soles.x, y: soles.y + 1.6, z: soles.z };
	const seen = (from: Vec3) =>
		!occluders ||
		!ray(occluders, from, middle, 'enemyRound', { short: 0.5 }) ||
		!ray(occluders, from, head, 'enemyRound', { short: 0.5 });
	// A round that flew in through broken glass (#1391, guide/glassRounds) was
	// followed through the world as it flew: what stood in its way, it met. Still
	// verify no solid wall stands between the pilot and the shot's closest point,
	// pulled back slightly along the shot's own incoming path when clamped at `to`
	// so a wall-stop stays on the incoming side while an open-street floor impact
	// stays above the street (#2093).
	const reached = (s: RoamShot) => {
		if (!occluders) return true;
		const ab = sub(s.to, s.from);
		const len2 = dot(ab, ab);
		const t = len2 > 1e-12 ? Math.min(1, Math.max(0, dot(sub(middle, s.from), ab) / len2)) : 0;
		let probe: Vec3 = { x: s.from.x + ab.x * t, y: s.from.y + ab.y * t, z: s.from.z + ab.z * t };
		if (t >= 1 && len2 > 1e-12) {
			const len = Math.sqrt(len2);
			const back = Math.min(0.01, len * 0.5);
			probe = {
				x: s.to.x - (ab.x / len) * back,
				y: s.to.y - (ab.y / len) * back,
				z: s.to.z - (ab.z / len) * back
			};
		}
		return (
			!ray(occluders, middle, probe, 'enemyRound') || !ray(occluders, head, probe, 'enemyRound')
		);
	};
	const shot = shots.find(
		(s) =>
			segmentDistance(s.from, s.to, middle) <= tuning.footRadius &&
			(s.through?.length ? reached(s) : seen(s.from))
	);
	if (shot) return { from: shot.from };
	return blasts.some(
		(b) =>
			length(sub(b, middle)) <= tuning.footBlastRadius &&
			(!occluders || exposure(occluders, b, pilotTarget(soles)) > 0)
	)
		? { from: null }
		: null;
}

function toward(at: Vec3, source: Vec3): Vec3 {
	const d = sub(source, at);
	const n = length(d);
	return n > 1e-9 ? { x: d.x / n, y: d.y / n, z: d.z / n } : { x: 0, y: 0, z: 1 };
}

/** Whether a Veritech with these `hits` on its hull smokes: on its own page, and on every other (#3038). */
export const hullSmokes = (hull: Pick<DeathState, 'hits'>): boolean => hull.hits > 0;

/**
 * How loud the warning is: 0 a sound hull, 1 damaged (smoke), 2 one hit from
 * MIA (heavy smoke, sparks and the alarm).
 */
export function hullWarning(death: DeathState, tuning: DeathTuning): 0 | 1 | 2 {
	if (!hullSmokes(death)) return 0;
	return death.hits >= hullMax(death, tuning) - 1 ? 2 : 1;
}

/** Ms since the killing blow, or null while the run goes on. */
export function msSinceMia(death: DeathState, clock: number): number | null {
	return death.mia ? Math.max(0, clock - death.mia.atMs) : null;
}

/** One press retries once the stamp has landed (after a collapse shot, `shot`, #1518). */
export function canRetry(
	death: DeathState,
	clock: number,
	tuning: DeathTuning,
	shot = false
): boolean {
	const ms = msIntoMia(death, clock, shot);
	return ms !== null && ms >= tuning.promptMs;
}

/** The MIA camera turns to the killer (#771, standard): `?miaturn=off` is its kill switch. */
export function pickMiaTurn(search: string): boolean {
	const word = new URLSearchParams(search).get('miaturn')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(word === 'off' || word === '0' || word === 'false');
}

/**
 * The collapse shot (#1518, standard: David asked for it): `?collapseshot=off`
 * is its kill switch (`view`): straight to the MIA screen, as before. A world
 * that plays no cut scenes (#1599, `playsCutScenes`) plays none either.
 */
export function pickCollapseShot(search: string): boolean {
	const word = new URLSearchParams(search).get('collapseshot')?.trim().toLowerCase();
	return !(word === 'off' || word === '0' || word === 'false');
}

/** Death (#441, standard since #619): the tuning; null with `?death=off` (deathless, as before). */
export function pickDeath(search: string): DeathTuning | null {
	const word = new URLSearchParams(search).get('death')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return word === 'off' || word === '0' || word === 'false' ? null : DEATH;
}

/**
 * The city intruder with death on: its hunt walks its fire all the way onto a
 * pilot in the open, where before it stopped `nearest` short (#411: on foot
 * had no health then).
 */
export function deadlyRoam(rules: RoamRules): RoamRules {
	return { ...rules, tuning: { ...rules.tuning, nearest: 0 } };
}
