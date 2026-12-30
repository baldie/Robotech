// What a view of the buildings has shown of each, against the run's record of
// it (#3986). A building is drawn by the step's events, for their burst and
// their dust; but a page that joins a shared world after a fall, or whose tab
// was hidden through one, is never told of it (core/net/mp/roomWorld,
// sharedClient). The record it steps on knows: what is in there and not shown
// is `missed`, to be put right quietly. Render only reads.
import {
	DAMAGE_STAGES,
	RUIN,
	type Hurt,
	type RuinEvent,
	type RuinState
} from '../../core/city/ruin';

/** Seconds the steps' clock jumps by when the page was not stepping: what it missed is shown at once. */
const JUMP = 0.5;
/**
 * Seconds a page waits for the word of what its record has already: a page's
 * own guess is ahead of the room's by the trip there and back, and the room may
 * yet say otherwise. As long as a page keeps what it is told (sharedClient).
 */
const PATIENCE = 2;

/** How far a view has shown a building come. */
export interface Seen {
	/** Its damage stage, 0..4 (core/city/ruin `Hurt.level`). */
	readonly level: number;
	readonly wound: boolean;
	readonly rumble: boolean;
	readonly fall: boolean;
	readonly settle: boolean;
}

/** A building further on in the record than was shown. */
export interface Missed {
	readonly id: number;
	readonly hurt: Hurt;
	/** What was shown of it before. */
	readonly was: Seen;
	/** When it came to that, on the run's clock (s): 0 where the record does not say. */
	readonly since: number;
}

const WHOLE: Seen = { level: 0, wound: false, rumble: false, fall: false, settle: false };
const NONE: readonly never[] = [];

const seenOf = ({ level, wound, rumbleAt, fallAt, settled }: Hurt): Seen => ({
	level,
	wound: !!wound,
	rumble: rumbleAt !== undefined,
	fall: fallAt !== undefined,
	settle: !!settled
});

/** Whether `hurt` has more to show than `seen`: of one that is down, only that it is. */
function ahead(hurt: Hurt, seen: Seen): boolean {
	if (hurt.settled) return !seen.settle;
	if (hurt.fallAt !== undefined) return !seen.fall;
	return (
		hurt.level > seen.level ||
		(!!hurt.wound && !seen.wound) ||
		(hurt.rumbleAt !== undefined && !seen.rumble)
	);
}

function sinceOf({ settled, fallAt, rumbleAt, lastLegAt }: Hurt): number {
	if (fallAt !== undefined) return settled ? fallAt + RUIN.sinkS : fallAt;
	return rumbleAt ?? lastLegAt ?? 0;
}

export class RuinNews {
	private readonly shown = new Map<number, Seen>();
	private readonly torn = new Set<number>();
	/** What the record has and no event has told of yet, and since when (s): `r3` a building, `t3` a shopfront. */
	private readonly waiting = new Map<string, number>();
	private last: number | null = null;
	private jumped = false;

	/** A step at `now` (s), before its events: whether the page was away until it. */
	at(now: number): void {
		this.jumped = this.last === null || Math.abs(now - this.last) > JUMP;
		this.last = now;
	}

	/** What has been shown of building `id`. */
	of(id: number): Seen {
		return this.shown.get(id) ?? WHOLE;
	}

	/** The step says `e`: false if that much has been shown already, so it is not shown twice. */
	hear({ kind, building: id, stage }: RuinEvent): boolean {
		const seen = this.of(id);
		if (kind === 'tremor') return true;
		if (kind === 'stage') {
			const level = stage ? DAMAGE_STAGES.indexOf(stage) + 1 : 0;
			if (level <= seen.level || seen.fall) return false;
			this.shown.set(id, { ...seen, level });
			return true;
		}
		const what = kind === 'wounded' ? 'wound' : kind;
		if (seen[what] || (seen.fall && what !== 'settle')) return false;
		this.shown.set(id, { ...seen, [what]: true, ...(what === 'settle' ? { fall: true } : {}) });
		return true;
	}

	/** The step says these shopfronts tore: those not shown torn already. */
	hearTorn(places: readonly number[]): readonly number[] {
		const fresh = places.filter((i) => !this.torn.has(i));
		for (const i of fresh) this.torn.add(i);
		return fresh;
	}

	/** After the step's events: the buildings `state` has further on than was shown, longest ago first. From now on, shown. */
	missed({ hurt }: RuinState): readonly Missed[] {
		let out: Missed[] | null = null;
		for (const key in hurt) {
			const id = Number(key);
			const h = hurt[id]!;
			const was = this.of(id);
			const behind = ahead(h, was);
			if (!behind && !this.waiting.size) continue;
			if (!this.due(`r${key}`, behind)) continue;
			this.shown.set(id, seenOf(h));
			(out ??= []).push({ id, hurt: h, was, since: sinceOf(h) });
		}
		return out?.sort((a, b) => a.since - b.since || a.hurt.level - b.hurt.level) ?? NONE;
	}

	/** ...and the shopfronts torn in the record that were not. */
	missedTorn(places: readonly number[]): readonly number[] {
		// Every one shown, as nearly always: nothing to look through.
		if (places.length === this.torn.size) return NONE;
		return this.hearTorn(places.filter((i) => this.due(`t${i}`, !this.torn.has(i))));
	}

	/** Whether what is `behind` has been so long enough to be shown without its event. */
	private due(key: string, behind: boolean): boolean {
		if (!behind) {
			this.waiting.delete(key);
			return false;
		}
		const now = this.last ?? 0;
		const from = this.waiting.get(key) ?? now;
		if (!this.jumped && now - from < PATIENCE) {
			this.waiting.set(key, from);
			return false;
		}
		this.waiting.delete(key);
		return true;
	}

	/** A new run: the city stands, and nothing of it is shown. */
	reset(): void {
		this.shown.clear();
		this.torn.clear();
		this.waiting.clear();
		this.last = null;
	}
}
