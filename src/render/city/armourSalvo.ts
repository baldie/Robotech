// The Cyclone's armour sending its missiles (#4088, move 22): it drops its hips and squares
// its shoulders, the panels on its two housings open, the missiles leave and rock it back, and
// the panels shut. ./cycloneArmour asks for it, ./cycloneStance poses the body and
// ./armourPanels draws the panels; how the missiles fly is core's (core/missile/missile).
//
// Looks only: it reads the salvo as core has it, and nothing reads it back.
import type { MissileState } from '../../core/missile/missile';
import { approach } from '../../core/math';

// `view`: `?armoursalvo=off` draws and sounds a salvo as it was before #4088; they fly the same (#4532).
export const pickArmourSalvo = (search: string): boolean =>
	new URLSearchParams(search).get('armoursalvo')?.trim().toLowerCase() !== 'off';

/** Guesses (Taste.md), not yet seen by David. */
export const ARMOUR_SALVO = {
	/** Its hips' way down on top of its firing stance's (m), and how far it leans into it (radians). */
	sink: 0.12,
	lean: 0.2,
	/** Rocked back: how far over (radians) and along (m), and how much more as each one leaves. */
	rock: { lean: 0.34, by: 0.13, each: 0.3 },
	/** Seconds to brace and to stand up again, to open and to shut, and to be rocked back and come up. */
	ease: { brace: 0.03, stand: 0.16, open: 0.028, shut: 0.055, rock: 0.045, up: 0.13 },
	/** Ms after the last has left that it is still rocked back, its panels still open, and it still braced. */
	after: { rock: 90, open: 200, brace: 260 }
} as const;

/** What of it is showing: each 0 .. 1 but `left`. */
export interface SalvoPose {
	readonly square: number;
	readonly rock: number;
	/** The panels: 0 shut .. 1 wide open. */
	readonly open: number;
	/** Missiles still to leave. */
	readonly left: number;
}
export const NO_SALVO: SalvoPose = { square: 0, rock: 0, open: 0, left: 0 };

type Sent = Pick<MissileState, 'queued' | 'launched'>;

export function createArmourSalvo() {
	const { ease, after, rock: ROCK } = ARMOUR_SALVO;
	let square = 0;
	let rock = 0;
	let open = 0;
	/** How many had left when last looked at, and ms since one did. */
	let sent = Number.NaN;
	let since = Infinity;
	const next = ({ queued, launched }: Sent, dt: number): SalvoPose => {
		since = launched > sent ? 0 : since + dt;
		sent = launched;
		const toward = (from: number, on: boolean, up: number, down: number) => {
			const to = approach(from, on ? 1 : 0, dt, on ? up : down);
			return !on && to < 5e-3 ? 0 : to;
		};
		square = toward(square, queued > 0 || since < after.brace, ease.brace, ease.stand);
		open = toward(open, queued > 0 || since < after.open, ease.open, ease.shut);
		rock = toward(rock, since < after.rock, ease.rock, ease.up);
		// Each one leaving is felt.
		const felt = 1 - ROCK.each + ROCK.each * Math.exp(-since / 45);
		return { square, rock: rock * felt, open, left: queued };
	};
	return Object.assign(next, {
		clear() {
			square = rock = open = 0;
			sent = Number.NaN;
			since = Infinity;
		}
	});
}

/** `s` with only `share` of it left, as it goes into its fold. */
export const salvoShare = (s: SalvoPose, share: number): SalvoPose =>
	share >= 1 ? s : { ...s, square: s.square * share, rock: s.rock * share, open: s.open * share };
