import type { Lead } from '../../core/guide/lead';
import type { Generation } from '../../core/guide/regultLab';
import type { RoamTrace } from '../../core/guide/roam';
import { shieldFraction } from '../../core/collision/shield';
import { FOE_SHIELDS } from '../../core/combat/foeShield';
import { STEP_MS } from '../../core/loop';
import { leadAlive } from '../../core/guide/lead';
import { evidenceLine, evidenceOf, followLead, type GaveUp, type LeadTrack } from './labReadout';

function sample(
	ms: number,
	foe: Lead,
	trace: RoamTrace | null,
	gaveUp: GaveUp | null,
	lostMs: number | null
) {
	const r = foe.roam!;
	return {
		ms,
		id: foe.id,
		role: foe.role ?? 'tactical',
		position: foe.position,
		orientation: foe.orientation,
		velocity: r.velocity,
		grounded: foe.walker?.grounded,
		hull: foe.health.left,
		maxHull: foe.health.max,
		shield: foe.shield ? shieldFraction(foe.shield, ms, FOE_SHIELDS.shield) : null,
		perception: r.alert?.state,
		sees: r.alert?.sees,
		lastEvidence: r.alert?.at,
		evidence: evidenceOf(r, lostMs),
		gaveUp,
		baseline: r.brain.action,
		scores: r.brain.scores,
		hold: foe.mien?.hold,
		retreat: r.retreat?.phase,
		retreatIntent: r.retreat?.intent,
		retreatMs: r.retreat?.ms,
		cooldownMs: r.retreat?.coolMs,
		actionMs: r.actionMs,
		waitMs: r.waitMs,
		roundsLeft: r.left,
		trace
	};
}
type Frame = ReturnType<typeof sample>;
const capacity = Math.ceil(60000 / STEP_MS);
export function recorder() {
	let id: number | undefined,
		pending: RoamTrace | null = null,
		last: Frame | undefined,
		gaveUp: GaveUp | null = null,
		drives: Generation | undefined,
		lastMs: number | undefined;
	/** Every pod's lead, by id, so one picked in mid-search says how it began too (#2498). */
	let leads = new Map<number, LeadTrack>();
	let frames: Frame[] = [],
		next = 0;
	function select(value?: number) {
		id = value;
		frames = [];
		next = 0;
		last = undefined;
		pending = null;
		gaveUp = null;
	}
	function selected(foes: readonly (Lead | null)[]) {
		return foes.find((f) => f && f.id === id && leadAlive(f) && f.roam) ?? null;
	}
	return {
		select,
		selected,
		id: () => id,
		latest: () => last,
		observe(foeId: number | undefined, trace: RoamTrace) {
			if (foeId !== undefined && foeId === id) pending = trace;
		},
		/** One fixed step. `generation`: what drives the pod on trial; a switch drops the old one's give-up (#2498). */
		tick(ms: number, foes: readonly (Lead | null)[], generation?: Generation) {
			if (last && ms < last.ms) select();
			if (generation !== drives) gaveUp = null;
			drives = generation;
			if (ms !== lastMs) {
				const was = lastMs !== undefined && ms > lastMs ? leads : null;
				leads = new Map();
				for (const f of foes)
					if (f?.id !== undefined && f.roam?.alert)
						leads.set(f.id, followLead(was?.get(f.id), f.roam.alert, STEP_MS));
				lastMs = ms;
			}
			if (id === undefined) id = foes.find((f) => leadAlive(f) && f.roam && f.id !== undefined)?.id;
			const f = selected(foes);
			if (f && id !== undefined && last?.ms !== ms) {
				// One step long, so it is kept: a frame can show several steps.
				const d = pending?.proposal;
				if (d?.gaveUp) gaveUp = { ms, afterMs: d.lostMs ?? 0 };
				last = sample(ms, f, pending, gaveUp, leads.get(id)?.lostMs ?? null);
				frames[next] = last;
				next = (next + 1) % capacity;
			}
			pending = null;
		},
		history() {
			return [...frames.slice(next), ...frames.slice(0, next)].filter(
				(x) => last && x.ms > last.ms - 60000
			);
		}
	};
}
export type Recorder = ReturnType<typeof recorder>;
export function explain(f: Frame) {
	const t = f.trace;
	const status = f.sees
		? 'I see the target'
		: f.lastEvidence
			? 'I remember a location'
			: 'No visual contact recorded';
	const health =
		'Hull ' +
		Number(f.hull.toFixed(2)) +
		'/' +
		f.maxHull +
		' · Shield ' +
		(f.shield === null ? '—' : Math.round(f.shield * 100) + '%');
	const act = t
		? 'Action ' +
			t.action +
			' (' +
			(f.retreatIntent ?? t.source) +
			')' +
			(t.backing ? ' · backing up' : '') +
			(t.jumped ? ' · jumped' : '')
		: 'No roam step' + (f.hold ? ' · ' + f.hold : '');
	const gun = t
		? 'Guns · ' +
			t.gun +
			(t.gun === 'winding up'
				? ' ' + Math.round(f.actionMs) + '/' + Math.round(t.tell) + ' ms'
				: '')
		: 'Guns · unknown';
	return [status, evidenceLine(f.evidence), health, act, gun].join('\n');
}
