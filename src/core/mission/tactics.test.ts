import { describe, expect, it } from 'vitest';
import type { Quat, Vec3 } from '../math';
import { STEP_MS } from '../loop';
import { NEW_SDF1_LAYOUT } from './breach';
import {
	ENEMY_AI_DEFAULT,
	createTactics,
	defaultIntruderAi,
	intruderTree,
	pickIntruderAi,
	senseIntruder,
	stepTactics
} from './tactics';
import { tick } from '../ai/tree';

const { hull: SDF1_HULL } = NEW_SDF1_LAYOUT;

const level: Quat = { x: 0, y: 0, z: 0, w: 1 };
const player = { position: { x: 0, y: 0, z: 0 }, orientation: level };
/** Far out in front of the ship, well clear of the hull. */
const open: Vec3 = { x: 0, y: 0, z: -6000 };

describe('picking the intruder AI', () => {
	it('ships on (#302); ?enemy=off turns it off', () => {
		// David's verdict on #192 (#302): the tactical intruder is how the game plays.
		expect(ENEMY_AI_DEFAULT).toBe(true);
		expect(pickIntruderAi('')).toEqual(defaultIntruderAi);
		expect(pickIntruderAi('?enemy=off')).toBeNull();
	});

	it('takes ?enemy=utility as a debug alias, and ?enemy=off as a kill switch', () => {
		expect(pickIntruderAi('?enemy=utility')).toEqual(defaultIntruderAi);
		expect(pickIntruderAi('?enemy=off', true)).toBeNull();
		expect(pickIntruderAi('', true)).toEqual(defaultIntruderAi);
	});
});

describe('the wounded switch (#390)', () => {
	it('ships on; ?wounded=off is the debug kill switch, and only that', () => {
		expect(defaultIntruderAi.woundedBreak).toBe(true);
		expect(pickIntruderAi('?wounded=off')!.woundedBreak).toBe(false);
		expect(pickIntruderAi('?wounded=off')).toEqual({ ...defaultIntruderAi, woundedBreak: false });
		expect(pickIntruderAi('?wounded=off&enemy=off')).toBeNull();
	});

	it('flees from any distance once wounded, and engages as before when not', () => {
		const tree = intruderTree();
		const s = {
			distance: 300,
			threat: 0,
			health: 1,
			ammo: 1,
			allies: 0,
			foe: 1,
			cover: 0,
			can: defaultIntruderAi.can
		};
		const far = { wait: 700, remaining: 99999, homeRun: 3500 };
		expect(tick(tree, { situation: s, mode: null, facts: { ...far, wounded: 1 } })).toMatchObject({
			mode: 'flee',
			action: 'retreat'
		});
		expect(tick(tree, { situation: s, mode: null, facts: { ...far, wounded: 0 } })!.mode).toBe(
			'engage'
		);
		// Even with the player lost (past the wait distance).
		const lost = { ...s, distance: 5000 };
		expect(tick(tree, { situation: lost, mode: null, facts: { ...far, wounded: 1 } })!.mode).toBe(
			'flee'
		);
	});

	it('ignores the hit when the switch is off', () => {
		const off = { ...defaultIntruderAi, woundedBreak: false };
		const input = {
			route: open,
			intruder: open,
			player,
			remaining: 99999,
			wait: 700,
			wounded: true
		};
		const a = stepTactics(createTactics(), input, STEP_MS, off);
		const b = stepTactics(createTactics(), { ...input, wounded: false }, STEP_MS, off);
		expect(a).toEqual(b);
	});
});

describe('sensing the player', () => {
	const ai = defaultIntruderAi;

	it("reads the player's shield, full when it is not given", () => {
		expect(senseIntruder({ x: 0, y: 0, z: 250 }, player, ai).foe).toBe(1);
		expect(senseIntruder({ x: 0, y: 0, z: 250 }, player, ai, 0.2).foe).toBe(0.2);
	});

	it('feels threatened when the player aims at it from close in', () => {
		const ahead = senseIntruder({ x: 0, y: 0, z: 250 }, player, ai);
		expect(ahead.distance).toBeCloseTo(250);
		expect(ahead.threat).toBeGreaterThan(0.8);
	});

	it('feels no threat when the player faces away', () => {
		expect(senseIntruder({ x: 0, y: 0, z: -250 }, player, ai).threat).toBe(0);
	});

	it('feels less threat from far off than from close in', () => {
		const near = senseIntruder({ x: 0, y: 0, z: 250 }, player, ai).threat;
		const far = senseIntruder({ x: 0, y: 0, z: 800 }, player, ai).threat;
		expect(far).toBeLessThan(near);
	});

	it('knows when the hull is at hand for cover', () => {
		const p = { position: { x: 0, y: 0, z: SDF1_HULL.min.z - 900 }, orientation: level };
		const atHull = { x: (SDF1_HULL.min.x + SDF1_HULL.max.x) / 2, y: 0, z: SDF1_HULL.min.z - 50 };
		expect(senseIntruder(atHull, p, ai).cover).toBeGreaterThan(0.9);
		expect(senseIntruder(open, p, ai).cover).toBe(0);
	});
});

