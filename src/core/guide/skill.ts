/**
 * Instinct skill levels (#909, #898 part 2). David and Scout, 2026-12-11 (#898):
 * "we should have all AI use instinct, but just have different levels of rigor
 * and smarts baked into their particular version of the instinct."
 *
 * Every enemy in the city runs the one mind, guide/roam (the utility brain,
 * its tree, its eyes and ears, the street graph). What differs by unit type is
 * how well it uses it: a `Skill` per wave role, every lever a value, so tuning
 * is a value change and never a rewrite. Bodies stay their own (legs, gait,
 * hop, speed, hull): nothing here touches them. The gun's burst, its rounds'
 * weight and how well it follows a moving quarry are levers since #1390.
 *
 * - Officers (the Glaug, role `officer`) and the boss: `FULL`, the kit as it
 *   was before skills, value for value. The rules are used untouched.
 * - The siege walker (the Torrak, role `siege`, #1836): `SIEGE`, a slow
 *   charged shot from its eye, heavy and far apart.
 * - Grunts (the Regult, role `tactical`): `GRUNT`, worse on every lever:
 *   slower to react, worse aim, smaller awareness, less tactical, and quicker
 *   to give up the chase, and then back to its patrol (#697, #790).
 *
 * A foe with no role (the intruder of a run without waves, the power armour
 * with `?pods=off`) has the full kit, as before.
 *
 * Standard; `?skill=off` is the kill switch: every unit gets the officer's
 * profile, today's behaviour after #906. Engine-free, deterministic: a lever
 * that rolls (`spread`, `tactics`) rolls on the roamer's own seeded generator,
 * and only when it is below the full kit's, so the officer's rolls are as they
 * were. Every grunt number is a guess (taste:pacing), not yet seen by David.
 */
import type { BrainTuning } from '../ai/brain';
import type { Role } from '../waves/waves';
import type { AlertTuning } from './alert';
import type { RoamRules, RoamTuning } from './roam';

/** How well one unit type uses the mind. */
export interface Skill {
	/** Reaction: its brain's decisions a second (`BrainTuning.hz`). */
	readonly hz: number;
	/** Reaction: ms of seeing you before it has spotted you (`ALERT.spotMs`). */
	readonly spotMs: number;
	/** Reaction: ms it stands square on before its first burst of a hunt (`ROAM.telegraphMs`). */
	readonly telegraphMs: number;

	/** Aim: how wide of you a hunt's first burst lands, and how much closer each next (`ROAM.firstMiss`, `missStep`), metres. */
	readonly firstMiss: number;
	readonly missStep: number;
	/** Aim: each round lands up to this far off its line, at random, metres; never inside `nearest`. 0: dead on its line. */
	readonly spread: number;
	/** Rate of fire: ms between a hunt's bursts (`ROAM.huntGapMs`). */
	readonly huntGapMs: number;
	/** Its gun (#1390): rounds a burst, havoc's and a hunt's (`ROAM.burstRounds`). */
	readonly burstRounds: number;
	/** Its gun (#1390): what each round drains from the machine's shield, as a share of `DEATH.roundDamage`. */
	readonly roundWeight: number;
	/**
	 * Aim (#1390), 0-1: how much of the quarry's move since the burst opened
	 * each next round follows. 0: the burst walks the line it was laid on,
	 * wherever the quarry has gone since.
	 */
	readonly track: number;

	/** Awareness: how far it sees, a pilot on foot and the machine (`ALERT.sight`), metres. */
	readonly sight: { readonly foot: number; readonly machine: number };
	/** Awareness: its eyes either side of where it faces (`ALERT.cone`), degrees. */
	readonly cone: number;
	/** Awareness: how far it hears, as a share of each noise's earshot (`ALERT.ear`). */
	readonly ear: number;

	/**
	 * Giving up: ms out of sight before it has lost you and goes to look where
	 * it had you (`ALERT.lostMs`), then ms looking there before it gives up
	 * and patrols again (`ALERT.heardMs`). Their sum is its give-up time.
	 */
	readonly lostMs: number;
	readonly heardMs: number;

