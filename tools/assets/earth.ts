// The Earth backdrop's maps (#153, #170): Solar System Scope's 2K and 8K
// equirectangular Earth, CC-BY-4.0, turned into the few WebP images the game
// draws it from (src/render/earth). Not glTF, so not a MODELS entry: the pipeline runs
// this beside the models, into the same public/assets tree, and
// `assets:verify` holds the output to the committed bytes like the rest.
//
// What ships, and why it is split this way:
//
//   day-<size>.webp     the day map, RGB, lossy. 1K and 2K from the 2K source,
//                       as before #170; 4K from the 8K source.
//   day-8k-<look>.webp  the 8K day map cut to the window that look can ever
//                       show (files.ts mapWindow): Earth's orientation is
//                       fixed, so the rest of the globe never reaches the screen.
//   clouds-band-<look>.webp  the clouds over that window's band of latitude,
//                       all the way round, since they drift east; at
//                       files.ts CLOUD_BAND_WIDTH.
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
import {
	CLOUD_BAND_WIDTH,
	EARTH_DIR,
	EARTH_SIZES,
	mapWindow,
	WINDOW_SOURCE_WIDTH,
	WINDOWED_LOOKS
} from '../../src/render/earth/files';
import { EARTHS } from '../../src/render/earth/looks';

/** Where the maps David supplied live, relative to the repo root. */
export const EARTH_SOURCE = 'assets/source/earth';

const SOURCE = {
	day: '2k_earth_daymap.jpg',
	night: '2k_earth_nightmap.jpg',
	clouds: '2k_earth_clouds.jpg',
	specular: '2k_earth_specular_map.tif',
	day8k: '8k_earth_daymap.jpg',
	clouds8k: '8k_earth_clouds.jpg'
} as const;

/** Map widths cut from the 8K source rather than the 2K one. */
const FROM_8K = 4096;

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

/** The cloud cover, levelled so clear sky is 0 and the thickest cloud 255: one byte a pixel. */
function levelClouds(map: {
	data: Buffer;
	width: number;
	height: number;
	channels: number;
}): Buffer {
	const out = Buffer.alloc(map.width * map.height);
	for (let i = 0; i < out.length; i++) {
		out[i] = level(map.data[i * map.channels]!, CLOUD_FLOOR, CLOUD_CEILING);
	}
	return out;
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
	const cloudCover = levelClouds(clouds);
	const extras = Buffer.alloc(n * 3);
	for (let i = 0; i < n; i++) {
		const lights = Math.max(night.data[i * night.channels]!, night.data[i * night.channels + 1]!);
		extras[i * 3] = level(lights, LIGHT_FLOOR, 255);
		extras[i * 3 + 1] = specular.data[i * specular.channels]!;
	}

	const written: string[] = [];
	const write = async (name: string, image: Sharp) => {
		await image.toFile(join(target, name));
		written.push(name);
	};
	const clouds8k = await rawRgb(join(source, SOURCE.clouds8k));
	if (clouds8k.width !== WINDOW_SOURCE_WIDTH || clouds8k.height !== WINDOW_SOURCE_WIDTH / 2) {
		throw new Error(`earth: the 8K clouds are ${clouds8k.width}x${clouds8k.height}`);
	}
	const cloudCover8k = levelClouds(clouds8k);
	const cloud8kRaw = {
		raw: { width: clouds8k.width, height: clouds8k.height, channels: 1 }
	} as const;
	for (const size of EARTH_SIZES) {
		const [w, h] = [size, size / 2];
		const big = size >= FROM_8K;
		await write(
			`day-${size}.webp`,
			sharp(join(source, big ? SOURCE.day8k : SOURCE.day))
				.resize(w, h, { fit: 'fill' })
				.webp({ quality: DAY_QUALITY })
		);
		await write(
			`clouds-${size}.webp`,
			(big
				? sharp(cloudCover8k, cloud8kRaw)
				: sharp(cloudCover, { raw: { width, height, channels: 1 } })
			)
				.resize(w, h, { fit: 'fill' })
				.webp({ quality: CLOUD_QUALITY })
		);
	}
	for (const id of WINDOWED_LOOKS) {
		const window = mapWindow(EARTHS[id]!, WINDOW_SOURCE_WIDTH);
		if (!window) throw new Error(`earth: look ${id} has no window`);
		await write(
			`day-8k-${id}.webp`,
			sharp(join(source, SOURCE.day8k))
				.extract({ left: window.x, top: window.y, width: window.width, height: window.height })
				.webp({ quality: DAY_QUALITY })
		);
		const band = mapWindow(EARTHS[id]!, CLOUD_BAND_WIDTH)!;
		const clouds4k = await sharp(cloudCover8k, cloud8kRaw)
			.resize(CLOUD_BAND_WIDTH, CLOUD_BAND_WIDTH / 2, { fit: 'fill' })
			// One channel out, as it came in: sharp writes raw output as sRGB otherwise.
			.extractChannel(0)
			.raw()
			.toBuffer();
		await write(
			`clouds-band-${id}.webp`,
			sharp(clouds4k, {
				raw: { width: CLOUD_BAND_WIDTH, height: CLOUD_BAND_WIDTH / 2, channels: 1 }
			})
				.extract({ left: 0, top: band.y, width: CLOUD_BAND_WIDTH, height: band.height })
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
