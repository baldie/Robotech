import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { introCamera, createIntro } from '../../core/intro/launch';
import { SDF1_POSITION } from '../../core/sdf1';
import { STAR_MARGIN } from '../battle';
import { STAR_RADIUS } from '../sky';
import { normalize, type Vec3 } from '../vec3';
import { EARTH_SHELL, EARTH_FRAGMENT } from './index';
import { redRows } from './clouds';
import {
	CLOUD_BAND_WIDTH,
	DEFAULT_EARTH_RES,
	earthFiles,
	mapWindow,
	pickEarthRes,
	WINDOW_SOURCE_WIDTH,
	WINDOWED_LOOKS,
	windowRect
} from './files';
import {
	capAngle,
	CLOUD_EDGES,
	cloudCover,
	DEFAULT_EARTH,
	earthCentre,
	earthDistance,
	earthFrame,
	EARTHS,
	frameUniform,
	globeUv,
	haze,
	HAZE,
	horizonArc,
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
	const a = EARTHS.a!,
		b = EARTHS.b!;
	it('gives low-power devices the 1K globe, whatever the resolution asked for', () => {
		for (const res of ['2k', '4k', '8k'] as const) {
			const files = earthFiles(true, res, a);
			expect(files.day).toBe('/assets/earth/day-1024.webp');
			expect(files.clouds).toBe('/assets/earth/clouds-1024.webp');
			expect(files.dayRect).toEqual([0, 0, 1, 1]);
		}
		expect(earthFiles(false).lights).toBe(earthFiles(true).lights);
	});
	it('serves the whole globe at 2K and 4K (#170)', () => {
		expect(earthFiles(false, '2k', a).day).toBe('/assets/earth/day-2048.webp');
		expect(earthFiles(false, '4k', a).clouds).toBe('/assets/earth/clouds-4096.webp');
		expect(earthFiles(false, '4k', a).cloudBand).toEqual([0, 1]);
	});
	it('serves 8K as the window a look can show, with the clouds a band round the globe', () => {
		const files = earthFiles(false, '8k', a);
		expect(files.day).toBe('/assets/earth/day-8k-a.webp');
		expect(files.clouds).toBe('/assets/earth/clouds-band-a.webp');
		expect(files.dayRect[2]).toBeLessThan(0.25);
		// The band covers the same latitudes, snapped to its own map's pixels.
		const band = windowRect(mapWindow(a, CLOUD_BAND_WIDTH)!, CLOUD_BAND_WIDTH);
		expect(files.cloudBand).toEqual([band[1], band[3]]);
		expect(files.cloudBand[0]).toBeLessThanOrEqual(files.dayRect[1]);
		expect(files.cloudBand[0] + files.cloudBand[1]).toBeGreaterThanOrEqual(
			files.dayRect[1] + files.dayRect[3]
		);
		expect(files.widest).toBe(CLOUD_BAND_WIDTH);
	});
	it('gives a look with no window the 2K globe under 8k, not two 4K maps (#175 review)', () => {
		const files = earthFiles(false, '8k', b);
		expect(files.day).toBe('/assets/earth/day-2048.webp');
		expect(files.clouds).toBe('/assets/earth/clouds-2048.webp');
	});
	it("steps down a resolution when the GPU's largest texture is smaller than the maps", () => {
		expect(earthFiles(false, '8k', a, 8192).day).toBe('/assets/earth/day-8k-a.webp');
		expect(earthFiles(false, '8k', a, 4096).day).toBe('/assets/earth/day-4096.webp');
		expect(earthFiles(false, '8k', a, 2048).day).toBe('/assets/earth/day-2048.webp');
		expect(earthFiles(false, '4k', a, 2048).day).toBe('/assets/earth/day-2048.webp');
		expect(earthFiles(false, '2k', a, 1024).day).toBe('/assets/earth/day-1024.webp');
		// Whatever it picks fits.
		for (const max of [1024, 2048, 4096, 16384]) {
			for (const res of ['2k', '4k', '8k'] as const) {
				expect(earthFiles(false, res, a, max).widest).toBeLessThanOrEqual(max);
			}
		}
	});
	it('reads ?earthres=, falling back to the default', () => {
		expect(pickEarthRes('?earthres=2K')).toBe('2k');
		expect(pickEarthRes('?earthres=4k')).toBe('4k');
		expect(pickEarthRes('')).toBe(DEFAULT_EARTH_RES);
		expect(pickEarthRes('?earthres=16k')).toBe(DEFAULT_EARTH_RES);
	});
});

