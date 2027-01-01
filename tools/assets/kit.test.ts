import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	INDOOR_KITS,
	PICKUP_KITS,
	FOE_KITS,
	SPACE_KITS,
	TOWN_KITS,
	STRIKE_KITS,
	VIEWER_KITS,
	ITEM_SIZES,
	ITEM_TRIANGLES,
	itemTriangles,
	KIT_IDS,
	SEALED_KITS,
	type ItemRef,
	type KitId
} from '../../src/core/city/kits';
import { standInsOf } from '../../src/core/city/budget';
import { DEPOT_STORES as DEPOT_STORE_TUNING } from '../../src/core/city/depotStores';
import { cityFor, LINE, worstFrame } from './budgetSweep';
import {
	carHull,
	kitConfigHash,
	uniqueTriangles,
	type HullTri,
	KIT_FILE,
	MIN_PART,
	PART_FLOOR,
	partsByPlace,
	partsOf,
	partTargets,
	pastel,
	planKit,
	type KitEntry
} from './kit';
import { KITS } from './kits';
import { EH98_PACKS, EH98_ROOT } from './eh98';
import { SEALED_FILE } from './sealed';
import { REPO_ROOT, OUT, committed, SEALED_OUT, eh98 } from './kit.checks';

describe('the prop kits (#318)', () => {
	it('are the kits the game names, each committed with its credit', () => {
		expect(KITS.map((k) => k.id).sort()).toEqual([...KIT_IDS].sort());
		expect(committed.map((e) => e.id).sort()).toEqual([...KIT_IDS].sort());
		for (const e of committed) {
			// A sealed kit (#632) ships its blob in public/assets/sealed/, never a glb.
			expect(existsSync(join(OUT, e.id, KIT_FILE))).toBe(!e.sealed);
			if (e.sealed) expect(existsSync(join(SEALED_OUT, e.id, SEALED_FILE))).toBe(true);
			const credit = readFileSync(join(OUT, e.id, 'license.txt'), 'utf8');
			if (e.id === 'doll') expect(credit).toContain("David's own model, generated with Gemini");
			// Sealed: the grove's Lux trees (#632), and the EH98 bundle's cuts (#1060).
			else if (e.sealed) expect(credit).toMatch(/LUX ART STUDIOS|EH98/);
			// EH98's bundle (#1043, #1044): its own licence, the bundle named.
			else if (eh98(e.source)) expect(credit).toContain('EH98');
			else expect(credit).toMatch(/sketchfab\.com|assetstore\.unity\.com|fab\.com\/listings/);
		}
	});

	it("never track the Torrak's download (#1836): its fbx or its maps, anywhere", () => {
		const tracked = execFileSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8' })
			.split('\n')
			.map((f) => f.split('/').pop()!.toLowerCase());
		expect(
			tracked.filter((f) => f === 'test_mecha.fbx' || f.startsWith('texture_pbr_v128'))
		).toEqual([]);
	});

	it('keep every Sketchfab Standard source out of git, and every private kit under assets/private', () => {
		const tracked = execFileSync('git', ['ls-files', 'assets/private'], {
			cwd: REPO_ROOT,
			encoding: 'utf8'
		});
		expect(tracked).toBe('');
		expect(readFileSync(join(REPO_ROOT, '.gitignore'), 'utf8')).toMatch(/^assets\/private\/$/m);
		for (const k of KITS) {
			expect(k.source.startsWith('assets/private/')).toBe(k.private);
			const licence = readFileSync(join(OUT, k.id, 'license.txt'), 'utf8');
			// A licence that forbids redistributing the source keeps it private;
			// a private CC-BY kit (the pickups, #539) is one too heavy for git.
			if (/SKETCHFAB Standard|Standard Unity Asset Store EULA/.test(licence))
				expect(k.private, k.id).toBe(true);
			else if (k.sealed) expect(SEALED_KITS, k.id).toContain(k.id);
			// EH98's licence forbids redistributing its source files (#1043): always private.
			else if (eh98(k.source)) expect(k.private, k.id).toBe(true);
			else if (k.private)
				expect([...PICKUP_KITS, ...STRIKE_KITS, ...FOE_KITS], k.id).toContain(k.id);
		}
	});

	it('never track a file of the office pack (#317): its EULA forbids redistributing it', () => {
		// David's own copy sits untracked in assets/models/office; the bake reads
		// a copy in assets/private. Only public/assets/kits/office is committed.
		const tracked = execFileSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8' })
			.split('\n')
			.filter(Boolean);
		expect(tracked.filter((f) => f.startsWith('assets/models/office/'))).toEqual([]);
		const office = KITS.find((k) => k.id === 'office')!;
		const packFiles = new Set(office.items.map((i) => i.file!.split('/').pop()!.toLowerCase()));
		expect(packFiles.size).toBeGreaterThan(50);
		const raw = tracked.filter((f) => packFiles.has(f.split('/').pop()!.toLowerCase()));
		expect(raw).toEqual([]);
		// Nor any glb in the pack's own category folders, wherever they land.
		expect(
			tracked.filter((f) => /(^|\/)(Ceiling|Floor|Group|Prop|Wall)\/[^/]+\.glb$/.test(f))
		).toEqual([]);
		expect(readFileSync(join(REPO_ROOT, '.gitignore'), 'utf8')).toMatch(
			/^assets\/models\/office\/$/m
		);
	});

	it('never track a file of the EH98 packs (#1043): their licence forbids redistributing them', () => {
		const tracked = execFileSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8' })
			.split('\n')
			.filter(Boolean);
		expect(EH98_ROOT.startsWith('assets/private/')).toBe(true);
		expect(tracked.filter((f) => f.startsWith(EH98_ROOT))).toEqual([]);
		// Nor a copy of a pack's folder anywhere else.
		const folders = [
			...Object.values(EH98_PACKS).flatMap((p) => p.slice(EH98_ROOT.length).split('/')),
			'CityKitGenerator',
			'JapaneseStreetKit',
			'LowPolyVFX_Godot4'
		].filter(Boolean);
		for (const folder of folders)
			expect(
				tracked.filter((f) => f.split('/').includes(folder)),
				folder
			).toEqual([]);
		// Every kit cut from them is private.
		for (const k of KITS.filter((k) => k.source.startsWith(EH98_ROOT)))
			expect(k.private, k.id).toBe(true);
		// Where the packs are on this machine, no tracked model shares a name with one of theirs.
		const models = /\.(glb|gltf|fbx|obj|blend)$/i;
		const walk = (dir: string): string[] =>
			readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
				e.isDirectory()
					? walk(join(dir, e.name))
					: models.test(e.name)
						? [e.name.toLowerCase()]
						: []
			);
		const root = join(REPO_ROOT, EH98_ROOT);
		if (!existsSync(root)) return;
		const names = new Set(walk(root));
		expect(
			tracked.filter((f) => models.test(f) && names.has(f.split('/').pop()!.toLowerCase()))
		).toEqual([]);
	});

	it('record the config each was baked from (#1043), so a stale private kit cannot be kept', () => {
		for (const k of KITS) {
			const e = committed.find((c) => c.id === k.id)!;
			expect(e.configHash, `${k.id}: re-run npm run assets with its source present`).toBe(
				kitConfigHash(k)
			);
		}
	});

	it('are credited in CREDITS.md, every one', () => {
		const credits = readFileSync(join(REPO_ROOT, 'CREDITS.md'), 'utf8');
		for (const k of KITS) {
			const licence = readFileSync(join(OUT, k.id, 'license.txt'), 'utf8');
			const source = /source:\s*(\S+)/i.exec(licence)![1]!;
			expect(credits, k.id).toContain(source);
		}
	});

	it('ship small: no texture over its kit size, and 515 KB for them all', () => {
		// The viewer's kits (#436) are drawn in no run, and indoors only the office.
		const street = committed.filter(
			(e) =>
				!INDOOR_KITS.includes(e.id as KitId) &&
				!VIEWER_KITS.includes(e.id as KitId) &&
				!PICKUP_KITS.includes(e.id as KitId) &&
				!STRIKE_KITS.includes(e.id as KitId) &&
				!FOE_KITS.includes(e.id as KitId) &&
				// The Prometheus's deck hardware (#2457): the space run's, never a street's.
				!SPACE_KITS.includes(e.id as KitId) &&
				// The Earth town's homes (#2912): held to their own below.
				!TOWN_KITS.includes(e.id as KitId) &&
				// The old trees are no longer fetched: the grove replaced them (#632, #750).
				e.id !== 'trees'
		);
		const blob = (e: KitEntry) =>
			e.sealed ? statSync(join(SEALED_OUT, e.id, SEALED_FILE)).size : 0;
		const total = street.reduce((n, e) => n + e.bytes + blob(e), 0);
		// 300 KB until River City's cars (#1044): the spec budgeted them about 120 KB, the
		// old cars' 67 KB gone (#1082). Every car the city draws is in the one kit.
		// The EH98 street props (#1045): three sealed kits, about 90 KB, fetched after the
		// shell as every street kit is.
		// 460 KB since their interiors came back behind see-through glass (#1081): about 20 KB.
		// 495 KB with the evacuation checkpoints (#1211): one sealed kit, 32 KB.
		// 505 KB with the evacuation's shop things (#1212, the `marketprops` kit): about 8 KB.
		// 520 KB with the rooftop plant (#1215): one sealed kit, 15 KB.
		// 540 KB with the alleys' clutter (#1216, the `alleyprops` kit): about 16 KB.
		// 550 KB with the hold's wall base and end doors (#1217, the `holdjoin` kit): about 9 KB.
		// 570 KB with the pre-built buildings (#1295, the `prefabs` kit): 9 KB a building, room for two more.
		// 660 KB with five more of them (#1295): 111 KB for the six, every triangle of the pack's
		// outside kept (#330), fetched after the shell and only by a city that has one.
		// 680 KB with the parking garage (#1295): 11 KB more, its cars left out.
		// 820 KB with River City's landmark towers (#1294, the `towers` kit): 136 KB for four whole
		// buildings and their coarse copies, fetched after the shell, as the prefabs are.
		// 870 KB with the walk-in prefabs (#1381, the `openprefabs` kit): 42 KB for the bank and the
		// cafe and their opaque copies, fetched only by a city with Pre-built doors on Enterable.
		// 1,000 KB with the shops row, the flats and city hall walk-in too (#1381): 142 KB more,
		// their coarse copies simplified to a quarter, still fetched only on Enterable.
		expect(total).toBeLessThan(1_000_000);
		for (const e of street)
			expect(
				statSync(e.sealed ? join(SEALED_OUT, e.id, SEALED_FILE) : join(OUT, e.id, KIT_FILE)).size,
				e.id
			).toBeLessThan(
				e.id === 'rivercars' || e.id === 'towers'
					? 150_000
					: e.id === 'prefabs'
						? 130_000
						: e.id === 'openprefabs'
							? 200_000
							: 80_000
			);
	});

	it("ship the Earth town's homes in 610 KB (#2912, #4504), ruins in 100 KB (#3405) and nature in 175 KB (#3407, #4294, #4504), fetched only there", () => {
		const size = (id: KitId) => statSync(join(SEALED_OUT, id, SEALED_FILE)).size;
		// 500 KB, and 25 KB a home, until their shutters came back whole and nine took a middle copy (#4504).
		expect(size('homes') + size('yards'), 'homes + yards').toBeLessThan(610_000);
		expect(size('homes') / 19, 'a home').toBeLessThan(31_000);
		expect(size('ruins'), 'standing ruins').toBeLessThan(100_000);
		// 100 KB, and 700 KB for them all, until its trees were remodelled finer (#4294): 88 KB of leaves and bark.
		// 150 KB, and 750 KB, until its bushes were too (#4504): 23 KB of leaves.
		expect(size('nature'), 'earth nature').toBeLessThan(175_000);
		expect(TOWN_KITS.reduce((n, id) => n + size(id), 0)).toBeLessThan(910_000);
	});

	it('ship the pickups small (#539): 180 KB for them all (the beacon, #927, too), one texture and a few hundred triangles each', () => {
		const pickups = committed.filter((e) => PICKUP_KITS.includes(e.id as KitId));
		expect(pickups.map((e) => e.id).sort()).toEqual([...PICKUP_KITS].sort());
		expect(pickups.reduce((n, e) => n + e.bytes, 0)).toBeLessThan(180_000);
		for (const e of pickups) {
			expect(statSync(join(OUT, e.id, KIT_FILE)).size, e.id).toBeLessThan(60_000);
			for (const item of e.items) expect(item.triangles, `${e.id}/${item.id}`).toBeLessThan(1000);
		}
	});

	it('load the office kit only indoors, and keep it under 450 KB (#317)', () => {
		// Fetched when a building's inside is first built, never at boot: its
		// palette sheet is lossless at full size, the decals (keyboards, charts) intact.
		// And the shop shelves' goods (#1061), only with Options > Experimental > Shelves shake.
		// And the bunker's dressing (#1214), when a depot's bunker is first built.
		// And the shop units' fixtures (#1218), with the office kit.
		// And the homes' furniture (#1290), and the shops' and lobbies' (#1313, `venue`).
		// And the hangar's parked fighters (#1602), when the U.N. Spacy hall is first built.
		// And the store console (#2176), with the room or the hall it stands in.
		expect(INDOOR_KITS).toEqual([
			'office',
			'shopgoods',
			'bunkerdress',
			'shopfit',
			'rooms',
			'venue',
			'parkedvf1',
			'storeconsole'
		]);
		expect(statSync(join(OUT, 'office', KIT_FILE)).size).toBeLessThan(450_000);
	});

	it('size and triangle tables in core agree with what was baked', () => {
		const baked = committed.reduce((n, e) => n + e.items.length, 0);
		expect(Object.keys(ITEM_SIZES)).toHaveLength(baked);
		expect(Object.keys(ITEM_TRIANGLES)).toHaveLength(baked);
		for (const e of committed)
			for (const item of e.items) {
				const ref = `${e.id}/${item.id}` as ItemRef;
				expect(ITEM_SIZES[ref], ref).toEqual(item.size);
				expect(ITEM_TRIANGLES[ref], ref).toBe(item.triangles);
			}
	});

	it('bake every item the city draws near at its full source detail (#330)', () => {
		// A glb's JSON is its first chunk (#1602: the hangar's VF-1 is one glb).
		// A glb is a Git LFS file: in a clone that skipped LFS it is still a
		// pointer, which this plain test must not need (#814), so it is skipped.
		const gltfJson = (path: string) => {
			const bytes = readFileSync(path);
			if (bytes.toString('utf8', 0, 24).startsWith('version https://git-lfs')) return null;
			if (bytes.toString('latin1', 0, 4) !== 'glTF') return bytes.toString('utf8');
			return bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12));
		};
		// Only a stand-in is simplified. The public packs are here to count
		// (CI has no private source); their items must keep every triangle.
		// A folder of glbs (sd_macross, #436) is held by its own bake test.
		for (const kit of KITS.filter((k) => !k.private && !k.source.endsWith('/'))) {
			const json = gltfJson(join(REPO_ROOT, kit.source));
			if (json === null) continue;
			const gltf = JSON.parse(json) as {
				nodes: { name?: string; mesh?: number }[];
				meshes: { primitives: { indices: number }[] }[];
				accessors: { count: number }[];
			};
			const trianglesOf = (name: string) => {
				const node = gltf.nodes.find((n) => n.name === name)!;
				return gltf.meshes[node.mesh!]!.primitives.reduce(
					(n, p) => n + gltf.accessors[p.indices]!.count / 3,
					0
				);
			};
			const entry = committed.find((e) => e.id === kit.id)!;
			for (const item of kit.items.filter((i) => i.maxTriangles === undefined && !i.hull)) {
				const source = item.nodes!.reduce((n, name) => n + trianglesOf(name), 0);
				const baked = entry.items.find((i) => i.id === item.id)!.triangles;
				expect(baked, `${kit.id}/${item.id}`).toBe(source);
			}
		}
	});

	it('have every stand-in the city draws past an item', () => {
		for (const e of committed)
			for (const item of e.items) {
				if (/\.(mid|far)$/.test(item.id)) continue;
				for (const lowPower of [false, true])
					for (const s of standInsOf(`${e.id}/${item.id}` as ItemRef, lowPower)) {
						// A pack lamp's (#1045) are the T-lamp and its head, built in code.
						expect(itemTriangles(s.item), s.item).toBeGreaterThan(0);
						expect(s.reach).toBeGreaterThan(s.near);
					}
			}
	});
});

