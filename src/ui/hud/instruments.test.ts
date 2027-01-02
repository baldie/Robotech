import { describe, expect, it } from 'vitest';
import {
	controlsHint,
	deadDriveHint,
	driveHint,
	footHint,
	passengerHint,
	takeoffHint
} from './controls';
import { HINT_FADE_MS, HINT_HOLD_MS } from './hintFade';
import { createInstruments, deadDriveState, type Readings } from './instruments';

/** Elements that count their writes. */
function elements() {
	const writes: string[] = [];
	const text = (name: string) => {
		let value: string | null = '';
		return {
			get textContent() {
				return value;
			},
			set textContent(next: string | null) {
				writes.push(name);
				value = next;
			}
		};
	};
	let hidden = false;
	const style = { left: '', top: '' };
	const reticle = {
		get hidden() {
			return hidden;
		},
		set hidden(next: boolean) {
			writes.push('reticle');
			hidden = next;
		},
		style
	};
	let gaugeHidden = false;
	const gauge = {
		get hidden() {
			return gaugeHidden;
		},
		set hidden(next: boolean) {
			writes.push('gauge');
			gaugeHidden = next;
		}
	};
	const parts = {
		gauge,
		speed: text('speed'),
		throttle: text('throttle'),
		controls: text('controls'),
		reticle
	};
	return { parts, writes, style };
}

const flying: Readings = {
	speed: 119.6,
	throttle: 0.5,
	device: 'mouse',
	scheme: 'drag',
	reticle: { x: 0, y: -0.5 }
};

