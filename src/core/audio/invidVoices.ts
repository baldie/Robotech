/**
 * The three voices the Invid could have (#3433), for David to choose from by
 * playing: `?invidvoice=crab|walker|hive`. Each has every sound a Scout makes,
 * several takes of each, made in code by ./invidSynth. Nothing here is a
 * recording, and nothing is from the show or a game.
 *
 * - **Crab**: dry shell and wet joints. Hard quick clicks, a chitter.
 * - **Walker**: cold machinery with an animal's gait. Air, metal, servos.
 * - **Hive**: one low voice under all they do, that rises when it finds you.
 *
 * Every voice is as loud as the others, sound for sound (`LOUD`), so he picks the
 * sound and not the volume. Engine-free: ./invid says what is heard and when,
 * src/ui/invidAudio plays it.
 *
 * Taste call (taste:audio): all of it is a guess, not yet heard by David. If he
 * brings recordings, they win: `INVID_VOICES` is the one place a sound is made.
 */
import {
	dies,
	glide,
	levelled,
	looped,
	swell,
	synth,
	type Band,
	type Mode,
	type Synth
} from './invidSynth';
import type { InvidVoice } from './invidPick';

/** What is played once. `raise` is the claw going up: the one that means move. */
export type InvidSound =
	'step' | 'notice' | 'raise' | 'swipe' | 'hurt' | 'down' | 'lift' | 'land' | 'lost';
/** What goes on: one in the air, the many too far off to be heard one by one, and (Hive) its moan. */
export type InvidLoop = 'fly' | 'crowd' | 'moan';

/** How loud each is beside it (./invidSynth `loudness`, dB), in every voice. The warning is the loudest. */
export const LOUD: Readonly<Record<InvidSound | InvidLoop, number>> = {
	step: -25,
	notice: -15,
	raise: -11.5,
	swipe: -13,
	hurt: -17,
	down: -14,
	lift: -19,
	land: -19,
	lost: -21,
	fly: -24,
	crowd: -23,
	moan: -27
};

/** How many of each are made. They take turns. */
export const TAKES: Readonly<Record<InvidSound, number>> = {
	step: 5,
	notice: 3,
	raise: 3,
	swipe: 3,
	hurt: 3,
	down: 3,
	lift: 2,
	land: 2,
	lost: 3
};

/** Seconds into `swipe` that the claw lands: as long as it is on its way (earth/scout `SCOUT.claw.swipeMs`). */
export const SWIPE_LANDS_S = 0.11;
/** Seconds of a loop's end laid over its start. */
const FADE_S = 0.5;

/** One sound: how long, and what makes it. Its takes differ by `s.rnd`. */
interface Recipe {
	readonly seconds: number;
	readonly make: (s: Synth) => void;
}
type Recipes = Readonly<Record<InvidSound | 'fly' | 'crowd', Recipe>> & {
	readonly moan?: Recipe;
};

/** Within `by` of 1, either side. */
const about = (s: Synth, by: number) => 1 + (s.rnd() * 2 - 1) * by;
const scaled = (modes: readonly Mode[], by: number): Mode[] =>
	modes.map(([hz, d, a]) => [hz * by, d, a]);

// ---- Crab ----

/** The tip of a leg on the ground: small, hard and dry. */
const TIP: readonly Mode[] = [
	[1750, 0.007, 0.7],
	[2900, 0.005, 1],
	[4300, 0.003, 0.6]
];
/** Its shell: hollow, no metal in it. */
export const SHELL: readonly Mode[] = [
	[520, 0.022, 1],
	[910, 0.016, 0.8],
	[1640, 0.01, 0.6],
	[2700, 0.006, 0.4]
];
/** What its throat clicks with. */
const CHIT: readonly Mode[] = [
	[1300, 0.009, 1],
	[2350, 0.007, 0.9],
	[3600, 0.004, 0.5]
];

