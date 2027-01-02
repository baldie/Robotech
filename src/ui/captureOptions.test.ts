import { describe, expect, it } from 'vitest';
import { DEV_FINGERPRINT, DEV_PARAM, sha256Hex } from '../core/devDevice';
import { choice, experimentSearch, EXPERIMENTS, toggle } from '../core/experiments';
import { MP_RELAY_URL } from '../core/net/host';
import { START_BIOMES } from '../core/startBiome';
import { GRAPHICS } from '../render/graphics';
import {
	ALL_DEFAULT,
	captureOptions,
	LINK_SWITCHES,
	LINK_WORDS,
	type BootedOptions
} from './captureOptions';

const entry = { about: '', issue: 1, tag: 'sim' as const };
const registry = [
	toggle({ ...entry, param: 'hotwire', label: 'Hot-wire cars', on: 'on' }),
	choice({
		...entry,
		param: 'regultlab',
		label: 'Regult AI',
		options: [
			{ value: 'rules', label: 'Rules' },
			{ value: 'gen2', label: 'Gen 2' }
		]
	})
];

interface Setup extends Partial<Omit<BootedOptions, 'graphics'>> {
	off?: readonly string[];
	lowPower?: boolean;
}

function line({ off = [], lowPower = false, ...rest }: Setup = {}): string {
	const booted = { link: '', registry, experiments: {}, startBiome: 'space' as const, ...rest };
	const search = experimentSearch(booted.link, booted.experiments, booted.registry);
	return captureOptions({ ...booted, graphics: { search, lowPower, off } });
}

describe('the options a capture ran with (#2817)', () => {
	it('says so when everything is at its default, Frame capture itself aside', () => {
		expect(line()).toBe(ALL_DEFAULT);
		expect(line({ link: '?perf=on' })).toBe(ALL_DEFAULT);
		expect(line({ lowPower: true })).toBe(ALL_DEFAULT);
		expect(line({ registry: EXPERIMENTS })).toBe(ALL_DEFAULT);
	});

	it('names each experiment as the menu does, its link word beside it', () => {
		expect(line({ experiments: { hotwire: 'on', regultlab: 'gen2' } })).toBe(
			'Hot-wire cars: On (?hotwire=on); Regult AI: Gen 2 (?regultlab=gen2)'
		);
		for (const e of EXPERIMENTS) {
			const { value } = e.options.at(-1)!;
			const said = line({ registry: EXPERIMENTS, experiments: { [e.param]: value! } });
			expect(said).toContain(`${e.label}: `);
			expect(said).toContain(`(?${e.param}=${value})`);
		}
	});

	it('lets a word in the link override a stored pick, both ways', () => {
		expect(line({ link: '?hotwire=on' })).toBe('Hot-wire cars: On (?hotwire=on)');
		expect(line({ link: '?hotwire=off', experiments: { hotwire: 'on' } })).toBe(
			'in the link: hotwire=off'
		);
	});

	it('names the effects turned off, by the menu or the link, that this device would draw', () => {
		const shafts = GRAPHICS.find(({ id }) => id === 'shafts')!;
		const city = '?biome=city';
		expect(line({ link: city, off: ['shafts'] })).toContain(`${shafts.label}: Off (?shafts=off)`);
		expect(line({ link: `${city}&shafts=off` })).toBe(
			`${shafts.label}: Off (?shafts=off); in the link: biome=city`
		);
		// A phone draws no bloom, so turning it off changes nothing there.
		expect(line({ off: ['bloom'] })).toContain('Bloom: Off');
		expect(line({ off: ['bloom'], lowPower: true })).toBe(ALL_DEFAULT);
	});

	it('names the biome picked in Start in, unless the link says where to start', () => {
		const city = START_BIOMES.find(({ id }) => id === 'city')!;
		expect(line({ startBiome: 'city' })).toBe(`Start in: ${city.label} (?biome=city&at=chase)`);
		expect(line({ startBiome: 'city', link: '?biome=space' })).toBe('in the link: biome=space');
	});

	it('names the wave picked in Start on Wave #, only where a run opens on it (#4045)', () => {
		expect(line({ startBiome: 'earth', startWave: 6 })).toContain('Start on Wave #: 6 (?wave=6)');
		expect(line({ startBiome: 'earth', startWave: 1 })).not.toContain('Wave #');
		expect(line({ startWave: 6 })).toBe(ALL_DEFAULT);
		const link = '?biome=earth&at=chase&wave=4';
		expect(line({ startWave: 6, link })).toContain('wave=4');
		expect(line({ startWave: 6, link })).not.toContain('Wave #');
	});

	it('names Start with Alpha Fighter, only where a run starts in it (#4509)', () => {
		const said = 'Start with Alpha Fighter: On (?startalpha=on)';
		expect(line({ startBiome: 'earth', startAlpha: true })).toContain(said);
		expect(line({ startBiome: 'earth' })).not.toContain('Alpha');
		expect(line({ startAlpha: true })).toBe(ALL_DEFAULT);
		const link = '?biome=earth&at=chase&startalpha=on';
		expect(line({ startAlpha: true, link })).toContain('startalpha=on');
	});

	it('lists the other switches in the link, and a run held still', () => {
		expect(line({ link: '?supplyseed=4294967295&supplydraw=2' })).toBe(
			'in the link: supplyseed=4294967295, supplydraw=2'
		);
		expect(line({ link: '?cityseed=5&strafe=off&gravity=0.5&perf=hold' })).toBe(
			'in the link: cityseed=5, strafe=off, gravity=0.5, perf=hold'
		);
	});
});

