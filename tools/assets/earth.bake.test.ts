import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	CLOUD_BAND_WIDTH,
	EARTH_RES,
	earthFiles,
	mapWindow,
	WINDOW_SOURCE_WIDTH,
	WINDOWED_LOOKS
} from '../../src/render/earth/files';
import { EARTHS } from '../../src/render/earth/looks';
import { buildEarth, EARTH_SOURCE, type EarthOutput } from './earth';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');

describe('buildEarth (#153)', () => {
	let out: string;
	let written: EarthOutput[];
	beforeAll(async () => {
		out = await mkdtemp(join(tmpdir(), 'earth-'));
		written = await buildEarth(REPO_ROOT, out);
	}, 120_000);
	afterAll(() => rm(out, { recursive: true, force: true }));

	const pixel = async (file: string, lat: number, lon: number) => {
		// Read to a buffer first: sharp holds files it opens, and Windows then
		// refuses to delete the temporary directory.
		const { data, info } = await sharp(await readFile(join(out, 'earth', file)))
			.raw()
			.toBuffer({ resolveWithObject: true });
		const x = Math.floor(((lon + 180) / 360) * info.width);
		const y = Math.floor(((90 - lat) / 180) * info.height);
		const i = (y * info.width + x) * info.channels;
		return [...data.subarray(i, i + info.channels)];
	};

	const urls = (files: ReturnType<typeof earthFiles>) => [files.day, files.clouds, files.lights];

	it('writes every file the game asks for, on either device, at every resolution and look, and the credit', () => {
		const names = written.map((w) => w.file);
		for (const lowPower of [false, true]) {
			for (const res of EARTH_RES) {
				for (const look of Object.values(EARTHS)) {
					for (const url of urls(earthFiles(lowPower, res, look))) {
						expect(names).toContain(basename(url));
					}
				}
			}
		}
		expect(names).toContain('license.txt');
	});

	it('ships the source credit verbatim', async () => {
		const shipped = await readFile(join(out, 'earth', 'license.txt'));
		const source = await readFile(join(REPO_ROOT, EARTH_SOURCE, 'license.txt'));
		expect(shipped.equals(source)).toBe(true);
		expect(source.toString()).toContain('CC-BY-4.0');
	});

	it('keeps the whole-globe maps equirectangular, twice as wide as high', async () => {
		for (const { file } of written.filter((w) => /^(day|clouds|lights)-\d+\.webp$/.test(w.file))) {
			const { width, height } = await sharp(await readFile(join(out, 'earth', file))).metadata();
			expect(width, file).toBe(height! * 2);
		}
	});

	it('cuts each 8K window to the rectangle the shader maps it to (#170)', async () => {
		for (const id of WINDOWED_LOOKS) {
			const window = mapWindow(EARTHS[id]!, WINDOW_SOURCE_WIDTH)!;
			const day = await sharp(await readFile(join(out, 'earth', `day-8k-${id}.webp`))).metadata();
			expect([day.width, day.height]).toEqual([window.width, window.height]);
			const clouds = await sharp(
				await readFile(join(out, 'earth', `clouds-band-${id}.webp`))
			).metadata();
			// The clouds run the whole way round, since they drift east.
			const band = mapWindow(EARTHS[id]!, CLOUD_BAND_WIDTH)!;
			expect([clouds.width, clouds.height]).toEqual([CLOUD_BAND_WIDTH, band.height]);
		}
	});

	it('cuts the cloud band from the same clouds as the whole globe (#175 review)', async () => {
		const grey = async (file: string) => {
			const { data, info } = await sharp(await readFile(join(out, 'earth', file)))
				.extractChannel(0)
				.raw()
				.toBuffer({ resolveWithObject: true });
			return { data, width: info.width };
		};
		const whole = await grey('clouds-4096.webp');
		for (const id of WINDOWED_LOOKS) {
			const band = mapWindow(EARTHS[id]!, CLOUD_BAND_WIDTH)!;
			const cut = await grey(`clouds-band-${id}.webp`);
			// Lossy both ways, and resampled: compare the mean difference. A band
			// read with the wrong channel count stripes, and differs by about 75.
			let diff = 0,
				n = 0;
			for (let y = 0; y < band.height; y += 7) {
				for (let x = 0; x < CLOUD_BAND_WIDTH; x += 13) {
					// The same point on the globe in each map.
					const k = whole.width / CLOUD_BAND_WIDTH;
					const wy = Math.floor((band.y + y + 0.5) * k),
						wx = Math.floor((x + 0.5) * k);
					diff += Math.abs(cut.data[y * cut.width + x]! - whole.data[wy * whole.width + wx]!);
					n++;
				}
			}
			expect(diff / n, id).toBeLessThan(10);
		}
	});

	it('stays within its download budget on every device and resolution', () => {
		const bytes = (files: ReturnType<typeof earthFiles>) =>
			urls(files)
				.map((url) => written.find((w) => w.file === basename(url))!.bytes)
				.reduce((a, b) => a + b, 0);
		// A phone gets the 1K globe: about 260 KB.
		expect(bytes(earthFiles(true))).toBeLessThan(300_000);
		// A desktop: about 0.66 MB at 2K, 2.1-2.2 MB at 4K or 8K (#170 card).
		for (const res of EARTH_RES) {
			for (const look of Object.values(EARTHS)) {
				expect(bytes(earthFiles(false, res, look)), `${res} ${look?.id}`).toBeLessThan(2_500_000);
			}
		}
		const total = written.reduce((sum, w) => sum + w.bytes, 0);
		expect(total).toBeLessThan(5_500_000);
	});

	it('packs the night lights in red and the ocean mask in green', async () => {
		// Mid-Pacific: open water, no lights. The Sahara: land, dark at night.
		const [lightsSea, oceanSea] = await pixel('lights-1024.webp', 0, -150);
		const [, oceanLand] = await pixel('lights-1024.webp', 23, 15);
		expect(oceanSea).toBeGreaterThan(200);
		expect(oceanLand).toBeLessThan(40);
		expect(lightsSea).toBeLessThan(20);
		// The Nile delta at night: Cairo is lit.
		const [cairo] = await pixel('lights-1024.webp', 30, 31.2);
		expect(cairo).toBeGreaterThan(60);
	});
});