describe('the flight instruments', () => {
	it('shows speed, throttle, the reticle and the controls line for the device', () => {
		const { parts, style } = elements();
		createInstruments(parts).update(flying);
		expect(parts.speed.textContent).toBe('120');
		expect(parts.throttle.textContent).toBe('50%');
		expect(style).toEqual({ left: '50%', top: '25%' });
		expect(parts.reticle.hidden).toBe(false);
		expect(parts.controls.textContent).toBe(controlsHint('mouse', 'drag'));
	});

	it('shows the 2D fallback reticle and swaps the controls line for a pad in Fighter (#4581)', () => {
		const { parts, style } = elements();
		const hud = createInstruments(parts);
		hud.update(flying);
		hud.update({ ...flying, device: 'gamepad', worldReticle: false });
		expect(parts.reticle.hidden).toBe(false);
		expect(style).toEqual({ left: '50%', top: '25%' });
		expect(parts.controls.textContent).toBe(controlsHint('gamepad', 'drag'));
		hud.update({ ...flying, device: 'gamepad', worldReticle: true });
		expect(parts.reticle.hidden).toBe(true);
	});

	it('hides the 2D fallback reticle when the gun line is behind the camera (#4581)', () => {
		const { parts } = elements();
		const hud = createInstruments(parts);
		hud.update({ ...flying, worldReticle: false, hideReticle: true });
		expect(parts.reticle.hidden).toBe(true);
		hud.update({ ...flying, worldReticle: false, hideReticle: false });
		expect(parts.reticle.hidden).toBe(false);
	});

	it('shows the 2D fallback reticle for a pad in Guardian and Battloid when not drawn in the world (#4580)', () => {
		for (const form of ['guardian', 'battloid'] as const) {
			const { parts, style } = elements();
			const hud = createInstruments(parts);
			hud.update({
				...flying,
				device: 'gamepad',
				form,
				reticle: { x: 0, y: -0.25 },
				worldReticle: false
			});
			expect(parts.reticle.hidden).toBe(false);
			expect(style).toEqual({ left: '50%', top: '37.5%' });
			hud.update({ ...flying, device: 'gamepad', form, worldReticle: true });
			expect(parts.reticle.hidden).toBe(true);
		}
	});

	it('hides its 2D mark while the reticle is drawn in the world (#983)', () => {
		const { parts } = elements();
		const hud = createInstruments(parts);
		hud.update({ ...flying, worldReticle: true });
		expect(parts.reticle.hidden).toBe(true);
		hud.update({ ...flying, worldReticle: false });
		expect(parts.reticle.hidden).toBe(false);
	});

	it('writes nothing on a frame where nothing changed', () => {
		const { parts, writes } = elements();
		const hud = createInstruments(parts);
		hud.update(flying);
		writes.length = 0;
		hud.update({ ...flying, speed: 120.2 });
		expect(writes).toEqual([]);
	});

	it('hides the speed and throttle row on foot, where it would cover the pilot (#495)', () => {
		const { parts, writes } = elements();
		const hud = createInstruments(parts);
		hud.update(flying);
		expect(parts.gauge.hidden).toBe(false);
		hud.update({ ...flying, foot: true });
		expect(parts.gauge.hidden).toBe(true);
		writes.length = 0;
		hud.update({ ...flying, foot: true });
		expect(writes).not.toContain('gauge');
		hud.update({ ...flying, guardian: true });
		expect(parts.gauge.hidden).toBe(false);
	});

	it('stages the hint: up at the start and on a change of controls, then gone (#687)', () => {
		const { parts } = elements();
		let now = 0;
		const hint = { dataset: {} as { hint?: string } };
		const hud = createInstruments({ ...parts, hint, clock: () => now });
		hud.update({ ...flying, hudShown: false });
		now = 60_000;
		hud.update({ ...flying, hudShown: false });
		expect(hint.dataset.hint).toBe('shown');
		hud.update(flying);
		expect(hint.dataset.hint).toBe('shown');
		now += HINT_HOLD_MS;
		hud.update(flying);
		expect(hint.dataset.hint).toBe('fading');
		now += HINT_FADE_MS;
		hud.update(flying);
		expect(hint.dataset.hint).toBe('gone');
		hud.update({ ...flying, foot: true });
		expect(hint.dataset.hint).toBe('shown');
		now += HINT_HOLD_MS + HINT_FADE_MS;
		hud.update({ ...flying, foot: true });
		expect(hint.dataset.hint).toBe('gone');
		// A transform is a change of controls too.
		hud.update({ ...flying, form: 'guardian' });
		expect(hint.dataset.hint).toBe('shown');
	});

	it('says to throttle up while the spare waits, fades once it rolls, and stays gone (#769)', () => {
		const { parts } = elements();
		let now = 0;
		const hint = { dataset: {} as { hint?: string; takeoff?: string } };
		const hud = createInstruments({ ...parts, hint, clock: () => now });
		hud.update(flying);
		expect(parts.controls.textContent).toBe(controlsHint('mouse', 'drag'));
		hud.update({ ...flying, takeoff: true });
		expect(parts.controls.textContent).toBe(takeoffHint('mouse'));
		// It holds for as long as the spare waits, past the usual hold.
		now += HINT_HOLD_MS * 3;
		hud.update({ ...flying, takeoff: true });
		expect(hint.dataset).toEqual({ hint: 'shown', takeoff: 'waiting' });
		// It rolls: the line fades, then the controls line is back.
		hud.update(flying);
		expect(hint.dataset).toEqual({ hint: 'fading', takeoff: 'out' });
		expect(parts.controls.textContent).toBe(takeoffHint('mouse'));
		now += HINT_FADE_MS;
		hud.update(flying);
		expect(hint.dataset.takeoff).toBe('');
		expect(parts.controls.textContent).toBe(controlsHint('mouse', 'drag'));
		// Never again once it has rolled (the run no longer asks for it).
		hud.update(flying);
		expect(parts.controls.textContent).toBe(controlsHint('mouse', 'drag'));
	});

	it('never shows the takeoff line on foot', () => {
		const { parts } = elements();
		createInstruments(parts).update({ ...flying, foot: true, takeoff: true });
		expect(parts.controls.textContent).not.toBe(takeoffHint('mouse'));
	});
});

describe('at the wheel (#3342)', () => {
	it('a driver, in a car or on the Cyclone, reads the driving line on every device, not the on-foot keys', () => {
		for (const [device, scheme] of [
			['mouse', 'drag'],
			['gamepad', 'drag'],
			['touch', 'drag']
		] as const) {
			const { parts } = elements();
			const hud = createInstruments(parts);
			// The pilot record stays set at the wheel: foot and driving are both true.
			hud.update({ ...flying, device, scheme, foot: true, driving: true });
			expect(parts.controls.textContent).toBe(driveHint(device));
			expect(parts.controls.textContent).not.toBe(footHint(device));
			expect(parts.controls.textContent).not.toMatch(/jump|crouch/);
			expect(parts.controls.textContent).toMatch(/get out/i);
		}
	});

	it('gets out of the car: the on-foot line comes back', () => {
		const { parts } = elements();
		const hud = createInstruments(parts);
		hud.update({ ...flying, foot: true, driving: true });
		hud.update({ ...flying, foot: true, driving: false });
		expect(parts.controls.textContent).toBe(footHint('mouse'));
	});
});

