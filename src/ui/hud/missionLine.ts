import type { InputDevice } from '../../core/input/intent';
import { FLASHES, LINES, type LineId, type LineUp } from '../../core/nudge/lines';
import { useGlyph } from './usePrompt';

/** A box on screen, px. */
export interface Rect {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/** How well clear of its place the marker is before the line goes back up, px. */
const STAY_PX = 24;

export interface LineLook {
	readonly text: string;
	/** Under it, how it is done and with what control (#4330); null for a line that needs no telling. */
	readonly how: string | null;
	/** Blinks twice as it comes, the marker with it (unless motion is reduced). */
	readonly flash: boolean;
}

/** How a line's errand is done, by the Use's `key`; on touch there is none, and the prompt is the button. */
const HOW: Partial<Record<LineId, (key: string | null) => string>> = {
	refuel: (key) =>
		key
			? `Stand beside it and hold ${key} to pour in a canister`
			: 'Stand beside it and hold the Fill tank button to pour in a canister'
};

export function lineLook(line: LineUp | null, device: InputDevice): LineLook | null {
	return (
		line && {
			text: LINES[line.id],
			how: HOW[line.id]?.(useGlyph(device)) ?? null,
			flash: FLASHES.has(line.id)
		}
	);
}

/** Whether the line stands under its place: what is chased is behind it there. `low` is where it stood. */
export function dodges(place: Rect, target: Rect | null, low: boolean): boolean {
	if (!target) return false;
	const by = low ? STAY_PX : 0;
	return (
		target.right > place.left - by &&
		target.left < place.right + by &&
		target.bottom > place.top - by &&
		target.top < place.bottom + by
	);
}

/** The gap left for the marker (2.4rem) between its place and where it steps down to, px. */
const MARK_GAP_PX = 66;

/**
 * Mission text on the HUD (#3829): one line high in the middle, and under it how
 * it is done where that wants saying (#4330), in the
 * cockpit's own frame (Decisions/0011; the look is in ../theme.css, the place
 * in src/style.css). Core says which and when (`Run.nudge`); this shows it,
 * and stands out of the way of `mark`, the target marker. Never takes a touch.
 * The visible words are hidden from screen readers; a status region hears each
 * line once, as it comes up. A line that flashes takes the marker with it:
 * `data-mission-flash` on the body blinks both, in step.
 */
export function createMissionLine(parent: HTMLElement, mark: HTMLElement) {
	const panel = document.createElement('div');
	panel.id = 'mission-line';
	panel.hidden = true;
	panel.setAttribute('aria-hidden', 'true');
	const words = panel.appendChild(document.createElement('strong'));
	const way = panel.appendChild(document.createElement('span'));
	// Outside the panel so it is never hidden with it: a live region must exist before it speaks.
	const said = document.createElement('span');
	said.className = 'mission-said';
	said.setAttribute('role', 'status');
	parent.append(panel, said);
	const body = document.body.dataset;
	let up: LineUp['id'] | null = null;
	let by: InputDevice | null = null;
	let drop = 0;
	return {
		/** Each frame, once the marker is placed: the line core has up, or null. */
		update(line: LineUp | null, device: InputDevice) {
			const id = line?.id ?? null;
			if (id !== up || (id && device !== by)) {
				up = id;
				by = device;
				const look = lineLook(line, device);
				panel.hidden = !look;
				if (look) words.textContent = look.text;
				way.textContent = look?.how ?? '';
				way.hidden = !look?.how;
				said.textContent = look ? [look.text, look.how].filter(Boolean).join('. ') : '';
				if (look?.flash) body['missionFlash'] = 'on';
				else delete body['missionFlash'];
				// For the checks and shots: which line is up.
				if (id) body['missionLine'] = id;
				else delete body['missionLine'];
			}
			if (!id) return;
			const at = panel.getBoundingClientRect();
			const place = {
				left: at.left,
				right: at.right,
				top: at.top - drop,
				bottom: at.bottom - drop
			};
			const low = dodges(place, mark.hidden ? null : mark.getBoundingClientRect(), drop > 0);
			const next = low ? at.height + MARK_GAP_PX : 0;
			if (next === drop) return;
			drop = next;
			panel.style.setProperty('--drop', `${drop}px`);
		}
	};
}
