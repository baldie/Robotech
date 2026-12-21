// `npm run shot` arguments (#1315), parsed apart from the browser so a test can
// read them.
import { SCENARIOS, type Scenario } from './scenarios.ts';

export interface ShotArgs {
	/** The scenario's name, or `custom` for a raw query. */
	name: string;
	scenario: Scenario;
	/** The query the page opens with, `shotcam=` included. */
	query: string;
	/** Frames in the strip, the shot's own last; 1 is a still. */
	frames: number;
	/** Frames between strip frames. */
	every: number;
	out: string;
	upload: boolean;
	hud: boolean;
	/** The page's data-* words to print at the shot (`--said a,b`, `all`); none by default. */
	said: string[];
	/** `--check`: a 5-frame shot that fails past `CHECK_BUDGET_MS`, the timing check. */
	check: boolean;
	/** `--locked`: a friend's device (#1597), no Restart pass or Experimental menu; unlocked by default. */
	locked: boolean;
	/** `--motion`: no reduced-motion preference, for effects it turns off (wingtip trails, #2277). */
	motion: boolean;
}

/** `--check`'s shot: the spawn scenario, this many frames. */
export const CHECK_FRAMES = 5;
/**
 * `--check`'s budget for its 5-frame shot, load to file: the visual check's
 * own deadline for a shot that long (tools/visual/capture shotDeadlineMs),
 * which already allows CI's slowest runner.
 */
export const CHECK_BUDGET_MS = 60_000 + CHECK_FRAMES * 14_000;

export const USAGE = `usage: npm run shot -- <scenario | "query"> [options]
  --camera <spec>   aim the eye: <target>[,dist[,yaw[,pitch[,lift]]]] (core/camera/shotCam)
                    target: craft | pilot | foe | foe:<n> | destroid | beacon |
                    building:<id> | building:near | x:y:z; yaw ~<deg> is from its heading;
                    "game" draws the game's own eye
  --frames <n>      a strip of n frames ending on the shot (default 1)
  --every <k>       frames between strip frames (default 3)
  --at <frame>      shoot on this frame instead of the scenario's
  --query <q>       more URL words (a&b=c), after the scenario's
  --hud / --no-hud  with or without the HUD over the scene
  --out <dir>       where the PNGs go (default test-results/shot)
  --upload          also put them on the decision-media branch and print the URLs
  --said <a,b|all>  print the page's data-* words for headless checks at the shot
                    (data-beacon: phase:marked:landed…, data-foot: the pilot x,y,z,yaw,building)
  --list            the scenarios
  --check           the timing check: a 5-frame shot, failing past its budget
  --locked          a friend's locked device (#1597); unlocked, as David's, by default
  --motion          no reduced-motion preference (default reduce): effects it turns off show`;

/** The URL words joined, later ones winning; `shotcam=` set, dropped (null) or left (undefined). */
export function shotQuery(base: string, extra: string, camera?: string | null): string {
	const params = new URLSearchParams(base);
	for (const [k, v] of new URLSearchParams(extra)) params.set(k, v);
	if (camera) params.set('shotcam', camera);
	else if (camera === null) params.delete('shotcam');
	// Commas, colons and tildes kept readable in the printed URL.
	return params.toString().replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%7E/g, '~');
}

/** The strip's frames before the shot's own, ascending: `frames - 1` of them, `every` apart, none before 1. */
export function stripFrames(shot: number, frames: number, every: number): number[] {
	const out: number[] = [];
	for (let k = frames - 1; k >= 1; k--) {
		const f = shot - k * every;
		if (f >= 1) out.push(f);
	}
	return out;
}

export function parseShotArgs(argv: readonly string[]): ShotArgs | 'list' | string {
	const rest = [...argv];
	let target: string | undefined;
	let camera: string | null | undefined;
	let frames = 1,
		every = 3,
		at: number | undefined,
		extra = '',
		out = 'test-results/shot',
		upload = false,
		hud: boolean | undefined,
		said: string[] = [],
		check = false,
		locked = false,
		motion = false;
	const num = (flag: string, v: string | undefined): number | string => {
		const n = Number(v);
		return Number.isInteger(n) && n > 0 ? n : `${flag} wants a whole number above 0`;
	};
	while (rest.length) {
		const a = rest.shift()!;
		switch (a) {
			case '--list':
				return 'list';
			case '--check':
				check = true;
				break;
			case '--locked':
				locked = true;
				break;
			case '--motion':
				motion = true;
				break;
			case '--camera':
				camera = rest.shift() ?? '';
				if (camera === 'game') camera = null;
				break;
			case '--frames': {
				const n = num(a, rest.shift());
				if (typeof n === 'string') return n;
				frames = n;
				break;
			}
			case '--every': {
				const n = num(a, rest.shift());
				if (typeof n === 'string') return n;
				every = n;
				break;
			}
			case '--at': {
				const n = num(a, rest.shift());
				if (typeof n === 'string') return n;
				at = n;
				break;
			}
			case '--query':
				extra = rest.shift() ?? '';
				break;
			case '--out':
				out = rest.shift() ?? out;
				break;
			case '--said':
				said = (rest.shift() ?? '').split(',').filter(Boolean);
				break;
			case '--upload':
				upload = true;
				break;
			case '--hud':
				hud = true;
				break;
			case '--no-hud':
				hud = false;
				break;
			default:
				if (a.startsWith('--')) return `unknown option ${a}`;
				if (target) return `one scenario at a time: ${target} and ${a}`;
				target = a;
		}
	}
	if (check) {
		target ??= 'spawn';
		at = CHECK_FRAMES;
	}
	if (!target) return 'name a scenario (--list) or a query';
	const known = SCENARIOS[target];
	const raw = target.replace(/^\?/, '');
	if (!known && !raw.includes('=')) return `no scenario ${target} (--list)`;
	const base: Scenario = known ?? { about: raw, query: raw, frame: 30 };
	const scenario: Scenario = at ? { ...base, frame: at } : base;
	return {
		name: known ? target : 'custom',
		scenario,
		query: shotQuery(scenario.query, extra, camera === undefined ? scenario.camera : camera),
		frames,
		every,
		out,
		upload,
		hud: hud ?? scenario.hud ?? false,
		said,
		check,
		locked,
		motion
	};
}
