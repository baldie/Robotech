/**
 * How the Scouts are heard (#3433), whichever voice they have (./invidVoices):
 * which of what they did is played, how loud, from which side, and what goes on
 * under it. Engine-free; src/ui/invidAudio plays what this says.
 *
 * - **From where it is.** Quieter with distance, on the side it is on, and dull
 *   through walls (./muffle) as the rest of the outside is.
 * - **Warnings come first.** The claw going up has voices of its own that nothing
 *   else can take, and all the rest drops back while it sounds.
 * - **A crowd is not mush.** The nearest few are heard foot by foot; the others
 *   are one sound behind them, louder the more and the nearer they are.
 *
 * It reads core/earth/invidActs and the Scouts' records, and changes nothing.
 *
 * Taste call (taste:audio): every distance, level and number here is a guess,
 * not yet heard by David.
 */
import { isDown } from '../combat/damage';
import type { InvidAct } from '../earth/invidActs';
import type { Scout } from '../earth/scout';
import type { Vec3 } from '../math';
import { alarmVoice } from './carAlarm';
import type { Ear } from './intruder';
import { INVID_ALERT, INVID_ALERT_IDLE, stepInvidAlert, type InvidAlertState } from './invidAlert';
import type { InvidVoice } from './invidPick';
import { SOUNDS, TAKES, type InvidLoop, type InvidSound } from './invidVoices';

interface Carries {
	/** At its full level this near (m), then half with each doubling of that... */
	readonly near: number;
	/** ...and gone by this far (m). */
	readonly far: number;
	/** How many sound at once. */
	readonly voices: { readonly desktop: number; readonly lowPower: number };
	/** Two closer together than this (ms) are one. */
	readonly gapMs: number;
}

export const INVID_HEARD = {
	sounds: {
		step: { near: 5, far: 75, voices: { desktop: 6, lowPower: 4 }, gapMs: 25 },
		// Only `voices` counts here: how far it carries, and how often, is `INVID_ALERT`'s (#3692).
		notice: {
			near: 10,
			far: 160,
			voices: { desktop: 1, lowPower: 1 },
			gapMs: INVID_ALERT.cooldownMs
		},
		// The claw reaches 3.3 m: one that can touch you is always at its full level.
		raise: { near: 7, far: 60, voices: { desktop: 3, lowPower: 2 }, gapMs: 70 },
		swipe: { near: 6, far: 80, voices: { desktop: 2, lowPower: 2 }, gapMs: 60 },
		hurt: { near: 10, far: 140, voices: { desktop: 2, lowPower: 1 }, gapMs: 80 },
		down: { near: 12, far: 220, voices: { desktop: 3, lowPower: 2 }, gapMs: 60 },
		lift: { near: 7, far: 110, voices: { desktop: 2, lowPower: 1 }, gapMs: 150 },
		land: { near: 7, far: 90, voices: { desktop: 2, lowPower: 1 }, gapMs: 80 },
		lost: { near: 7, far: 70, voices: { desktop: 1, lowPower: 1 }, gapMs: 400 }
	} satisfies Record<InvidSound, Carries>,
	loops: {
		fly: { near: 7, far: 120 },
		crowd: { near: 8, far: 110 },
		moan: { near: 6, far: 80 }
	} satisfies Record<InvidLoop, Pick<Carries, 'near' | 'far'>>,
	/** This many are heard foot by foot, the nearest. */
	singles: { desktop: 5, lowPower: 3 },
	/** Flying ones, and moaning ones, heard at once. */
	aloft: 2,
	moaning: 2,
	/** However many they are, the ones behind are no louder together than this many right by you. */
	crowdMost: 1.4,
	/** One slower than this (m/s) makes no noise with its feet. */
	still: 0.5,
	/** While a claw goes up near you, all the rest is this share of itself, for this long (ms). */
	duck: { to: 0.45, ms: 450 },
	/** Its pitch, either way of itself: no two alike. */
	jitter: 0.05,
	/** Hive's moan: how loud and how high, unaware, looking for you, and with you in its sight. */
	moan: {
		unaware: { gain: 0.55, rate: 1 },
		heard: { gain: 0.8, rate: 1.14 },
		spotted: { gain: 1, rate: 1.34 }
	}
} as const;

/** One sound to play. */
export interface InvidPlay {
	readonly sound: InvidSound;
	readonly take: number;
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
}

/** One that goes on, by `key` from frame to frame. */
export interface InvidLooping {
	readonly key: string;
	readonly loop: InvidLoop;
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
}

export interface InvidHearing {
	/** How many of each have played: whose take is next. */
	readonly turns: Readonly<Record<InvidSound, number>>;
	/** When each last did, ms. */
	readonly lastMs: Readonly<Record<InvidSound, number>>;
	/** Shared grouping and cooldown state for `notice` alerts (#3692). */
	readonly alert?: InvidAlertState;
}

const each = (v: number) =>
	Object.fromEntries(SOUNDS.map((s) => [s, v])) as Record<InvidSound, number>;
export const INVID_UNHEARD: InvidHearing = {
	turns: each(0),
	lastMs: each(-Infinity),
	alert: INVID_ALERT_IDLE
};

