import type { InputDevice } from '../../core/input/intent';
import type { TouchScheme } from '../../core/input/touch';
import { controlsHint, footHint } from './controls';
import { mountSegments } from './segments';

/** What the HUD shows each frame. */
export interface Readings {
	/** m/s. */
	speed: number;
	/** 0..1. */
	throttle: number;
	device: InputDevice;
	scheme: TouchScheme;
	/** Tilt was wanted but drag steers: no motion (#182). */
	tiltUnavailable?: boolean;
	/** The mouse reticle, in normalised screen coordinates (-1..1, y down). */
	reticle: { x: number; y: number };
	/** Guardian mode is on (#218): the hint names the transform. */
	guardian?: boolean;
	/** The pilot is out on foot (#222): the hint is the on-foot one, and no reticle. */
	foot?: boolean;
	/** On foot in a stopped lift's car (#577): the hint says how to press its buttons. */
	lift?: boolean;
}

/** As much of an element as the instruments write to. */
interface Text {
	textContent: string | null;
}
interface Shown {
	hidden: HTMLElement['hidden'];
}
interface Reticle {
	hidden: HTMLElement['hidden'];
	style: { left: string; top: string };
}

/**
 * The instruments' per-frame writes: speed, throttle, the reticle and the
 * controls line. Each is written only when it changes, so a steady frame
 * touches no DOM.
 *
 * On foot the speed and throttle row (`gauge`) is hidden (#495): it reads the
 * Veritech, not the pilot, and on a phone it sat over the pilot's legs.
 */
export function createInstruments(elements: {
	gauge: Shown;
	speed: Text;
	throttle: Text;
	controls: Text;
	reticle: Reticle;
}) {
	const { gauge, speed, throttle, controls, reticle } = elements;
	const show = (element: Text, text: string) => {
		if (element.textContent !== text) element.textContent = text;
	};
	let hintFor = '';
	return {
		update(now: Readings) {
			const out = !!now.foot;
			if (gauge.hidden !== out) gauge.hidden = out;
			// Plain text: the segment numerals follow it (segments.ts, Decisions/0011).
			show(speed, String(Math.round(now.speed)));
			show(throttle, Math.round(now.throttle * 100) + '%');
			const pad = now.device === 'gamepad';
			const noReticle = pad || !!now.foot;
			if (reticle.hidden !== noReticle) reticle.hidden = noReticle;
			if (!pad) {
				const left = (now.reticle.x + 1) * 50 + '%';
				const top = (now.reticle.y + 1) * 50 + '%';
				if (reticle.style.left !== left) reticle.style.left = left;
				if (reticle.style.top !== top) reticle.style.top = top;
			}
			const key = `${now.device} ${now.scheme} ${!!now.tiltUnavailable} ${!!now.guardian} ${!!now.foot} ${!!now.lift}`;
			if (key !== hintFor) {
				hintFor = key;
				show(
					controls,
					now.foot
						? footHint(now.device, now.lift)
						: controlsHint(now.device, now.scheme, now.tiltUnavailable, now.guardian)
				);
			}
		}
	};
}

/** The instruments in index.html, with the speed drawn as segment numerals. */
export function mountInstruments(root: ParentNode) {
	const find = (selector: string) => root.querySelector<HTMLElement>(selector)!;
	const speed = find('#speed');
	mountSegments(speed);
	return createInstruments({
		gauge: find('#gauge'),
		speed,
		throttle: find('#throttle'),
		controls: find('#controls'),
		reticle: find('#reticle')
	});
}
