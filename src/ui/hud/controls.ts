import type { InputDevice } from '../../core/input/intent';
import type { TouchScheme } from '../../core/input/touch';

/** The one-line controls reminder under the instruments, for the device in use. */
export function controlsHint(device: InputDevice, scheme: TouchScheme): string {
	if (device === 'gamepad') return 'Left stick steer · LB/RB roll · LT/RT throttle · A boost';
	if (device === 'touch')
		return scheme === 'tilt'
			? 'Tilt to steer · hold to boost · two fingers brake'
			: 'Drag to steer · second finger up/down throttle';
	return 'Mouse / arrows steer · A/D roll · W/S throttle · Shift boost';
}