const CRAB: Recipes = {
	// Three tips down, none together, and a joint working.
	step: {
		seconds: 0.17,
		make(s) {
			const p = about(s, 0.12);
			let t = 0.002;
			for (const g of [1, 0.6, 0.8]) {
				s.ring(t, scaled(TIP, p * about(s, 0.1)), g * 0.5, 0.9);
				s.ring(t, scaled(SHELL, p), g * 0.12, 0);
				t += 0.028 + s.rnd() * 0.022;
			}
			s.noise(0.02, 0.12, [[glide(700 * p, 1500 * p), 5, 0.1]], swell(0.3, 0.6));
		}
	},
	// A chitter that gets quicker and higher, plates scraping under it.
	notice: {
		seconds: 0.95,
		make(s) {
			const p = about(s, 0.07);
			s.rattle(0, 0.32, glide(16, 30), CHIT, 0.5, p * 0.8);
			s.rattle(0.36, 0.52, glide(26, 62), CHIT, swell(0.5, 0.12), (u) => p * (0.95 + 0.55 * u));
			s.noise(0.3, 0.6, [[glide(1800, 3600), 6, 0.25]], swell(0.6, 0.15));
		}
	},
	// Shell bent till it cracks: strikes running together into a creak that climbs.
	raise: {
		seconds: 0.45,
		make(s) {
			const p = about(s, 0.05);
			s.rattle(
				0,
				0.38,
				glide(55, 210),
				SHELL,
				(u) => 0.25 + 0.75 * u,
				(u) => p * (1 + 1.1 * u)
			);
			s.noise(0, 0.38, [[glide(1100 * p, 3400 * p), 7, 0.7]], (u) => 0.2 + u * 0.8);
			s.ring(0.385, scaled(CHIT, 1.25 * p), 1.4, 1.2);
			s.ring(0.4, scaled(SHELL, 1.5 * p), 1.1, 0.8);
		}
	},
	// Down through the air, and shut like a trap.
	swipe: {
		seconds: 0.42,
		make(s) {
			const p = about(s, 0.08);
			const hit = SWIPE_LANDS_S;
			s.noise(0, hit, [[glide(900, 3000), 2, 0.35]], (u) => u * u);
			s.ring(hit, scaled(SHELL, 0.62 * p), 1.5, 1.6, 0.006);
			s.ring(hit + 0.012, scaled(CHIT, 0.8 * p), 0.9, 0.8);
			s.ring(hit, [[120, 0.06, 1]], 0.8, 0);
			s.noise(hit, 0.28, [[glide(2400, 700), 1.2, 0.5]], dies(7));
			s.rattle(hit + 0.05, 0.18, 45, TIP, dies(3));
		}
	},
	// A dull crack in the plate, and it hisses.
	hurt: {
		seconds: 0.3,
		make(s) {
			const p = about(s, 0.1);
			s.ring(0.001, scaled(SHELL, 0.8 * p), 1.3, 1, 0.005);
			s.ring(0.02, scaled(SHELL, 1.1 * p), 0.6, 0.5);
			s.noise(0.03, 0.24, [[glide(3200 * p, 1700 * p), 5, 0.5]], dies(4));
			s.rattle(0.05, 0.18, glide(75, 40), CHIT, dies(3), glide(1.4, 0.9));
		}
	},
	// The shell goes in pieces, slower and slower, and something runs out of it.
	down: {
		seconds: 1.6,
		make(s) {
			const p = about(s, 0.06);
			s.ring(0.001, scaled(SHELL, 0.55 * p), 1.8, 2, 0.01);
			s.ring(0.001, [[95, 0.12, 1]], 1, 0);
			s.noise(0, 0.35, [[glide(1800, 400), 0.9, 1]], dies(6));
			s.rattle(0.05, 0.75, glide(48, 9), SHELL, dies(2.2), glide(1.3 * p, 0.7 * p));
			s.rattle(0.3, 0.7, glide(30, 8), CHIT, dies(2.5), glide(1, 0.5));
			s.noise(0.25, 1.3, [[glide(3800, 1900), 1.6, 0.3]], (u) => dies(3)(u) * Math.min(1, u * 8));
		}
	},
	// Wing cases open and start to beat.
	lift: {
		seconds: 0.8,
		make(s) {
			const p = about(s, 0.06);
			s.ring(0.002, SHELL, 0.7);
			s.rattle(0.06, 0.72, glide(28 * p, 120 * p), SHELL, swell(0.8, 0.15), glide(0.9, 1.5));
			s.noise(0.06, 0.72, [[glide(700, 2600), 2, 0.5]], swell(0.85, 0.12));
		}
	},
	land: {
		seconds: 0.4,
		make(s) {
			s.ring(0.002, scaled(SHELL, 0.6 * about(s, 0.08)), 1, 1, 0.006);
			s.rattle(0.02, 0.16, 48, TIP, dies(1.5));
			s.noise(0.01, 0.3, [[glide(1500, 600), 1.2, 0.35]], dies(5));
		}
	},
	// Two clicks and a third, higher: where?
	lost: {
		seconds: 0.62,
		make(s) {
			const p = about(s, 0.08);
			const gap = 0.17 + s.rnd() * 0.05;
			s.rattle(0, 0.05, 48, CHIT, 0.7, 0.75 * p);
			s.rattle(gap, 0.05, 48, CHIT, 0.7, 0.75 * p);
			s.rattle(gap * 2 + 0.05, 0.12, 60, CHIT, swell(0.3, 0.4), glide(0.95 * p, 1.5 * p));
		}
	},
	// Wing cases, never quite even.
	fly: {
		seconds: 3 + FADE_S,
		make(s) {
			const beat = (u: number) => 0.75 + 0.25 * Math.sin(u * 2 * Math.PI * 9.3);
			s.rattle(0, 3 + FADE_S, (u) => 74 + 9 * Math.sin(u * 2 * Math.PI * 4), SHELL, beat, 1.05);
			s.noise(0, 3 + FADE_S, [[1500, 1.5, 0.35]], beat);
		}
	},
	// Hundreds of tips, softer than one of them.
	crowd: {
		seconds: 4 + FADE_S,
		make(s) {
			const len = 4 + FADE_S;
			const surge = (u: number) => 0.6 + 0.4 * Math.sin(u * 2 * Math.PI * 3.3);
			s.rattle(0, len, 34, TIP, surge, 0.8);
			s.rattle(0, len, 21, SHELL, (u) => 0.45 * surge(1 - u), 0.9);
			s.noise(0, len, [[1200, 1, 0.12]], surge);
		}
	}
};