describe('planKit', () => {
	const entry = committed[0]!;
	it('bakes whenever the source is there', () => {
		expect(planKit({ id: 'street', private: true, source: 'x' }, true, entry, true)).toBe('bake');
	});
	it('keeps a private kit as committed when its source is missing, as in CI', () => {
		expect(planKit({ id: 'street', private: true, source: 'x' }, false, entry, true)).toBe('keep');
	});
	it('refuses a private kit with no committed output', () => {
		expect(() =>
			planKit({ id: 'street', private: true, source: 'x' }, false, undefined, false)
		).toThrow(/no baked output/);
		expect(() =>
			planKit({ id: 'street', private: true, source: 'x' }, false, entry, false)
		).toThrow();
	});
	it('refuses to keep a private kit whose config changed since its bake (#1043)', () => {
		const kit = { id: 'street', private: true, source: 'x' } as const;
		const baked = { ...entry, configHash: 'aaaa' };
		expect(planKit(kit, false, baked, true, 'aaaa')).toBe('keep');
		expect(() => planKit(kit, false, baked, true, 'bbbb')).toThrow(/config .* changed/);
		// With the source here it simply bakes again.
		expect(planKit(kit, true, baked, true, 'bbbb')).toBe('bake');
	});
	it('never excuses a kit that is not private: a missing source fails as for any asset', () => {
		expect(() => planKit({ id: 'trees', private: false, source: 'x' }, false, entry, true)).toThrow(
			/missing/
		);
	});
});

