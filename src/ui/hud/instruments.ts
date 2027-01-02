import type { InputDevice } from '../../core/input/intent';
import type { TouchScheme } from '../../core/input/touch';
import {
	passengerHint,
	armourHint,
	controlsHint,
	deadDriveHint,
	driveHint,
	footHint,
	takeoffHint
} from './controls';
import { createHintFade, HINT_FADE_MS, type HintStage } from './hintFade';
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
	/** The reticle is drawn in the world this frame (#983, render/reticle): the 2D mark hides. */
	worldReticle?: boolean;
	/** The gun line is behind the camera this frame (#4581): hide the 2D fallback mark. */
	hideReticle?: boolean;
	/** Guardian mode is on (#218): the hint names the transform. */
	guardian?: boolean;
	/** The pilot is out on foot (#222): the hint is the on-foot one, and no reticle. */
	foot?: boolean;
	/** On foot in a stopped lift's car (#577): the hint says how to press its buttons. */
	lift?: boolean;
	/** On foot beside the damaged Veritech with a repair kit (#754): the hint says hold to repair. */
	repair?: boolean;
	/** On foot with something in hand (#918): the hint names the drop key. */
	holding?: boolean;
	/** False where the run has no Veritech (#2889): the foot hint offers no way back into one. */
	machine?: boolean;
	/** On foot with the hand blaster (#2896): the hint names its press. */
	blaster?: boolean;
	/** On the Cyclone in armour (#2915): the hint names its guns. */
	armour?: boolean;
	/** At the wheel of a car or the Cyclone (#3294): the hint says how to drive. */
	driving?: boolean;
	/** At the wheel of a dead car (#4575): `'brake'` while still rolling too fast to get out, `'out'` once slow enough. */
	deadDrive?: 'brake' | 'out' | undefined;
	/** In the passenger's seat of a car (#3342): the hint says look and get out. */
	passenger?: boolean;
	/** The ride is the Cyclone (#2894): it is got off, not out. */
	bike?: boolean;
	/** False under `?gasbutton=off`: the hint names the stick, not the button. */
	gasButton?: boolean;
	/** The fighter's keys (#908): false under `?fighterkeys=old`, when the hint names the old ones. */
	fighterKeys?: boolean;
	/** Steering by tilt, a finger's slide rolls (#2845): the hint says so. */
	slideRoll?: boolean;
	/** The Veritech's form (#687): a change brings the hint back on a phone. */
	form?: string | undefined;
	/**
	 * The HUD is on screen (#687): not under the title, the launch or the end
	 * screen. The hint's time on a phone counts only while it is. Default true.
	 */
	hudShown?: boolean;
	/**
	 * The pilot is in the spare Veritech waiting on its brakes (#769, #674):
	 * the line asks them to throttle up, and fades once it rolls. Off with
	 * `?takeoffhint=off`.
	 */
	takeoff?: boolean;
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
	dataset: { hint?: string; takeoff?: string };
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
	let waited = false;
	let outSince: number | null = null;
	return {
		update(now: Readings) {
			const out = !!now.foot;
			if (gauge.hidden !== out) gauge.hidden = out;
			// Plain text: the segment numerals follow it (segments.ts, Decisions/0011).
			show(speed, String(Math.round(now.speed)));
			show(throttle, Math.round(now.throttle * 100) + '%');
			const noReticle = !!now.foot || !!now.worldReticle || !!now.hideReticle;
			if (reticle.hidden !== noReticle) reticle.hidden = noReticle;
			if (!noReticle) {
				const left = (now.reticle.x + 1) * 50 + '%';
				const top = (now.reticle.y + 1) * 50 + '%';
				if (reticle.style.left !== left) reticle.style.left = left;
				if (reticle.style.top !== top) reticle.style.top = top;
			}
			const waiting = !!now.takeoff && !now.foot;
			// The takeoff line (#769) holds while the spare waits, then fades out once it rolls.
			if (waited && !waiting) outSince = clock();
			waited = waiting;
			if (outSince !== null && clock() - outSince >= HINT_FADE_MS) outSince = null;
			const takeoff = waiting ? 'waiting' : outSince !== null ? 'out' : '';
			const key = `${now.device} ${now.scheme} ${!!now.tiltUnavailable} ${!!now.guardian} ${!!now.foot} ${!!now.lift} ${!!now.repair} ${!!now.holding} ${now.machine ?? true} ${!!now.blaster} ${!!now.armour} ${!!now.driving} ${now.deadDrive ?? ''} ${!!now.passenger} ${!!now.bike} ${now.gasButton ?? true} ${takeoff ? 'takeoff' : ''} ${now.fighterKeys ?? true} ${!!now.slideRoll} ${now.form ?? ''}`;
			if (key !== hintFor) {
				hintFor = key;
				show(
					controls,
					takeoff
						? takeoffHint(now.device)
						: now.armour
							? armourHint(now.device)
							: now.deadDrive === 'brake'
								? deadDriveHint(now.device)
								: now.deadDrive === 'out'
									? passengerHint(now.device, now.bike)
									: now.driving
										? driveHint(now.device, now.gasButton, now.bike)
										: now.passenger
											? passengerHint(now.device, now.bike)
											: now.foot
												? footHint(
														now.device,
														now.lift,
														now.repair,
														now.holding,
														now.machine,
														now.blaster
													)
												: controlsHint(
														now.device,
														now.scheme,
														now.tiltUnavailable,
														now.guardian,
														now.fighterKeys ?? true,
														now.slideRoll,
														now.form
													)
				);
			}
			if (hint) {
				const stage: HintStage = takeoff
					? takeoff === 'out'
						? 'fading'
						: 'shown'
					: fade.stage(`${key} ${now.form ?? ''}`, now.hudShown ?? true, clock());
				if (hint.dataset.hint !== stage) hint.dataset.hint = stage;
				if ((hint.dataset.takeoff ?? '') !== takeoff) hint.dataset.takeoff = takeoff;
			}
		}
	};
}

/**
 * The dead-car hint state at the wheel (#4575): `'brake'` while a dead car
 * still rolls too fast to get out (with the dead-brake rule on), `'out'` once
 * slow enough to leave, or undefined otherwise.
 */
export function deadDriveState(
	drive: { readonly dead: boolean; readonly seat: 'driver' | 'passenger' } | null | undefined,
	canLeave: boolean,
	deadBrake = true
): 'brake' | 'out' | undefined {
	if (!deadBrake || !drive?.dead || drive.seat !== 'driver') return undefined;
	return canLeave ? 'out' : 'brake';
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
