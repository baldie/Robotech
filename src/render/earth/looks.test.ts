import { describe, expect, it } from 'vitest';
import { introCamera, createIntro } from '../../core/intro/launch';
import { SDF1_POSITION } from '../../core/sdf1';
import { STAR_MARGIN } from '../battle';
import { STAR_RADIUS } from '../sky';
import { normalize, type Vec3 } from '../vec3';
import { EARTH_SHELL, EARTH_FRAGMENT } from './index';
import { earthFiles } from './files';
import {
	capAngle,
	DEFAULT_EARTH,
	earthCentre,
	earthDistance,
	earthFrame,
	EARTHS,
	frameUniform,
	globeUv,
	pickEarth,
	sunlight,
	surfacePoint,
	toGlobe,
	traceEarth,
	type EarthLook
} from './looks';

const looks = Object.values(EARTHS).filter((l): l is EarthLook => l !== null);
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('pickEarth', () => {
	it('reads ?earth=, falls back to the default, and builds nothing for off', () => {
		expect(pickEarth('?earth=b')?.id).toBe('b');
		expect(pickEarth('?earth=B ')?.id).toBe('b');
		expect(pickEarth('?earth=off')).toBeNull();
		expect(pickEarth('')?.id).toBe(DEFAULT_EARTH);
		expect(pickEarth('?earth=nonsense')?.id).toBe(DEFAULT_EARTH);
		expect(pickEarth('?earth=constructor')?.id).toBe(DEFAULT_EARTH);
	});
});

describe('earthFrame', () => {
	for (const look of looks) {
		const frame = earthFrame(look);
		it(`${look.id}: is a rotation, not a mirror`, () => {
			for (let i = 0; i < 3; i++) {
				for (let j = 0; j < 3; j++) {
					expect(dot(frame[i]!, frame[j]!)).toBeCloseTo(i === j ? 1 : 0, 9);
				}
			}
			const [a, b, c] = frame;
			const det =
				a[0] * (b[1] * c[2] - b[2] * c[1]) -
				a[1] * (b[0] * c[2] - b[2] * c[0]) +
				a[2] * (b[0] * c[1] - b[1] * c[0]);
			expect(det).toBeCloseTo(1, 9);
		});
		it(`${look.id}: turns the chosen point to face the viewer, north up`, () => {
			const facing = toGlobe(frame, earthCentre(look).map((x) => -x) as unknown as Vec3);
			const want = surfacePoint(look.lat, look.lon);
			for (let k = 0; k < 3; k++) expect(facing[k]).toBeCloseTo(want[k]!, 9);
			// The globe's north pole, back in the world, leans toward world up.
			const north: Vec3 = [frame[0][1], frame[1][1], frame[2][1]];
			expect(north[1]).toBeGreaterThan(0);
		});
		it(`${look.id}: puts east on the viewer's right, so the map is not mirrored`, () => {
			// Looking at the globe with world up, the screen right is cross(up, forward).
			const forward = earthCentre(look);
			const right = normalize([forward[2], 0, -forward[0]]);
			const near = normalize(forward.map((x, k) => -x + right[k]! * 0.05) as unknown as Vec3);
			const lonAt = (v: Vec3) => {
				const g = toGlobe(frame, v);
				return (Math.atan2(g[2], g[0]) * 180) / Math.PI;
			};
			const centreLon = lonAt(earthCentre(look).map((x) => -x) as unknown as Vec3);
			const delta = ((lonAt(near) - centreLon + 540) % 360) - 180;
			expect(delta).toBeGreaterThan(0);
		});
		it(`${look.id}: uniform is the same matrix, column-major`, () => {
			const m = frameUniform(frame);
			expect(m).toHaveLength(9);
			for (let row = 0; row < 3; row++) {
				for (let col = 0; col < 3; col++) {
					expect(m[col * 3 + row], `row ${row} col ${col}`).toBeCloseTo(frame[row]![col]!, 6);
				}
			}
			// And as GLSL applies it, mat3 * v: column-major, so the same as toGlobe.
			const v = normalize([0.3, -0.5, 0.8]);
			const glsl = [0, 1, 2].map((row) => m[row]! * v[0] + m[3 + row]! * v[1] + m[6 + row]! * v[2]);
			const want = toGlobe(frame, v);
			for (let k = 0; k < 3; k++) expect(glsl[k]).toBeCloseTo(want[k]!, 6);
		});
	}
});