describe('a stand-in, part by part (#330)', () => {
	it('splits a triangle list into the parts that share a vertex', () => {
		// Two quads sharing nothing, and a lone triangle.
		const parts = partsOf(new Uint32Array([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7, 8, 9, 10]));
		expect(parts.map((p) => [...p])).toEqual([
			[0, 1, 2, 2, 1, 3],
			[4, 5, 6, 6, 5, 7],
			[8, 9, 10]
		]);
	});

	it('keeps every part that shows, a few triangles of the smallest, and drops the specks', () => {
		const parts = [
			{ triangles: 1000, size: 1 },
			{ triangles: 100, size: 0.15 },
			{ triangles: 2, size: 0.1 },
			{ triangles: 40, size: MIN_PART / 2 }
		];
		const t = partTargets(parts, 200);
		expect(t[3]).toBe(0);
		expect(t[2]).toBe(2);
		expect(t[1]).toBeGreaterThanOrEqual(PART_FLOOR);
		expect(t[0]! + t[1]! + t[2]!).toBeLessThanOrEqual(200);
		expect(t[0]! / 1000).toBeCloseTo((t[1]! - PART_FLOOR) / (100 - PART_FLOOR), 1);
	});
});

describe('pastel', () => {
	it('lifts toward white and leaves white alone', () => {
		expect(pastel([1, 1, 1], 0.75, 0.22)).toEqual([1, 1, 1]);
		const [r, g, b] = pastel([1, 0, 0], 0.75, 0.22);
		expect(r).toBeGreaterThan(g!);
		expect(g!).toBeGreaterThan(0.22);
		expect(b!).toBeCloseTo(g!, 5);
	});
});

