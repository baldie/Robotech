import type { InputDevice } from '../../core/input/intent';
import type { TouchScheme } from '../../core/input/touch';
import { controlsHint } from './controls';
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
	/** Battloid mode is on (#219): the hint names the stand. */
	battloid?: boolean;
}

/** As much of an element as the instruments write to. */
interface Text {
	textContent: string | null;
}
interface Reticle {
	hidden: HTMLElement['hidden'];
	style: { left: string; top: string };
}

/**
 * The instruments' per-frame writes: speed, throttle, the reticle and the
 * controls line. Each is written only when it changes, so a steady frame
 * touches no DOM.
 */
export function createInstruments(elements: {
	speed: Text;
	throttle: Text;
	controls: Text;
	reticle: Reticle;
}) {
	const { speed, throttle, controls, reticle } = elements;
	const show = (element: Text, text: string) => {
		if (element.textContent !== text) element.textContent = text;
	};
	let hintFor = '';
	return {
		update(now: Readings) {
			// Plain text: the segment numerals follow it (segments.ts, Decisions/0011).
			show(speed, String(Math.round(now.speed)));
			show(throttle, Math.round(now.throttle * 100) + '%');
			const pad = now.device === 'gamepad';
			if (reticle.hidden !== pad) reticle.hidden = pad;
			if (!pad) {
				const left = (now.reticle.x + 1) * 50 + '%';
				const top = (now.reticle.y + 1) * 50 + '%';
				if (reticle.style.left !== left) reticle.style.left = left;
				if (reticle.style.top !== top) reticle.style.top = top;
			}
			const key = `${now.device} ${now.scheme} ${!!now.tiltUnavailable} ${!!now.guardian} ${!!now.battloid}`;
			if (key !== hintFor) {
				hintFor = key;
				show(
					controls,
					controlsHint(now.device, now.scheme, now.tiltUnavailable, now.guardian, now.battloid)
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
		speed,
		throttle: find('#throttle'),
		controls: find('#controls'),
		reticle: find('#reticle')
	});
}
