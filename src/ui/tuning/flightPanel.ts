import type { GrazeTuning } from '../../core/collision/graze';
import { defaultTuning, type FlightTuning } from '../../core/flight/model';
import type { MissionTuning } from '../../core/mission/sequencer';

export type Settings = { -readonly [K in keyof FlightTuning]: FlightTuning[K] } & { lag: number };

export function mountPanel(settings: Settings, reset: () => void, mission?: MissionTuning) {
	const panel = document.createElement('section');
	panel.id = 'tuning';
	panel.hidden = true;
	panel.setAttribute('aria-label', 'Flight tuning');
	const heading = document.createElement('h2');
	heading.textContent = 'Flight tuning';
	panel.append(heading);
	const button = document.createElement('button');
	button.textContent = 'Tune flight';
	button.setAttribute('aria-controls', panel.id);
	button.setAttribute('aria-expanded', 'false');
	button.onclick = () => {
		panel.hidden = !panel.hidden;
		button.setAttribute('aria-expanded', String(!panel.hidden));
	};
	document.querySelector('nav')!.prepend(button);
	document.body.append(panel);
	const preset = document.createElement('select');
	const presetLabel = document.createElement('label');
	presetLabel.textContent = 'Handling preset';
	presetLabel.append(preset);
	panel.append(presetLabel);
	for (const name of ['Baseline', 'Tighter camera', 'Custom']) {
		const option = new Option(name, name);
		option.disabled = name === 'Custom';
		preset.add(option);
	}
	const refresh: Array<() => void> = [];
	function slider(
		key: keyof Settings,
		label: string,
		unit: string,
		min: number,
		max: number,
		step: number
	) {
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
		refresh.push(() => {
			input.value = String(settings[key]);
			value.value = settings[key] + ' ' + unit;
			input.setAttribute('aria-valuetext', value.value);
		});
		input.oninput = () => {
			settings[key] = input.valueAsNumber;
			if (key === 'minSpeed') settings.maxSpeed = Math.max(settings.minSpeed, settings.maxSpeed);
			if (key === 'maxSpeed') settings.minSpeed = Math.min(settings.minSpeed, settings.maxSpeed);
			settings.boostSpeed = Math.max(settings.maxSpeed, settings.boostSpeed);
			preset.value = 'Custom';
			refresh.forEach((fn) => fn());
		};
	}
	slider('pitchRate', 'Pitch', '°/s', 15, 240, 1);
	slider('yawRate', 'Yaw', '°/s', 15, 240, 1);
	slider('rollRate', 'Roll', '°/s', 30, 360, 1);
	slider('minSpeed', 'Minimum cruise', 'm/s', 0, 200, 1);
	slider('maxSpeed', 'Maximum cruise', 'm/s', 40, 320, 1);
	slider('boostSpeed', 'Boost speed', 'm/s', 40, 480, 1);
	slider('response', 'Speed response', 's', 0.02, 1, 0.01);
	slider('lag', 'Camera response', 's', 0.01, 0.5, 0.01);
	if (mission) {
		const heading = document.createElement('h2');
		heading.textContent = 'Mission';
		panel.append(heading);
		// Read live by the sequencer; free flight takes effect from the next step.
		missionSlider(mission, 'freeFlightSeconds', 'Free flight', 's', 1, 60, 1);
		missionSlider(mission, 'intruderSpeed', 'Intruder speed', 'm/s', 20, 320, 1);
		missionSlider(mission, 'waitDistance', 'Intruder waits beyond', 'm', 100, 2000, 10);
	}
	preset.onchange = () => {
		Object.assign(settings, defaultTuning, { lag: preset.value === 'Baseline' ? 0.12 : 0.05 });
		refresh.forEach((fn) => fn());
		reset();
	};
	refresh.forEach((fn) => fn());

	function missionSlider(
		target: MissionTuning,
		key: keyof MissionTuning,
		label: string,
		unit: string,
		min: number,
		max: number,
		step: number
	) {
		const row = document.createElement('label');
		row.textContent = label;
		const value = document.createElement('output');
		const input = document.createElement('input');
		input.type = 'range';
		input.min = String(min);
		input.max = String(max);
		input.step = String(step);
		input.setAttribute('aria-label', label);
		input.dataset.mission = key;
		row.append(value, input);
		panel.append(row);
		const sync = () => {
			input.value = String(target[key]);
			value.value = target[key] + ' ' + unit;
			input.setAttribute('aria-valuetext', value.value);
		};
		input.oninput = () => {
			target[key] = input.valueAsNumber;
			sync();
		};
		sync();
	}
}

/** Graze feel, appended to the flight panel: shake, nose deflection and the proxy overlay. */
export function mountGrazePanel(tuning: GrazeTuning, showProxies: (visible: boolean) => void) {
	const panel = document.querySelector<HTMLElement>('#tuning')!;
	const heading = document.createElement('h2');
	heading.textContent = 'Hull graze';
	panel.append(heading);
	function slider(
		key: 'shakePerSpeed' | 'maxShake' | 'shakeDecay' | 'deflectRate',
		label: string,
		unit: string,
		max: number,
		step: number
	) {
		const row = document.createElement('label');
		row.textContent = label;
		const value = document.createElement('output');
		const input = document.createElement('input');
		input.type = 'range';
		input.min = '0';
		input.max = String(max);
		input.step = String(step);
		input.value = String(tuning[key]);
		input.setAttribute('aria-label', label);
		const refresh = () => {
			value.value = tuning[key] + ' ' + unit;
			input.setAttribute('aria-valuetext', value.value);
		};
		input.oninput = () => {
			tuning[key] = input.valueAsNumber;
			refresh();
		};
		refresh();
		row.append(value, input);
		panel.append(row);
	}
	slider('shakePerSpeed', 'Shake per impact speed', 'm per m/s', 0.03, 0.001);
	slider('maxShake', 'Maximum shake', 'm', 6, 0.1);
	slider('shakeDecay', 'Shake decay', 's', 1, 0.01);
	slider('deflectRate', 'Nose deflect off hull', '°/s', 1080, 10);
	const row = document.createElement('label');
	const toggle = document.createElement('input');
	toggle.type = 'checkbox';
	toggle.onchange = () => showProxies(toggle.checked);
	row.append(toggle, ' Show collision proxies');
	panel.append(row);
}