// ---- Walker ----

/** A foot of it: thin plate on a strut, that does ring. */
export const PLATE: readonly Mode[] = [
	[330, 0.045, 0.8],
	[890, 0.06, 1],
	[1490, 0.045, 0.7],
	[2380, 0.03, 0.45],
	[3870, 0.015, 0.3]
];
const TOOTH: readonly Mode[] = [
	[2100, 0.004, 1],
	[3300, 0.003, 0.7]
];
/** Air let go through a valve. */
export const AIR: readonly Band[] = [
	[4200, 1, 0.5],
	[7000, 1.4, 0.4]
];

const WALKER: Recipes = {
	// A servo, a plate down, and the valve after it.
	step: {
		seconds: 0.26,
		make(s) {
			const p = about(s, 0.08);
			s.tone(0, 0.055, glide(420 * p, 760 * p), swell(0.3, 0.3), 0.8);
			s.ring(0.05, scaled(PLATE, p), 0.9, 0.6);
			s.ring(0.085 + s.rnd() * 0.015, scaled(PLATE, 1.18 * p), 0.45, 0.4);
			s.noise(0.09, 0.15, AIR, dies(4));
		}
	},
	// A horn in its chest barks twice, the second up, and it blows out air.
	notice: {
		seconds: 1,
		make(s) {
			const p = about(s, 0.05);
			const horn: readonly Band[] = [
				[620, 2.5, 1],
				[1500, 4, 0.8],
				[2700, 5, 0.4]
			];
			const metal = { rough: 0.05, breath: 0.05 };
			s.throat(0, 0.2, glide(150 * p, 165 * p), horn, swell(0.06, 0.2), metal);
			s.throat(0.27, 0.5, glide(190 * p, 330 * p), horn, swell(0.05, 0.25), metal);
			s.tone(0.27, 0.5, glide(570 * p, 990 * p), (u) => 0.25 * swell(0.1, 0.3)(u), 0.6);
			s.noise(0.72, 0.28, AIR, dies(3));
		}
	},
	// A motor wound up past what it likes, its ratchet going by.
	raise: {
		seconds: 0.45,
		make(s) {
			const p = about(s, 0.04);
			s.tone(0, 0.42, glide(480 * p, 1900 * p), (u) => 0.35 + 0.65 * u, 1);
			s.tone(0, 0.42, glide(487 * p, 1960 * p), (u) => 0.2 + 0.5 * u, 0.6);
			s.rattle(0, 0.42, glide(38, 95), TOOTH, (u) => 0.8 + u);
			s.ring(0.425, scaled(PLATE, 1.6), 1.2, 1);
		}
	},
	// The valve lets go and a ton of plate comes down.
	swipe: {
		seconds: 0.5,
		make(s) {
			const p = about(s, 0.06);
			const hit = SWIPE_LANDS_S;
			s.noise(0, hit + 0.02, AIR, 0.8);
			s.ring(hit, scaled(PLATE, 0.6 * p), 1.6, 1.5, 0.006);
			s.ring(hit + 0.02, scaled(PLATE, 0.83 * p), 0.8, 0.5);
			s.ring(hit, [[105, 0.07, 1]], 0.9, 0);
			s.noise(hit, 0.2, [[glide(1800, 500), 1, 0.6]], dies(6));
			s.noise(hit + 0.14, 0.22, AIR, (u) => 0.35 * dies(3)(u));
		}
	},
	// Rung, and a motor in it slips.
	hurt: {
		seconds: 0.36,
		make(s) {
			const p = about(s, 0.1);
			s.ring(0.001, scaled(PLATE, 1.25 * p), 1.4, 1.2);
			s.tone(0.03, 0.22, glide(1150 * p, 520 * p), (u) => 0.45 * dies(3)(u), 1);
			s.rattle(0.03, 0.2, 60, TOOTH, dies(3));
		}
	},
	// It runs down: motor, plates, and the last of its air.
	down: {
		seconds: 1.7,
		make(s) {
			const p = about(s, 0.05);
			s.ring(0.001, scaled(PLATE, 0.55 * p), 2, 2, 0.01);
			s.noise(0, 0.35, [[glide(1600, 350), 0.9, 1.1]], dies(6));
			s.tone(0.05, 1.1, glide(980 * p, 95), (u) => 0.55 * dies(1.6)(u), 1);
			for (const t of [0.22, 0.41, 0.52, 0.8])
				s.ring(t + s.rnd() * 0.05, scaled(PLATE, 0.6 + s.rnd() * 0.5), 0.8 * (1.1 - t), 0.6);
			s.noise(0.5, 1.2, AIR, (u) => 0.8 * dies(3)(u) * Math.min(1, u * 6));
		}
	},
	// A small turbine catches.
	lift: {
		seconds: 0.85,
		make(s) {
			const p = about(s, 0.05);
			s.rattle(0, 0.12, 40, TOOTH, 0.8);
			s.tone(0.05, 0.8, glide(260 * p, 980 * p), swell(0.8, 0.12), 0.7);
			s.noise(0.1, 0.75, [[glide(600, 2400), 1.2, 0.8]], swell(0.9, 0.1));
		}
	},
	land: {
		seconds: 0.45,
		make(s) {
			const p = about(s, 0.07);
			s.ring(0.002, scaled(PLATE, 0.7 * p), 1.1, 0.9);
			s.ring(0.05, scaled(PLATE, 0.92 * p), 0.7, 0.5);
			s.noise(0.08, 0.32, AIR, dies(3));
		}
	},
	// Its head goes one way and the other.
	lost: {
		seconds: 0.7,
		make(s) {
			const p = about(s, 0.07);
			s.tone(0, 0.18, glide(620 * p, 430 * p), (u) => 0.6 * swell(0.15, 0.25)(u), 0.9);
			s.ring(0.19, scaled(TOOTH, 0.7), 0.7);
			s.tone(0.34, 0.22, glide(430 * p, 820 * p), (u) => 0.6 * swell(0.15, 0.25)(u), 0.9);
			s.ring(0.57, scaled(TOOTH, 0.7), 0.7);
		}
	},
	fly: {
		seconds: 3 + FADE_S,
		make(s) {
			const len = 3 + FADE_S;
			const hunt = (u: number) => 1 + 0.05 * Math.sin(u * 2 * Math.PI * 5.5);
			const flutter = (u: number) => 0.8 + 0.2 * Math.sin(u * 2 * Math.PI * 31);
			s.tone(0, len, (u) => 610 * hunt(u), 0.22, 0.8);
			s.noise(0, len, [[900, 1, 0.8] as const, [2600, 1.2, 0.5] as const], flutter);
		}
	},
	// A yard full of plates and valves.
	crowd: {
		seconds: 4 + FADE_S,
		make(s) {
			const len = 4 + FADE_S;
			const surge = (u: number) => 0.6 + 0.4 * Math.sin(u * 2 * Math.PI * 3.3);
			s.rattle(0, len, 15, PLATE, surge, 0.95);
			s.rattle(0, len, 13, TOOTH, 0.7);
			s.noise(0, len, AIR, (u) => 0.2 + 0.25 * Math.abs(Math.sin(u * 2 * Math.PI * 7)));
		}
	}
};