describe('the switches of decided toggles (#3020, #3021, #3598, #3734, #3745)', () => {
	it('still names each kill switch in the link, off the Experimental list', () => {
		// With `?bootdrop=off`..`?wheelie=off` (#3731) and `?bigger=off|soldier|...` (#3745) too.
		const link =
			'?mpchat=off&crouch=off&feetsteer=off&meterbg=black&wingsweep=off&birds=off&invidbleed=off&bootdrop=off&brakeslide=off&skid=off&wheelie=off&bigger=off&swarm=current';
		expect(line({ link, registry: EXPERIMENTS })).toBe(
			'in the link: mpchat=off, crouch=off, feetsteer=off, meterbg=black, wingsweep=off, birds=off, invidbleed=off, bootdrop=off, brakeslide=off, skid=off, wheelie=off, bigger=off, swarm=current'
		);
		for (const word of ['waves', 'soldier', 'trooper', 'enforcer', 'pink', 'green', 'black'])
			expect(line({ link: `?bigger=${word}`, registry: EXPERIMENTS })).toBe(
				`in the link: bigger=${word}`
			);
		expect(line({ link: '?swarm=a', registry: EXPERIMENTS })).toBe('in the link: swarm=a');
		expect(line({ link: '?swarm=b', registry: EXPERIMENTS })).toBe('in the link: swarm=b');
	});
});

describe('what must never reach a public paste (#2817)', () => {
	const PHRASE = 'open-sesame';
	const SERVERS = [
		'ws://10.0.0.2:4188',
		'wss://relay.example.run.app',
		'192.168.1.20',
		'10.0:4188',
		MP_RELAY_URL
	];

	it('leaves out the word that unlocks David’s devices, wherever the link holds it', () => {
		const names = [DEV_PARAM, 'DEV', 'Dev', 'unknown', 'biome', 'hotwire', 'shafts', 'perf'];
		for (const name of names) {
			const said = line({ link: `?${name}=${PHRASE}&cityseed=5` });
			expect(said, name).not.toContain(PHRASE);
			expect(said, name).toContain('cityseed=5');
		}
		expect(line({ link: `?${PHRASE}` })).toBe('in the link: 1 not shown');
		expect(line({ link: `?${DEV_PARAM}=${PHRASE}` })).toBe('in the link: 1 not shown');
		// Even a value the lists would allow elsewhere.
		expect(line({ link: `?${DEV_PARAM}=1234` })).not.toContain('1234');
	});

	it('leaves out any multiplayer server address', () => {
		for (const server of SERVERS) {
			const value = encodeURIComponent(server);
			for (const name of ['mpserver', 'mphost', 'scores', 'biome', 'hotwire', 'unknown']) {
				const said = line({ link: `?${name}=${value}` });
				expect(said, `${name} ${server}`).not.toContain(server);
				expect(said, `${name} ${server}`).toContain('not shown');
			}
			expect(line({ link: `?${value}` })).toBe('in the link: 1 not shown');
		}
		expect(line({ link: '?mphost=on&mpserver=ws://10.0.0.2:4188' })).toBe(
			'in the link: mphost=on, 1 not shown'
		);
	});

	it('keeps both off the lists, and the phrase itself off every word a capture can show', async () => {
		for (const name of [DEV_PARAM, 'mpserver']) expect(LINK_SWITCHES.has(name)).toBe(false);
		const words = [
			...LINK_SWITCHES,
			...LINK_WORDS,
			...EXPERIMENTS.flatMap((e) => [e.param, ...e.options.map((o) => o.value ?? '')])
		];
		const prints = await Promise.all(words.map((word) => sha256Hex(word)));
		// A boolean, so a failure does not print which word it is.
		expect(prints.includes(DEV_FINGERPRINT)).toBe(false);
	});
});
