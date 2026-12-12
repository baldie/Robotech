/**
 * Each old copy of "the world" as it stood at main ba92434, before the copies
 * became views of one box set (#971 S1): `fingerprint` of each list, per
 * layout. Captured once from the old code; never regenerate it from the new.
 *
 * One deliberate change since (#971 S6), its placement fixes: the lists
 * with cars in them (`proxies`, `proxiesJam`, `undressed`, `roamLows`,
 * `roamCars`) were taken again once parkedCars dropped the cars that stood in
 * another car or in the long walls' pilasters and the evacuation's kerb car
 * kept to the paving; `posts` once the dressing stood on the paving, not a
 * kerb deep in it. Every other list is still the old code's.
 */
export const GOLDEN = {
	'cityLayout(7)': {
		proxies: '48bd6400:282780',
		proxiesJam: '38298005:289714',
		solid: 'e4d2017a:180337',
		undressed: '2a4b2b55:266425',
		scorch: 'e4d2017a:180337',
		decks: '4ba80a89:6934',
		ground: '0fc9ccdb:239258',
		posts: 'a1911754:714131',
		roamBuildings: 'de6aba71:184196',
		roamLows: 'b309b18c:56287',
		roamDecks: '4ba80a89:6934',
		roamCars: '2a87cf92:27041',
		mindSolids: '410497ed:76909',
		mindDecks: '4ba80a89:6934',
		mindBounds: '6d694125:41'
	},
	'macrossCity(7)': {
		proxies: 'a156e238:332589',
		proxiesJam: '141a0a30:339671',
		solid: 'd04df012:241409',
		undressed: '2ab5aa63:316115',
		scorch: 'd04df012:241409',
		decks: '49df87e6:10661',
		ground: '68b97dda:237157',
		posts: '7301f582:709778',
		roamBuildings: '225bc6f0:184203',
		roamLows: 'e6d97ff1:76490',
		roamDecks: '49df87e6:10661',
		roamCars: '98750352:24070',
		mindSolids: '7cf73818:76911',
		mindDecks: '49df87e6:10661',
		mindBounds: '6d694125:41'
	},
	'macrossCity(31)': {
		proxies: '0b67698d:329026',
		proxiesJam: 'c181c281:336507',
		solid: 'cf02f0e2:240014',
		undressed: 'cd35717f:314513',
		scorch: 'cf02f0e2:240014',
		decks: 'c767235b:12028',
		ground: '0cf8cd29:236462',
		posts: '19b96653:704844',
		roamBuildings: '218c822e:192986',
		roamLows: '974f9d5b:67462',
		roamDecks: 'c767235b:12028',
		roamCars: '8f8f7763:23538',
		mindSolids: 'ff7e2cc0:80363',
		mindDecks: 'c767235b:12028',
		mindBounds: '6d694125:41'
	},
	space: {
		sealed: '7ecfcb59:8923',
		open: '9ccff2bd:10025'
	}
} as const;