// ---- Hive ----

/** An open throat, a closed one, and a scream: where a voice is loud. */
export const OH: readonly Band[] = [
	[430, 5, 1],
	[820, 7, 0.7],
	[2300, 8, 0.14]
];
export const AH: readonly Band[] = [
	[720, 5, 1],
	[1180, 7, 0.8],
	[2600, 8, 0.3]
];
export const EE: readonly Band[] = [
	[900, 3, 0.9],
	[2100, 5, 1],
	[3200, 6, 0.6]
];
/** A soft foot. */
export const PAD: readonly Mode[] = [
	[170, 0.03, 1],
	[390, 0.018, 0.7],
	[760, 0.012, 0.5]
];

const HIVE: Recipes = {
	// Something soft put down with care.
	step: {
		seconds: 0.24,
		make(s) {
			const p = about(s, 0.12);
			s.ring(0.004, scaled(PAD, p), 0.8, 0.15, 0.008);
			s.noise(0, 0.1, [[glide(1700 * p, 800 * p), 1.4, 1.3]], dies(4));
			s.ring(0.09, scaled(PAD, 1.2 * p), 0.45, 0.1, 0.008);
			s.noise(0.085, 0.13, [[glide(1400 * p, 700 * p), 1.4, 0.9]], dies(4));
		}
	},
	// The moan opens and climbs.
	notice: {
		seconds: 1.35,
		make(s) {
			const p = about(s, 0.05);
			const rises = (u: number) => p * (118 + 150 * u * u * (3 - 2 * u));
			const wail = { rough: 0.5, breath: 0.25 };
			s.throat(0, 1.33, rises, AH, swell(0.25, 0.25), wail);
			s.throat(0.05, 1.28, (u) => rises(u) * 1.03, OH, swell(0.3, 0.3), wail);
			s.throat(0.45, 0.88, (u) => rises(0.35 + 0.65 * u) * 1.5, EE, swell(0.5, 0.3), wail);
		}
	},
	// Breath dragged in over a throat that is already screaming.
	raise: {
		seconds: 0.45,
		make(s) {
			const p = about(s, 0.05);
			const shriek = { rough: 0.7, breath: 0.6 };
			s.throat(0, 0.44, glide(230 * p, 680 * p), EE, (u) => 0.35 + 0.65 * u, shriek);
			s.throat(0, 0.44, glide(158 * p, 455 * p), AH, (u) => 0.3 + 0.4 * u, shriek);
			s.noise(0, 0.43, [[glide(1300, 3600), 3, 0.7]], (u) => 0.2 + 0.8 * u);
		}
	},
	// All of it let out at once, and the weight behind it.
	swipe: {
		seconds: 0.5,
		make(s) {
			const p = about(s, 0.07);
			const hit = SWIPE_LANDS_S;
			const bark = { rough: 0.9, breath: 0.8 };
			s.noise(0, hit, [[glide(700, 2200), 2, 0.5]], (u) => u * u);
			s.throat(hit - 0.02, 0.34, glide(330 * p, 120 * p), AH, dies(4), bark);
			s.ring(hit, [[95, 0.07, 1] as const, [240, 0.04, 0.8] as const], 1.4, 0.8, 0.008);
			s.noise(hit, 0.24, [[glide(1500, 450), 1, 0.9]], dies(6));
		}
	},
	// It yelps.
	hurt: {
		seconds: 0.34,
		make(s) {
			const p = about(s, 0.1);
			s.ring(0.001, scaled(PAD, 1.6), 1, 0.8, 0.005);
			s.throat(0.015, 0.3, glide(520 * p, 240 * p), AH, dies(3.5), { rough: 0.6, breath: 0.4 });
		}
	},
	// The voice goes down and down, and leaves only breath.
	down: {
		seconds: 1.8,
		make(s) {
			const p = about(s, 0.05);
			s.ring(0.001, [[90, 0.12, 1] as const, [260, 0.06, 0.8] as const], 1.5, 1.2, 0.01);
			s.noise(0, 0.3, [[glide(1400, 350), 0.9, 1.1]], dies(6));
			const dying = { rough: 0.9, breath: 0.6 };
			s.throat(0.04, 1.5, glide(360 * p, 72 * p), AH, dies(1.8), dying);
			s.throat(0.04, 1.3, glide(243 * p, 60 * p), OH, dies(1.6), dying);
			s.noise(0.6, 1.2, [[glide(900, 500), 1.6, 0.6]], swell(0.3, 0.6));
		}
	},
	// A note held in, let up off the ground.
	lift: {
		seconds: 0.9,
		make(s) {
			const p = about(s, 0.05);
			const hum = { rough: 0.35, breath: 0.35 };
			s.throat(0, 0.88, glide(92 * p, 205 * p), OH, swell(0.7, 0.15), hum);
			s.noise(0.1, 0.78, [[glide(500, 1500), 1.5, 0.6]], swell(0.8, 0.15));
		}
	},
	land: {
		seconds: 0.45,
		make(s) {
			const p = about(s, 0.08);
			s.ring(0.002, PAD, 1.2, 0.3, 0.01);
			s.noise(0, 0.2, [[glide(1000, 400), 1.1, 0.8]], dies(5));
			s.throat(0.03, 0.34, glide(170 * p, 110 * p), OH, dies(3), { rough: 0.7, breath: 0.5 });
		}
	},
	// A small sound with a question in it.
	lost: {
		seconds: 0.75,
		make(s) {
			const p = about(s, 0.07);
			const ask = { rough: 0.35, breath: 0.3 };
			s.throat(0, 0.22, glide(150 * p, 135 * p), OH, swell(0.2, 0.4), ask);
			s.throat(0.3, 0.42, glide(140 * p, 255 * p), OH, swell(0.25, 0.4), ask);
		}
	},
	fly: {
		seconds: 3 + FADE_S,
		make(s) {
			const len = 3 + FADE_S;
			const throb = (u: number) => 0.7 + 0.3 * Math.sin(u * 2 * Math.PI * 16);
			const drift = (u: number) => 128 + 9 * Math.sin(u * 2 * Math.PI * 3.5);
			s.throat(0, len, drift, OH, throb, { rough: 0.3, breath: 0.5 });
			s.noise(0, len, [[900, 1, 0.45]], throb);
		}
	},
	// Four of them, no two on a note, none in step.
	crowd: {
		seconds: 3.4 + FADE_S,
		make(s) {
			const len = 3.4 + FADE_S;
			[96, 109, 131, 148].forEach((hz, k) => {
				const turn = s.rnd() * 6;
				const bends = (u: number) => hz * (1 + 0.07 * Math.sin(u * 2 * Math.PI * (2 + k) + turn));
				const comes = (u: number) =>
					0.5 + 0.45 * Math.sin(u * 2 * Math.PI * (1.5 + k * 0.7) + turn * 2);
				s.throat(0, len, bends, k % 2 ? AH : OH, comes, { rough: 0.55, breath: 0.4 });
			});
			s.noise(0, len, [[600, 1, 0.15]], 1);
		}
	},
	// Under all it does. ./invid winds it up as it finds you.
	moan: {
		seconds: 3.4 + FADE_S,
		make(s) {
			const len = 3.4 + FADE_S;
			const bends = (u: number) =>
				104 * (1 + 0.09 * Math.sin(u * 2 * Math.PI * 1.6) + 0.03 * Math.sin(u * 2 * Math.PI * 5.3));
			const comes = (u: number) => 0.65 + 0.35 * Math.sin(u * 2 * Math.PI * 2.4 + 1);
			s.throat(0, len, bends, OH, comes, { rough: 0.6, breath: 0.35 });
			s.throat(
				0,
				len,
				(u) => bends(u) * 1.49,
				AH,
				(u) => 0.8 * comes(1 - u),
				{
					rough: 0.6,
					breath: 0.3
				}
			);
		}
	}
};

