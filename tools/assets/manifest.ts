import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { VariantConfig, VariantName } from './config';

export interface ManifestEntry {
	id: string;
	variant: VariantName;
	source: string;
	sourceHash: string;
	outputs: string[];
	bytes: number;
	/** Triangles in the source, before any stage ran. */
	sourceTriangles: number;
	/** Everything below is measured on the processed output, not the source. */
	triangles: number;
	primitives: number;
	images: number;
	settings: VariantConfig;
}

/** sha256 of the file's bytes, first 16 hex characters. */
export async function hashFile(path: string): Promise<string> {
	const hash = createHash('sha256');
	for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
	return hash.digest('hex').slice(0, 16);
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Writes entries sorted by id then variant, with no timestamps, so reruns are byte-identical. */
export async function writeManifest(entries: ManifestEntry[], path: string): Promise<void> {
	const sorted = [...entries].sort((a, b) => compare(a.id, b.id) || compare(a.variant, b.variant));
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, JSON.stringify(sorted, null, '\t') + '\n');
}
