// What a search keeps (#3506): it goes on from its own whole checkpoint, and from no other.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resume, search, SMOKE, type Options } from './optimize';
import {
	codeNow,
	identityOf,
	load,
	outsideGit,
	save,
	type Identity,
	type State
} from './optimize.checkpoint';
import { main } from './optimize.cli';
import { TOY } from './optimize.toy';

const root = mkdtempSync(join(tmpdir(), 'swarm-checkpoint-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const made = { revision: 'a commit', code: 'its code' };
let dirs = 0;
let o: Options;
let state: State;
/** Stopped with three jobs done, and more to do. */
beforeEach(async () => {
	const cancel = new AbortController();
	let n = 0;
	const evaluator = {
		...TOY,
		play: (...[job, signal]: Parameters<typeof TOY.play>) => {
			if (++n === 3) cancel.abort();
			return TOY.play(job, signal);
		}
	};
	o = { dir: join(root, `${dirs++}`), evaluator: TOY, made };
	state = await search(SMOKE, { ...o, evaluator, cancel: cancel.signal });
});

describe('a checkpoint (#3506)', () => {
	it('has all there is to know, and is replaced whole', () => {
		expect(load(o.dir)).toEqual(state);
		expect(state).toMatchObject({
			...{ schema: 'invid-swarm-search', version: 1, revision: made.revision, config: SMOKE },
			...{ history: [], stop: { why: 'cancelled' } },
			spent: { encounters: 72, played: 72 }
		});
		expect(state.identity).toEqual(identityOf(SMOKE, TOY.id, made.code));
		expect(state.current!.done.map((d) => d.cases.length)).toEqual([24, 24, 24]);
		expect(readdirSync(o.dir).sort()).toEqual(['checkpoint.json', 'raw']);
	});

	it.each(Object.keys(identityOf(SMOKE, TOY.id, '')) as (keyof Identity)[])(
		'made with another %s is not gone on with',
		async (what) => {
			save(o.dir, { ...state, identity: { ...state.identity, [what]: 'another' } });
			await expect(resume(o)).rejects.toThrow(`made with another ${what}`);
		}
	);

	it('is refused by another build, and by another evaluator', async () => {
		await expect(resume({ ...o, made: { ...made, code: 'new' } })).rejects.toThrow('another code');
		const evaluator = { ...TOY, id: 'toy@2' };
		await expect(resume({ ...o, evaluator })).rejects.toThrow('another evaluator');
	});

	it('of another schema or version is not gone on with', async () => {
		save(o.dir, { ...state, version: 2 as 1 });
		await expect(resume(o)).rejects.toThrow('@2, not');
		save(o.dir, { ...state, schema: 'regult' as State['schema'] });
		await expect(resume(o)).rejects.toThrow('regult@1');
	});

	it('that was cut short or edited is refused', async () => {
		const file = join(o.dir, 'checkpoint.json');
		const text = readFileSync(file, 'utf8');
		writeFileSync(file, text.slice(0, -40));
		await expect(resume(o)).rejects.toThrow('cannot be read');
		writeFileSync(file, text.replace('"seed":3506', '"seed":3507'));
		await expect(resume(o)).rejects.toThrow('damaged');
	});

	it('with weights out of range, or not those they are named for, is refused', async () => {
		const [reference, second, ...rest] = state.current!.population;
		const swap = (vector: readonly number[]) =>
			save(o.dir, {
				...state,
				current: { ...state.current!, population: [reference!, { ...second!, vector }, ...rest] }
			});
		swap([9, 0, 0, 0, 0, 0]);
		await expect(resume(o)).rejects.toThrow('contact is not a number from 0 to 1');
		swap([0.5, 0, 0, 0, 0, 0]);
		await expect(resume(o)).rejects.toThrow('not the name of its weights');
	});

	it('is no use without the raw runs it speaks of', async () => {
		const file = join(o.dir, 'raw', 'g0', `${state.current!.done[0]!.job.replace('/', '-')}.json`);
		writeFileSync(file, readFileSync(file, 'utf8').replace('"horizon"', '"cleared"'));
		await expect(resume(o)).rejects.toThrow('is not what was played');
	});

	it('is never written over by a new search, nor kept where git would take it', async () => {
		await expect(search(SMOKE, o)).rejects.toThrow('There is a search in');
		expect(() => outsideGit('tools/invid/swarm/run')).toThrow('not git-ignored');
		expect(() => outsideGit('test-results/swarm/run')).not.toThrow();
		expect(() => outsideGit(o.dir)).not.toThrow();
	});

	it('names the build by what is on disk', () => {
		const now = codeNow();
		expect(now).toEqual(codeNow());
		expect(now.revision).toMatch(/^[0-9a-f]{40}$/);
	});
});

describe('the commands (#3506)', () => {
	it('run a smoke, then a search it speaks for, and go on with neither once it is over', async () => {
		const said: string[] = [];
		const say = (line: string) => void said.push(line);
		const [smoke, dir] = [join(root, 'smoke'), join(root, 'search')];
		await main(['smoke', '--dir', smoke], { say });
		expect(said.join('\n')).toContain('pay for 5 of 6 generations');
		const small = ['--generations', '1', '--vectors', '4'];
		const done = await main(['search', '--after', smoke, '--dir', dir, ...small], { say });
		expect(done.stop!.why).toBe('generations');
		expect(await main(['resume', '--dir', dir], { say })).toEqual(done);
	});

	it('refuse what they do not know, and a search nobody timed', async () => {
		await expect(main([])).rejects.toThrow('Say smoke');
		await expect(main(['smoke', '--towns', '9'])).rejects.toThrow('not --towns');
		await expect(main(['smoke', '--dir'])).rejects.toThrow('wants a value');
		await expect(main(['search', '--dir', join(root, 'x')])).rejects.toThrow('wants --after');
		save(o.dir, { ...state, identity: identityOf(SMOKE, TOY.id, codeNow().code) });
		const early = ['search', '--after', o.dir, '--dir', join(root, 'x')];
		await expect(main(early)).rejects.toThrow('did not finish');
	});
});