	/**
	 * Tactics, 0-1: the chance that a decision to hunt, back off or look into
	 * a sound turns it round mid-street toward its best way, rather than
	 * plodding on to the next intersection first. The city mind has no cover
	 * or flanking of its own yet (its `cover` sense is 0); when it does, their
	 * levers belong here.
	 */
	readonly tactics: number;

	/**
	 * Aim (#2353): whether it fires on a quarry it sees only through glass, out
	 * past a building's windows or in at one. False: it watches and closes in,
	 * but holds its fire till it has you in the open. Absent: it fires, as
	 * before. The officer's own shot in at a window is guide/roam `firesThroughGlass`.
	 */
	readonly glassAim?: boolean;

	/**
	 * Speed (#1953, `CLIMB`): its move and turn speed as a share of its body's,
	 * set by its edge. Absent: 1, its body's own.
	 */
	readonly quick?: number;
}

/** The full kit: the officer's, and every unit's with `?skill=off`. ALERT, ROAM and defaultBrainTuning, value for value. */
export const FULL: Skill = {
	hz: 10,
	spotMs: 300,
	telegraphMs: 1600,
	firstMiss: 26,
	missStep: 5,
	spread: 0,
	huntGapMs: 1300,
	burstRounds: 10,
	roundWeight: 1,
	track: 0,
	sight: { foot: 240, machine: 650 },
	cone: 65,
	ear: 1,
	lostMs: 5000,
	heardMs: 9000,
	tactics: 1
};

/** The grunt's: worse on every lever. Taste call (pacing), guesses not yet seen by David. */
export const GRUNT: Skill = {
	// It thinks a third as often, takes over twice as long to know what it saw, and dithers before it fires.
	hz: 4,
	spotMs: 700,
	telegraphMs: 2400,
	// It opens wider than an officer and its rounds scatter a little, but since
	// #1241 (David: "improve the aim of the generic battlepod, but have them
	// shoot slower") it opens closer, walks in faster, scatters less, and
	// rests longer between bursts: before, 34 m / 3 m a burst / 5 m scatter /
	// 1300 ms. Its damage a second on the Veritech comes out a little under.
	firstMiss: 30,
	missStep: 4,
	spread: 2,
	huntGapMs: 1600,
	// Its gun (#1390, David, 2026-12-14: "the battlepod's rounds per burst
	// should be cut in half. The damage of those bullets should be reduced
	// further, aim improved"): 5 rounds a burst, not 10, on the same 70 ms
	// beat and the same rest between bursts; each round drains 0.245 of a
	// shield hit, not 0.35; and its burst follows a moving quarry, where
	// before it walked the line it was laid on while you flew off it.
	burstRounds: 5,
	roundWeight: 0.7,
	track: 1,
	// It sees and hears about two thirds as far, round a narrower arc.
	sight: { foot: 170, machine: 460 },
	cone: 50,
	ear: 0.7,
	// It forgets you in half the time and looks where it had you for under half as long: 6.5 s to give up, not 14.
	lostMs: 2500,
	heardMs: 4000,
	tactics: 0.35,
	// It sees you past the glass but does not know to shoot through it (#2353): it comes round.
	glassAim: false
};

/**
 * The siege walker's (#1836): one heavy shot from its eye, slow to come. It
 * stands square on for 2.6 s before it fires, longer than a grunt (the charge the
 * player reads), fires two rounds a burst that each drain more than a full
 * shield hit, and rests long between. Slow to think and to spot you, close
 * on its first shot. Taste call (pacing): guesses, not yet seen by David.
 */
export const SIEGE: Skill = {
	hz: 4,
	spotMs: 600,
	telegraphMs: 2600,
	firstMiss: 14,
	missStep: 7,
	spread: 1,
	huntGapMs: 3400,
	burstRounds: 2,
	roundWeight: 2.2,
	track: 0.5,
	sight: { foot: 200, machine: 600 },
	cone: 50,
	ear: 0.8,
	lostMs: 4000,
	heardMs: 7000,
	tactics: 0.2
};

