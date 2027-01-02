import { describe, expect, it } from 'vitest';
import { aimToScreen, screenToAim, type Lens } from './aim';
import {
	HUD_GAP,
	inPlay,
	NEAREST,
	pickReticleDepth,
	playArea,
	reticleDepth,
	reticleDraw,
	reticleShows
} from './reticleDepth';
import { MODE_CAPS, PLAYER_MODES } from '../playerMode';

const VIEW = { width: 1280, height: 720 };
/** The HUD as the city shows it at 1280x720: the top bar's foot, the instruments' head. */
const HUD = { top: 56, bottom: 565 };
const HALF = 22.4;
const px = (n: number, size: number) => ((n + 1) / 2) * size;

describe('the play area (#983, the green box)', () => {
	const area = playArea(VIEW, HUD, HALF);

	it('runs from the top bar to the bottom band, the brackets and a gap inside', () => {
		expect(px(area.top, VIEW.height)).toBeCloseTo(HUD.top + HALF + HUD_GAP);
		expect(px(area.bottom, VIEW.height)).toBeCloseTo(HUD.bottom - HALF - HUD_GAP);
		expect(px(area.left, VIEW.width)).toBeCloseTo(HALF + HUD_GAP);
		expect(px(area.right, VIEW.width)).toBeCloseTo(VIEW.width - HALF - HUD_GAP);
	});

	it('keeps no rectangle round the craft: every point inside it stays where it is', () => {
		// A grid over the whole area, the craft's place low in the middle included (#891's red box).
		for (let i = 0; i <= 20; i++)
			for (let j = 0; j <= 20; j++) {
				const p = {
					x: area.left + ((area.right - area.left) * i) / 20,
					y: area.top + ((area.bottom - area.top) * j) / 20
				};
				expect(inPlay(p, area)).toEqual(p);
			}
		// The middle of the screen, a little low: where the chase seat puts the Veritech.
		const onCraft = { x: 0, y: 0.25 };
		expect(inPlay(onCraft, area)).toBe(onCraft);
	});

	it('holds a point outside it on its edge, side to side kept', () => {
		expect(inPlay({ x: 0.3, y: 0.95 }, area)).toEqual({ x: 0.3, y: area.bottom });
		expect(inPlay({ x: 0.3, y: -1 }, area)).toEqual({ x: 0.3, y: area.top });
		expect(inPlay({ x: -1, y: 0 }, area)).toEqual({ x: area.left, y: 0 });
		expect(inPlay({ x: 1, y: 0 }, area)).toEqual({ x: area.right, y: 0 });
	});

	it('keeps the HUD band below out of reach: the bottom of the screen is not in it', () => {
		expect(px(area.bottom, VIEW.height) + HALF).toBeLessThan(HUD.bottom);
	});

	it('with no HUD round it is the whole screen, less the brackets', () => {
		const whole = playArea(VIEW, { top: 0, bottom: VIEW.height }, HALF);
		expect(px(whole.top, VIEW.height)).toBeCloseTo(HALF + HUD_GAP);
		expect(px(whole.bottom, VIEW.height)).toBeCloseTo(VIEW.height - HALF - HUD_GAP);
	});

	it('on a screen too short between the bands, is one line midway', () => {
		const squeezed = playArea(VIEW, { top: 340, bottom: 380 }, HALF);
		expect(squeezed.top).toBe(squeezed.bottom);
		expect(px(squeezed.top, VIEW.height)).toBeCloseTo(360);
	});
});

describe('the reticle in the world (#983)', () => {
	const lens: Lens = { fov: 0.83, aspect: 16 / 9, vertical: true };

	it('sits where the aim ray meets the world, as depth ahead of the eye', () => {
		const at = { x: 0, y: 0 };
		expect(reticleDepth(at, 120, 900)).toBeCloseTo(120);
		// Off centre, the same distance along the ray is a shallower depth.
		const side = { x: 0.3, y: -0.2 };
		expect(reticleDepth(side, 120, 900)).toBeCloseTo(120 / Math.hypot(0.3, 0.2, 1));
	});

	it('with nothing in range is far out, beyond any craft, never past the far cap', () => {
		expect(reticleDepth({ x: 0, y: 0 }, null, 900)).toBe(900);
		expect(reticleDepth({ x: 0, y: 0 }, 5000, 900)).toBe(900);
		expect(reticleDepth({ x: 0, y: 0 }, 0.01, 900)).toBe(NEAREST);
	});

	// The craft's depth at a pixel under the reticle, as the stencilled depth test reads it.
	const CRAFT = 14;

	it('is hidden where the Veritech is nearer than the aim point', () => {
		// Aiming past the craft into the city, 200 m down the street.
		const depth = reticleDepth(screenToAim({ x: 0, y: 0.2 }, lens), 200, 900);
		expect(reticleShows(depth, CRAFT)).toBe(false);
		// Nothing in range: still beyond the craft, still hidden by it.
		expect(reticleShows(reticleDepth({ x: 0, y: 0 }, null, 900), CRAFT)).toBe(false);
	});

	it('draws over the Veritech where the aim point is nearer than it', () => {
		// A lamp post between the camera and the craft, 6 m off.
		const depth = reticleDepth({ x: 0, y: 0 }, 6, 900);
		expect(reticleShows(depth, CRAFT)).toBe(true);
	});

	it('is never hidden by anything but the craft: off it, it always shows', () => {
		for (const hit of [null, 3, 40, 900]) {
			expect(reticleShows(reticleDepth({ x: 0, y: 0 }, hit, 900), null)).toBe(true);
		}
	});

	it('round-trips the screen point it is placed at', () => {
		const p = { x: 0.31, y: 0.27 };
		const back = aimToScreen(screenToAim(p, lens), lens);
		expect(back.x).toBeCloseTo(p.x);
		expect(back.y).toBeCloseTo(p.y);
	});
});

describe('every reticle draws the one way (#983)', () => {
	it('in every mode and every device that shows one, it draws in the world (#971 S5: its MODE_CAPS row)', () => {
		for (const mode of PLAYER_MODES)
			for (const device of ['mouse', 'touch', 'gamepad'] as const) {
				// Gamepad shows a reticle in Guardian and Battloid (#4580), not in Fighter or on foot.
				const shows = MODE_CAPS[mode].reticle && (device !== 'gamepad' || mode !== 'fighter');
				const how = reticleDraw({ mode, device, depth: true });
				expect(how).toBe(shows ? 'world' : 'none');
				// The kill switch puts each back on the HUD, over everything.
				const off = reticleDraw({ mode, device, depth: false });
				expect(off).toBe(shows ? 'overlay' : 'none');
			}
	});

	it('shows one in every form of the machine, and none on foot', () => {
		for (const mode of ['fighter', 'guardian', 'battloid'] as const)
			expect(reticleDraw({ mode, device: 'mouse', depth: true })).toBe('world');
		for (const device of ['mouse', 'touch', 'gamepad'] as const)
			expect(reticleDraw({ mode: 'foot', device, depth: true })).toBe('none');
	});

	it('`?reticledepth=off` is the kill switch', () => {
		expect(pickReticleDepth('')).toBe(true);
		expect(pickReticleDepth('?reticledepth=off')).toBe(false);
		expect(pickReticleDepth('?reticledepth=0')).toBe(false);
		expect(pickReticleDepth('?reticledepth=on')).toBe(true);
	});
});
