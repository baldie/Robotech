import type { Lead } from '../guide/lead';

/** A single listening gesture per pause (#2116). Drawn only, never consulted by the AI. */
export interface Curiosity {
	readonly ms: number;
	readonly previous: number;
	readonly tilt: number;
	readonly hull: number;
	readonly shieldHit: number | null;
	readonly interrupted: boolean;
}

const ease = (u: number) => u * u * (3 - 2 * u);

/** After movement and contact, on the fixed tick. Keep the latch until the
 * investigation ends, even when a hit or new threat interrupts the gesture. */
export function stepCuriosity(foe: Lead, dtMs: number, songTurnMs = 0): Lead {
	const last = foe.curiosity;
	const r = foe.roam;
	const hold = foe.mien?.hold;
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
		song || (!r?.left && (!alert || (alert.state === 'unaware' && !alert.sees && !alert.at)));
	const hull = foe.health.left;
	const shieldHit = foe.shield?.hitAt ?? null;
	const previous = last?.tilt ?? 0;
	const interrupted =
		!inspecting ||
		!still ||
		!calm ||
		(!!last && (last.interrupted || last.hull !== hull || last.shieldHit !== shieldHit));
	if (!last && interrupted) return foe;

	// About twelve degrees. Ease in over 300 ms, listen for 650, settle over 450.
	const ms = (last?.ms ?? 0) + dtMs;
	const tilt = interrupted
		? Math.max(0, previous - (0.21 * dtMs) / 120)
		: 0.21 * ease(Math.max(0, Math.min(1, ms / 300, (1400 - ms) / 450)));
	if (!inspecting && previous === 0) return { ...foe, curiosity: null };
	if (last && !previous && !tilt && !last.previous) return foe;
	return { ...foe, curiosity: { ms, previous, tilt, hull, shieldHit, interrupted } };
}
