/**
 * Each old copy of "the world" as it stood at main ba92434, before the copies
 * became views of one box set (#971 S1): `fingerprint` of each list, per
 * layout. Captured once from the old code; never regenerate it from the new.
 *
 * One deliberate change since (#971 S6), its placement fixes: the lists
 * with cars in them (`proxies`, `proxiesJam`, `undressed`, `roamLows`,
 * `roamCars`) were taken again once parkedCars dropped the cars that stood in
 * another car, in the walls' pilasters or up on the median, and the evacuation's kerb car
 * kept to the paving; `posts` once the dressing stood on the paving, not a
 * kerb deep in it. Every other list is still the old code's.
 */
export const GOLDEN = {
	'cityLayout(7)': {
		proxies: '601ef0a7:281452',
		proxiesJam: '820f12bd:287661',
		solid: 'e4d2017a:180337',
		undressed: '3abaa1bd:264372',
		scorch: 'e4d2017a:180337',
		decks: '4ba80a89:6934',
		ground: '0fc9ccdb:239258',
		posts: 'a1911754:714131',
		roamBuildings: 'de6aba71:184196',
		roamLows: '14f3f541:55560',
		roamDecks: '4ba80a89:6934',
		roamCars: '00e36af7:26684',
		mindSolids: '410497ed:76909',
		mindDecks: '4ba80a89:6934',
		mindBounds: '6d694125:41'
	},
	'macrossCity(7)': {
		proxies: '10ee0107:331408',
		proxiesJam: '7e1f9dec:337765',
		solid: 'd04df012:241409',
		undressed: 'b8006e87:314209',
		scorch: 'd04df012:241409',
		decks: '49df87e6:10661',
		ground: '68b97dda:237157',
		posts: '7301f582:709778',
		roamBuildings: '225bc6f0:184203',
		roamLows: '90b02bb0:75838',
		roamDecks: '49df87e6:10661',
		roamCars: 'cf4fe6e8:23750',
		mindSolids: '7cf73818:76911',
		mindDecks: '49df87e6:10661',
		mindBounds: '6d694125:41'
	},
	'macrossCity(31)': {
		proxies: '875b5029:327111',
		proxiesJam: '7ef7cae8:333856',
		solid: 'cf02f0e2:240014',
		undressed: '9b7e951e:311862',
		scorch: 'cf02f0e2:240014',
		decks: 'c767235b:12028',
		ground: '0cf8cd29:236462',
		posts: '19b96653:704844',
		roamBuildings: '218c822e:192986',
		roamLows: '0028b8a4:66402',
		roamDecks: 'c767235b:12028',
		roamCars: '587754a7:23022',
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
 * false`). Every other entry still holds to the old code's. Re-taken over
 * #971 S6's cars: each list is the same one car (and its lows) short of GOLDEN.
 */
export const AFTER_1016: Partial<Record<keyof typeof GOLDEN, Record<string, string>>> = {
	'macrossCity(7)': {
		proxies: 'dbe5c6a6:331260',
		proxiesJam: '28bf40f7:337617',
		undressed: 'd0ee9528:314061',
		roamLows: '8c05cc89:75758',
		roamCars: 'efa536c8:23711',
		mindDecks: '68b10189:10423'
	},
	'macrossCity(31)': {
		mindDecks: 'df105f7f:11792'
	}
};
