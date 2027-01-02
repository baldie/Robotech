/**
 * Look responds the same in all four directions (#1025): in every Veritech
 * mode, on foot, in every biome, for mouse, touch and pad. From a level pose,
 * away from the limits, +pitch and -pitch (and +yaw and -yaw) answer the same
 * input with the same rate; the limits are where the code says (LOOK for the
 * machine's tilt, #546; the pilot's pitch, #222).
 *
 * What a biome changes for the look is how far the mouse's reticle can go:
 * the play area between the HUD's bars (#983) and, with ground under the
 * machine, the gun's arc (#929). Both are here as each biome has them.
 */
import { describe, expect, it } from 'vitest';
import { boxOccluders } from '../world/occlusion';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { aimLimits, arcAim, edgeTurn, type AimPoint, type Gunner, type Sight } from '../gun/aim';
import { fighterAim } from '../gun/gun';
import { playArea, type PlayArea } from '../gun/reticleDepth';
import { heldSight } from '../gun/sight';
import { footLook, type LookTravel } from '../input/foot';
import { defaultTouchTuning, touchCommands } from '../input/touch';
import { PILOT } from '../onfoot/pilot';
import { defaultBattloidTuning, defaultGuardianTuning, stepGuardian } from './guardian';
import { LOOK, lookLimits } from './look';
import { gunAim } from './view';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const lens = { fov: 0.83, aspect: 1280 / 720, vertical: true };
const limits = aimLimits(lens);

function rules(): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		occluders: boxOccluders([street]),
		guardian: {
			tuning: { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } },
			ground: [street],
			step: stepGuardian,
			aim: gunAim,
			fighterAim,
			look: LOOK
		}
	};
}

/** A seat behind and over the machine, its gun's mount, the ground under its feet. */
const gunner: Gunner = {
	eye: { x: 0, y: 14, z: -16 },
	target: { x: 0, y: 6, z: 30 },
	mount: { x: 0, y: 6, z: 0 },
	facing: { x: 0, y: 0, z: 1 },
	ground: 0
};

/**
 * Each biome's play area at 1280 x 720 (the HUD's top bar's foot and bottom
 * band's top, px; the reticle's half size at 2x, 22.4 px) and whether the
 * gun's arc holds the reticle: in space there is no ground under it.
 */
const BIOMES: { name: string; area: PlayArea; arc: boolean }[] = [
	{
		name: 'space',
		area: playArea({ width: 1280, height: 720 }, { top: 52, bottom: 563 }, 22.4),
		arc: false
	},
	{
		name: 'hull/deck',
		area: playArea({ width: 1280, height: 720 }, { top: 52, bottom: 520 }, 22.4),
		arc: true
	},
	{
		name: 'city',
		area: playArea({ width: 1280, height: 720 }, { top: 52, bottom: 520 }, 22.4),
		arc: true
	}
];

const sightFor = (biome: (typeof BIOMES)[number], cursor: { x: number; y: number }): Sight =>
	heldSight(
		cursor,
		lens,
		biome.area,
		biome.arc ? (p: AimPoint) => arcAim(p, limits, gunner) : null
	);

/** The cursor `share` of the way from the centre to the edge of the play area (+ up / right). */
function toward(
	biome: (typeof BIOMES)[number],
	dir: 'up' | 'down' | 'left' | 'right',
	share: number
) {
	const reach = sightFor(biome, { x: 0, y: 0 }).reach!;
	const t = Math.tan(Math.atan(reach[dir]) * share);
	const h = { x: Math.tan(lens.fov / 2) * lens.aspect, y: Math.tan(lens.fov / 2) };
	if (dir === 'up') return { x: 0, y: -t / h.y };
	if (dir === 'down') return { x: 0, y: t / h.y };
	if (dir === 'right') return { x: t / h.x, y: 0 };
	return { x: -t / h.x, y: 0 };
}

const input = (look: number, sight: Sight | null): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	fire: () => false,
	aim: () => sight,
	look: () => look
});

function play(run: Run, i: RunInput, n: number, r: RunRules): Run {
	for (let k = 0; k < n; k++) run = stepRun(run, i, r).run;
	return run;
}

const r = rules();
const idle = (transform: number[], hold: number[]): RunInput => {
	let t = 0;
	let s = 0;
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		transform: () => transform.includes(t++),
		hold: () => hold.includes(s++)
	};
};
const guardianRun = play(createRun(r, 'deck'), idle([0], []), 240, r);
const battloidRun = play(guardianRun, idle([], [0]), 120, r);
const fighterRun = createRun(r, 'deck');
const MODES = [
	{ name: 'Guardian', run: guardianRun, form: 'guardian' },
	{ name: 'Battloid', run: battloidRun, form: 'battloid' }
] as const;

/** A few steps: well short of either limit from level. */
const STEPS = 6;

describe('the poses the matrix starts from', () => {
	it('are level, in the form named', () => {
		for (const m of MODES) {
			expect(m.run.mode?.form).toBe(m.form);
			expect(m.run.look ?? 0).toBe(0);
		}
		expect(fighterRun.mode?.form ?? 'fighter').toBe('fighter');
	});
});

