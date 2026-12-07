import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { earthFiles } from '../../src/render/earth/files';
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

	it('writes every file the game asks for, on either device, and the credit', () => {
		const names = written.map((w) => w.file);
		for (const lowPower of [false, true]) {
			for (const url of Object.values(earthFiles(lowPower))) {
				expect(names).toContain(basename(url));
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

	it('keeps the maps equirectangular, twice as wide as high', async () => {
		for (const { file } of written.filter((w) => w.file.endsWith('.webp'))) {
			const { width, height } = await sharp(await readFile(join(out, 'earth', file))).metadata();
			expect(width, file).toBe(height! * 2);
		}
	});

	it('stays small: the deploy is near its storage cap', () => {
		const total = written.reduce((sum, w) => sum + w.bytes, 0);
		expect(total).toBeLessThan(900_000);
		const phone = Object.values(earthFiles(true)).map(
			(url) => written.find((w) => w.file === basename(url))!.bytes
		);
		expect(phone.reduce((a, b) => a + b, 0)).toBeLessThan(300_000);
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