describe('the 8K window (#170: crop to what can ever be on screen)', () => {
	for (const id of WINDOWED_LOOKS) {
		const look = EARTHS[id]!;
		const frame = earthFrame(look);
		const window = mapWindow(look, WINDOW_SOURCE_WIDTH)!;
		it(`${id}: holds every point of the globe the viewer can see, whichever way they look`, () => {
			expect(window).not.toBeNull();
			// Rays from the middle of the disc out to just inside the limb, all round.
			for (let ring = 0; ring <= 12; ring++) {
				const off = ((look.angularRadius - 0.01) * ring) / 12;
				for (let s = 0; s < 72; s++) {
					const centre = earthCentre(look);
					const right = normalize([centre[2], 0, -centre[0]]);
					const up = normalize([
						centre[1] * right[2] - centre[2] * right[1],
						centre[2] * right[0] - centre[0] * right[2],
						centre[0] * right[1] - centre[1] * right[0]
					]);
					const phi = (s / 72) * 2 * Math.PI,
						r = (off * Math.PI) / 180;
					const ray = normalize(
						centre.map(
							(c, k) =>
								c * Math.cos(r) + (right[k]! * Math.cos(phi) + up[k]! * Math.sin(phi)) * Math.sin(r)
						) as unknown as Vec3
					);
					const n = traceEarth(look, ray)!;
					const [u, v] = globeUv(toGlobe(frame, n));
					const x = u * WINDOW_SOURCE_WIDTH,
						y = (1 - v) * (WINDOW_SOURCE_WIDTH / 2);
					expect(x).toBeGreaterThan(window.x);
					expect(x).toBeLessThan(window.x + window.width);
					expect(y).toBeGreaterThan(window.y);
					expect(y).toBeLessThan(window.y + window.height);
				}
			}
		});
		it(`${id}: is a small part of the map, and the shader's rect is the same rectangle`, () => {
			const map = WINDOW_SOURCE_WIDTH * (WINDOW_SOURCE_WIDTH / 2);
			expect(window.width * window.height).toBeLessThan(map / 10);
			const [u0, v0, du, dv] = windowRect(window, WINDOW_SOURCE_WIDTH);
			expect(u0 * WINDOW_SOURCE_WIDTH).toBeCloseTo(window.x, 6);
			expect(du * WINDOW_SOURCE_WIDTH).toBeCloseTo(window.width, 6);
			// v from the bottom: the window's top row is at v0 + dv.
			expect((1 - v0 - dv) * (WINDOW_SOURCE_WIDTH / 2)).toBeCloseTo(window.y, 6);
			expect(dv * (WINDOW_SOURCE_WIDTH / 2)).toBeCloseTo(window.height, 6);
		});
	}
	it('has the horizon where the trace puts the limb', () => {
		for (const look of looks) {
			const centre = earthCentre(look);
			const off = normalize([centre[2], 0, -centre[0]]);
			const r = ((look.angularRadius - 1e-4) * Math.PI) / 180;
			const ray = normalize(
				centre.map((c, k) => c * Math.cos(r) + off[k]! * Math.sin(r)) as unknown as Vec3
			);
			const n = traceEarth(look, ray)!;
			const facing = traceEarth(look, centre)!;
			const arc = (Math.acos(dot(n, facing)) * 180) / Math.PI;
			// Just inside the limb the arc climbs steeply toward the horizon.
			expect(arc).toBeLessThanOrEqual(horizonArc(look) + 1e-9);
			expect(arc).toBeGreaterThan(horizonArc(look) - 0.2);
		}
	});
});

