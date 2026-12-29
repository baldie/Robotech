/**
 * What the final evaluation plays (#3512, ./first.md): one table of weights, settled
 * before any final town was opened, with where it came from. It needs nothing of the
 * search's own files. Never edit a version: another table is another version.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readInstincts, type InstinctTable } from '../../../src/core/earth/instincts';
import type { Asked } from '../../../src/core/earth/swarm';

export interface Frozen {
	readonly version: string;
	readonly table: InstinctTable;
	/** SHA-256 of the table's file: the `artifact` that ./protocol `seedsOf` wants. */
	readonly artifact: string;
	/** False: a hand made it, and no result may call it learned. */
	readonly learned: boolean;
}
export interface Manifest {
	readonly version: string;
	readonly learned: boolean;
	/** SHA-256 of each file, by its name. */
	readonly files: Readonly<Record<string, string>>;
	readonly table: string;
	readonly choices: string;
}

const read = (file: string) =>
	readFileSync(fileURLToPath(new URL(`./frozen/${file}`, import.meta.url)), 'utf8');
/** By its text, however the checkout ends its lines. */
export const shaOf = (text: string) =>
	createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex');

/** Throws unless every file is what was frozen. */
export function frozen(version = 'first', from: (file: string) => string = read): Frozen {
	const m = JSON.parse(from(`${version}.manifest.json`)) as Manifest;
	if (m.version !== version) throw new Error(`${version} says it is ${m.version}`);
	for (const [file, sha] of Object.entries(m.files))
		if (shaOf(from(file)) !== sha) throw new Error(`${file} is not what was frozen`);
	const artifact = m.files[m.table];
	if (!artifact || !m.files[m.choices]) throw new Error(`${version} does not vouch for its files`);
	const got = readInstincts(JSON.parse(from(m.table)));
	if (!got.ok) throw new Error(`${m.table}: ${got.why}`);
	return { version, table: got.table, artifact, learned: m.learned };
}

/** Choices it was put to in validation, and how it settled each. */
export function choicesOf(version = 'first'): readonly (Asked & { readonly case: string })[] {
	frozen(version);
	const m = JSON.parse(read(`${version}.manifest.json`)) as Manifest;
	return (JSON.parse(read(m.choices)) as { choices: (Asked & { case: string })[] }).choices;
}
