import { readFileSync } from 'node:fs';
import { ScriptTarget, transpileModule } from 'typescript';
import { describe, expect, it } from 'vitest';
import { waveSoundEnded } from '../../core/audio/playerEngine';
import { modeShows, type PlayerMode } from '../../core/playerMode';
import { msSinceEnd, type Run, type RunRules } from '../../core/run';
import { WAVES } from '../../core/waves/waves';
import { runSoundEnded } from '../soundWire';
import mainSource from '../../main.ts?raw';

const styleSource = readFileSync(new URL('../../style.css', import.meta.url), 'utf8');
const htmlSource = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');

function cut(from: string, to: string): string {
	const start = mainSource.indexOf(from);
	const end = mainSource.indexOf(to, start);
	if (start < 0 || end < 0) throw new Error(`main.ts no longer holds "${from}" … "${to}"`);
	return mainSource.slice(start, end);
}

interface HarnessOptions {
	readonly waves: Run['waves'];
	readonly playerMode: PlayerMode;
	readonly device?: 'mouse' | 'touch';
	readonly chips?: boolean;
	readonly rider?: boolean;
	readonly earth?: boolean;
	readonly earthEndingOpen?: boolean;
	readonly paused?: boolean;
	readonly down?: number | null;
}

/**
 * Executes main.ts's real HUD, button, blaster sight, depotFrame, and shopMarks
 * gating slices for a given run state and player mode.
 */