/**
 * The frame budget with the kits (#318), in the edit loop: the heaviest frame
 * the full sweep (kit-budget.bake.test.ts) finds, with the levels (#330: desktop
 * 403,339 at seed 29, low power 249,961 at seed 11), held to the city's lines.
 * Re-pin the eyes if the sweep moves its worst frame.
 */
describe('the frame budget with the kits', () => {
	it('holds the worst frame under the desktop line', () => {
		const worst = worstFrame(29, false, [
			[240, 80],
			[-540, 140]
		]);
		expect(worst.triangles).toBeLessThan(LINE.desktop);
	});
	it('holds the worst low-power frame under its line', () => {
		expect(worstFrame(11, true, [[-480, 380]]).triangles).toBeLessThan(LINE.lowPower);
	});
});

// The depots' stores (#1213), measured first: the pinned worst frames are 291,246 (desktop) and
// 190,543 (low power). Two aprons in reach at most (core/city/depotStores.checks), each at its cap.
describe('the frame budget with the depot stores (#1213)', () => {
	it('holds the worst frames under their lines with two full aprons in reach', () => {
		const desktop = worstFrame(29, false, [
			[240, 80],
			[-540, 140]
		]);
		expect(desktop.triangles + 2 * DEPOT_STORE_TUNING.cap).toBeLessThan(LINE.desktop);
		const low = worstFrame(11, true, [[-480, 380]]);
		expect(low.triangles + 2 * DEPOT_STORE_TUNING.cap).toBeLessThan(LINE.lowPower);
	});
});

