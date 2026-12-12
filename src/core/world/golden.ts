/**
 * Each old copy of "the world" as it stood at main ba92434, before the copies
 * became views of one box set (#971 S1): `fingerprint` of each list, per
 * layout. Captured once from the old code; never regenerate it from the new.
 */
export const GOLDEN = {
	'cityLayout(7)': {
		proxies: 'cf62f268:286454',
		proxiesJam: '03acf3bb:293388',
		solid: 'e4d2017a:180337',
		undressed: 'c304705f:270099',
		scorch: 'e4d2017a:180337',
		decks: '4ba80a89:6934',
		ground: '0fc9ccdb:239258',
		posts: '8f4cac53:721325',
		roamBuildings: 'de6aba71:184196',
		roamLows: '95c141e7:58280',
		roamDecks: '4ba80a89:6934',
		roamCars: 'f36f677b:28013',
		mindSolids: '410497ed:76909',
		mindDecks: '4ba80a89:6934',
		mindBounds: '6d694125:41'
	},
	'macrossCity(7)': {
		proxies: 'b29a90fa:336268',
		proxiesJam: '17decfa0:343350',
		solid: 'd04df012:241409',
		undressed: '7adc9213:319794',
		scorch: 'd04df012:241409',
		decks: '49df87e6:10661',
		ground: '68b97dda:237157',
		posts: '01ec7648:716288',
		roamBuildings: '225bc6f0:184203',
		roamLows: '995cb0e2:78480',
		roamDecks: '49df87e6:10661',
		roamCars: 'c9eceaef:25042',
		mindSolids: '7cf73818:76911',
		mindDecks: '49df87e6:10661',
		mindBounds: '6d694125:41'
	},
	'macrossCity(31)': {
		proxies: 'e71987c3:333992',
		proxiesJam: 'f32a55d2:341473',
		solid: 'cf02f0e2:240014',
		undressed: '244c0958:319479',
		scorch: 'cf02f0e2:240014',
		decks: 'c767235b:12028',
		ground: '0cf8cd29:236462',
		posts: '60386bad:711708',
		roamBuildings: '218c822e:192986',
		roamLows: 'a0d83c11:70170',
		roamDecks: 'c767235b:12028',
		roamCars: '632ff982:24853',
		mindSolids: 'ff7e2cc0:80363',
		mindDecks: 'c767235b:12028',
		mindBounds: '6d694125:41'
	},
	space: {
		sealed: '7ecfcb59:8923',
		open: '9ccff2bd:10025'
	}
} as const;

/**
 * What #1016 changed on purpose, over GOLDEN: its stations' stairs moved from
 * beside the beam into the middle of the street, between the two tracks, so
 * in macrossCity(7) the one parked car that stood where a stair now stands is
 * gone (and with it from the jams, the undressed list, the roam's lows and
 * cars); and the learned minds read the live tram, two beams and island
 * platforms, where the other lists are compared with it shut (`twinTracks:
 * false`). Every other entry still holds to the old code's.
 */
export const AFTER_1016: Partial<Record<keyof typeof GOLDEN, Record<string, string>>> = {
	'macrossCity(7)': {
		proxies: '1966e313:336120',
		proxiesJam: '193d382d:343202',
		undressed: '0197bdfe:319646',
		roamLows: 'a180fcab:78400',
		roamCars: '24444dd7:25003',
		mindDecks: '68b10189:10423'
	},
	'macrossCity(31)': {
		mindDecks: 'df105f7f:11792'
	}
};
