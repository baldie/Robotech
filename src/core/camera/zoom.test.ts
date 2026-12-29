import { describe, expect, it } from 'vitest';
import { CAMERA_ZOOM, defaultCameraZoom, isDefaultCameraZoom, stepCameraZoom } from './zoom';

describe('camera zoom (#3396)', () => {
	it('starts at default third-person distance (scale 1)', () => {
		const z = defaultCameraZoom();
		expect(z.firstPerson).toBe(false);
		expect(z.scale).toBe(1);
		expect(isDefaultCameraZoom(z)).toBe(true);
		expect(isDefaultCameraZoom({ scale: 0.9, firstPerson: false })).toBe(false);
		expect(isDefaultCameraZoom({ scale: 1, firstPerson: true })).toBe(false);
	});

	it('adjusts distance in small increments within [min, max]', () => {
		let z = defaultCameraZoom();
		// Scroll closer one notch at a time down to min.
		z = stepCameraZoom(z, 1);
		expect(z).toMatchObject({ firstPerson: false, scale: 0.9 });
		expect(isDefaultCameraZoom(z)).toBe(false);
		for (let i = 0; i < 4; i++) z = stepCameraZoom(z, 1);
		expect(z).toMatchObject({ firstPerson: false, scale: CAMERA_ZOOM.min });

		// Scroll outward back to default and up to max.
		for (let i = 0; i < 5; i++) z = stepCameraZoom(z, -1);
		expect(z).toMatchObject({ firstPerson: false, scale: 1 });
		for (let i = 0; i < 5; i++) z = stepCameraZoom(z, -1);
		expect(z).toMatchObject({ firstPerson: false, scale: CAMERA_ZOOM.max });
		// Clamped at max.
		const beyond = stepCameraZoom(z, -3);
		expect(beyond).toBe(z);
	});

	it('switches to first person at full zoom in, and returns to closest third person on scroll out', () => {
		let z = defaultCameraZoom();
		// 5 notches reach closest third-person (0.5).
		for (let i = 0; i < 5; i++) z = stepCameraZoom(z, 1);
		expect(z).toMatchObject({ firstPerson: false, scale: CAMERA_ZOOM.min });

		// One more notch enters first person.
		z = stepCameraZoom(z, 1);
		expect(z).toMatchObject({ firstPerson: true, scale: CAMERA_ZOOM.min });

		// Further scrolling in stays in first person.
		const deeper = stepCameraZoom(z, 3);
		expect(deeper).toBe(z);

		// One notch back out returns to the closest third-person distance.
		z = stepCameraZoom(z, -1);
		expect(z).toMatchObject({ firstPerson: false, scale: CAMERA_ZOOM.min });

		// Next notch continues moving outward.
		z = stepCameraZoom(z, -1);
		expect(z).toMatchObject({ firstPerson: false, scale: 0.6 });
	});

	it('handles continuous small trackpad deltas without flickering at the first-person threshold', () => {
		let z = defaultCameraZoom();
		// 50 tiny 0.1-notch events reach closest third-person (0.5).
		for (let i = 0; i < 50; i++) z = stepCameraZoom(z, 0.1);
		expect(z).toMatchObject({ firstPerson: false, scale: CAMERA_ZOOM.min });

		// Half a notch further stays third-person (hysteresis prevents flicker).
		for (let i = 0; i < 5; i++) z = stepCameraZoom(z, 0.1);
		expect(z.firstPerson).toBe(false);
		expect(z.scale).toBe(CAMERA_ZOOM.min);

		// Completing the full notch enters first person.
		for (let i = 0; i < 5; i++) z = stepCameraZoom(z, 0.1);
		expect(z.firstPerson).toBe(true);

		// Half a notch out stays in first person.
		for (let i = 0; i < 5; i++) z = stepCameraZoom(z, -0.1);
		expect(z.firstPerson).toBe(true);

		// Completing the full notch out exits to closest third-person.
		for (let i = 0; i < 5; i++) z = stepCameraZoom(z, -0.1);
		expect(z).toMatchObject({ firstPerson: false, scale: CAMERA_ZOOM.min });
	});

	it('ignores zero or non-finite wheel deltas', () => {
		const z = defaultCameraZoom();
		// A real notch moves it, so staying put below means something.
		expect(stepCameraZoom(z, 1)).not.toBe(z);
		expect(stepCameraZoom(z, 0)).toBe(z);
		expect(stepCameraZoom(z, Number.NaN)).toBe(z);
	});
});
