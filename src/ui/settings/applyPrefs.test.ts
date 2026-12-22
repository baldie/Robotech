import { describe, expect, it, vi } from 'vitest';
import { applyPrefs } from './applyPrefs';

function fakeInput(scheme: 'tilt' | 'drag') {
	return {
		setInvert: vi.fn(),
		setScheme: vi.fn((next: 'tilt' | 'drag') => {
			const changed = next !== scheme;
			scheme = next;
			return changed;
		}),
		calibrate: vi.fn(() => Promise.resolve())
	};
}
const prefs = (tilt: boolean, invertPitch = false) => ({ invertPitch, invertWheel: false, tilt });

describe('applyPrefs (#182)', () => {
	it('flies and stores every change', () => {
		const input = fakeInput('drag');
		const save = vi.fn();
		applyPrefs(input, save)(prefs(false, true), { ...prefs(false, true), tilt: null });
		expect(input.setInvert).toHaveBeenCalledWith(prefs(false, true));
		expect(save).toHaveBeenCalledWith({ ...prefs(false, true), tilt: null });
	});
	it('asks for motion only when the tilt switch itself turned tilt on', async () => {
		const input = fakeInput('tilt');
		const apply = applyPrefs(input, () => {});
		// An invert toggle while tilting: no new prompt, no recentre.
		await apply(prefs(true, true), prefs(true, true));
		expect(input.calibrate).not.toHaveBeenCalled();
		await apply(prefs(false), prefs(false));
		expect(input.setScheme).toHaveBeenLastCalledWith('drag');
		expect(input.calibrate).not.toHaveBeenCalled();
		await apply(prefs(true), prefs(true));
		expect(input.setScheme).toHaveBeenLastCalledWith('tilt');
		expect(input.calibrate).toHaveBeenCalledTimes(1);
	});
	it('settles after the motion answer, so the menu can show it', async () => {
		const input = fakeInput('drag');
		let answered = false;
		input.calibrate.mockImplementation(
			() => new Promise<void>((resolve) => setTimeout(() => ((answered = true), resolve()), 0))
		);
		await applyPrefs(input, () => {})(prefs(true), prefs(true));
		expect(answered).toBe(true);
	});
});
