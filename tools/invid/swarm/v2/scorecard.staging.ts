/**
 * What a case gives its Invid to notice (#4055): settled from the town and the starting
 * places alone, before any arm runs, and the same for every arm. Every share the scorecard
 * gives is out of these, so no arm can better itself by dodging a chance, dying before one
 * or telling the same one twice.
 */
import { NUMBERS, planOf, sha, type Case } from './scorecard.plan';

/** One thing that happens, or in a control run does not. */
export interface Cue {
	readonly id: number;
	/** When, and for how long there is anything to sense, ms. */
	readonly at: number;
	readonly lastsMs: number;
	readonly harm: 'harmless' | 'danger';
	/** `sham`: nothing happens at that time. `hidden`: it does, where no sense of theirs can reach. */
	readonly as: 'real' | 'sham' | 'hidden';
	/** Who can sense it first-hand from where the handover leaves them. None in `watch`, where nobody can say beforehand. */
	readonly witnesses: readonly number[];
	/** The shortest legal way to it (m), for the nearest and the furthest of those meant to notice. */
	readonly nearM: number;
	readonly farM: number;
	readonly reachable: boolean;
}

export interface Staging {
	/** The case's id. */
	readonly case: string;
	readonly roster: readonly { readonly id: number; readonly role: 'scout' | 'soldier' }[];
	readonly cues: readonly Cue[];
	/** `relay`: who is to see whom, the witness first; and the link that is hidden in `broken`. */
	readonly chain?: readonly number[];
	readonly cut?: readonly [from: number, to: number];
	/** `leaderless`: a call, and the caller's end (none in `living`, at the same moment). */
	readonly loss?: {
		readonly leader: number;
		readonly orderAt: number;
		readonly at: number;
		readonly followers: readonly number[];
		readonly sham: boolean;
	};
}

/** What an encounter's `inputs` has to be. */
export const stagingHash = (s: Staging) => sha(JSON.stringify(s)).slice(0, 16);

/** When all this is about should be over with `cue`, ms. */
export const settleBy = (cue: Pick<Cue, 'at' | 'lastsMs' | 'farM'>): number => {
	const { pace, detour, searchMs } = NUMBERS.settle;
	return cue.at + cue.lastsMs + ((detour * cue.farM) / pace) * 1000 + searchMs;
};

const same = (a: readonly number[], b: readonly number[]) =>
	a.length === b.length && a.every((n, k) => n === b[k]);

/**
 * Why `s` is no fair staging of `c`: a chance nobody could take, a deadline past the end, a
 * control that is none. Any of it, and the site is ineligible for every arm: it must never
 * be scored, neither as a failure of theirs nor as a perfect run of nothing.
 */
export function stagingFaults(c: Case, s: Staging): string[] {
	const out: string[] = [];
	const { horizonMs } = planOf(c.kind);
	const { handoverMs, calmMs, repeats, orphan } = NUMBERS;
	if (s.case !== c.id) out.push(`it stages ${s.case}`);
	const scouts = s.roster.filter((r) => r.role === 'scout').map((r) => r.id);
	const soldiers = s.roster.length - scouts.length;
	if (new Set(s.roster.map((r) => r.id)).size !== s.roster.length) out.push('one Invid twice');
	if (s.roster.length !== c.total || soldiers !== c.leaders)
		out.push(`${s.roster.length} Invid, ${soldiers} Soldiers, not ${c.total} and ${c.leaders}`);

	const { cues } = s;
	const count = { notice: 1, relay: 1, reach: 1, falseAlarm: repeats.count + 1 }[
		c.kind as 'notice' | 'relay' | 'reach' | 'falseAlarm'
	];
	if (count !== undefined && cues.length !== count) out.push(`${cues.length} cues, not ${count}`);
	if (c.kind === 'watch' && !cues.length) out.push('nothing ever happens');
	if (new Set(cues.map((q) => q.id)).size !== cues.length) out.push('one cue twice');
	const quiet = c.variant === 'quiet';
	for (const [k, q] of cues.entries()) {
		const name = `cue ${q.id}`;
		if (![q.at, q.lastsMs, q.nearM, q.farM].every((n) => Number.isFinite(n) && n >= 0))
			out.push(`${name}: not a number`);
		if (q.at < handoverMs) out.push(`${name}: before the handover`);
		if (k && q.at <= cues[k - 1]!.at) out.push(`${name}: out of order`);
		if (q.farM < q.nearM) out.push(`${name}: the furthest is the nearest`);
		const as = quiet ? 'sham' : c.variant === 'hidden' ? 'hidden' : 'real';
		if (q.as !== as) out.push(`${name}: ${q.as}, not ${as}`);
		if (!q.witnesses.every((id) => scouts.includes(id))) out.push(`${name}: a witness is no Scout`);
		if (new Set(q.witnesses).size !== q.witnesses.length) out.push(`${name}: a witness twice`);
		if (!q.witnesses.length && c.kind !== 'watch') out.push(`${name}: nobody could notice it`);
		// Alarms run into each other on purpose; everything else has to have time to end.
		const repeat = c.kind === 'falseAlarm' && k < repeats.count - 1;
		const until = cues[k + 1]?.at ?? horizonMs;
		if (!repeat && settleBy(q) + calmMs > until) out.push(`${name}: no time to be done with it`);
	}
	if (c.kind === 'falseAlarm') {
		const [first] = cues;
		cues.forEach((q, k) => {
			const last = k === repeats.count;
			if (q.harm !== (last ? 'danger' : 'harmless')) out.push(`cue ${q.id}: ${q.harm}`);
			if (first && !last && q.at !== first.at + k * repeats.everyMs)
				out.push(`cue ${q.id}: off beat`);
			if (first && !same(q.witnesses, first.witnesses)) out.push(`cue ${q.id}: other witnesses`);
		});
	}
	if (c.kind === 'reach' && cues[0] && cues[0].reachable !== (c.variant === 'open'))
		out.push('the way is not as it should be');
	if (c.kind === 'relay') {
		const { chain = [], cut } = s;
		if (chain.length < 3 || new Set(chain).size !== chain.length) out.push('no chain of three');
		if (!chain.every((id) => scouts.includes(id))) out.push('a link is no Scout');
		const firsthand = c.variant === 'common' ? chain : chain.slice(0, 1);
		if (cues[0] && !same(cues[0].witnesses, firsthand)) out.push('not the one witness');
		const at = cut ? chain.indexOf(cut[1]) : -1;
		if (c.variant === 'broken' ? at < 1 || chain[at - 1] !== cut![0] : cut !== undefined)
			out.push('the wrong link is hidden');
		if (cues[0] && !cues[0].reachable) out.push('nothing to come of it');
	}
	if (c.kind === 'leaderless') {
		const { loss } = s;
		if (!loss) return [...out, 'nobody to lose'];
		if (s.roster.find((r) => r.id === loss.leader)?.role !== 'soldier') out.push('no leader');
		if (!loss.followers.length || !loss.followers.every((id) => scouts.includes(id)))
			out.push('nobody follows');
		if (loss.orderAt < handoverMs || loss.at < loss.orderAt + calmMs) out.push('no time to follow');
		if (loss.at + orphan.lateMs > horizonMs) out.push('no time to get over it');
		if (loss.sham !== (c.variant === 'living')) out.push('the wrong one of them is lost');
	}
	return out;
}
