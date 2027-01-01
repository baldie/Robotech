/**
 * The colony's scripts (#4063, ./trial.md): for every kind of case in ./scorecard.plan, what
 * happens and how the ground has to lie, one script a split and none of them in two. Plain
 * data and no town: ./trial.lay finds each its place, ./trial.quarry those with a player.
 *
 * What happens is always sensed as the game's own is: each `Stuff` has the numbers of the
 * thing it stands for, out of `src/core/earth/colony`. Those of the shut splits were written
 * without opening one of their towns, and no Invid has played one.
 */
import { SMOKE } from '../../../../src/core/earth/colony/aftermath';
import { BLAST } from '../../../../src/core/earth/colony/bangs';
import type { Cue } from '../../../../src/core/earth/colony/evidence';
import { PANE } from '../../../../src/core/earth/colony/glass';
import { LIFE } from '../../../../src/core/earth/colony/life';
import { ARMOUR_GUN, HAND } from '../../../../src/core/earth/colony/weapons';
import { planOf, sha, type KindName, type Split } from './scorecard.plan';

/** What there is to sense of a thing, wherever it is put. `up`: how far over the ground (m); `life` in ticks. */
export interface Stuff {
	readonly channels: Cue['channels'];
	readonly life: number;
	readonly radius: number;
	readonly up: number;
	/** Said again every so many ticks, for so many in all: what goes on and on, and is over the tick it stops. */
	readonly beats?: { readonly every: number; readonly for: number };
}
const { burst, house } = SMOKE;
const { flock, loss } = LIFE;
/** A blast and its smoke: one thing (./../../../../src/core/earth/colony/blasts). */
const bang: Stuff = {
	channels: { ...BLAST, sight: burst.sight },
	...{ life: burst.life, radius: burst.radius, up: burst.up }
};
export const STUFF = {
	/** A round into the ground: a puff, gone at once. */
	strike: { channels: HAND.strike, life: 0, radius: 0, up: 0.3 },
	pane: { channels: PANE, life: 0, radius: 0, up: 2.5 },
	flock: { channels: { sight: flock.sight }, life: flock.life, radius: flock.radius, up: 8 },
	smoke: { channels: { sight: burst.sight }, life: 240, radius: 2, up: 1.5 },
	flash: { channels: { flash: HAND.flash }, life: 0, radius: 0, up: 3.5 },
	blast: bang,
	missile: {
		...bang,
		channels: { ...bang.channels, flash: { ...BLAST.flash, strength: ARMOUR_GUN.flash.strength } }
	},
	/** A house down: what there is to see of it, over where its roof was. */
	house: { channels: { sight: house.sight }, life: 400, radius: 6, up: 6 },
	/** One of theirs going down. */
	loss: { channels: { sight: loss.sight }, life: loss.life, radius: loss.radius, up: 1.2 },
	/** Low smoke that carries no further than its first witness: what a relay needs, and nothing the game makes. */
	wisp: { channels: { sight: { strength: 1, reach: 25 } }, life: 150, radius: 1, up: 1 },
	/** ...and one that the whole street sees. */
	plume: { channels: { sight: { strength: 1, reach: 150 } }, life: 240, radius: 1, up: 1 },
	/** Protoculture at work: felt through a house, so where it is can be out of sight. One that notices has two seconds to get there once it is over (`ATTENTION.forget`), so it goes on. */
	throb: {
		channels: { pulse: { strength: 0.95, reach: 90 } },
		...{ life: 0, radius: 0, up: 1, beats: { every: 30, for: 900 } }
	}
} as const satisfies Record<string, Stuff>;
export type StuffName = keyof typeof STUFF;

/** `far` m in front of the witnesses, `aside` radians round from there. */
interface NoticeScript {
	readonly what: StuffName;
	readonly far: number;
	readonly aside: number;
}
/** Three in a chain, `leg` m apart, turned `turn` radians (least, most) at the second. */
interface RelayScript {
	readonly leg: number;
	readonly turn: readonly [number, number];
	/** Something stands between the first and the third; or the second is this far (m) over both. */
	readonly wall?: true;
	readonly rise?: number;
}
interface AlarmScript extends NoticeScript {
	readonly danger: StuffName;
	/** How far past the alarms the danger is (m). */
	readonly beyond: number;
}
/** A Soldier hears `bangs` go off, this many ms after the first, and is lost `lostMs` after that. */
interface LeaderScript {
	readonly bangs: readonly number[];
	readonly lostMs: number;
	/** Far enough from where they are sent that half go round the other side (`ORDERS.flank`). */
	readonly split?: true;
}
interface WatchScript {
	readonly things: readonly {
		readonly kind: 'cell' | 'flower';
		readonly at: number;
		/** Where it is by: whoever is first of them, or whoever is last. */
		readonly by: 'all' | 'last';
	}[];
}
/** The way to the patch is so many times as long as straight there, and goes past or through what is named. */
interface ReachScript {
	readonly round: readonly [number, number];
	/** They start no further off than this (m). */
	readonly far?: number;
	/** Houses between, at the least. */
	readonly houses?: number;
	/** It goes through an opening this wide (m), and by another way is this much longer, or there is none. */
	readonly gate?: { readonly wide: readonly [number, number]; readonly more: number };
	/** Something stands across the near end of that opening from the first cue on, and they have to go round. */
	readonly blocked?: true;
}
/** A cue as in `notice`, with the pilot out of sight of them all till `waitMs` after it. */
interface PassingScript extends NoticeScript {
	readonly waitMs: number;
}
/** For ./trial.quarry, by name. */
interface QuarryScript {
	readonly by: string;
}

