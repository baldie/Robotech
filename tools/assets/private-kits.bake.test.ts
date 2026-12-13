// Private kits as committed are what their sources bake to today (#1231).
//
// A private kit's source never leaves David's machine (assets/private.md), so
// CI keeps its committed bake and can never rebake it. When the bake code
// changes (#1081 split see-through glass into a material of its own), a kit
// nobody rebaked stays as it was, and its config hash cannot tell: the config
// did not change. jsprops and megaprops sat like that, without their glass,
// until a fresh `npm run assets` on Windows rebaked them and read as drift.
//
// So, on a machine that has a kit's source: bake it again and hold the
// committed output to it, byte for byte. And bake one twice, to keep the bake
// deterministic, which is what lets the committed bytes be held at all.
// Machine-only: each case skips where its source is absent (CI, a fresh clone).
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NodeIO } from '@gltf-transform/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unseal } from '../../src/core/sealed';
import {
	bakeKit,
	KIT_FILE,
	KITS_DIR,
	kitConfigHash,
	readKitsManifest,
	withConfigHash,
	type KitEntry
} from './kit';
import { KITS } from './kits';
import { createIO } from './run';
import { readSealedManifest, SEALED_DIR, type SealedEntry } from './sealed';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const COMMITTED = join(REPO_ROOT, 'public/assets');
const present = (source: string) => existsSync(join(REPO_ROOT, source));
const PRIVATE = KITS.filter((k) => k.private);

let io: NodeIO;
let out: string;
let kits: KitEntry[];
let sealed: SealedEntry[];

beforeAll(async () => {
	io = await createIO();
	out = await mkdtemp(join(tmpdir(), 'private-kits-'));
	kits = await readKitsManifest(COMMITTED);
	sealed = await readSealedManifest(COMMITTED);
});

afterAll(async () => {
	if (out) await rm(out, { recursive: true, force: true });
});

describe('a private kit as committed', () => {
	for (const kit of PRIVATE) {
		it.skipIf(!present(kit.source))(
			`${kit.id} is what its source bakes to now`,
			async () => {
				const baked = await bakeKit(io, kit, REPO_ROOT, join(out, 'now'));
				const entry = withConfigHash(baked.entry, kitConfigHash(kit));
				const hint = `rebake ${kit.id} (npm run assets) and commit it`;
				expect(entry, hint).toEqual(kits.find((e) => e.id === kit.id));
				if (kit.sealed) {
					const committed = sealed.find((e) => e.id === kit.id);
					expect(baked.sealed, hint).toEqual(committed);
				} else {
					const mine = await readFile(join(out, 'now', KITS_DIR, kit.id, KIT_FILE));
					const theirs = await readFile(join(COMMITTED, KITS_DIR, kit.id, KIT_FILE));
					expect(mine.equals(theirs), hint).toBe(true);
				}
			},
			120_000
		);
	}
});

describe('the bake', () => {
	const jsprops = KITS.find((k) => k.id === 'jsprops')!;

	it.skipIf(!present(jsprops.source))(
		'bakes jsprops to the same bytes twice',
		async () => {
			const blobs: Uint8Array[] = [];
			for (const run of ['a', 'b']) {
				await bakeKit(io, jsprops, REPO_ROOT, join(out, run));
				const blob = await readFile(join(out, run, SEALED_DIR, jsprops.id, 'model.bin'));
				blobs.push(await unseal(new Uint8Array(blob), jsprops.id));
			}
			expect(Buffer.from(blobs[0]!).equals(Buffer.from(blobs[1]!))).toBe(true);
		},
		120_000
	);
});
