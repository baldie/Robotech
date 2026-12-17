/**
 * The repair radial (#754, replacing #446's plain ring). David: "the radial
 * should be in the center of the screen, and surround the 'use' button
 * letter ... and as the player is holding it down, the 'progress' bar around
 * the button fills up clockwise."
 *
 * In the centre of the screen, round the Use key's own letter from the
 * binding table: G on a keyboard, the pad's B, and a plain ring on touch (the
 * on-screen button is the way there). It is up whenever the hold can repair:
 * on foot beside the damaged Veritech with a kit (core/depot/repair
 * `repairOffer` 'repair'), so it says "hold this" before the first press.
 * While the key is held the ring fills clockwise from twelve o'clock over the
 * hold (HOLDS.repair, core/hold, #1764); let go, it stops where it is (the run keeps `heldMs`),
 * and the letter stops looking pressed.
 *
 * `?repairhud=old` is the kill switch: #446's ring (repairRing.ts), drawn
 * again. The markup is index.html #repair-radial, the look ui/theme.css.
 *
 * #920 makes it the Use prompt for every Use action (ui/hud/usePrompt): the
 * same cap and letter, the action's words to its right (`label`), and the ring
 * only while a hold fills (`ring`). Without those it is #754's radial, as
 * `?usekey=old` keeps it.
 */
import { keyOf, padOf } from '../../core/input/bindings';
import type { InputDevice } from '../../core/input/intent';

export type RepairHud = 'radial' | 'old';

/** `?repairhud=old` brings back #446's ring; anything else is the radial. */
export function pickRepairHud(search: string): RepairHud {
	return new URLSearchParams(search).get('repairhud')?.trim().toLowerCase() === 'old'
		? 'old'
		: 'radial';
}

/** The letter in the radial: the Use key's on a keyboard or a pad, none on touch. */
export function repairKey(device: InputDevice): string | null {
	if (device === 'gamepad') return padOf('exit');
	if (device === 'touch') return null;
	return keyOf('exit');
}

export interface RadialView {
	/** 0 to 1: how far round the ring is. */
	readonly fill: number;
	/** The key is down and the ring is filling. */
	readonly held: boolean;
	/** The letter in the middle, or null for a plain ring. */
	readonly key: string | null;
	/** What the press does, to the right of the cap (#920); absent, no words (#754). */
	readonly label?: string | null;
	/** The ring round the cap is drawn (#920: only while a hold fills); absent, always (#754). */
	readonly ring?: boolean;
	/** Can't yet (#1480): glyph and word dimmed, a press does nothing. */
	readonly dim?: boolean;
}

/** The ring's dash offset for `fill`: 100 empty, 0 full, whole percents. */
export function radialOffset(fill: number): number {
	return 100 - Math.round(Math.min(1, Math.max(0, fill)) * 100);
}

/** As much of the element as the radial writes to. */
export interface RadialElement {
	toggleAttribute(name: string, on: boolean): void;
	classList: { toggle(name: string, on: boolean): void };
	querySelector(selector: string): unknown;
}

export interface RepairRadial {
	/** The radial as `view`, or hidden (null). Writes only what changed. */
	show(view: RadialView | null): void;
}

export function bindRepairRadial(el: RadialElement | null): RepairRadial {
	const arc = el?.querySelector('.fill') as { style: CSSStyleDeclaration } | null | undefined;
	const letter = el?.querySelector('.key') as { textContent: string | null } | null | undefined;
	const words = el?.querySelector('.say') as
		{ textContent: string | null; hidden: boolean } | null | undefined;
	let said: string | null = null;
	return {
		show(view) {
			if (!el) return;
			const next = view
				? `${radialOffset(view.fill)}:${view.held ? 1 : 0}:${view.key ?? ''}:${view.label ?? ''}:${view.ring ?? true}:${view.dim ? 1 : 0}`
				: null;
			if (next === said) return;
			said = next;
			el.toggleAttribute('hidden', !view);
			if (!view) return;
			arc?.style.setProperty('stroke-dashoffset', String(radialOffset(view.fill)));
			el.classList.toggle('held', view.held);
			el.classList.toggle('plain', !view.key);
			if (letter && letter.textContent !== (view.key ?? '')) letter.textContent = view.key ?? '';
			el.classList.toggle('bare', view.ring === false);
			el.classList.toggle('labelled', !!view.label);
			el.classList.toggle('dim', !!view.dim);
			if (words) {
				words.hidden = !view.label;
				if (words.textContent !== (view.label ?? '')) words.textContent = view.label ?? '';
			}
		}
	};
}
