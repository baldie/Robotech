import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIGHTER_BODY, legsBody } from './city/breakThrough';
import { createMode, defaultGuardianTuning, tuningAt, type ModeState } from './guardian/mode';
import { createPilot } from './onfoot/pilot';
import type { Run } from './run';
import { TAKEOFF } from './spare/takeoff';
import {
	bodyAt,
	capsOf,
	machineBody,
	MODE_CAPS,
	modeShows,
	PLAYER_MODES,
	playerModeOf,
	type PlayerMode
} from './playerMode';
import { pickUse, type ThumbButton } from '../ui/hud/usePrompt';
import { reticleDraw } from './gun/reticleDepth';

type Fixture = Pick<Run, 'foot' | 'mode' | 'craft' | 'wheels'>;

const craft = {
	position: { x: 10, y: 20, z: 30 },
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	speed: 0
} as unknown as Run['craft'];

/** One run per mode, as the game puts the player in it. */
const FIXTURES: Record<PlayerMode, Fixture> = {
	fighter: { foot: null, mode: createMode(), craft },
	guardian: { foot: null, mode: { ...createMode(), form: 'guardian', progress: 1 }, craft },
	battloid: {
		foot: null,
		mode: { ...createMode(), form: 'battloid', progress: 1, stand: 1 },
		craft
	},
	foot: {
		foot: createPilot({ x: 1, y: 0, z: 2 }, 0),
		mode: { ...createMode(), form: 'guardian', progress: 1, park: 1 },
		craft
	}
};

