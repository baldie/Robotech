/**
 * What an Invid's bearing should say of an order (#4060), for whoever draws or sounds it:
 * the one that calls and points, and each that is called, sent, or left with nobody to lead
 * it. It reads that one's own record and changes nothing, and nothing in core reads it back:
 * an order goes by ../invidOrders alone, never by what anybody is seen to do.
 *
 * Every tick of it is core's own (`Pointing.ms`, `Told.ms`). `followSignal` counts how long
 * one has been at a thing where the record starts its count again: a Royal says where twice a
 * second (`keepOn`), and that is one order still.
 */
import type { Vec3 } from '../../math';
import type { Spot } from '../openGround';
import { HUES, ROYAL } from '../royal';
import { buried, scoutUp, type Scout } from '../scout';
import { SOLDIER } from '../soldier';

export const SIGNALS = [
	/** Its arm is up, for the others to look at it. */
	'calls',
	/** Its arm is on the place it sends them to. */
	'points',
	/** Called: it stands and looks at whoever called. */
	'called',
	/** Told where, and on its way or at its post. */
	'sent',
	/** Whoever sent it is down: it stands and looks about. */
	'lost'
] as const;
export type SignalKind = (typeof SIGNALS)[number];

export interface Signal {
	readonly does: SignalKind;
	/** What it is about: the place, or whoever called. None where it has lost them. */
	readonly at?: Vec3 | Spot;
	/** Ms into it by the record's own count. */
	readonly ms: number;
	/** Whose order it is, its own for one that gives it. */
	readonly by: number;
}

/** An arm stays on the place this long after the order (ms). Longer than a Soldier's own `dropMs`, so the place can be read off it; its body has gone on with whatever it does next. */
export const POINTS_MS = 1000;

/** What `s` points at still, its order just given: off its own count to the next one, which begins there. */
function pointsYet({ soldier, royal, alert }: Scout): Omit<Signal, 'by'> | null {
	if (soldier?.said && !soldier.laser && !soldier.search && !soldier.duck) {
		const ms = SOLDIER.point.restMs - soldier.restMs;
		// Sooner than its arm is down, something cut it short.
		if (soldier.restMs && ms >= SOLDIER.point.dropMs && ms < POINTS_MS)
			return { does: 'points', at: soldier.said, ms };
	}
	// One that sent them to look goes there itself: that is where.
	if (royal?.goal && !royal.act && !royal.breaksMs && alert.state === 'unaware') {
		const ms = ROYAL.sends.restMs - royal.rest.point;
		const { x, z, up } = royal.goal;
		if (royal.rest.point && ms >= 0 && ms < POINTS_MS)
			return { does: 'points', at: { x, y: up - HUES[royal.hue].high, z }, ms };
	}
	return null;
}

/** What `s` shows of an order; null for nothing, or where its body is not free to show it. */
export function signalOf(s: Scout): Signal | null {
	if (!scoutUp(s) || s.flight?.sky || s.knocked || buried(s)) return null;
	const { told, soldier, royal, id: by } = s;
	// What it says itself comes before what it was told.
	const point = soldier?.point;
	if (point)
		return { does: point.phase === 'raise' ? 'calls' : 'points', at: point.at, ms: point.ms, by };
	const arm = royal?.point;
	if (arm) return { does: arm.phase === 'raise' ? 'calls' : 'points', at: arm.at, ms: arm.ms, by };
	const yet = !told || told.phase === 'go' ? pointsYet(s) : null;
	if (yet) return { ...yet, by };
	if (!told) return null;
	const { phase, ms } = told;
	if (phase === 'lost') return { does: 'lost', ms, by: told.by };
	if (phase === 'call') return { does: 'called', at: told.at, ms, by: told.by };
	return { does: 'sent', at: told.post?.look ?? told.at, ms, by: told.by };
}

/** A signal as it goes on: how long it has been this one (ms). */
export interface Following extends Signal {
	readonly since: number;
}

/** What `s` shows now, `ms` after it showed `was`. Another place from the same leader is the same order, kept up to date. */
export function followSignal(was: Following | null, s: Scout, ms: number): Following | null {
	const now = signalOf(s);
	if (!now) return null;
	const same = was?.does === now.does && was.by === now.by;
	return { ...now, since: same ? was.since + ms : now.ms };
}