describe('the surface reads under the clouds (#170: "only the cloud cover shows")', () => {
	// The opening frame, as scene.ts frames it: 0.83 rad of vertical field, 16:9.
	const view = introCamera(createIntro())!;
	const eye: Vec3 = [view.eye.x, view.eye.y, view.eye.z];
	const forward = normalize([
		view.target.x - eye[0],
		view.target.y - eye[1],
		view.target.z - eye[2]
	]);
	const right = normalize([forward[2], 0, -forward[0]]);
	const up: Vec3 = [
		forward[1] * right[2] - forward[2] * right[1],
		forward[2] * right[0] - forward[0] * right[2],
		forward[0] * right[1] - forward[1] * right[0]
	];
	const tanY = Math.tan(0.83 / 2),
		tanX = tanY * (16 / 9);
	const frameRays: Vec3[] = [];
	for (let j = 0; j < 36; j++) {
		for (let i = 0; i < 64; i++) {
			const x = ((i + 0.5) / 64) * 2 - 1,
				y = ((j + 0.5) / 36) * 2 - 1;
			frameRays.push(
				normalize(
					[0, 1, 2].map(
						(k) => forward[k]! + right[k]! * x * tanX + up[k]! * y * tanY
					) as unknown as Vec3
				)
			);
		}
	}
	const look = EARTHS[DEFAULT_EARTH]!;
	const frame = earthFrame(look);
	const hits = frameRays
		.map((ray) => ({ ray, n: traceEarth(look, ray) }))
		.filter((h): h is { ray: Vec3; n: Vec3 } => h.n !== null);

	it('puts both land and open sea in the opening frame, not only ocean', async () => {
		// The source specular map: white over water, black over land.
		const { data, info } = await sharp(
			await readFile('assets/source/earth/2k_earth_specular_map.tif')
		)
			.greyscale()
			.raw()
			.toBuffer({ resolveWithObject: true });
		const water = hits.map(({ n }) => {
			const [u, v] = globeUv(toGlobe(frame, n));
			const x = Math.min(info.width - 1, Math.floor(u * info.width));
			const y = Math.min(info.height - 1, Math.floor((1 - v) * info.height));
			return data[y * info.width + x]! > 128;
		});
		expect(hits.length).toBeGreaterThan(frameRays.length / 4);
		const land = water.filter((w) => !w).length / water.length;
		expect(land).toBeGreaterThan(0.15);
		expect(land).toBeLessThan(0.85);
	});

	it('keeps the haze thin where the ground faces the viewer, and thick at the limb', () => {
		// The shader draws with these exact numbers, in this formula.
		expect(EARTH_FRAGMENT).toContain(`const float HAZE_FLOOR = ${HAZE.floor.toFixed(3)};`);
		expect(EARTH_FRAGMENT).toContain(`const float HAZE_LIMB = ${HAZE.limb.toFixed(3)};`);
		expect(EARTH_FRAGMENT).toContain(`const float HAZE_POWER = ${HAZE.power.toFixed(1)};`);
		expect(EARTH_FRAGMENT).toContain('HAZE_FLOOR + pow(graze, HAZE_POWER) * HAZE_LIMB');
		const grazes = hits.map(({ ray, n }) => 1 - Math.max(0, -dot(ray, n))).sort((p, q) => p - q);
		const median = grazes[Math.floor(grazes.length / 2)]!;
		// Clear ocean under 0.12 of sky blue read as thin cloud (#170).
		expect(haze(median)).toBeLessThan(0.1);
		expect(haze(1)).toBeGreaterThan(0.5);
	});

	it('eases the cloud cover, so faint veils clear off the sea', () => {
		// Clear sky and faint veils leave the ground bare; thick cloud covers it.
		expect(cloudCover(0)).toBe(0);
		expect(cloudCover(0.08)).toBe(0);
		expect(cloudCover(0.2)).toBeLessThan(0.05);
		expect(cloudCover(0.5)).toBeCloseTo(0.5, 9);
		expect(cloudCover(0.92)).toBe(1);
		for (let v = 0; v < 1; v += 0.05) {
			expect(cloudCover(v + 0.05)).toBeGreaterThanOrEqual(cloudCover(v));
		}
		// And the shader eases with the same edges, on the cloud map's value.
		expect(EARTH_FRAGMENT).toContain(`const float CLOUD_LOW = ${CLOUD_EDGES[0].toFixed(3)};`);
		expect(EARTH_FRAGMENT).toContain(`const float CLOUD_HIGH = ${CLOUD_EDGES[1].toFixed(3)};`);
		expect(EARTH_FRAGMENT).toMatch(
			/float cloud = smoothstep\(CLOUD_LOW, CLOUD_HIGH, texture2D\(cloudMap, cuv\)\.r\);/
		);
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

describe('redRows (the clouds as one byte a pixel, #175 review)', () => {
	it('keeps the red channel and turns the rows over, so the top row lands at v = 1', () => {
		// 2 x 2 RGBA: top row red 10, 20; bottom row red 30, 40.
		const rgba = Uint8ClampedArray.from([
			10, 1, 1, 255, 20, 1, 1, 255, 30, 1, 1, 255, 40, 1, 1, 255
		]);
		expect([...redRows(rgba, 2, 2)]).toEqual([30, 40, 10, 20]);
	});
});