/** How well something with no guns sees, and how long it keeps after what it saw: a `Skill`'s awareness on its own. */
export type Senses = Pick<Skill, 'spotMs' | 'sight' | 'cone' | 'ear' | 'lostMs' | 'heardMs'> & {
	/** It notices what is this near all round it, metres (`ALERT.near`). */
	readonly near: number;
};

/**
 * The Invid Scout's (#2895, core/earth/scout): eyes, and a sense for
 * protoculture. It is good up close, over a wide arc, and quick to know what it
 * saw; it is blind past the end of a short street and deaf, since on foot with
 * no engine running eyes are all you hide from. All its `ear` is ever given is
 * the protoculture at work (#2898, earth/feel), never a bang. It keeps
 * after you a while once it has lost you. Taste call (pacing): guesses, not yet
 * seen by David.
 */
export const INVID_SCOUT: Senses = {
	spotMs: 450,
	sight: { foot: 70, machine: 120 },
	cone: 60,
	near: 3.5,
	ear: 1,
	lostMs: 1800,
	heardMs: 40000
};

/**
 * The Invid Soldier's (#3424, core/earth/soldier): eyes that reach the length of a
 * street and ears for what is loud, and no sense at all for protoculture. Slower to
 * be sure than a Scout, and it does not keep at a place it saw nothing more at.
 * Taste call (pacing): guesses, not yet seen by David.
 */
export const INVID_SOLDIER: Senses = {
	spotMs: 500,
	sight: { foot: 95, machine: 140 },
	cone: 60,
	near: 4,
	ear: 1,
	lostMs: 1500,
	heardMs: 15000
};

/**
 * The Invid Shock Trooper's (#3425, core/earth/trooper), up out of the ground: one eye,
 * near the grass, that sees the length of a few yards and is quick about it. Under the
 * ground it has none. Taste call (pacing): guesses, not yet seen by David.
 */
export const INVID_TROOPER: Senses = {
	spotMs: 300,
	sight: { foot: 60, machine: 90 },
	cone: 65,
	near: 5,
	ear: 0,
	lostMs: 1200,
	heardMs: 15000
};

/**
 * The Invid Enforcer's (#3426, core/earth/enforcer): an eye over the low roofs that sees
 * the length of a street and further, slow to be sure of what it sees, and no way of
 * hearing anything. It feels protoculture as the Scout does (earth/feel). It holds on to a
 * place until it has wrecked it. Taste call (pacing): guesses, not yet seen by David.
 */
export const INVID_ENFORCER: Senses = {
	spotMs: 700,
	sight: { foot: 100, machine: 160 },
	cone: 50,
	near: 4,
	ear: 0,
	lostMs: 1500,
	heardMs: 60000
};

/**
 * The pink Royal Command Battloid's (#3432, core/earth/royal): the best eyes of any
 * Invid. What it feels of an engine or a shot, and from how far, is its own module's.
 * Taste call (pacing): guesses, not yet seen by David.
 */
export const INVID_ROYAL_PINK: Senses = {
	spotMs: 350,
	sight: { foot: 150, machine: 260 },
	cone: 75,
	near: 9,
	ear: 1,
	lostMs: 1500,
	heardMs: 45000
};

/** The green one's (#3432): poorer than a Soldier's, so it goes by where the others are. Guesses, not yet seen by David. */
export const INVID_ROYAL_GREEN: Senses = {
	spotMs: 450,
	sight: { foot: 80, machine: 130 },
	cone: 55,
	near: 7,
	ear: 1,
	lostMs: 1200,
	heardMs: 20000
};

/** Each unit type's skill: the profile its wave role runs. */
export type Skills = Readonly<Record<Role, Skill>>;

/** Standard (#909): the Regult a grunt; the Glaug and the boss the full kit. */
export const SKILLS: Skills = {
	tactical: GRUNT,
	officer: FULL,
	armour: FULL,
	boss: FULL,
	siege: SIEGE
};

