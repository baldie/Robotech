import { describe, expect, it } from 'vitest';
import { edgeTilt, LOOK, stepLook } from '../guardian/look';
import { defaultTouchTuning, touchCommands, touchReticle, type Finger } from '../input/touch';
import { screenToAim, type Lens } from './aim';
import { hudEdges, inPlay, playArea, type HudBox } from './reticleDepth';
import { heldSight } from './sight';

/**
 * #1472, David: "on mobile, it seems the cursor will not go below mid screen
 * when in guardian or battroid mode. This makes it impossible to look back
 * down once you've looked up".
 *
 * The HUD as a Pixel 7 held upright draws it (412 x 839, measured in the
 * built game): the top bar, the instruments bottom left, and the thumb
 * column down the right edge, one button taller in Battloid (Hop, then Get
 * out on top). The reticle's half size at today's 2x is 22.4 px.
 */
const PHONE = { width: 412, height: 839 };
const HALF = 22.4;
const box = (left: number, top: number, right: number, bottom: number): HudBox => ({
	left,
	top,
	right,
	bottom
});
const TOP_BAR = [box(8, 11, 404, 55), box(11, 11, 90, 37)];
const INSTRUMENTS = box(14, 657, 297, 824);
const COLUMN = [box(307, 639, 398, 695), box(307, 703, 398, 759), box(292, 768, 398, 824)];
const LAYOUTS = {
	guardian: [INSTRUMENTS, ...COLUMN, box(307, 574, 398, 630)],
	battloid: [INSTRUMENTS, ...COLUMN, box(307, 574, 398, 630), box(307, 446, 398, 502)]
} as const;
const MODES = Object.keys(LAYOUTS) as (keyof typeof LAYOUTS)[];

const lens: Lens = { fov: 0.83, aspect: PHONE.width / PHONE.height, vertical: true };
const areaOf = (mode: keyof typeof LAYOUTS) =>
	playArea(PHONE, hudEdges(PHONE, TOP_BAR, LAYOUTS[mode]), HALF);
const radius = Math.min(PHONE.width, PHONE.height) * defaultTouchTuning.radiusFraction;

/** The reticle a touch stick puts on the phone, held in the mode's play area. */
function dragged(mode: keyof typeof LAYOUTS, dy: number) {
	const steer: Finger = { dx: 0, dy, role: 'steer' };
	const c = touchCommands(
		{ scheme: 'drag', fingers: [steer], radius, tilt: null, throttle: 0.5 },
		defaultTouchTuning
	);
	return inPlay(touchReticle(c), areaOf(mode));
}

describe('the reticle comes back below mid-screen on a phone (#1472)', () => {
	for (const mode of MODES) {
		it(`${mode}, drag: up, then down, the aim goes below level`, () => {
			const up = dragged(mode, -3 * radius);
			expect(up.y).toBeLessThan(-0.5);
			const down = dragged(mode, 3 * radius);
			// Below mid-screen, so the aim through it points below level.
			expect(down.y).toBeGreaterThan(0.3);
			expect(screenToAim(down, lens).y).toBeLessThan(0);
		});

		it(`${mode}, tilt: nose up, then nose down, the aim goes below level`, () => {
			const at = (pitch: number) =>
				inPlay(
					touchReticle(
						touchCommands(
							{
								scheme: 'tilt',
								fingers: [],
								radius,
								tilt: { pitch, yaw: 0 },
								throttle: 0.5
							},
							defaultTouchTuning
						)
					),
					areaOf(mode)
				);
			expect(at(1).y).toBeLessThan(-0.5);
			expect(at(-1).y).toBeGreaterThan(0.3);
			expect(screenToAim(at(-1), lens).y).toBeLessThan(0);
		});

		it(`${mode}, mouse: the cursor at the bottom tilts the view below level again`, () => {
			// The mouse's sight shares the play area (core/gun/sight): pushed to
			// the top the view tilts up; pushed to the bottom it must tilt back
			// down, past level, to the deliberate downward limit.
			const area = areaOf(mode);
			const step = (look: number, cursorY: number) => {
				const s = heldSight({ x: 0, y: cursorY }, lens, area, null);
				return stepLook(look, edgeTilt(s.point, s.reach!), 1000);
			};
			let look = 0;
			for (let i = 0; i < 3; i++) look = step(look, -1);
			expect(look).toBeGreaterThan(0);
			for (let i = 0; i < 5; i++) look = step(look, 1);
			expect(look).toBeCloseTo((-LOOK.downDeg * Math.PI) / 180, 9);
		});

		it(`${mode}, gamepad: the right stick tilts the view back below level`, () => {
			let look = stepLook(0, 1, 1000);
			expect(look).toBeGreaterThan(0);
			for (let i = 0; i < 5; i++) look = stepLook(look, -1, 1000);
			expect(look).toBeCloseTo((-LOOK.downDeg * Math.PI) / 180, 9);
		});
	}
});

describe('the bottom band is what spans the middle, not a side column (#1472)', () => {
	it('the thumb column down the edge does not lift the floor; the instruments set it', () => {
		for (const mode of MODES) expect(hudEdges(PHONE, TOP_BAR, LAYOUTS[mode]).bottom).toBe(657);
	});

	it('a desktop: the instruments set the floor, not the side buttons over Fire', () => {
		const view = { width: 1280, height: 720 };
		const bottom = [
			box(14, 583, 615, 705),
			box(1175, 584, 1266, 640),
			box(1137, 649, 1266, 705),
			box(1158, 520, 1266, 576)
		];
		expect(hudEdges(view, [box(1040, 11, 1270, 55)], bottom)).toEqual({ top: 55, bottom: 583 });
	});

	it('nothing in the lower half leaves the whole height; nothing up top leaves 0', () => {
		expect(hudEdges(PHONE, [], [box(0, 100, 412, 200)])).toEqual({ top: 0, bottom: 839 });
	});
});
