// The boot-chunk guard in the build (#1559): fails `vite build` when a
// multiplayer module lands in the boot chunk, or the boot chunks' bytes pass
// `tools/budget/boot-chunk.json`. `BOOT_CHUNK_UPDATE=1 npm run build` writes
// today's bytes plus the margin there instead (say why in the PR). The rules
// are tools/budget/bootChunk.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import {
	judgeBoot,
	makeBootBudget,
	measureBoot,
	type BootBudget,
	type BuiltChunk
} from './bootChunk.ts';

export const BOOT_BUDGET_FILE = fileURLToPath(new URL('./boot-chunk.json', import.meta.url));

export interface BootGuardOptions {
	/** The budget; read from `boot-chunk.json` when absent. */
	readonly budget?: BootBudget;
	/** Write today's bytes plus the margin to the budget file instead of judging the size. */
	readonly update?: boolean;
	/** Where the update goes; `boot-chunk.json` by default. */
	readonly file?: string;
}

export function bootChunkGuard(options: BootGuardOptions = {}): Plugin {
	const file = options.file ?? BOOT_BUDGET_FILE;
	const update = options.update ?? process.env['BOOT_CHUNK_UPDATE'] === '1';
	return {
		name: 'robotech-boot-chunk-guard',
		apply: 'build',
		generateBundle(_, bundle) {
			const chunks = Object.values(bundle).filter(
				(o) => o.type === 'chunk'
			) as unknown as BuiltChunk[];
			const m = measureBoot(chunks);
			const budget: BootBudget = update
				? makeBootBudget(m)
				: (options.budget ?? (JSON.parse(readFileSync(file, 'utf8')) as BootBudget));
			const verdict = judgeBoot(m, budget);
			// Judged first: a boot with multiplayer code in it never sets the budget (#1652 review).
			if (!verdict.ok) this.error(verdict.lines.join('\n'));
			if (update) {
				writeFileSync(file, `${JSON.stringify(budget, null, '\t')}\n`);
				this.info(`boot chunk: ${m.bytes} bytes; budget set to ${budget.bytes} in ${file}`);
			}
		}
	};
}