/** Instinct skill levels (#909, standard). `?skill=off` is the kill switch: every unit the officer's profile. */
export function skillEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('skill')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The foes' edge (#1824, David: "Keep climbing"): past red Miriya's wave 15
 * (core/waves `waveFoes`), every wave's foes carry one more level of it. Their
 * aim stays their type's (#2200, #2252); their rounds' weight climbs from the
 * first level and never stops, so a pilot with every upgrade still meets a
 * wave that gets him. (Speed is `CLIMB`; hull, core/waves `HULL`, comes later.)
 * Taste call (taste:pacing): every number a guess, not yet seen by David.
 */
export const EDGE = {
	/** Each level adds this share of a round's weight to its rounds, without a ceiling. */
	weightStep: 0.03
} as const;

/**
 * The sharpest a foe's mind gets (#1824): an ace's reaction, aim and eyes.
 * The brain's rate stays near the officer's: it is the AI's step cost (`npm run ai:bench`).
 */
export const SHARPEST: Omit<Skill, 'roundWeight'> = {
	hz: 12,
	spotMs: 150,
	telegraphMs: 900,
	firstMiss: 14,
	missStep: 7,
	spread: 0,
	huntGapMs: 950,
	burstRounds: 12,
	track: 0.6,
	sight: { foot: 300, machine: 800 },
	cone: 80,
	ear: 1.3,
	lostMs: 8000,
	heardMs: 13000,
	tactics: 1
};

/**
 * The endless climb's order (#1953, David: "We can give them speed, shields,
 * aim, and health"): rounds' weight first (`EDGE`, from edge 1; aim stays per type, #2252),
 * then speed, then a refilling shield on the green Raus and the boss
 * (core/combat/foeShield `EDGE_SHIELD`, edge 5 to 10), then health (core/waves
 * `HULL`, from edge 6). Speed climbs over edge levels `from` to `full`, to
 * `most` more move and turn speed, and holds there. `?climb=off` (`sim`,
 * `climbEnabled`) turns off the speed and shield steps. Taste call
 * (taste:pacing): every number a guess, not yet seen by David.
 */
export const CLIMB = { from: 3, full: 8, most: 0.25 } as const;

/** Its move and turn speed's share at edge level `edge` (#1953): 1 below `CLIMB.from`, `1 + most` from `full`. */
export function quickness(edge: number, t: typeof CLIMB = CLIMB): number {
	const e = Math.floor(edge);
	if (e < t.from) return 1;
	return 1 + t.most * Math.min(1, (e - t.from + 1) / (t.full - t.from + 1));
}

/** `?climb=off` (#1953): the kill switch for the endless climb's speed and shield steps. A `sim` switch: it changes the rules. On otherwise. */
export function climbEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('climb')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Red Miriya's mind under gradual arrivals (#2200): the ace's reaction, aim and
 * awareness (`SHARPEST`) from her first wave, with standard round weight.
 */
export const MIRIYA: Skill = { ...SHARPEST, roundWeight: FULL.roundWeight };

const SHARPENED = new WeakMap<Skill, Map<number, Skill>>();

/**
 * `skill` at edge level `edge` (#1824): itself at 0; made once per skill and
 * level. Its reaction, aim and awareness stay fixed at `skill`'s own profile
 * (#2200, the only way since #2252); its rounds' weight climbs, and with
 * `climb` (#1953, unless `?climb=off`) it is quicker too (`CLIMB`).
 */
export function sharpen(skill: Skill, edge: number, climb = true): Skill {
	const e = Math.max(0, Math.floor(edge));
	if (e === 0) return skill;
	let made = SHARPENED.get(skill);
	if (!made) {
		made = new Map();
		SHARPENED.set(skill, made);
	}
	const key = climb ? e : -e;
	let out = made.get(key);
	if (!out) {
		const quick = climb ? quickness(e) * (skill.quick ?? 1) : (skill.quick ?? 1);
		out = {
			...skill,
			roundWeight: skill.roundWeight * (1 + EDGE.weightStep * e),
			...(quick !== 1 ? { quick } : {})
		};
		made.set(key, out);
	}
	return out;
}

