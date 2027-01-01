import { describe, expect, it } from 'vitest';
import { SEAT_COLOURS, pickColour } from './colour';
import { NAME_MAX, cleanName } from './names';
import { decodeSnap, encodeSnap } from './snap';
import type { Pose, Snap } from './messages';

const withoutStance = (pose: Pose): Pose => {
	const rest: { -readonly [K in keyof Pose]?: Pose[K] } = { ...pose };
	delete rest.stance;
	return rest as Pose;
};

const hex = (name: string) => SEAT_COLOURS.find((c) => c.name === name)!.hex;

describe('seat colours in join order (#1556, spec section 7.1)', () => {
	it('gives seat 1 red and seat 2 blue', () => {
		const first = pickColour([]);
		const second = pickColour([first]);
		expect([first, second]).toEqual([hex('red'), hex('blue')]);
	});

	it('runs red, blue, green, yellow, purple, and a freed colour is the next taken', () => {
		const taken: string[] = [];
		for (let i = 0; i < 5; i++) taken.push(pickColour(taken));
		expect(taken).toEqual(['red', 'blue', 'green', 'yellow', 'purple'].map(hex));
		expect(pickColour([hex('blue'), hex('green')])).toBe(hex('red'));
		expect(pickColour(taken.filter((c) => c !== hex('green')))).toBe(hex('green'));
	});

	it('generates distinct colours for seats 6 to 8, away from the foe red-pink, repeatable from the seed (#2217)', () => {
		// Free pick honoured, taken pick answered with lowest free colour
		expect(pickColour([], hex('green'))).toBe(hex('green'));
		expect(pickColour([hex('red')], hex('purple'))).toBe(hex('purple'));
		expect(pickColour([hex('red'), hex('blue')], hex('blue'))).toBe(hex('green'));
		expect(pickColour([hex('blue')], hex('blue'))).toBe(hex('red'));

		const base: string[] = SEAT_COLOURS.map((c) => c.hex);
		const takenA: string[] = [...base];
		for (let seat = 6; seat <= 8; seat++) {
			const c = pickColour(takenA, undefined, { seed: 12345, joinCount: seat });
			expect(c).toMatch(/^#[0-9a-f]{6}$/);
			expect(takenA).not.toContain(c);
			expect(c.toLowerCase()).not.toBe('#ff5a6e');
			takenA.push(c);
		}
		// Repeatable from the same seed
		const takenB: string[] = [...base];
		for (let seat = 6; seat <= 8; seat++) {
			takenB.push(pickColour(takenB, undefined, { seed: 12345, joinCount: seat }));
		}
		expect(takenB).toEqual(takenA);
	});
});

describe('name cleaning, basic (#1556, spec section 7.3)', () => {
	const cases: [string, unknown, string][] = [
		['a plain name', 'Rick', 'Rick'],
		['spaces trimmed and collapsed', '  Rick \t  Hunter ', 'Rick Hunter'],
		['cut to 16 characters', 'Maximilian Sterling', 'Maximilian Sterl'],
		['control characters out', 'Ri\u0000ck\u0007', 'Rick'],
		['zero-width characters out', 'R​i‍ck﻿', 'Rick'],
		['direction overrides out', '‮Rick‬', 'Rick'],
		['full-width letters normalised', 'Ｒｉｃｋ', 'Rick'],
		['nothing becomes Pilot', '   ', 'Pilot'],
		['only invisible characters becomes Pilot', '​​', 'Pilot'],
		['not a string becomes Pilot', 42, 'Pilot'],
		['emoji kept whole when cut', '😀'.repeat(20), '😀'.repeat(16)]
	];
	it.each(cases)('%s', (_, raw, clean) => {
		expect(cleanName(raw)).toBe(clean);
	});

	it(`never returns more than ${NAME_MAX} characters`, () => {
		expect([...cleanName('x'.repeat(500))]).toHaveLength(NAME_MAX);
	});

	it('stars out listed whole words after folding case and look-alikes, lets Scunthorpe pass, and falls back to Pilot (#2217)', () => {
		expect(cleanName('Scunthorpe')).toBe('Scunthorpe');
		expect(cleanName('fuck')).toBe('Pilot');
		expect(cleanName('F U C K')).toBe('F U C K');
		expect(cleanName('SH1T')).toBe('Pilot');
		expect(cleanName('Bad fuck')).toBe('Bad ****');
		expect(cleanName('f\u0443ck')).toBe('f\u0443ck');
		expect(cleanName('b\u0456tch')).toBe('Pilot');
	});
});

describe('the snapshot packs and unpacks (#1556)', () => {
	const snap: Snap = {
		tick: 1234,
		players: [
			{
				id: 1,
				pose: {
					tick: 900,
					body: 'craft',
					form: 'fighter',
					progress: 0,
					stand: 0,
					park: 0,
					x: 12.5,
					y: -3.25,
					z: 4e3,
					qx: 0,
					qy: 0.7071,
					qz: 0,
					qw: 0.7071
				}
			},
			{
				id: 2,
				pose: {
					tick: 77,
					body: 'craft',
					form: 'fighter',
					progress: 0,
					stand: 0,
					park: 0,
					x: -1,
					y: 0,
					z: 1e-3,
					qx: 0.5,
					qy: 0.5,
					qz: 0.5,
					qw: 0.5
				}
			}
		]
	};

	it('round-trips a snapshot exactly', () => {
		const data = encodeSnap(snap);
		expect(data.every((n) => typeof n === 'number')).toBe(true);
		expect(decodeSnap(structuredClone(data))).toEqual(snap);
	});

	it('carries which body each seat is in, the craft or the pilot on foot (#1607)', () => {
		const walking: Snap = {
			tick: 50,
			players: [
				{ id: 1, pose: { ...snap.players[0]!.pose, body: 'pilot' } },
				{ id: 2, pose: snap.players[1]!.pose }
			]
		};
		const back = decodeSnap(structuredClone(encodeSnap(walking)));
		expect(back?.players.map((p) => p.pose.body)).toEqual(['pilot', 'craft']);
		expect(back).toEqual(walking);
	});

	it("carries a pilot's stance, crouched or in the air, in the seat's flag: no number more (#2348)", () => {
		const base = { ...snap.players[0]!.pose, body: 'pilot' as const };
		const k = {
			form: 'guardian' as const,
			progress: 1,
			stand: 0,
			park: 0,
			x: 1,
			y: 2,
			z: 3,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1
		};
		const stances: Snap = {
			tick: 62,
			players: [
				{ id: 1, pose: { ...base, stance: 'crouch' } },
				{ id: 2, pose: { ...base, stance: 'air', parked: k } },
				{ id: 3, pose: base },
				{ id: 4, pose: { ...base, stance: 'crouch', parked: k } }
			]
		};
		const data = encodeSnap(stances);
		expect(data.length).toBe(
			encodeSnap({
				...stances,
				players: stances.players.map((p) => ({ ...p, pose: withoutStance(p.pose) }))
			}).length
		);
		const back = decodeSnap(structuredClone(data));
		expect(back?.players.map((p) => p.pose.stance)).toEqual(['crouch', 'air', undefined, 'crouch']);
		expect(back).toEqual(stances);
		expect(back?.players[2]!.pose).not.toHaveProperty('stance');
		// A flag that is no stance, or crouched and in the air at once, is no snapshot.
		const flagAt = 2 + 14; // the seat's last number, after `park` (#2244)
		for (const bad of [6, 7, 8, 0.5, -1]) {
			const broken = [...encodeSnap({ tick: 1, players: [{ id: 1, pose: base }] })];
			broken[flagAt] = bad;
			expect(decodeSnap(broken)).toBeNull();
		}
	});

	it('carries a slide in the same flag, and refuses one that is also another stance, or no pilot (#4042)', () => {
		const pose = {
			...snap.players[0]!.pose,
			body: 'pilot' as const,
			stance: 'slide' as const,
			radar: true as const
		};
		const data = encodeSnap({ tick: 62, players: [{ id: 1, pose }] });
		expect(data.length).toBe(
			encodeSnap({ tick: 62, players: [{ id: 1, pose: withoutStance(pose) }] }).length
		);
		expect(decodeSnap(structuredClone(data))?.players[0]!.pose).toEqual(pose);
		const flagAt = 2 + 14;
		for (const more of [2, 4, 8]) {
			const broken = [...data];
			broken[flagAt]! += more;
			expect(decodeSnap(broken), `with ${more} more`).toBeNull();
		}
		const craft = [...data];
		craft[2 + 2] = 0;
		expect(decodeSnap(craft)).toBeNull();
	});

	it.each(['back', 'front'] as const)(
		'carries a pilot lying on their %s in the same flag, and never in a car or in the air (#4073)',
		(stance) => {
			const pose = { ...snap.players[0]!.pose, body: 'pilot' as const, stance };
			const data = encodeSnap({ tick: 62, players: [{ id: 1, pose }] });
			expect(decodeSnap(structuredClone(data))?.players[0]!.pose).toEqual(pose);
			expect(data.length).toBe(
				encodeSnap({ tick: 62, players: [{ id: 1, pose: withoutStance(pose) }] }).length
			);
			const flagAt = 2 + 14;
			for (const more of [2, 4, 8]) {
				const broken = [...data];
				broken[flagAt]! += more;
				expect(decodeSnap(broken)?.players[0]!.pose, `with ${more} more`).not.toEqual(pose);
				if (more === 8) expect(decodeSnap(broken)).toBeNull();
			}
			const craft = [...data];
			craft[2 + 2] = 0;
			expect(decodeSnap(craft)).toBeNull();
		}
	);

	it.each(['thrown', 'roll'] as const)(
		'carries a pilot %s off a Cyclone in the same flag, and never in a car or as another stance (#4093)',
		(stance) => {
			const pose = { ...snap.players[0]!.pose, body: 'pilot' as const, stance };
			const data = encodeSnap({ tick: 62, players: [{ id: 1, pose }] });
			expect(decodeSnap(structuredClone(data))?.players[0]!.pose).toEqual(pose);
			expect(data.length).toBe(
				encodeSnap({ tick: 62, players: [{ id: 1, pose: withoutStance(pose) }] }).length
			);
			const flagAt = 2 + 14;
			for (const more of [2, 4, 8]) {
				const broken = [...data];
				broken[flagAt]! += more;
				expect(decodeSnap(broken), `with ${more} more`).toBeNull();
			}
			const craft = [...data];
			craft[2 + 2] = 0;
			expect(decodeSnap(craft)).toBeNull();
		}
	);

	it('carries a brake in the flag and the look as one number, and refuses a bad one (#4080)', () => {
		const still = withoutStance({ ...snap.players[0]!.pose, body: 'pilot' as const });
		const pose = { ...still, stance: 'brake' as const, look: -0.73 };
		const pack = (p: Pose) => encodeSnap({ tick: 62, players: [{ id: 1, pose: p }] });
		const data = pack(pose);
		expect(decodeSnap(structuredClone(data))?.players[0]!.pose).toEqual(pose);
		expect(data.length).toBe(pack(still).length + 1);
		// Another stance or a car with the brake, a look past half a turn, and a craft with either.
		const flagAt = 2 + 14;
		for (const more of [2, 4, 8]) {
			const broken = [...data];
			broken[flagAt]! += more;
			expect(decodeSnap(broken), `with ${more} more`).toBeNull();
		}
		expect(decodeSnap([...data.slice(0, -1), 4])).toBeNull();
		expect(decodeSnap([...data.slice(0, -1), 0])).toBeNull();
		expect(decodeSnap(data.slice(0, -1))).toBeNull();
		const craft = [...data];
		craft[2 + 2] = 0;
		expect(decodeSnap(craft)).toBeNull();
	});

	it('carries what a pilot reacts to, a claw with its shove, and refuses a bad one (#4082)', () => {
		const still = withoutStance({ ...snap.players[0]!.pose, body: 'pilot' as const });
		const pack = (p: Pose) => encodeSnap({ tick: 62, players: [{ id: 1, pose: p }] });
		for (const more of [
			{ reacts: 'glass' as const, stance: 'air' as const },
			{ reacts: 'land' as const, look: 0.4 },
			{ reacts: 'flinch' as const, stance: 'crouch' as const },
			{ reacts: 'claw' as const, shove: -3.14 }
		]) {
			const pose = { ...still, ...more };
			const data = pack(pose);
			expect(decodeSnap(structuredClone(data))?.players[0]!.pose).toEqual(pose);
			expect(decodeSnap(data.slice(0, -1))).toBeNull();
			expect(decodeSnap([...data.slice(0, -1), 40])).toBeNull();
			const craft = [...data];
			craft[2 + 2] = 0;
			expect(decodeSnap(craft)).toBeNull();
		}
		expect(pack({ ...still, reacts: 'land' }).length).toBe(pack(still).length + 1);
	});

	it("carries what a pilot's hands are at, after a reaction, and refuses a bad one (#4083)", () => {
		const still = withoutStance({ ...snap.players[0]!.pose, body: 'pilot' as const });
		const pack = (p: Pose) => encodeSnap({ tick: 62, players: [{ id: 1, pose: p }] });
		for (const job of ['wind', 'throw', 'pour', 'scrap', 'mine', 'beacon'] as const)
			for (const more of [
				{},
				{ look: 0.4, stance: 'crouch' as const },
				{ reacts: 'claw' as const, shove: 1 }
			]) {
				const pose = { ...still, ...more, job };
				const data = pack(pose);
				expect(decodeSnap(structuredClone(data))?.players[0]!.pose).toEqual(pose);
				expect(decodeSnap(data.slice(0, -1))).toBeNull();
				expect(decodeSnap([...data.slice(0, -1), 6])).toBeNull();
				const craft = [...data];
				craft[2 + 2] = 0;
				expect(decodeSnap(craft)).toBeNull();
			}
		expect(pack({ ...still, job: 'beacon' }).length).toBe(pack(still).length + 1);
	});

	it('carries each form of the Veritech: Fighter, Guardian and Battloid (#1644)', () => {
		const base = snap.players[0]!.pose;
		const forms: Snap = {
			tick: 60,
			players: [
				{ id: 1, pose: { ...base, form: 'fighter', progress: 0, stand: 0, park: 0 } },
				{ id: 2, pose: { ...base, form: 'guardian', progress: 1, stand: 0, park: 0 } },
				{ id: 3, pose: { ...base, form: 'battloid', progress: 1, stand: 1, park: 0 } }
			]
		};
		const back = decodeSnap(structuredClone(encodeSnap(forms)));
		expect(back?.players.map((p) => p.pose.form)).toEqual(['fighter', 'guardian', 'battloid']);
		expect(back).toEqual(forms);
	});

	it('carries a transform under way, so a remote transform plays rather than snaps (#1644)', () => {
		const base = snap.players[0]!.pose;
		const midway: Snap = {
			tick: 61,
			players: [
				{ id: 1, pose: { ...base, form: 'guardian', progress: 0.375, stand: 0, park: 0 } },
				{ id: 2, pose: { ...base, form: 'battloid', progress: 1, stand: 0.625, park: 0 } },
				{ id: 3, pose: { ...base, form: 'fighter', progress: 0.25, stand: 0, park: 0 } }
			]
		};
		const back = decodeSnap(structuredClone(encodeSnap(midway)));
		expect(back?.players.map((p) => [p.pose.progress, p.pose.stand])).toEqual([
			[0.375, 0],
			[1, 0.625],
			[0.25, 0]
		]);
		expect(back).toEqual(midway);
	});

	it('refuses a snapshot in the old shape, with no form, and a form or transform out of range (#1644)', () => {
		// Version 3's seat: id, tick, body, x, y, z, qx, qy, qz, qw.
		expect(decodeSnap([5, 1, 1, 900, 0, 12.5, -3.25, 4e3, 0, 0.7071, 0, 0.7071])).toBeNull();
		const one = (form: number, progress: number, stand: number, park = 0) =>
			decodeSnap([5, 1, 1, 900, 0, form, progress, stand, park, 12.5, -3.25, 4e3, 0, 0, 0, 1, 0]);
		// Version 5's seat, with no parked flag (#1737): refused.
		expect(decodeSnap([5, 1, 1, 900, 0, 1, 1, 0, 0, 12.5, -3.25, 4e3, 0, 0, 0, 1])).toBeNull();
		// Version 7's seat, with no planted stance (#2244): refused.
		expect(decodeSnap([5, 1, 1, 900, 0, 1, 1, 0, 12.5, -3.25, 4e3, 0, 0, 0, 1, 0])).toBeNull();
		expect(one(1, 1, 0, 1)?.players[0]?.pose.park).toBe(1);
		expect(one(1, 1, 0, 1.5)).toBeNull();
		expect(one(1, 1, 0, -0.5)).toBeNull();
		expect(one(1, 1, 0)?.players[0]?.pose.form).toBe('guardian');
		expect(one(3, 1, 0)).toBeNull();
		expect(one(-1, 1, 0)).toBeNull();
		expect(one(1, 1.5, 0)).toBeNull();
		expect(one(2, 1, -0.1)).toBeNull();
	});

	it('carries the craft a pilot on foot left parked, in its form, and none for a seat in its craft (#1737)', () => {
		const base = snap.players[0]!.pose;
		const parked = {
			form: 'guardian' as const,
			progress: 1,
			stand: 0,
			park: 0,
			x: -884.5,
			y: 7.9,
			z: -57.2,
			qx: 0,
			qy: Math.SQRT1_2,
			qz: 0,
			qw: Math.SQRT1_2
		};
		const out: Snap = {
			tick: 62,
			players: [
				{ id: 1, pose: { ...base, body: 'pilot', parked } },
				{ id: 2, pose: base },
				{ id: 3, pose: { ...base, body: 'pilot' } }
			]
		};
		const back = decodeSnap(structuredClone(encodeSnap(out)));
		expect(back).toEqual(out);
		expect(back?.players[0]?.pose.parked).toEqual(parked);
		expect(back?.players[1]?.pose).not.toHaveProperty('parked');
		expect(back?.players[2]?.pose).not.toHaveProperty('parked');
		// A parked craft in a form out of range is no snapshot.
		const bad = encodeSnap({
			tick: 1,
			players: [{ id: 1, pose: { ...base, body: 'pilot', parked } }]
		});
		bad[bad.length - 10] = 7;
		expect(decodeSnap(bad)).toBeNull();
	});

	it('round-trips an empty room', () => {
		expect(decodeSnap(encodeSnap({ tick: 5, players: [] }))).toEqual({ tick: 5, players: [] });
	});

	it('refuses a list that is not a snapshot', () => {
		const data = encodeSnap(snap);
		expect(decodeSnap(data)).not.toBeNull();
		expect(decodeSnap(data.slice(0, -1))).toBeNull();
		expect(decodeSnap([...data, 1])).toBeNull();
		expect(decodeSnap([])).toBeNull();
		expect(decodeSnap([1, 1, NaN, 0, 0, 0, 0, 0, 0, 0, 0, 1])).toBeNull();
		expect(decodeSnap([1, 1, 1, 0, 7, 0, 0, 0, 0, 0, 0, 1])).toBeNull();
	});
});