describe('the passenger seat and the Cyclone (#3342)', () => {
	it('a passenger reads look and the way out on every device, never the on-foot keys', () => {
		for (const device of ['mouse', 'gamepad', 'touch'] as const) {
			const { parts } = elements();
			createInstruments(parts).update({ ...flying, device, foot: true, passenger: true });
			expect(parts.controls.textContent).toBe(passengerHint(device));
			expect(parts.controls.textContent).not.toBe(footHint(device));
			expect(parts.controls.textContent).not.toMatch(/jump|crouch|get in/);
			expect(parts.controls.textContent).toMatch(/get out/i);
		}
	});

	it('the Cyclone is got off, as its button says, at the wheel and as a passenger', () => {
		for (const device of ['mouse', 'gamepad', 'touch'] as const) {
			expect(driveHint(device, true, true)).toMatch(/get off/i);
			expect(driveHint(device, true, true)).not.toMatch(/get out/i);
			expect(passengerHint(device, true)).toMatch(/get off/i);
		}
		const { parts } = elements();
		createInstruments(parts).update({ ...flying, foot: true, driving: true, bike: true });
		expect(parts.controls.textContent).toBe(driveHint('mouse', true, true));
	});
});

describe('a dead car at the wheel (#4575)', () => {
	it('points at the brake while rolling, then at getting out once slow enough, waking the phone hint at each change', () => {
		expect(deadDriveState({ dead: true, seat: 'driver' }, false, true)).toBe('brake');
		expect(deadDriveState({ dead: true, seat: 'driver' }, true, true)).toBe('out');
		expect(deadDriveState({ dead: false, seat: 'driver' }, false, true)).toBeUndefined();
		expect(deadDriveState({ dead: true, seat: 'passenger' }, false, true)).toBeUndefined();
		expect(deadDriveState({ dead: true, seat: 'driver' }, false, false)).toBeUndefined();

		for (const device of ['mouse', 'gamepad', 'touch'] as const) {
			const { parts } = elements();
			const hud = createInstruments(parts);
			hud.update({ ...flying, device, foot: true, driving: true, deadDrive: 'brake' });
			expect(parts.controls.textContent).toBe(deadDriveHint(device));
			expect(parts.controls.textContent).toMatch(/brake/i);
			expect(parts.controls.textContent).not.toMatch(/accelerate|reverse/i);
			hud.update({ ...flying, device, foot: true, driving: true, deadDrive: 'out' });
			expect(parts.controls.textContent).toBe(passengerHint(device));
			expect(parts.controls.textContent).toMatch(/get out/i);
		}

		// On a phone, the hint wakes up when the car dies while rolling and again once slow enough to get out.
		const { parts } = elements();
		let now = 0;
		const hint = { dataset: {} as { hint?: string } };
		const hud = createInstruments({ ...parts, hint, clock: () => now });
		hud.update({ ...flying, device: 'touch', foot: true, driving: true });
		now += HINT_HOLD_MS + HINT_FADE_MS;
		hud.update({ ...flying, device: 'touch', foot: true, driving: true });
		expect(hint.dataset.hint).toBe('gone');
		hud.update({ ...flying, device: 'touch', foot: true, driving: true, deadDrive: 'brake' });
		expect(hint.dataset.hint).toBe('shown');
		now += HINT_HOLD_MS + HINT_FADE_MS;
		hud.update({ ...flying, device: 'touch', foot: true, driving: true, deadDrive: 'brake' });
		expect(hint.dataset.hint).toBe('gone');
		hud.update({ ...flying, device: 'touch', foot: true, driving: true, deadDrive: 'out' });
		expect(hint.dataset.hint).toBe('shown');
	});
});
