import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { MODELS } from './config';
import { hashFile } from './manifest';
import { runPipeline } from './run';

async function listFiles(dir: string, prefix = ''): Promise<string[]> {
	const out: string[] = [];
	for (const e of await readdir(join(dir, prefix), { withFileTypes: true })) {
		const rel = prefix ? `${prefix}/${e.name}` : e.name;
		if (e.isDirectory()) out.push(...(await listFiles(dir, rel)));
		else out.push(rel);
	}
	return out.sort();
}

async function hashTree(dir: string): Promise<Record<string, string>> {
	const result: Record<string, string> = {};
	for (const f of await listFiles(dir)) result[f] = await hashFile(join(dir, f));
	return result;
}

const made: string[] = [];
const scratch = async () => {
	const dir = await mkdtemp(join(tmpdir(), 'assets-'));
	made.push(dir);
	return dir;
};
afterAll(async () => {
	await Promise.all(made.map((d) => rm(d, { recursive: true, force: true })));
});

describe('runPipeline', () => {
	it('produces byte-identical output across two consecutive runs', async () => {
		const a = await scratch();
		const b = await scratch();
		await runPipeline({ models: ['veritech'], outDir: a });
		await runPipeline({ models: ['veritech'], outDir: b });
		const first = await hashTree(a);
		expect(Object.keys(first).length).toBeGreaterThan(0);
		expect(await hashTree(b)).toEqual(first);
	});

	it('emits one manifest entry per configured variant', async () => {
		const out = await scratch();
		const entries = await runPipeline({ models: ['veritech', 'sdf1'], outDir: out });
		const expected = MODELS.filter((m) => m.id === 'veritech' || m.id === 'sdf1').flatMap((m) =>
			Object.keys(m.variants).map((v) => `${m.id}/${v}`)
		);
		expect(entries.map((e) => `${e.id}/${e.variant}`).sort()).toEqual(expected.sort());
		const onDisk = JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8')) as unknown[];
		expect(onDisk).toHaveLength(expected.length);
	});

	it('restricts work to the ids given in opts.models', async () => {
		const out = await scratch();
		const entries = await runPipeline({ models: ['sdf1'], outDir: out });
		expect(new Set(entries.map((e) => e.id))).toEqual(new Set(['sdf1']));
		expect(await readdir(out)).toEqual(['manifest.json', 'sdf1']);
	});

	it('records facts about the veritech source', async () => {
		const out = await scratch();
		const [entry] = await runPipeline({ models: ['veritech'], outDir: out });
		expect(entry?.triangles).toBe(19669);
		expect(entry?.images).toBe(0);
	});

	it('refuses an outDir inside assets/source', async () => {
		await expect(runPipeline({ models: ['veritech'], outDir: 'assets/source/x' })).rejects.toThrow(
			/read-only/
		);
	});

	it('throws on an unknown model id', async () => {
		const out = await scratch();
		await expect(runPipeline({ models: ['nope'], outDir: out })).rejects.toThrow(/unknown model/);
	});
});