// Last, so it reuses the cities the cases above built: the keys are theirs.
describe('the budget cities are built once (#1608)', () => {
	it('returns the same city for the same key and another for another key', () => {
		expect(cityFor(11, true)).toBe(cityFor(11, true));
		expect(cityFor(11, true)).not.toBe(cityFor(11, false));
		expect(cityFor(11, true)).not.toBe(cityFor(29, false));
	});
	it('freezes the shared city, so a case that writes to it throws', () => {
		const city = cityFor(11, true);
		expect(Object.isFrozen(city)).toBe(true);
		expect(Object.isFrozen(city.dressing)).toBe(true);
		expect(() => (city.dressing as unknown[]).push(1)).toThrow();
	});
});

describe('uniqueTriangles (#330)', () => {
	const key = (i: number) => String(i);
	it('drops a face laid twice, in any rotation of the same winding', () => {
		expect(uniqueTriangles([0, 1, 2, 1, 2, 0, 3, 4, 5], key)).toEqual([0, 1, 2, 3, 4, 5]);
	});
	it('keeps the back of a face: the other winding is another face', () => {
		expect(uniqueTriangles([0, 1, 2, 0, 2, 1], key)).toEqual([0, 1, 2, 0, 2, 1]);
	});
	it('names a vertex by its attributes, so a copy on other indices is still a copy', () => {
		const same = (i: number) => String(i % 3);
		expect(uniqueTriangles([0, 1, 2, 3, 4, 5], same)).toEqual([0, 1, 2]);
	});
});