function evalMainHudGates(opts: HarnessOptions) {
	const battloidFn = cut('function showBattloidButton() {', '// The arrival');
	const hudSlice = cut(
		'const disarmed = hallucinationDisarms(run.hallucination);',
		'const sight = armed ? sightNow() : null;'
	);
	const missileSlice = cut(
		'const missiles = run.missiles;',
		"if (rider) missileButton.name('Missiles');"
	);
	const blasterSlice = cut('blasterView?.frame(', 'intruderGunView.frame(');
	const depotLine = cut('depotFrame(seen?.eye ?? view.eye,', '// High in the sky (#3431)');
	const shopSlice = cut('const shopsShown = shopMarks(', 'shopMarker.update(shopsShown);');

	const code = `
		const results = {
			transformHidden: false,
			battloidHidden: false,
			gasShown: false,
			hopShown: false,
			crouchShown: false,
			fireShown: false,
			missileShown: false,
			exitShown: null,
			dropShown: false,
			driveShown: null,
			useOffer: null,
			useDrive: null,
			armedInput: false,
			changesInput: false,
			blasterInput: false,
			blasterSighted: false,
			depotLive: false,
			shopEnded: false
		};
		const transformButton = { hidden: false };
		const battloidButton = { hidden: false };
		const gasButton = { show: (on) => { results.gasShown = Boolean(on); } };
		const hopButton = { show: (on) => { results.hopShown = Boolean(on); } };
		const crouchButton = { show: (on) => { results.crouchShown = Boolean(on); } };
		const exitButton = { show: (v) => { results.exitShown = v; } };
		const dropButton = { show: (on) => { results.dropShown = Boolean(on); } };
		const driveButton = { show: (v) => { results.driveShown = v; } };
		const fire = { show: (on) => { results.fireShown = Boolean(on); } };
		const missileButton = { show: (on) => { results.missileShown = Boolean(on); }, name: () => {} };
		const useFrame = (centre, _f, driveArg) => {
			results.useOffer = centre;
			results.useDrive = driveArg;
		};
		const blasterView = {
			frame: (_r, _t, sighted) => {
				results.blasterSighted = Boolean(sighted);
			}
		};
		const depotFrame = (_eye, liveArg) => {
			results.depotLive = Boolean(liveArg);
		};
		const shopMarks = (_phase, opts) => {
			results.shopEnded = Boolean(opts.ended);
			return [];
		};
		const modeNow = playerMode;
		const alphaNow = false;
		${battloidFn}
		showBattloidButton();
		${hudSlice}
		${missileSlice}
		const shotLevel = 0;
		${blasterSlice}
		${depotLine}
		${shopSlice}
		results.transformHidden = transformButton.hidden;
		results.battloidHidden = battloidButton.hidden;
		return { live, touching, handArmed, launchable, results };
	`;

	const js = transpileModule(code, { compilerOptions: { target: ScriptTarget.ES2022 } }).outputText;
	const runSlice = new Function(
		'ended',
		'down',
		'paused',
		'audioEnded',
		'waveEnded',
		'inCity',
		'inAlphaNow',
		'rules',
		'run',
		'hallucinationDisarms',
		'gunPodArmed',
		'ridesArmour',
		'modeShows',
		'playerMode',
		'isPhone',
		'input',
		'caps',
		'guardianOffered',
		'exitOffer',
		'driveOffer',
		'useScheme',
		'pickUse',
		'heldBy',
		'mineRideNow',
		'chips',
		'offersBike',
		'blasterAsked',
		'contact',
		'contactMade',
		'missileReady',
		'canShootNow',
		'saddleHot',
		'reticleVisible',
		'frozen',
		'fxDt',
		'eyeNow',
		'pixelAngle',
		'cityHere',
		'footStage',
		'seen',
		'view',
		'shopKit',
		'shopSites',
		'beaconPoint',
		'shopPoint',
		'pose',
		'game',
		'document',
		js
	);

	const isFoot = opts.playerMode === 'foot';
	const isRider = Boolean(opts.rider);
	const device = opts.device ?? 'mouse';
	const run = {
		mission: { phase: 'flight' },
		waves: opts.waves,
		death: { mia: null },
		drive: isRider
			? {
					cls: 'cyclone',
					armour: { gun: { gun: { level: 1, max: 6 } } },
					saddle: { gun: { level: 1, max: 6 } }
				}
			: null,
		opening: null,
		tramRide: null,
		lift: null,
		mode: isFoot ? null : { form: opts.playerMode, stand: opts.playerMode === 'battloid' ? 1 : 0 },
		hallucination: null,
		missiles: { lock: { locked: false, progress: 0 }, salvos: 0, launched: 0, hits: 0 },
		places: {},
		autopilot: false,
		cassette: { phase: 'shelf' },
		beacon: { phase: 'shelf' },
		alphaHangar: null
	} as unknown as Run;

	const rules = {
		waves: WAVES,
		guardian: { tuning: { hop: true, cover: true }, space: false },
		drive: {
			code: {
				offersGas: () => isRider,
				saddled: () => isRider,
				standsArmoured: () => isRider
			},
			tuning: {}
		},
		blaster: opts.earth ? { max: 6 } : null,
		beacon: {},
		alphaHangar: null
	} as unknown as RunRules;

	const ended = msSinceEnd(run);
	const waveEnded = waveSoundEnded(run, rules);
	const audioEnded = ended !== null || runSoundEnded(run, rules) || Boolean(opts.earthEndingOpen);

	const inputMock = {
		device,
		setArmed: (on: boolean) => {
			inputState.armed = on;
		},
		setChanges: (on: boolean) => {
			inputState.changes = on;
		},
		setLeftFires: () => {},
		setBlaster: (on: boolean) => {
			inputState.blaster = on;
		}
	};
	const inputState = { armed: false, changes: false, blaster: false };

	const out = runSlice(
		ended,
		opts.down ?? null,
		opts.paused ?? false,
		audioEnded,
		waveEnded,
		true,
		() => false,
		rules,
		run,
		() => false,
		(_r: unknown, _rules: unknown, l: boolean) => l && !isFoot,
		() => (isRider ? { drive: run.drive } : null),
		modeShows,
		opts.playerMode,
		() => device === 'touch',
		inputMock,
		{
			body: isFoot ? 'pilot' : 'machine',
			side: isFoot ? [] : ['out'],
			input: {
				map: opts.playerMode === 'fighter' ? 'flight' : isFoot ? 'foot' : 'walker',
				touchJump: opts.playerMode === 'battloid' || isFoot,
				touchCrouch: opts.playerMode === 'battloid' || isFoot
			}
		},
		true,
		() => (isFoot ? 'inRepair' : 'out'),
		() => (isFoot ? 'in' : null),
		'new',
		(offer: unknown, side: readonly unknown[]) => ({
			side: side.includes(offer) ? offer : null,
			centre: side.includes(offer) ? null : offer
		}),
		() => (isFoot ? { kind: 'kit' } : null),
		() => false,
		opts.chips ?? true,
		() => Boolean(opts.earth),
		true,
		true,
		() => true,
		() => true,
		() => true,
		() => true,
		() => true,
		false,
		16,
		{ x: 0, y: 0, z: 0 },
		() => 0.001,
		() => ({ drive: { muzzle: () => null } }),
		{ muzzle: null },
		{ eye: { x: 0, y: 0, z: 0 } },
		{ eye: { x: 0, y: 0, z: 0 } },
		{ boards: () => [] },
		{ stores: [], stereos: [] },
		() => null,
		() => null,
		{ position: { x: 0, y: 0, z: 0 } },
		{ project: () => ({ x: 0, y: 0, behind: false }) },
		{ body: { dataset: {} } }
	) as {
		live: boolean;
		touching: boolean;
		handArmed: boolean;
		launchable: boolean;
		results: {
			transformHidden: boolean;
			battloidHidden: boolean;
			gasShown: boolean;
			hopShown: boolean;
			crouchShown: boolean;
			fireShown: boolean;
			missileShown: boolean;
			exitShown: unknown;
			dropShown: boolean;
			driveShown: unknown;
			useOffer: unknown;
			useDrive: unknown;
			blasterSighted: boolean;
			depotLive: boolean;
			shopEnded: boolean;
		};
	};

	return { ...out, ended, waveEnded, audioEnded, inputState };
}