describe('the intruder tree', () => {
	const sense = (distance: number) => ({
		distance,
		threat: 0,
		health: 1,
		ammo: 1,
		allies: 0,
		foe: 1,
		cover: 0,
		can: defaultIntruderAi.can
	});
	const tree = intruderTree();

	it('waits for a player who has lost it (patrol)', () => {
		const facts = { wait: 700, remaining: 1e5, homeRun: 2000 };
		expect(tick(tree, { situation: sense(900), mode: 'engage', facts })?.mode).toBe('patrol');
	});

	it('holds a band around the wait distance, so it does not flip at the edge', () => {
		const facts = { wait: 700, remaining: 1e5, homeRun: 2000 };
		expect(tick(tree, { situation: sense(680), mode: 'patrol', facts })?.mode).toBe('patrol');
		expect(tick(tree, { situation: sense(680), mode: 'engage', facts })?.mode).toBe('engage');
	});

	it('runs for home near the breach (flee), whatever the scores say', () => {
		const facts = { wait: 700, remaining: 500, homeRun: 2000 };
		expect(tick(tree, { situation: sense(300), mode: 'engage', facts })).toMatchObject({
			mode: 'flee',
			action: 'retreat'
		});
	});

	it('engages and scores the five actions otherwise', () => {
		const facts = { wait: 700, remaining: 1e5, homeRun: 2000 };
		const decision = tick(tree, { situation: sense(300), mode: null, facts });
		expect(decision?.mode).toBe('engage');
		expect(decision?.scores).not.toBeNull();
	});
});

describe('steering the intruder', () => {
	const ai = defaultIntruderAi;
	const wait = 700;

	function fly(seconds: number, playerAt = player, remaining = 1e5) {
		let tactics = createTactics();
		let position = open;
		const route = open;
		const paces: number[] = [];
		for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) {
			const step = stepTactics(
				tactics,
				{ route, intruder: position, player: playerAt, remaining, wait },
				STEP_MS,
				ai
			);
			tactics = step.tactics;
			paces.push(step.pace);
			position = {
				x: route.x + tactics.offset.x,
				y: route.y + tactics.offset.y,
				z: route.z + tactics.offset.z
			};
		}
		return { tactics, position, paces };
	}

	it('pulls away from its route no faster than its lateral speed', () => {
		const near = { position: { x: 0, y: 0, z: -6400 }, orientation: level };
		let tactics = createTactics();
		for (let i = 0; i < 300; i++) {
			const before = tactics.offset;
			tactics = stepTactics(
				tactics,
				{ route: open, intruder: open, player: near, remaining: 1e5, wait },
				STEP_MS,
				ai
			).tactics;
			const moved = Math.hypot(
				tactics.offset.x - before.x,
				tactics.offset.y - before.y,
				tactics.offset.z - before.z
			);
			expect(moved).toBeLessThanOrEqual((ai.lateralSpeed * STEP_MS) / 1000 + 1e-9);
		}
	});

	it('keeps its offset within reach of its route', () => {
		const near = { position: { x: 0, y: 0, z: -6400 }, orientation: level };
		const { tactics } = fly(20, near);
		expect(Math.hypot(tactics.offset.x, tactics.offset.y, tactics.offset.z)).toBeLessThanOrEqual(
			ai.maxOffset + 1e-9
		);
	});

	it('closes back onto its route as it nears home', () => {
		const near = { position: { x: 0, y: 0, z: -6400 }, orientation: level };
		const { tactics } = fly(20, near, ai.homeRun * 0.4);
		expect(Math.hypot(tactics.offset.x, tactics.offset.y, tactics.offset.z)).toBeLessThan(1e-6);
	});

	it('holds still on its route while the player is lost', () => {
		const lost = { position: { x: 0, y: 0, z: -6000 + 5000 }, orientation: level };
		const { paces } = fly(2, lost);
		expect(paces.at(-1)).toBe(0);
	});

	it('presses a player whose shield is low, though they have it in their sights', () => {
		const aiming = { position: { x: 0, y: 0, z: -6200 }, orientation: level };
		const decide = (foe: number) =>
			stepTactics(
				createTactics(),
				{ route: open, intruder: open, player: aiming, remaining: 1e5, wait, foe },
				STEP_MS,
				ai
			).tactics.brain.action;
		expect(decide(0.1)).toBe('attack');
		expect(decide(1)).not.toBe('attack');
	});
});
