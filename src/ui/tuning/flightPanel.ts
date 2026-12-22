import type { GrazeTuning } from '../../core/collision/graze';
import type { FlightTuning } from '../../core/flight/model';
import type { MissionTuning } from '../../core/mission/sequencer';

export type Settings = { -readonly [K in keyof FlightTuning]: FlightTuning[K] } & { lag: number };

/**
 * One labelled range bound to `target[key]`, which the game reads live. Calls
 * `changed` after each edit (its own redraw by default) and returns the redraw.
 */
function slider<K extends string>(
	panel: HTMLElement,
	target: Record<K, number>,
	key: K,
	label: string,
	unit: string,
	[min, max, step]: readonly [number, number, number],
	changed?: () => void
): () => void {
	const row = document.createElement('label');
	row.textContent = label;
	const value = document.createElement('output');
	const input = document.createElement('input');
	input.type = 'range';
	input.min = String(min);
	input.max = String(max);
	input.step = String(step);
	input.setAttribute('aria-label', label);
	row.append(value, input);
	panel.append(row);
	const sync = () => {
		input.value = String(target[key]);
		value.value = target[key] + ' ' + unit;
		input.setAttribute('aria-valuetext', value.value);
	};
	input.oninput = () => {
		target[key] = input.valueAsNumber;
		(changed ?? sync)();
	};
	sync();
	return sync;
}

function heading(panel: HTMLElement, text: string) {
	const h = document.createElement('h2');
	h.textContent = text;
	panel.append(h);
}

/** The dev-only tuning panel (never in a release build): flight, camera and mission pacing. */
export function mountPanel(settings: Settings, mission: MissionTuning) {
	const panel = document.createElement('section');
	panel.id = 'tuning';
	panel.hidden = true;
	panel.setAttribute('aria-label', 'Flight tuning');
	heading(panel, 'Flight tuning');
	const button = document.createElement('button');
	button.textContent = 'Tune flight';
	button.setAttribute('aria-controls', panel.id);
	button.setAttribute('aria-expanded', 'false');
	button.onclick = () => {
		panel.hidden = !panel.hidden;
		button.setAttribute('aria-expanded', String(!panel.hidden));
	};
	document.querySelector('nav')!.prepend(button);
	// Inside the page's <main> landmark (#1468), with the rest of the HUD.
	(document.querySelector('main') ?? document.body).append(panel);

	// The speeds hold each other in order, so any edit redraws every flight slider.
	const redraws: Array<() => void> = [];
	const keepOrder = () => {
		settings.maxSpeed = Math.max(settings.minSpeed, settings.maxSpeed);
		settings.boostSpeed = Math.max(settings.maxSpeed, settings.boostSpeed);
		redraws.forEach((redraw) => redraw());
	};
	const flight = (
		key: keyof Settings,
		label: string,
		unit: string,
		range: readonly [number, number, number],
		changed = keepOrder
	) => redraws.push(slider(panel, settings, key, label, unit, range, changed));
	flight('pitchRate', 'Pitch', '°/s', [15, 240, 1]);
	flight('yawRate', 'Yaw', '°/s', [15, 240, 1]);
	flight('rollRate', 'Roll', '°/s', [30, 360, 1]);
	flight('minSpeed', 'Minimum cruise', 'm/s', [0, 200, 1]);
	// Lowering the cruise ceiling pulls the floor down with it, not the ceiling back up.
	flight('maxSpeed', 'Maximum cruise', 'm/s', [40, 320, 1], () => {
		settings.minSpeed = Math.min(settings.minSpeed, settings.maxSpeed);
		keepOrder();
	});
	flight('boostSpeed', 'Boost speed', 'm/s', [40, 480, 1]);
	flight('response', 'Speed response', 's', [0.02, 1, 0.01]);
	flight('lag', 'Camera response', 's', [0.01, 0.5, 0.01]);

	heading(panel, 'Mission');
	// Read live by the sequencer; free flight takes effect from the next step.
	slider(panel, mission, 'freeFlightSeconds', 'Free flight', 's', [1, 60, 1]);
	slider(panel, mission, 'intruderSpeed', 'Intruder speed', 'm/s', [20, 320, 1]);
	slider(panel, mission, 'waitDistance', 'Intruder waits beyond', 'm', [100, 2000, 10]);
}

/** Graze feel, appended to the flight panel: shake, nose deflection and the proxy overlay. */
export function mountGrazePanel(tuning: GrazeTuning, showProxies: (visible: boolean) => void) {
	const panel = document.querySelector<HTMLElement>('#tuning')!;
	heading(panel, 'Hull graze');
	slider(panel, tuning, 'shakePerSpeed', 'Shake per impact speed', 'm per m/s', [0, 0.03, 0.001]);
	slider(panel, tuning, 'maxShake', 'Maximum shake', 'm', [0, 6, 0.1]);
	slider(panel, tuning, 'shakeDecay', 'Shake decay', 's', [0, 1, 0.01]);
	slider(panel, tuning, 'deflectRate', 'Nose deflect off hull', '°/s', [0, 1080, 10]);
	const row = document.createElement('label');
	const toggle = document.createElement('input');
	toggle.type = 'checkbox';
	toggle.onchange = () => showProxies(toggle.checked);
	row.append(toggle, ' Show collision proxies');
	panel.append(row);
}