describe('Victory and Run over screens disable gameplay HUD controls, Use prompt, blaster sight, and repair audio (#4562)', () => {
	const endedCases = [
		[
			'Macross City / Earth Victory stamp down',
			{ index: 2, phase: 'won' as const, phaseMs: WAVES.victoryMs + 500, escorts: [] },
			false
		],
		[
			'Pause → End run (over: quit)',
			{ index: 4, phase: 'fighting' as const, phaseMs: 1000, escorts: [], over: 'quit' as const },
			false
		],
		[
			'Pause → End run (quit pending step)',
			{ index: 4, phase: 'fighting' as const, phaseMs: 1000, escorts: [], quit: true as const },
			false
		],
		[
			'Earth ending screens open (credits / scores)',
			{ index: 7, phase: 'won' as const, phaseMs: WAVES.victoryMs + 500, escorts: [] },
			true
		]
	] as const;

	for (const [label, waves, earthEndingOpen] of endedCases) {
		it.each([
			[
				'fighter (desktop)',
				{ playerMode: 'fighter' as const, device: 'mouse' as const, chips: true }
			],
			[
				'guardian (touch, old prompts)',
				{ playerMode: 'guardian' as const, device: 'touch' as const, chips: false }
			],
			[
				'battloid (touch)',
				{ playerMode: 'battloid' as const, device: 'touch' as const, chips: true }
			],
			[
				'on foot on Earth (touch, blaster + repair)',
				{ playerMode: 'foot' as const, device: 'touch' as const, earth: true, chips: true }
			],
			[
				'riding Cyclone armour on Earth (touch)',
				{
					playerMode: 'foot' as const,
					device: 'touch' as const,
					earth: true,
					rider: true,
					chips: true
				}
			]
		])(
			`${label} hides buttons, Use prompt, sight, marks, and repair in %s`,
			(_modeLabel, modeOpts) => {
				const out = evalMainHudGates({ waves, earthEndingOpen, ...modeOpts });
				expect(out.ended).toBeNull();
				expect(out.audioEnded).toBe(true);
				expect(out.live).toBe(false);
				expect(out.touching).toBe(false);
				expect(out.handArmed).toBe(false);
				expect(out.launchable).toBe(false);
				expect(out.results.transformHidden).toBe(true);
				expect(out.results.battloidHidden).toBe(true);
				expect(out.results.gasShown).toBe(false);
				expect(out.results.hopShown).toBe(false);
				expect(out.results.crouchShown).toBe(false);
				expect(out.results.fireShown).toBe(false);
				expect(out.results.missileShown).toBe(false);
				expect(out.results.exitShown).toBeNull();
				expect(out.results.dropShown).toBe(false);
				expect(out.results.driveShown).toBeNull();
				expect(out.results.useOffer).toBeNull();
				expect(out.results.useDrive).toBeNull();
				expect(out.results.blasterSighted).toBe(false);
				expect(out.results.depotLive).toBe(false);
				expect(out.results.shopEnded).toBe(true);
				expect(out.inputState).toEqual({ armed: false, changes: false, blaster: false });
			}
		);
	}

	it('keeps controls active during normal waves, pre-stamp victory beat, and endless play after Victory', () => {
		const activeWaves = [
			{ index: 1, phase: 'fighting' as const, phaseMs: 5000, escorts: [] },
			{ index: 2, phase: 'won' as const, phaseMs: WAVES.victoryMs - 200, escorts: [] },
			{ index: 3, phase: 'quiet' as const, phaseMs: 0, escorts: [], endless: { seed: 7 } }
		];
		for (const waves of activeWaves) {
			const battloid = evalMainHudGates({
				waves,
				playerMode: 'battloid',
				device: 'touch',
				chips: true
			});
			expect(battloid.live).toBe(true);
			expect(battloid.results.transformHidden).toBe(false);
			expect(battloid.results.battloidHidden).toBe(false);
			expect(battloid.results.fireShown).toBe(true);
			expect(battloid.results.depotLive).toBe(true);
			expect(battloid.results.shopEnded).toBe(false);

			const earthFoot = evalMainHudGates({
				waves,
				playerMode: 'foot',
				device: 'touch',
				earth: true,
				chips: true
			});
			expect(earthFoot.live).toBe(true);
			expect(earthFoot.results.blasterSighted).toBe(true);
			expect(earthFoot.results.useOffer).toBe('inRepair');
			expect(earthFoot.results.depotLive).toBe(true);
		}
	});

	it('keeps Transform and Battloid drawn behind the Pause menu while the run goes on', () => {
		const paused = evalMainHudGates({
			waves: { index: 1, phase: 'fighting', phaseMs: 5000, escorts: [] },
			playerMode: 'fighter',
			paused: true
		});
		expect(paused.live).toBe(false);
		expect(paused.results.transformHidden).toBe(false);
		expect(paused.results.battloidHidden).toBe(false);
	});

	it('hides every gameplay button, prompt, sight, and instrument under body.victory in style.css while keeping Menu and Restart pass', () => {
		const rule = styleSource.match(
			/((?:body\.victory[^,{]*,\s*)*body\.victory[^,{]*)\{\s*visibility: hidden;/
		);
		expect(rule).not.toBeNull();
		const hidden = rule![1]!;

		const menuOrTitleButtons = new Set([
			'menu',
			'reset',
			'music',
			'own-music-pick',
			'own-music-folder',
			'own-music-allow',
			'own-music-reset',
			'sound',
			'experiments-reload',
			'graphics-reload',
			'experiments-lock',
			'start-biome',
			'start-alpha',
			'title-scores-btn',
			'perf-capture',
			'dev-reload',
			'build',
			'resume',
			'crash-clear',
			'end-run',
			'skip-opening',
			'leave-world',
			'campaign',
			'mp-new',
			'hiscores-show',
			'invert-pitch',
			'invert-wheel',
			'tilt-steer',
			'send-timings',
			'full-tank'
		]);
		const gameplayButtons = [...htmlSource.matchAll(/<button id="([a-z-]+)"/g)]
			.map((m) => m[1]!)
			.filter((id) => !menuOrTitleButtons.has(id));
		expect(gameplayButtons.length).toBeGreaterThan(0);
		for (const id of gameplayButtons) expect(hidden).toContain(`#${id}`);

		for (const selector of [
			'#instruments',
			'#sight',
			'#blaster-sight',
			'#reticle',
			'#radar',
			'#target',
			'#lock',
			'#machine-mark',
			'.shop-mark',
			'.alert-mark',
			'.song-mark',
			'#carried',
			'#waves',
			'#barrage-alert',
			'#hangar-raid-alert',
			'#mission-line',
			'#tank-words',
			'#look-prompt',
			'#pickup-word',
			'#repair-ring',
			'#repair-radial',
			'#use-hold',
			'#speed-lines'
		]) {
			expect(hidden).toContain(selector);
		}
		// Menu and Restart pass stay reachable over Victory / Run over.
		expect(hidden).not.toContain('#menu');
		expect(hidden).not.toContain('#reset');
	});
});