describe.each(MODES)('$name: look answers the same up and down (#1025)', (mode) => {
	describe.each(BIOMES)('in $name', (biome) => {
		it('mouse: the reticle the same share toward the top or the bottom tilts the same', () => {
			for (const share of [0.8, 0.95, 1]) {
				const up = play(mode.run, input(0, sightFor(biome, toward(biome, 'up', share))), STEPS, r);
				const down = play(
					mode.run,
					input(0, sightFor(biome, toward(biome, 'down', share))),
					STEPS,
					r
				);
				expect(up.look).toBeGreaterThan(0);
				expect(down.look).toBeCloseTo(-up.look!, 9);
			}
			// Pushed past the play area's bottom: the full rate down, as past its top, up.
			const top = play(mode.run, input(0, sightFor(biome, { x: 0, y: -1 })), STEPS, r);
			const bottom = play(mode.run, input(0, sightFor(biome, { x: 0, y: 1 })), STEPS, r);
			const full = (LOOK.rateDeg * Math.PI * STEPS) / 180 / 60;
			expect(top.look).toBeCloseTo(full, 6);
			expect(bottom.look).toBeCloseTo(-full, 6);
		});

		it('mouse: the reticle the same share toward either side turns the same', () => {
			for (const share of [0.6, 0.9, 1]) {
				const right = sightFor(biome, toward(biome, 'right', share));
				const left = sightFor(biome, toward(biome, 'left', share));
				const turn = edgeTurn(right.point, right.reach!);
				expect(turn).toBeGreaterThan(0);
				expect(edgeTurn(left.point, left.reach!)).toBeCloseTo(-turn, 9);
			}
		});

		it('pad: the right stick up or down tilts the same', () => {
			for (const s of [0.3, 0.7, 1]) {
				const up = play(mode.run, input(s, null), STEPS, r);
				const down = play(mode.run, input(-s, null), STEPS, r);
				expect(up.look).toBeGreaterThan(0);
				expect(down.look).toBeCloseTo(-up.look!, 9);
			}
		});

		it('touch: the right thumb up or down tilts the same, and lifting holds the view (#4580)', () => {
			const R = 60;
			for (const frac of [0.3, 0.7, 1]) {
				const dy = R * frac;
				const upCmd = touchCommands(
					{
						scheme: 'drag',
						fingers: [{ dx: 0, dy: -dy, role: 'right' }],
						radius: R,
						tilt: null,
						throttle: 0.5,
						fighter: false
					},
					defaultTouchTuning
				);
				const downCmd = touchCommands(
					{
						scheme: 'drag',
						fingers: [{ dx: 0, dy, role: 'right' }],
						radius: R,
						tilt: null,
						throttle: 0.5,
						fighter: false
					},
					defaultTouchTuning
				);
				const up = play(mode.run, input(upCmd.aimPitch ?? 0, null), STEPS, r);
				const down = play(mode.run, input(downCmd.aimPitch ?? 0, null), STEPS, r);
				expect(up.look).toBeGreaterThan(0);
				expect(down.look).toBeCloseTo(-up.look!, 9);
				// Lifting the thumb (no fingers down) leaves aimPitch at 0 and holds the view.
				const liftCmd = touchCommands(
					{
						scheme: 'drag',
						fingers: [],
						radius: R,
						tilt: null,
						throttle: 0.5,
						fighter: false
					},
					defaultTouchTuning
				);
				expect(liftCmd.aimPitch).toBe(0);
				expect(play(up, input(liftCmd.aimPitch ?? 0, null), STEPS, r).look).toBe(up.look);
			}
		});
	});

	it('the limits are LOOK’s: 40 degrees up, 25 down', () => {
		const { min, max } = lookLimits();
		expect(play(mode.run, input(1, null), 300, r).look).toBe(max);
		expect(play(mode.run, input(-1, null), 300, r).look).toBe(min);
		expect((max * 180) / Math.PI).toBeCloseTo(LOOK.upDeg, 9);
		expect((min * 180) / Math.PI).toBeCloseTo(-LOOK.downDeg, 9);
	});
});

describe('Fighter: the look stays level for every input (#546)', () => {
	it.each(BIOMES)('in $name', (biome) => {
		for (const i of [
			input(1, null),
			input(-1, null),
			input(0, sightFor(biome, { x: 0, y: -1 })),
			input(0, sightFor(biome, { x: 0, y: 1 }))
		])
			expect(play(fighterRun, i, STEPS, r).look ?? 0).toBe(0);
	});
});

describe('On foot: look answers the same each way, for every input (#1025)', () => {
	const still: LookTravel = { thumb: { x: 0, y: 0 }, stick: { x: 0, y: 0 }, keys: { x: 0, y: 0 } };
	const inputs: { name: string; travel: (x: number, y: number) => LookTravel }[] = [
		// Screen y down: a move down the screen is a look down.
		{ name: 'mouse', travel: (x, y) => ({ ...still, mouse: { x: x * 40, y: y * 40 } }) },
		{ name: 'touch', travel: (x, y) => ({ ...still, thumb: { x: x * 30, y: y * 30 } }) },
		{ name: 'pad', travel: (x, y) => ({ ...still, stick: { x: x * 0.6, y: y * 0.6 } }) }
	];
	// The pilot's look is the same in every biome (#222): one table.
	it.each(inputs)('$name', ({ travel }) => {
		const down = footLook(travel(0, 1), 1000 / 60);
		const up = footLook(travel(0, -1), 1000 / 60);
		const right = footLook(travel(1, 0), 1000 / 60);
		const left = footLook(travel(-1, 0), 1000 / 60);
		expect(up.tilt).toBeGreaterThan(0);
		expect(down.tilt).toBeCloseTo(-up.tilt, 12);
		expect(right.turn).toBeGreaterThan(0);
		expect(left.turn).toBeCloseTo(-right.turn, 12);
	});

	it('the pilot’s pitch limits are as far down as up', () => {
		expect(PILOT.pitchMin).toBeCloseTo(-PILOT.pitchMax, 12);
	});
});
