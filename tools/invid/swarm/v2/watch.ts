/**
 * A look at the colony on the game's own page, through the shot camera it already has
 * (`?shotcam=`, tools/shot), with nobody in the picture (#4053).
 *
 *   npx tsx tools/invid/swarm/v2/watch.ts --case development-01/flower/n5 --at 100 --on 1
 *   npx tsx tools/invid/swarm/v2/watch.ts --case development-01/quiet/n5 --at 60 --camera "0:2:0,60,0,-40"
 *
 * The page is built here into test-results/colony-page with one change: its local server
 * starts and steps ./watch.page's colony. The game's own build never has it. The pictures
 * are for whoever runs this: they have Invid in them, so they are never posted anywhere.
 *
 * It fails if the page's Scouts are not where those of the same case are on the same tick without
 * a screen, or have something else on their minds. To a centimetre: a browser's sines and Node's
 * are not the same in the last digit.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import type { Spot } from '../../../../src/core/earth/openGround';
import { STEP_MS } from '../../../../src/core/loop';
import type { Run } from '../../../../src/core/run';
import { caseNamed, townOf } from './colony';
import { begin, stepColony, TICKS, type ColonyCase } from './colony.scene';
import { offBy, shownOf, type Shown } from './watch.page';

const ROOT = resolve(import.meta.dirname, '../../../..');
const BUILT = join(ROOT, 'test-results/colony-page');
const SERVER = 'src/core/net/server.ts';
/** The page and a run without a screen are the same colony if nobody is further out than this (m). */
const NEAR = 0.01;
const PAGE = resolve(import.meta.dirname, 'watch.page.ts');

/** What the page's local server steps, swapped for the colony. */
export function colonyPage(): Plugin {
	let swapped = 0;
	return {
		name: 'colony-page',
		enforce: 'pre',
		resolveId(source, importer) {
			if (!importer?.replaceAll('\\', '/').endsWith(SERVER)) return null;
			if (source !== './start' && source !== '../players/world') return null;
			swapped++;
			return PAGE;
		},
		buildEnd(error) {
			if (!error && swapped !== 2)
				throw new Error(`${SERVER} no longer starts and steps the run by the two modules it did`);
		}
	};
}

export interface Look {
	readonly c: ColonyCase;
	/** Seconds in. */
	readonly at: number;
	readonly camera: string | null;
	/** The Scout to look at, where no camera is given. */
	readonly on: number;
	readonly frames: number;
	readonly every: number;
	readonly built: boolean;
	readonly out: string;
}

const VALUES = ['--case', '--at', '--camera', '--on', '--frames', '--every', '--out'];
export function lookOf(args: readonly string[]): Look {
	const said = new Map<string, string>();
	let built = false;
	for (let k = 0; k < args.length; k++) {
		const name = args[k]!;
		if (name === '--built') built = true;
		else if (!VALUES.includes(name)) throw new Error(`What is ${name}?`);
		else if (args[k + 1] === undefined) throw new Error(`${name} wants a value`);
		else said.set(name, args[++k]!);
	}
	const c = caseNamed(said.get('--case') ?? 'development-01/quiet/n5');
	const whole = (name: string, or: number, least: number, most: number) => {
		const n = Number(said.get(name) ?? or);
		if (!Number.isInteger(n) || n < least || n > most)
			throw new Error(`${name} wants ${least} to ${most}`);
		return n;
	};
	return {
		...{ c, built, camera: said.get('--camera') ?? null },
		at: whole('--at', 60, 0, (TICKS * STEP_MS) / 1000 - 10),
		on: whole('--on', 1, 1, c.scouts),
		frames: whole('--frames', 4, 1, 12),
		every: whole('--every', 30, 1, 60),
		out: said.get('--out') ?? join(ROOT, 'test-results/colony')
	};
}

/** An eye 16 m off that point, high enough to look over a fence. */
export const eyeOn = ({ x, z }: Spot): string => `${x.toFixed(1)}:1.2:${z.toFixed(1)},16,35,-28`;

async function main(args: readonly string[]) {
	const look = lookOf(args);
	const { c, at, frames, every, out } = look;
	const from = Math.round((at * 1000) / STEP_MS);

	// The same case without a screen, and where the camera should be.
	const { alone, run: first } = begin(c, townOf(c));
	let run: Run = first;
	let tick = 0;
	const to = (t: number) => {
		for (; tick < t; tick++) run = stepColony(c, run, alone, tick).step.run;
		return run;
	};
	const camera = look.camera ?? eyeOn(to(from).scouts!.find((s) => s.id === look.on)!.position);

	const { build } = await import('vite');
	if (!look.built || !existsSync(join(BUILT, 'index.html'))) {
		const [{ credits }, { buildInfoPlugin }] = await Promise.all([
			import('../../../credits-plugin'),
			import('../../../build-info-plugin')
		]);
		await build({
			...{ root: ROOT, configFile: false, logLevel: 'warn' },
			plugins: [colonyPage(), credits(), buildInfoPlugin()],
			define: { 'import.meta.env.VITE_FLIGHT_REVIEW': '"0"' },
			build: { target: 'es2022', outDir: BUILT, assetsDir: 'bundle', emptyOutDir: true }
		});
	}
	const [{ launchChromium }, { capture }, { serveDir }] = await Promise.all([
		import('../../../release/chromium'),
		import('../../../visual/capture'),
		import('../../../visual/serve')
	]);
	const query = new URLSearchParams({
		...{ biome: 'earth', cityseed: String(c.town), intro: '0', death: 'off' },
		...{ shotcam: camera, colony: JSON.stringify(c), colonyfrom: String(from) }
	});
	const last = 10 + frames * every;
	const served = await serveDir(BUILT);
	const browser = await launchChromium();
	try {
		const shot = { name: 'colony', about: c.id, query: String(query), frame: last };
		const strip = Array.from({ length: frames - 1 }, (_, k) => 10 + (k + 1) * every);
		const got = await capture(browser, served.url, shot, 600_000, { strip, hud: false });
		for (const e of got.errors) console.error(`page: ${e}`);
		mkdirSync(out, { recursive: true });
		[...got.strip, got.png].forEach((png, k) => {
			const file = join(out, `${c.id.replaceAll('/', '_')}-${at}s-${k + 1}.png`);
			writeFileSync(file, png);
			console.log(`wrote ${file}`);
		});
		const shown = JSON.parse(got.said['colony'] ?? '{"tick":0,"scouts":[]}') as Shown;
		const off = shown.tick > from ? offBy(shown, shownOf(to(shown.tick), shown.tick)) : Infinity;
		const same = off < NEAR;
		console.log(`${c.id}, --camera "${camera}"`);
		console.log(
			`tick ${shown.tick}: the page ${same ? 'is' : 'IS NOT'} as it is without a screen (${off} m off)`
		);
		if (!same) process.exitCode = 1;
	} finally {
		await browser.close();
		await served.close();
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
