import type { InputDevice } from '../../core/input/intent';
import type { TouchScheme } from '../../core/input/touch';
import { controlsHint, footHint } from './controls';
import { createHintFade, type HintStage } from './hintFade';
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
	/** On foot beside the damaged Veritech with a repair kit (#754): the hint says hold to repair. */
	repair?: boolean;
	/** The fighter's keys (#908): false under `?fighterkeys=old`, when the hint names the old ones. */
	fighterKeys?: boolean;
	/** The Veritech's form (#687): a change brings the hint back on a phone. */
	form?: string | undefined;
	/**
	 * The HUD is on screen (#687): not under the title, the launch or the end
	 * screen. The hint's time on a phone counts only while it is. Default true.
	 */
	hudShown?: boolean;
}

/** As much of an element as the instruments write to. */
interface Text {
	textContent: string | null;
}
interface Shown {
	hidden: HTMLElement['hidden'];
}
/** The hint's stage on a phone (#687), as `data-hint`; ui/theme.css reads it. */
interface Staged {
	dataset: { hint?: string };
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
 *
 * The controls line carries its stage (`data-hint`, #687): on a phone's
 * compact HUD it shows at the start and on a change of controls, then fades.
 */
export function createInstruments(elements: {
	gauge: Shown;
	speed: Text;
	throttle: Text;
	controls: Text;
	reticle: Reticle;
	/** Where the hint's stage goes (the #controls line itself). */
	hint?: Staged;
	/** ms; the hint's fade runs on it. */
	clock?: () => number;
}) {
	const { gauge, speed, throttle, controls, reticle, hint } = elements;
	const clock = elements.clock ?? (() => performance.now());
	const fade = createHintFade();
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
			const key = `${now.device} ${now.scheme} ${!!now.tiltUnavailable} ${!!now.guardian} ${!!now.foot} ${!!now.lift} ${!!now.repair} ${now.fighterKeys ?? true}`;
			if (key !== hintFor) {
				hintFor = key;
				show(
					controls,
					now.foot
						? footHint(now.device, now.lift, now.repair)
						: controlsHint(
								now.device,
								now.scheme,
								now.tiltUnavailable,
								now.guardian,
								now.fighterKeys ?? true
							)
				);
			}
			if (hint) {
				const stage: HintStage = fade.stage(
					`${key} ${now.form ?? ''}`,
					now.hudShown ?? true,
					clock()
				);
				if (hint.dataset.hint !== stage) hint.dataset.hint = stage;
			}
		}
	};
}

/** The instruments in index.html, with the speed drawn as segment numerals. */
export function mountInstruments(root: ParentNode) {
	const find = (selector: string) => root.querySelector<HTMLElement>(selector)!;
	const speed = find('#speed');
	mountSegments(speed);
	const controls = find('#controls');
	return createInstruments({
		gauge: find('#gauge'),
		speed,
		throttle: find('#throttle'),
		controls,
		hint: controls,
		reticle: find('#reticle')
	});
}
