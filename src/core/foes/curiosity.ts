import type { Lead } from '../guide/lead';

/** A single listening gesture per pause (#2116). Drawn only, never consulted by the AI. */
export interface Curiosity {
	readonly ms: number;
	readonly previous: number;
	readonly tilt: number;
	readonly hull: number;
	readonly shieldHit: number | null;
	readonly interrupted: boolean;
	/** It sways at a window doll (#2582), one way and then the other. */
	readonly doll?: true;
}

/** Staring at a doll (#2582): each tilt lasts this long, eased in and out over `easeMs`. Kept by David, 2026-12-23 (#2846, pacing). */
const SWAY = { ms: 2400, easeMs: 500 } as const;

const ease = (u: number) => u * u * (3 - 2 * u);

/** `tilt` brought `by` nearer to level, from either side. */
const settle = (tilt: number, by: number) =>
	tilt < 0 ? Math.min(0, tilt + by) : Math.max(0, tilt - by);

/** Its tilt `ms` into a stare: to `side`, then the other, and so on. */
function sway(ms: number, side: 1 | -1): number {
	const u = ms % SWAY.ms;
	const way = Math.floor(ms / SWAY.ms) % 2 ? -side : side;
	return way * 0.21 * ease(Math.min(1, u / SWAY.easeMs, (SWAY.ms - u) / SWAY.easeMs));
}

/** After movement and contact, on the fixed tick. Keep the latch until the
 * investigation ends, even when a hit or new threat interrupts the gesture. */
export function stepCuriosity(foe: Lead, dtMs: number, songTurnMs = 0): Lead {
	const r = foe.roam;
	const hold = foe.mien?.hold;
	const doll = hold === 'peek' ? foe.mien!.dolls?.now : null;
	// A tilt left over from something else settles before it sways at a doll (#2582).
	const over = foe.curiosity;
	const stale = !!doll && !!over && !over.doll;
	const last = stale && !over.tilt && !over.previous ? null : over;
	const song = foe.transfix?.state === 'held';
	const trial = r?.trial;
	const inspecting = song
		? foe.transfix!.ms >= songTurnMs
		: hold === 'peek' ||
			hold === 'prod' ||
			(!hold && trial?.choice === 'investigate' && !trial.familiar && trial.listening);
	if (!inspecting && !last) return foe;

	const v = r?.velocity;
	const still =
		foe.walker?.grounded &&
		!foe.moving &&
		foe.before.x === foe.position.x &&
		foe.before.y === foe.position.y &&
		foe.before.z === foe.position.z &&
		(song || ((!v || Math.hypot(v.x, v.z) < 1e-6) && !foe.stuck?.ms && !foe.stuck?.nudge));
	const alert = r?.alert;
	// During the song the old alert and burst are frozen. The hold owns the
	// body until interrupted (taking a hit wakes it). Other gestures yield to danger.
	const calm =
		song ||
		(!r?.left && (!!doll || !alert || (alert.state === 'unaware' && !alert.sees && !alert.at)));
	const hull = foe.health.left;
	const shieldHit = foe.shield?.hitAt ?? null;
	const previous = last?.tilt ?? 0;
	const interrupted =
		!inspecting ||
		!still ||
		!calm ||
		(!!doll && ((stale && !!last) || !foe.mien!.pose.crouch)) ||
		(!!last && (last.interrupted || last.hull !== hull || last.shieldHit !== shieldHit));
	if (!last && interrupted) return foe;

	// About twelve degrees. Ease in over 300 ms, listen for 650, settle over 450.
	const ms = (last?.ms ?? 0) + dtMs;
	const tilt = interrupted
		? settle(previous, (0.21 * dtMs) / 120)
		: doll
			? sway(ms, doll.side)
			: 0.21 * ease(Math.max(0, Math.min(1, ms / 300, (1400 - ms) / 450)));
	if (!inspecting && previous === 0) return { ...foe, curiosity: null };
	if (last && !previous && !tilt && !last.previous) return foe;
	const swaying = doll ? !stale || !last : !!last?.doll;
	return {
		...foe,
		curiosity: {
			ms,
			previous,
			tilt,
			hull,
			shieldHit,
			interrupted,
			...(swaying ? { doll: true as const } : {})
		}
	};
}