describe('one player mode (#971 S5)', () => {
	it('reads every mode back from its run, and the fighter with no modes at all (space)', () => {
		for (const mode of PLAYER_MODES) expect(playerModeOf(FIXTURES[mode])).toBe(mode);
		expect(playerModeOf({ foot: null, mode: null })).toBe('fighter');
		// The pilot out of a parked Battloid is on foot, whatever the machine's form.
		expect(playerModeOf({ ...FIXTURES.battloid, foot: FIXTURES.foot.foot })).toBe('foot');
	});

	it('has a row for every mode, each decided whole', () => {
		expect(Object.keys(MODE_CAPS).sort()).toEqual([...PLAYER_MODES].sort());
		for (const mode of PLAYER_MODES) {
			const caps = MODE_CAPS[mode];
			const pilot = caps.body === 'pilot';
			// The pilot's eye draws and hears the pilot; the chase seat the machine.
			expect(caps.observer).toBe(pilot ? 'shoulder' : 'chase');
			// One hit on foot (#441); the shield, then the hull, in the machine.
			expect(caps.damage).toBe(pilot ? 'one-hit' : 'shield-hull');
			// Cars are solid on foot; the machine knocks them over.
			expect(caps.breaks === null).toBe(pilot);
			// No gun, no reticle (#577: on foot the use pointer is the reticle).
			expect(caps.reticle).toBe(caps.gun);
			expect(caps.input.map === 'foot').toBe(pilot);
			expect(capsOf(FIXTURES[mode])).toBe(caps);
		}
	});

	it("the body is where the player is: the pilot's soles on foot, the machine's pivot in it", () => {
		for (const mode of PLAYER_MODES) {
			const f = FIXTURES[mode];
			expect(bodyAt(f)).toEqual(
				MODE_CAPS[mode].body === 'pilot' ? f.foot!.position : craft.position
			);
		}
	});

	it("breaks the street with the soles' own depth in every form (#966 §2.4)", () => {
		const t = defaultGuardianTuning;
		for (const mode of PLAYER_MODES) {
			const f = FIXTURES[mode];
			const breaks = MODE_CAPS[mode].breaks;
			if (!breaks) continue;
			const m = f.mode as ModeState;
			const expected =
				m.progress > 0.5
					? legsBody(tuningAt(t, m.stand, m.park, m.crouch ?? 0).footHeight)
					: FIGHTER_BODY;
			expect(breaks(f, t)).toEqual(expected);
		}
		expect(machineBody(FIXTURES.battloid, t).below).toBe(t.battloid.footHeight);
		expect(machineBody(FIXTURES.guardian, t).below).toBe(t.footHeight);
		// Kneeling in cover (#689): lower again.
		const kneel = { ...FIXTURES.battloid, mode: { ...FIXTURES.battloid.mode!, crouch: 1 } };
		expect(machineBody(kneel, t).below).toBe(t.cover!.footHeight);
		// On its wheels (#674) the fighter reaches the street; with no Guardian, the fuselage.
		expect(
			machineBody({ ...FIXTURES.fighter, wheels: {} as NonNullable<Run['wheels']> }, t).below
		).toBe(TAKEOFF.rideHeight);
		expect(machineBody(FIXTURES.battloid, null)).toEqual(FIGHTER_BODY);
	});

	it('puts every always-open offer on the side button, never the centre (#942)', () => {
		for (const mode of PLAYER_MODES)
			for (const offer of MODE_CAPS[mode].side)
				expect(pickUse(offer, MODE_CAPS[mode].side)).toEqual({ centre: null, side: offer });
		// No Leave cover any more (#1108): the crouch is held, not offered.
		expect(MODE_CAPS.battloid.side).toEqual(['out']);
	});

	it('shows only the thumb buttons a mode has, and gives touch every control the keys have', () => {
		const thumbs: readonly ThumbButton[] = ['transform', 'fire', 'missile', 'hop', 'drop', 'exit'];
		for (const mode of PLAYER_MODES) {
			const caps = MODE_CAPS[mode];
			for (const b of caps.buttons)
				expect([...thumbs, 'battloid', 'crouch'] as string[]).toContain(b);
			// Touch's jump and crouch are buttons the mode shows.
			expect(caps.input.touchJump).toBe(modeShows(mode, 'hop'));
			expect(caps.input.touchCrouch).toBe(modeShows(mode, 'crouch'));
			// The gun's button where the gun is; Get out on the side where the mode offers it.
			expect(modeShows(mode, 'fire')).toBe(caps.gun);
			expect(modeShows(mode, 'exit')).toBe(caps.side.length > 0);
		}
		// On foot (#416): jump and crouch on touch, as Space and C and the pad's X and LB.
		expect(MODE_CAPS.foot.input).toMatchObject({ touchJump: true, touchCrouch: true });
		// Battloid crouches as on foot (#1108); Fighter and Guardian have no crouch button.
		expect(MODE_CAPS.battloid.input.touchCrouch).toBe(true);
		expect(MODE_CAPS.guardian.input.touchCrouch).toBe(false);
		expect(MODE_CAPS.fighter.input.touchCrouch).toBe(false);
		expect(modeShows('foot', 'transform')).toBe(false);
	});

	it("draws the reticle by the mode's row (#983)", () => {
		for (const mode of PLAYER_MODES)
			expect(reticleDraw({ mode, device: 'mouse', depth: true })).toBe(
				MODE_CAPS[mode].reticle ? 'world' : 'none'
			);
	});
});

/**
 * The inline mode checks left (#966 §3: about 160 when it was written). Each
 * system asks `playerModeOf` / `MODE_CAPS` now; what is left reads the pilot or
 * the machine as data. A new inline check must go through the table instead:
 * this count only goes down.
 */
describe('no new inline mode checks (#971 S5)', () => {
	const CEILING: Record<string, number> = {
		'src/main.ts': 39,
		'src/core/run.ts': 54,
		'src/render/devices/flightInput.ts': 0
	};
	it.each(Object.entries(CEILING))('%s', (file, ceiling) => {
		const src = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
		const checks = src.match(/\b(run|now)\.foot\b|\.form [!=]==/g) ?? [];
		expect(checks.length).toBeLessThanOrEqual(ceiling);
	});
});
