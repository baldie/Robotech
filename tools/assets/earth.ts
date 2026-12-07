// The Earth backdrop's maps (#153): Solar System Scope's 2K equirectangular
// Earth, CC-BY-4.0, turned into the few small WebP images the game draws it
// from (src/render/earth). Not glTF, so not a MODELS entry: the pipeline runs
// this beside the models, into the same public/assets tree, and
// `assets:verify` holds the output to the committed bytes like the rest.
//
// What ships, and why it is split this way:
//
//   day-<size>.webp     the day map, RGB, lossy.
//   clouds-<size>.webp  the cloud cover, grey, lossy; its own image because
//                       lossy WebP is YUV 4:2:0, and packing independent data
//                       in R, G and B bleeds one channel into another (measured:
//                       up to 240/255 of error on the ocean mask).
//   lights-1024.webp    R night lights, G ocean mask (for the sun's glint),
//                       lossless: both are near-binary and pack small that way.
//                       One size: the lights are soft at 2K already.
//
// The normal map is not used: at orbital distance relief is sub-pixel, and the
// clouds carry the detail (#153 asks for it only if it earns its cost).
import { copyFile, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { EARTH_DIR, EARTH_SIZES } from '../../src/render/earth/files';

/** Where the maps David supplied live, relative to the repo root. */
export const EARTH_SOURCE = 'assets/source/earth';

const SOURCE = {
	day: '2k_earth_daymap.jpg',
	night: '2k_earth_nightmap.jpg',
	clouds: '2k_earth_clouds.jpg',
	specular: '2k_earth_specular_map.tif'
} as const;

/** Lossy quality. The day map is smooth and cheap; the clouds are most of the bytes. */
const DAY_QUALITY = 80;
const CLOUD_QUALITY = 75;

/**
 * Levels, in source 0-255 values. The cloud map's clear sky is not black but a
 * grey floor near 18; the night map's dark ground is a dim navy (about 8, 9, 23)
 * under the lights, which the shader supplies itself.
 */
const CLOUD_FLOOR = 18,
	CLOUD_CEILING = 237,
	LIGHT_FLOOR = 16;

const level = (v: number, lo: number, hi: number) =>
	Math.max(0, Math.min(255, Math.round(((v - lo) * 255) / (hi - lo))));

async function rawRgb(path: string) {
	const { data, info } = await sharp(path)
		.removeAlpha()
		.toColourspace('srgb')
		.raw()
		.toBuffer({ resolveWithObject: true });
	return { data, width: info.width, height: info.height, channels: info.channels };
}

export interface EarthOutput {
	file: string;
	bytes: number;
}

/** Writes the Earth maps into `<outDir>/earth/`, replacing what was there. */
export async function buildEarth(repoRoot: string, outDir: string): Promise<EarthOutput[]> {
	const source = join(repoRoot, EARTH_SOURCE);
	const target = join(outDir, EARTH_DIR);
	await rm(target, { recursive: true, force: true });
	await mkdir(target, { recursive: true });

	const clouds = await rawRgb(join(source, SOURCE.clouds));
	const night = await rawRgb(join(source, SOURCE.night));
	const specular = await rawRgb(join(source, SOURCE.specular));
	const { width, height } = clouds;
	for (const map of [night, specular]) {
		if (map.width !== width || map.height !== height) {
			throw new Error(`earth: source maps differ in size (${map.width}x${map.height})`);
		}
	}
	const n = width * height;
	const cloudCover = Buffer.alloc(n);
	const extras = Buffer.alloc(n * 3);
	for (let i = 0; i < n; i++) {
		cloudCover[i] = level(clouds.data[i * clouds.channels]!, CLOUD_FLOOR, CLOUD_CEILING);
		const lights = Math.max(night.data[i * night.channels]!, night.data[i * night.channels + 1]!);
		extras[i * 3] = level(lights, LIGHT_FLOOR, 255);
		extras[i * 3 + 1] = specular.data[i * specular.channels]!;
	}

	const written: string[] = [];
	const write = async (name: string, image: Sharp) => {
		await image.toFile(join(target, name));
		written.push(name);
	};
	for (const size of EARTH_SIZES) {
		const [w, h] = [size, size / 2];
		await write(
			`day-${size}.webp`,
			sharp(join(source, SOURCE.day)).resize(w, h, { fit: 'fill' }).webp({ quality: DAY_QUALITY })
		);
		await write(
			`clouds-${size}.webp`,
			sharp(cloudCover, { raw: { width, height, channels: 1 } })
				.resize(w, h, { fit: 'fill' })
				.webp({ quality: CLOUD_QUALITY })
		);
	}
	await write(
		'lights-1024.webp',
		sharp(extras, { raw: { width, height, channels: 3 } })
			.resize(1024, 512, { fit: 'fill' })
			.webp({ lossless: true, effort: 6 })
	);
	// CC-BY-4.0: the credit travels with the maps, as it does with every model.
	await copyFile(join(source, 'license.txt'), join(target, 'license.txt'));
	written.push('license.txt');

	const outputs: EarthOutput[] = [];
	for (const file of written.sort()) {
		outputs.push({ file, bytes: (await stat(join(target, file))).size });
	}
	// A credit nobody can read is no credit.
	if ((await readFile(join(target, 'license.txt'), 'utf8')).trim() === '') {
		throw new Error('earth: license.txt is empty');
	}
	return outputs;
}