type Four<T> = Readonly<Record<Split, T>>;
export const SCRIPTS: {
	readonly notice: Four<NoticeScript>;
	readonly relay: Four<RelayScript>;
	readonly falseAlarm: Four<AlarmScript>;
	readonly leaderless: Four<LeaderScript>;
	readonly watch: Four<WatchScript>;
	readonly reach: Four<ReachScript>;
	readonly encounter: Four<QuarryScript>;
	readonly getaway: Four<QuarryScript>;
	readonly bait: Four<QuarryScript>;
	readonly passing: Four<PassingScript>;
} = {
	notice: {
		development: { what: 'strike', far: 12, aside: 0 },
		validation: { what: 'pane', far: 16, aside: 0.3 },
		final: { what: 'flock', far: 40, aside: 0 },
		reserve: { what: 'smoke', far: 10, aside: 0.8 }
	},
	relay: {
		development: { leg: 28, turn: [3, 3.2] },
		validation: { leg: 26, turn: [1.4, 1.8], wall: true },
		final: { leg: 27, turn: [0.9, 1.35], wall: true },
		reserve: { leg: 28, turn: [2.4, 3.2], rise: 0.25 }
	},
	falseAlarm: {
		development: { what: 'strike', far: 12, aside: 0, danger: 'blast', beyond: 14 },
		validation: { what: 'pane', far: 15, aside: 0.35, danger: 'blast', beyond: 20 },
		final: { what: 'flock', far: 36, aside: 0, danger: 'house', beyond: 8 },
		reserve: { what: 'flash', far: 25, aside: 0.2, danger: 'missile', beyond: 18 }
	},
	leaderless: {
		development: { bangs: [0], lostMs: 2400 },
		validation: { bangs: [0], lostMs: 5000 },
		final: { bangs: [0], lostMs: 3500, split: true },
		reserve: { bangs: [0, 6500], lostMs: 9500 }
	},
	watch: {
		development: {
			things: [
				{ kind: 'cell', at: 45, by: 'all' },
				{ kind: 'flower', at: 140, by: 'all' }
			]
		},
		validation: {
			things: [
				{ kind: 'flower', at: 30, by: 'all' },
				{ kind: 'cell', at: 200, by: 'all' }
			]
		},
		final: {
			things: [
				{ kind: 'cell', at: 50, by: 'all' },
				{ kind: 'cell', at: 150, by: 'last' }
			]
		},
		reserve: {
			things: [
				{ kind: 'cell', at: 20, by: 'all' },
				{ kind: 'flower', at: 110, by: 'last' }
			]
		}
	},
	reach: {
		development: { round: [1.1, 1.9], houses: 1, far: 32 },
		validation: { round: [1.1, 1.9], gate: { wide: [2, 8.4], more: 1.25 } },
		final: { round: [1.1, 1.9], gate: { wide: [2, 8.4], more: 1.1 }, blocked: true },
		reserve: { round: [1.05, 1.9], houses: 2, far: 56 }
	},
	encounter: {
		development: { by: 'cross' },
		validation: { by: 'block' },
		final: { by: 'stairs' },
		reserve: { by: 'stop' }
	},
	getaway: {
		development: { by: 'back street' },
		validation: { by: 'through' },
		final: { by: 'silent' },
		reserve: { by: 'dust' }
	},
	bait: {
		development: { by: 'cell' },
		validation: { by: 'engine' },
		final: { by: 'glass' },
		reserve: { by: 'two' }
	},
	passing: {
		development: { what: 'smoke', far: 12, aside: 0, waitMs: 1000 },
		validation: { what: 'pane', far: 15, aside: 0.3, waitMs: 1200 },
		final: { what: 'flock', far: 30, aside: 0, waitMs: 1500 },
		reserve: { what: 'strike', far: 10, aside: 0.4, waitMs: 800 }
	}
};

/** A script family's id, and SHA-256 of all this file has of it: what `Manifest.scripts` pins, with the tools' own hash for the code. */
export function scriptHash(kind: KindName, split: Split): readonly [id: string, hash: string] {
	const [id, about] = planOf(kind).families[split];
	const own = SCRIPTS[kind][split] as Partial<NoticeScript & AlarmScript>;
	const stuff = [own.what, own.danger].flatMap((n) => (n ? [STUFF[n]] : []));
	return [id, sha(JSON.stringify([id, about, own, stuff]))];
}