/**
 * The skill a foe of `role` runs under `rules`: the full kit with skills off,
 * or without a role; sharpened by its `edge` (#1824), when it has one. Red
 * Miriya (`role === 'boss'` and not `ace`, #2200) runs `MIRIYA` (`SHARPEST`)
 * from her first wave.
 */
export function skillOf(rules: RoamRules, role: Role | undefined, edge = 0, ace = false): Skill {
	const base =
		rules.skill && role === 'boss' && !ace ? MIRIYA : (role && rules.skill?.[role]) || FULL;
	return sharpen(base, edge, rules.climb !== false);
}

/** The rules as one unit type runs them: its own reaction, aim and awareness; and its two rolling levers. */
export interface Skilled {
	readonly rules: RoamRules;
	readonly spread: number;
	readonly tactics: number;
	/** Its rounds' weight on the shield (#1390, `Skill.roundWeight`). */
	readonly roundWeight: number;
	/** How well its burst follows a moving quarry (#1390, `Skill.track`). */
	readonly track: number;
	/** Whether it fires on a quarry it sees only through glass (#2353, `Skill.glassAim`). */
	readonly glassAim: boolean;
}

const MADE = new WeakMap<RoamRules, Map<Skill, Skilled>>();

/**
 * `rules` with `role`'s skill applied, at its `edge` (#1824). The full kit returns `rules` itself,
 * untouched (so a tuned table, `deadlyRoam` or a test's rules are exactly
 * as given). Made once per rules and skill: asked for by every foe every step.
 */
export function skilled(rules: RoamRules, role: Role | undefined, edge = 0, ace = false): Skilled {
	const skill = skillOf(rules, role, edge, ace);
	let made = MADE.get(rules);
	if (!made) {
		made = new Map();
		MADE.set(rules, made);
	}
	let out = made.get(skill);
	if (!out) {
		out =
			skill === FULL
				? { rules, spread: 0, tactics: 1, roundWeight: 1, track: 0, glassAim: true }
				: apply(rules, skill);
		made.set(skill, out);
	}
	return out;
}

function apply(rules: RoamRules, s: Skill): Skilled {
	const tuning: RoamTuning = quicken(
		{
			...rules.tuning,
			telegraphMs: s.telegraphMs,
			firstMiss: s.firstMiss,
			missStep: s.missStep,
			huntGapMs: s.huntGapMs,
			burstRounds: s.burstRounds
		},
		s.quick ?? 1
	);
	const brain: BrainTuning = { ...rules.brain, hz: s.hz };
	const alert: AlertTuning | null = rules.alert
		? {
				...rules.alert,
				spotMs: s.spotMs,
				sight: s.sight,
				cone: s.cone,
				ear: s.ear,
				lostMs: s.lostMs,
				heardMs: s.heardMs
			}
		: null;
	return {
		rules: { ...rules, tuning, brain, alert },
		spread: s.spread,
		tactics: s.tactics,
		roundWeight: s.roundWeight,
		track: s.track,
		glassAim: s.glassAim !== false
	};
}

/**
 * `t` moving and turning `k` times as fast (#1953, `CLIMB`): its speeds by
 * action flying and on its legs, its charge, its acceleration (so it reaches
 * them as soon), and its turn's lag. 1: `t` itself.
 */
function quicken(t: RoamTuning, k: number): RoamTuning {
	if (!(k > 0) || k === 1) return t;
	const by = <T extends Record<string, number>>(o: T): T =>
		Object.fromEntries(Object.entries(o).map(([a, v]) => [a, v * k])) as T;
	return {
		...t,
		speed: by(t.speed),
		accel: t.accel * k,
		turnTau: t.turnTau / k,
		charge: { ...t.charge, speed: t.charge.speed * k },
		legs: { ...t.legs, speed: by(t.legs.speed), charge: t.legs.charge * k }
	};
}