/** What is left of a level `d` m off, 0..1. */
export function carries(d: number, { near, far }: { near: number; far: number }): number {
	if (!(d >= 0) || d >= far) return 0;
	// Its last third fades to nothing, so none stops dead at its edge.
	return Math.min(1, near / Math.max(d, near)) * Math.min(1, (3 * (far - d)) / far);
}

const off = (at: Vec3, { eye }: Ear) => Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);

/**
 * One frame: what the Scouts did since the last (`acts`), heard from `ear` with
 * the run's clock at `nowMs`. Null `ear`: nobody listens.
 */
export function hearInvid(
	state: InvidHearing,
	nowMs: number,
	acts: readonly InvidAct[],
	scouts: readonly Scout[],
	ear: Ear | null,
	{
		voice,
		lowPower = false,
		random
	}: { readonly voice: InvidVoice; readonly lowPower?: boolean; readonly random: () => number }
): { state: InvidHearing; plays: InvidPlay[]; loops: InvidLooping[] } {
	if (!ear) return { state, plays: [], loops: [] };
	const kind = lowPower ? 'lowPower' : 'desktop';
	const turns = { ...state.turns };
	const lastMs = { ...state.lastMs };
	// A clock gone back is another run's.
	for (const s of SOUNDS) if (lastMs[s] > nowMs) lastMs[s] = -Infinity;

	const near = scouts
		.filter((s) => !s.kind && !isDown(s.health))
		.map((s) => ({ s, d: off(s.position, ear), aloft: s.flight?.phase === 'air' }))
		.sort((a, b) => a.d - b.d);
	const afoot = near.filter((n) => !n.aloft);
	const singles = new Set(afoot.slice(0, INVID_HEARD.singles[kind]).map(({ s }) => s.id));

	const noticeAt = acts.filter((a) => a.what === 'notice').map((a) => a.at);
	const heard = acts
		.filter((a) => a.what !== 'notice' && (a.what !== 'step' || singles.has(a.id)))
		.map((a) => ({ a, by: carries(off(a.at, ear), INVID_HEARD.sounds[a.what]) }))
		.filter(({ by }) => by > 0)
		// The warning first, then the nearest: what a gap leaves out is the far one.
		.sort((x, y) => +(y.a.what === 'raise') - +(x.a.what === 'raise') || y.by - x.by);
	const plays: InvidPlay[] = [];
	const ducked = () => nowMs - lastMs.raise < INVID_HEARD.duck.ms;
	for (const { a, by } of heard) {
		const { what } = a;
		if (nowMs - lastMs[what] < INVID_HEARD.sounds[what].gapMs) continue;
		lastMs[what] = nowMs;
		plays.push({
			sound: what,
			take: turns[what]++ % TAKES[what],
			// The claw coming down is what the warning was of: that stays up too.
			gain: by * (what !== 'raise' && what !== 'swipe' && ducked() ? INVID_HEARD.duck.to : 1),
			pan: alarmVoice(a.at, ear).pan,
			rate: 1 + (random() * 2 - 1) * INVID_HEARD.jitter
		});
	}
	const alerted = stepInvidAlert(state.alert ?? INVID_ALERT_IDLE, nowMs, noticeAt, ear.eye, ear);
	if (alerted.play) {
		lastMs.notice = nowMs;
		plays.push({
			sound: 'notice',
			take: turns.notice++ % TAKES.notice,
			gain: alerted.play.scale * (ducked() ? INVID_HEARD.duck.to : 1),
			pan: alerted.play.pan,
			rate: 1 + (random() * 2 - 1) * INVID_HEARD.jitter
		});
	}

	const back = ducked() ? INVID_HEARD.duck.to : 1;
	const loops: InvidLooping[] = [];
	const goesOn = (key: string, loop: InvidLoop, at: Vec3, d: number, share = 1, rate = 1) => {
		const gain = carries(d, INVID_HEARD.loops[loop]) * share * back;
		if (gain > 0) loops.push({ key, loop, gain, pan: alarmVoice(at, ear).pan, rate });
	};
	for (const { s, d } of near.filter((n) => n.aloft).slice(0, INVID_HEARD.aloft))
		goesOn(`fly:${s.id}`, 'fly', s.position, d);
	const moans = voice === 'hive';
	if (moans)
		for (const { s, d } of near.slice(0, INVID_HEARD.moaning)) {
			const { gain, rate } = INVID_HEARD.moan[s.alert.state];
			// No two Scouts on one note.
			goesOn(`moan:${s.id}`, 'moan', s.position, d, gain, rate * (1 + ((s.id * 7) % 5) * 0.03));
		}
	// The rest of them, as one: those who walk, and in Hive those who only stand there as well.
	let power = 0;
	let side = 0;
	for (const { s, d } of moans ? near.slice(INVID_HEARD.moaning) : afoot) {
		if (!moans && (singles.has(s.id) || s.speed < INVID_HEARD.still)) continue;
		// Eight of them, right by you, is the loop as it was made.
		const g = carries(d, INVID_HEARD.loops.crowd) ** 2 / 8;
		power += g;
		side += g * alarmVoice(s.position, ear).pan;
	}
	if (power > 0)
		loops.push({
			key: 'crowd',
			loop: 'crowd',
			gain: Math.min(INVID_HEARD.crowdMost, Math.sqrt(power)) * back,
			pan: side / power,
			rate: 1
		});
	return { state: { turns, lastMs, alert: alerted.state }, plays, loops };
}
