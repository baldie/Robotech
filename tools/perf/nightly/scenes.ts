// The nightly set (#3865): what David's PC times at 4:00 AM, the same every
// night. Six still views on the real clock (how long a frame takes to draw) and
// five fights on the fake clock with keys pressed at fixed frames (how much
// work a frame is). Mach's notes on #3865 say why each is timed the way it is.
import { POSES } from '../city.ts';

/**
 * Bump it when a scene, its words, its keys or the way it is timed changes:
 * nights only compare within one, and a new one picks a new old build.
 */
export const SET_VERSION = 2;

/** Fresh loads of the page a scene gets from each build. */
export const LOADS = 3;

/** A stretch of a fight: its keys go down (`+`) or up (`-`), then so many frames. */
export interface Part {
	/** What the player sees happen: names the longest frame after it. Absent: not timed. */
	readonly name?: string;
	readonly keys?: readonly string[];
	readonly frames: number;
}

export interface Scene {
	readonly name: string;
	/** In a report. */
	readonly about: string;
	/** After `?`, without `perf=`. */
	readonly query: string;
	/** A fight's script; a still view has none. */
	readonly parts?: readonly Part[];
	/** Also timed on the old build, right after tonight's. */
	readonly old?: true;
}

const still = (name: string, about: string, old?: true): Scene => {
	const pose = POSES.find((p) => p.name === name);
	if (!pose) throw new Error(`perf:city has no pose ${name}`);
	const words = [`biome=${pose.biome ?? 'city'}`, 'cityseed=5', 'intro=0', pose.query];
	return { name, about, query: words.filter(Boolean).join('&'), ...(old ? { old } : {}) };
};

/** The first frames after the loading card opens: what is near streams in. */
const WARM: Part = { frames: 40 };
const EARTH = 'biome=earth&cityseed=5&intro=0&saddlegun=off&death=off';

export const SCENES: readonly Scene[] = [
	still('street', 'Macross City, down in a street', true),
	still('canyon', 'Macross City, between the towers'),
	still('towers', 'Macross City, the towers with the most relief'),
	still('breakables', 'Macross City, the breakable things'),
	still('earth', 'the Earth town, down the main street', true),
	still('earthedge', 'the edge of the Earth town'),
	{
		name: 'scouts',
		about: '16 Invid Scouts on Earth: armour on, then a salvo',
		query: `${EARTH}&shotbunch=16`,
		parts: [
			WARM,
			{ name: 'transform', keys: ['+KeyX'], frames: 4 },
			{ name: 'armour on', keys: ['-KeyX'], frames: 62 },
			{ name: 'salvo', keys: ['+KeyZ'], frames: 3 },
			{ name: 'missiles land', keys: ['-KeyZ'], frames: 120 }
		],
		old: true
	},
	{
		name: 'fall',
		about: 'a building falling close up on Earth, 16 Scouts coming',
		query: `${EARTH}&shotbunch=16&shotruin=11:falling`,
		parts: [WARM, { name: 'building falls', frames: 160 }]
	},
	{
		name: 'soldier',
		about: 'an Invid Soldier and its Scouts rushing you on Earth',
		query: `${EARTH}&shotsoldier=60`,
		parts: [
			WARM,
			{ name: 'shots', keys: ['+KeyZ'], frames: 60 },
			{ name: 'rush', keys: ['-KeyZ', '+KeyS'], frames: 140 }
		]
	},
	{
		name: 'barrage',
		about: 'the Destroid shelling six pods in Macross City',
		query:
			'biome=city&cityseed=5&intro=0&at=chase&beaconpose=strike&beaconfire=1400&shotfoes=6&death=off',
		parts: [WARM, { name: 'barrage', frames: 200 }]
	},
	{
		name: 'space',
		about: 'flying through the rocks in space, guns and missiles firing',
		query: 'biome=space&cityseed=5&supplyseed=5&intro=0&death=off',
		parts: [
			WARM,
			{ name: 'missiles', keys: ['+KeyZ'], frames: 4 },
			{ name: 'missiles fly', keys: ['-KeyZ', '+Space'], frames: 150 }
		]
	}
];

export const sceneNamed = (name: string): Scene | undefined => SCENES.find((s) => s.name === name);