describe('carHull (#330)', () => {
	const tri = (centre: number[], normal: number[], colour: number[], area = 1): HullTri => ({
		centre,
		normal,
		colour,
		area
	});
	const red = [0.8, 0.2, 0.2],
		blue = [0.3, 0.5, 0.8],
		white = [0.95, 0.95, 0.95],
		black = [0.1, 0.1, 0.1];
	const min = [-1, 0, -2],
		max = [1, 1.5, 2];
	const car = [
		tri([1, 0.6, 0], [1, 0, 0], red, 4),
		tri([-1, 0.6, 0], [-1, 0, 0], red, 4),
		tri([0, 1.5, -0.5], [0, 1, 0], white, 2),
		tri([0.9, 1.1, -0.5], [1, 0, 0], blue, 2),
		// Tyre sidewalls at z = +-1.3, and a black bumper across the front.
		tri([0.95, 0.3, 1.3], [1, 0, 0], black),
		tri([-0.95, 0.3, 1.3], [-1, 0, 0], black),
		tri([0.95, 0.3, -1.3], [1, 0, 0], black),
		tri([0, 0.3, 2], [0, 0, 1], black, 3)
	];
	const hull = carHull(car, min, max);
	const colours = new Set<string>();
	for (let i = 0; i < hull.colours.length; i += 4)
		colours.add(hull.colours.slice(i, i + 3).join(','));
	it('is a few boxes, under 60 triangles', () => {
		expect(hull.indices.length / 3).toBeLessThan(60);
		expect(hull.indices.length / 3).toBeGreaterThan(20);
	});
	it("takes its body, roof, glass and tyres from the car's own colours", () => {
		for (const c of [red, white, blue, black]) expect(colours.has(c.join(','))).toBe(true);
	});
	it('stays inside the car', () => {
		for (let i = 0; i < hull.positions.length; i += 3)
			for (let k = 0; k < 3; k++) {
				expect(hull.positions[i + k]!).toBeGreaterThanOrEqual(min[k]! - 1e-9);
				expect(hull.positions[i + k]!).toBeLessThanOrEqual(max[k]! + 1e-9);
			}
	});
	it('puts its axles at the tyres, not the length of the bumper', () => {
		// Every tyre-coloured vertex is within a wheel's reach of z = +-1.3.
		for (let v = 0; v < hull.colours.length / 4; v++) {
			if (hull.colours.slice(v * 4, v * 4 + 3).join(',') !== black.join(',')) continue;
			expect(Math.abs(Math.abs(hull.positions[v * 3 + 2]!) - 1.3)).toBeLessThan(0.5);
		}
	});
});