describe('traceEarth', () => {
	for (const look of looks) {
		it(`${look.id}: hits inside the angular radius and misses outside it`, () => {
			const centre = earthCentre(look);
			const off = normalize([centre[2], 0, -centre[0]]);
			const at = (deg: number) => {
				const r = (deg * Math.PI) / 180;
				return normalize(
					centre.map((x, k) => x * Math.cos(r) + off[k]! * Math.sin(r)) as unknown as Vec3
				);
			};
			expect(traceEarth(look, centre)).not.toBeNull();
			expect(traceEarth(look, at(look.angularRadius - 0.1))).not.toBeNull();
			expect(traceEarth(look, at(look.angularRadius + 0.1))).toBeNull();
			// The disc's middle faces straight back at the viewer.
			const n = traceEarth(look, centre)!;
			expect(dot(n, centre)).toBeCloseTo(-1, 9);
		});
		it(`${look.id}: the drawn cap covers the disc and its glow`, () => {
			expect(capAngle(look)).toBeGreaterThan(look.angularRadius);
			expect(capAngle(look)).toBeLessThan(90);
			expect(earthDistance(look)).toBeGreaterThan(1);
		});
	}
});

describe('the opening view (#153: "the earth should loom large behind it")', () => {
	const view = introCamera(createIntro())!;
	const toward = (p: { x: number; y: number; z: number }): Vec3 =>
		normalize([p.x - view.eye.x, p.y - view.eye.y, p.z - view.eye.z]);
	const aim = toward(view.target);

	for (const look of looks) {
		it(`${look.id}: is behind the SDF-1, in the opening frame`, () => {
			// The ship's centre, from the opening eye, lies over the planet or
			// within a few degrees of its limb: the silhouette sits against it.
			const ship = toward(SDF1_POSITION);
			const fromCentre = (Math.acos(dot(ship, earthCentre(look))) * 180) / Math.PI;
			expect(fromCentre).toBeLessThan(look.angularRadius + 10);
			// And some of the planet is on screen: the ray to the view's middle
			// is within the planet's radius plus half the 47.5 degree field.
			const toAim = (Math.acos(dot(aim, earthCentre(look))) * 180) / Math.PI;
			expect(toAim).toBeLessThan(look.angularRadius + 23);
		});
		it(`${look.id}: shows a day side and a terminator, lit by the hull's sun`, () => {
			// Where the planet faces the viewer, the sun is up (day) but not overhead.
			const n = traceEarth(look, earthCentre(look))!;
			expect(sunlight(n)).toBeGreaterThan(0);
			expect(sunlight(n)).toBeLessThan(0.95);
		});
	}
});

describe('draw order (#153: behind the battle, in front of the stars)', () => {
	it('sits past the deepest hull and inside the star shell', () => {
		expect(EARTH_SHELL).toBeGreaterThan(STAR_RADIUS - STAR_MARGIN);
		expect(EARTH_SHELL).toBeLessThan(STAR_RADIUS);
		// Chord sag of the cap is far under the margin either side.
		const segment = (2 * Math.PI) / 96;
		expect(EARTH_SHELL * (1 - Math.cos(segment / 2))).toBeLessThan(STAR_MARGIN / 4);
	});
});

describe('earthFiles', () => {
	it('gives low-power devices the 1K maps', () => {
		expect(earthFiles(false).day).toBe('/assets/earth/day-2048.webp');
		expect(earthFiles(true).day).toBe('/assets/earth/day-1024.webp');
		expect(earthFiles(true).clouds).toBe('/assets/earth/clouds-1024.webp');
		expect(earthFiles(false).lights).toBe(earthFiles(true).lights);
	});
});

describe("globeUv (the shader's map lookup)", () => {
	it('maps the globe onto the equirectangular map: 0 E in the middle, north at the top', () => {
		const [u, v] = globeUv(surfacePoint(0, 0));
		expect(u).toBeCloseTo(0.5, 9);
		expect(v).toBeCloseTo(0.5, 9);
		expect(globeUv(surfacePoint(0, 90))[0]).toBeCloseTo(0.75, 9);
		expect(globeUv(surfacePoint(45, 0))[1]).toBeCloseTo(0.75, 9);
	});

	it('stays finite at the poles, where atan(0, 0) is undefined in GLSL (#161 review)', () => {
		for (const pole of [
			[0, 1, 0],
			[0, -1, 0]
		] as Vec3[]) {
			const [u, v] = globeUv(pole);
			expect(Number.isFinite(u)).toBe(true);
			expect(v).toBeCloseTo(pole[1] > 0 ? 1 : 0, 9);
		}
		// The shader carries the same guard.
		expect(EARTH_FRAGMENT).toMatch(/POLE_EPSILON/);
		expect(EARTH_FRAGMENT).not.toMatch(/atan\(g\.z,\s*g\.x\)/);
	});
});
