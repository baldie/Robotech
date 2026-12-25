import { describe, expect, it } from 'vitest';
import { FOE_LOOK } from '../../onfoot/loot';
import { SEAT_COLOURS } from './colour';
import { PAPER_WHITE, playerLook, playersOnRadar, tagLook } from '../radarMark';

const RED = SEAT_COLOURS[0]!.hex;
const BLUE = SEAT_COLOURS[1]!.hex;

describe('a teammate on the radar is a white ring with their colour as the dot (#1592)', () => {
	it("draws the ring in the HUD's paper white and the dot in the teammate's colour", () => {
		expect(playerLook(BLUE)).toEqual({ shape: 'ringDot', ring: PAPER_WHITE, dot: BLUE });
	});

	it("keeps paper white the theme's (ui/theme.css --ui-paper)", () => {
		expect(PAPER_WHITE).toBe('#f2f6f8');
		expect(playerLook(RED).ring).toBe(PAPER_WHITE);
	});

	it("never makes a red teammate the foe's shape or the foe's colour alone", () => {
		const look = playerLook(RED);
		expect(look.shape).not.toBe(FOE_LOOK.shape);
		expect(look.ring).not.toBe(FOE_LOOK.colour);
		expect(look.ring).not.toBe(RED);
		// Red shows only as the dot, inside the white ring.
		expect(look.dot).toBe(RED);
	});

	it('gives every seat colour the same white ring', () => {
		const rings = new Set(SEAT_COLOURS.map((c) => playerLook(c.hex).ring));
		expect([...rings]).toEqual([PAPER_WHITE]);
	});
});

describe('a name tag carries the dot (#1592)', () => {
	it("is white text with a dot of the player's colour", () => {
		expect(tagLook(RED)).toEqual({ text: PAPER_WHITE, dot: RED });
		expect(tagLook(BLUE)).toEqual({ text: PAPER_WHITE, dot: BLUE });
	});
});

describe('where teammates sit on the scope (#1592)', () => {
	const at = { x: 10, z: 20 };

	it('puts a teammate ahead up the scope and one to the right to the right, heading-up', () => {
		const got = playersOnRadar(
			at,
			0,
			[
				{ id: 2, name: 'P2', colour: BLUE, x: 10, y: 0, z: 50 },
				{ id: 3, name: 'P3', colour: RED, x: 40, y: 0, z: 20 }
			],
			60
		);
		expect(got).toHaveLength(2);
		const [ahead, right] = got;
		expect(ahead).toMatchObject({ id: 2, name: 'P2', colour: BLUE, rim: false });
		expect(ahead!.right).toBeCloseTo(0);
		expect(ahead!.ahead).toBeCloseTo(0.5);
		expect(right).toMatchObject({ id: 3, name: 'P3', colour: RED, rim: false });
		expect(right!.right).toBeCloseTo(0.5);
		expect(right!.ahead).toBeCloseTo(0);
	});

	it('turns with the pilot: facing +x, a teammate at +x is straight ahead', () => {
		const got = playersOnRadar(
			at,
			Math.PI / 2,
			[{ id: 2, name: 'P2', colour: BLUE, x: 40, y: 0, z: 20 }],
			60
		);
		expect(got).toHaveLength(1);
		const [p] = got;
		expect(p!.right).toBeCloseTo(0);
		expect(p!.ahead).toBeCloseTo(0.5);
	});

	it('holds a far teammate on the edge in their direction, at any distance', () => {
		const got = playersOnRadar(
			at,
			0,
			[{ id: 2, name: 'P2', colour: BLUE, x: 10, y: 0, z: 2020 }],
			60
		);
		expect(got).toHaveLength(1);
		const [p] = got;
		expect(p!.rim).toBe(true);
		expect(p!.right).toBeCloseTo(0);
		expect(p!.ahead).toBeCloseTo(1);
	});
});

describe('a teammate on the scope brings their name (#3004)', () => {
	it('keeps each name with its own player as several move, however they are listed', () => {
		const at = { x: 0, z: 0 };
		const names = ['Rick', 'Lisa', 'Max', 'Roy'];
		// Each walks its own circle; the list's order turns every step.
		const where = (i: number, step: number) => ({
			x: (20 + 15 * i) * Math.cos(i + step * 0.3),
			z: (20 + 15 * i) * Math.sin(i + step * 0.3)
		});
		for (let step = 0; step < 24; step++) {
			const list = names.map((name, i) => ({
				id: i + 1,
				name,
				colour: SEAT_COLOURS[i]!.hex,
				y: 0,
				...where(i, step)
			}));
			const turned = [...list.slice(step % 4), ...list.slice(0, step % 4)];
			const got = playersOnRadar(at, 0, turned, 200);
			expect(got).toHaveLength(4);
			for (const [i, name] of names.entries()) {
				const mark = got.find((m) => m.name === name);
				expect(mark, `${name} at step ${step}`).toBeDefined();
				const p = where(i, step);
				expect(mark!.id).toBe(i + 1);
				expect(mark!.right).toBeCloseTo(p.x / 200);
				expect(mark!.ahead).toBeCloseTo(p.z / 200);
			}
		}
	});
});