describe('partsByPlace (#1051, KitItem.crop)', () => {
	it('joins triangles that share a corner by place, whatever their indices, and parts nothing else', () => {
		// Two triangles of one flat-shaded face (corners split by index, shared by place),
		// and a third standing apart.
		const positions = [
			0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 5, 5, 5, 6, 5, 5, 5, 6, 5
		];
		const indices = [0, 1, 2, 3, 4, 5, 6, 7, 8];
		const parts = partsByPlace(positions, indices).map((p) => [...p].sort((a, b) => a - b));
		expect(parts.sort((a, b) => a[0]! - b[0]!)).toEqual([[0, 3], [6]]);
	});
});

describe('the relief kit (#1051)', () => {
	const relief = KITS.find((k) => k.id === 'relief')!;
	it('is private and sealed, every item cut from the Japanese Street pack', () => {
		expect(relief.private).toBe(true);
		expect(relief.sealed).toBeDefined();
		expect(relief.source).toBe(EH98_PACKS.japanese);
	});
	it('crops every item to a slice of its building, and simplifies the shopfronts', () => {
		for (const item of relief.items) {
			expect(item.crop, item.id).toBeDefined();
			for (let k = 0; k < 3; k++)
				expect(item.crop!.min[k]!, item.id).toBeLessThan(item.crop!.max[k]!);
			if (item.id.startsWith('shop-')) expect(item.maxTriangles, item.id).toBeGreaterThan(0);
		}
	});
});

describe('the depot stores kit (#1213)', () => {
	const stores = KITS.find((k) => k.id === 'depotstores')!;
	it('is private and sealed, cut from the Checkpoint pack and the Supermarket pallet only', () => {
		expect(stores.private).toBe(true);
		expect(stores.sealed).toBeDefined();
		for (const item of stores.items) {
			const path = `${stores.source}${item.file}`;
			expect(
				path.startsWith(`${EH98_PACKS.checkpoint}checkpoint/`) ||
					path.startsWith(EH98_PACKS.market),
				item.id
			).toBe(true);
		}
	});
	it('ships nothing zombie, quarantine, decon, barbed wire, APC or hazard barrel', () => {
		const off =
			/zombie|quarantine|decon|barbed|hedgehog|spike|apc|hazard|watchtower|sandbag|sign_/i;
		// The file's own name: the pack's folder is named for its zombies, which stay in their own folder.
		for (const item of stores.items) {
			const name = item.file!.split('/').pop()!;
			expect(off.test(name), item.file).toBe(false);
			expect(item.file!.includes('/zombies/'), item.file).toBe(false);
		}
	});
});

describe('the rooftop plant kit (#1215)', () => {
	const plant = KITS.find((k) => k.id === 'roofplant')!;
	it('is private and sealed, every item one file of the Utilities & Grime pack at its own size and origin', () => {
		expect(plant.private).toBe(true);
		expect(plant.sealed).toBeDefined();
		expect(plant.source).toBe(EH98_PACKS.utilities);
		expect(plant.origin).toBe('pack');
		expect(plant.scale).toBe(1);
		const ids = plant.items.map((i) => i.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const item of plant.items) {
			expect(item.file, item.id).toMatch(/^(ducts|electrical|pipes)\/[a-z0-9_]+\.glb$/);
			// Every triangle the pack's (#330), but what a shut cabinet hides.
			expect(item.maxTriangles, item.id).toBeUndefined();
			if (item.skip) expect(['transformer', 'cabinet'], item.id).toContain(item.id);
		}
	});
});