/** Each voice's recipes. A recording of David's would take a sound's place here. */
export const INVID_VOICES: Readonly<Record<InvidVoice, Recipes>> = {
	crab: CRAB,
	walker: WALKER,
	hive: HIVE
};

const LOOPS: readonly InvidLoop[] = ['fly', 'crowd', 'moan'];
export const SOUNDS = Object.keys(TAKES) as readonly InvidSound[];

/** One buffer to make: `take` of a sound, or a loop. */
export interface Made {
	readonly name: InvidSound | InvidLoop;
	readonly take: number;
	/** Makes it: a few ms of work. */
	readonly pcm: () => Float32Array;
}

/** Everything `voice` needs, the warning and the steps first. */
export function voiceParts(voice: InvidVoice): readonly Made[] {
	const recipes = INVID_VOICES[voice];
	const once = SOUNDS.flatMap((name) =>
		Array.from({ length: TAKES[name] }, (_, take): Made => ({
			name,
			take,
			pcm: () => {
				const { seconds, make } = recipes[name];
				const s = synth(seconds, 3433 + SOUNDS.indexOf(name) * 97 + take * 7919);
				make(s);
				return levelled(s.pcm, LOUD[name]);
			}
		}))
	);
	const loops = LOOPS.flatMap((name): Made[] => {
		const recipe = recipes[name];
		if (!recipe) return [];
		const pcm = () => {
			const s = synth(recipe.seconds, 3433 + name.length);
			recipe.make(s);
			return levelled(looped(s.pcm, FADE_S), LOUD[name], true);
		};
		return [{ name, take: 0, pcm }];
	});
	const first = (m: Made) => (m.name === 'raise' ? 0 : m.name === 'step' ? 1 : 2);
	return [...once, ...loops].sort((a, b) => first(a) - first(b));
}
