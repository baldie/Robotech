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

/**
 * River City's cars (#1044, David's answer 7): the lists with cars in them,
 * taken with the standard cars, over GOLDEN's and AFTER_1016's (taken with
 * the old kits, removed in #1082). The lists without cars are the golden's.
 */
export const RIVER_CARS_1044: Record<
	'cityLayout(7)' | 'macrossCity(7)' | 'macrossCity(31)',
	Record<'proxies' | 'proxiesJam' | 'undressed' | 'roamLows' | 'roamCars', string>
> = {
	'cityLayout(7)': {
		proxies: 'a895d0fc:281437',
		proxiesJam: 'a3834503:287636',
		undressed: 'abee8cd7:264347',
		roamLows: '2f8e628f:54855',
		roamCars: '00e36af7:26684'
	},
	'macrossCity(7)': {
		proxies: 'fe78157d:331240',
		proxiesJam: '9ec67fb8:337586',
		undressed: '501a41fb:314030',
		roamLows: '5c59804c:75120',
		roamCars: 'efa536c8:23711'
	},
	'macrossCity(31)': {
		proxies: '1f24b84d:326965',
		proxiesJam: '523cebe8:333711',
		undressed: '3cf2ee1e:311717',
		roamLows: '1de20386:65744',
		roamCars: '70040efb:22983'
	}
};

/**
 * The EH98 street props (#1045, the city upgrade's slice 2), with River City's
 * cars: the posts and the street dressing they make. GOLDEN, AFTER_1016 and
 * RIVER_CARS_1044 still hold under the old props, `withOldProps` (world.test reads them so).
 * Re-pinned for #1056: the shotengai's pavement lanterns became pot plants,
 * the lanterns hung under the awnings, out of the world's boxes.
 *
 * One deliberate change since (#1155): `dressing` taken again once the benches
 * and the bus shelter were turned to face their street, and a shelter, machine
 * or post box round an avenue's corner left out rather than turned from the
 * street beside it.
 *
 * And #1210: `dressing` taken again once the street's heaps became crates,
 * cartons and pallets that break (each spaced as the box it stands for, so
 * `posts` and the jams did not move).
 */
export const PROPS_1045: Record<
	'cityLayout(7)' | 'macrossCity(7)' | 'macrossCity(31)',
	Record<'posts' | 'dressing' | 'proxiesJam', string>
> = {
	'cityLayout(7)': {
		posts: '0168989c:701322',
		dressing: '625dc068:129069',
		proxiesJam: 'a3834503:287636'
	},
	'macrossCity(7)': {
		posts: '4f82ed10:698635',
		dressing: '841fa29a:126490',
		proxiesJam: '9ec67fb8:337586'
	},
	'macrossCity(31)': {
		posts: '07d9583c:685991',
		dressing: '04be4dd9:121654',
		proxiesJam: '523cebe8:333711'
	}
};

/**
 * Three record stores and three radio shops (#1482), where there were one of
 * each, picked in the seed's order: in macrossCity(7) and (31) other buildings
 * are the shops now, and their sloped roofs are flattened for the billboards
 * (core/cassette/shopRoofs), so the lists with those buildings in them move.
 * Over every table above; the props' (PROPS_1045) too.
 */
export const AFTER_1482: Partial<Record<keyof typeof GOLDEN, Record<string, string>>> = {
	'macrossCity(31)': {
		proxies: '611d744b:326966',
		proxiesJam: '07363ff6:333712',
		solid: '0c866120:240015',
		undressed: 'b3963b64:311718',
		scorch: '0c866120:240015',
		roamBuildings: 'ce430c5f:192986',
		mindSolids: '0084e3fd:80362'
	},
	'macrossCity(7)': {
		proxies: '7ce23107:331198',
		roamBuildings: 'dd8aac2b:184161',
		proxiesJam: '20cf5a72:337544',
		mindSolids: '1e4e5f2e:76880',
		solid: 'e169c71c:241367',
		scorch: 'e169c71c:241367',
		undressed: 'bbd337d5:313988'
	}
};

/** The same (#1482), over PROPS_1045's lists with the new props. */
export const PROPS_1482: Partial<
	Record<keyof typeof PROPS_1045, Partial<Record<'posts' | 'dressing' | 'proxiesJam', string>>>
> = {
	'macrossCity(31)': {
		proxiesJam: '07363ff6:333712'
	},
	'macrossCity(7)': {
		proxiesJam: '20cf5a72:337544'
	}
};

/**
 * No median tree off its planter (#1715): the boulevard's trees that stood on the
 * bare road (the avenue's crossing, a piece's joint, a mouth's apron) are planted
 * nowhere, so their trunks leave the posts. Every other list, the dressing's
 * included, is as it was: the trees' draws are still spent. Over every table above.
 */
export const AFTER_1715: Partial<Record<keyof typeof GOLDEN, Record<string, string>>> = {
	'cityLayout(7)': { posts: '01dc456f:712234' },
	'macrossCity(7)': { posts: '5064f5c9:707881' },
	'macrossCity(31)': { posts: '25deadc3:702931' }
};

/** The same (#1715), over PROPS_1045's lists with the new props. */
export const PROPS_1715: Partial<
	Record<keyof typeof PROPS_1045, Partial<Record<'posts' | 'dressing' | 'proxiesJam', string>>>
> = {
	'cityLayout(7)': { posts: '58ea2c61:699425' },
	'macrossCity(7)': { posts: '9f2d323d:696738' },
	'macrossCity(31)': { posts: '800b21ae:684078' }
};

/**
 * Chamfered building parts carry their corner cut (#2111), so shots, marks and
 * sweeps respect the angled corners instead of the square bounding box.
 */
export const AFTER_2111: Partial<Record<keyof typeof GOLDEN, Record<string, string>>> = {
	'cityLayout(7)': {
		proxies: '1b185334:285148',
		proxiesJam: 'e473e16b:291347',
		solid: '488cbdf2:184048',
		undressed: '2971be4f:268058',
		scorch: '488cbdf2:184048',
		roamBuildings: '195787ed:187907'
	},
	'macrossCity(7)': {
		proxies: '93c82ec1:334909',
		proxiesJam: '37a83bf4:341255',
		solid: '70619efe:245078',
		undressed: '8ec27b9f:317699',
		scorch: '70619efe:245078',
		roamBuildings: '36debaf5:187872'
	},
	'macrossCity(31)': {
		proxies: '7b047f45:330990',
		proxiesJam: '08480070:337736',
		solid: '282e3c9a:244039',
		undressed: '6fb11836:315742',
		scorch: '282e3c9a:244039',
		roamBuildings: 'd799dfc7:197010'
	}
};

/** The same (#2111), over PROPS_1045's lists with the new props. */
export const PROPS_2111: Partial<
	Record<keyof typeof PROPS_1045, Partial<Record<'posts' | 'dressing' | 'proxiesJam', string>>>
> = {
	'cityLayout(7)': { proxiesJam: 'e473e16b:291347' },
	'macrossCity(7)': { proxiesJam: '37a83bf4:341255' },
	'macrossCity(31)': { proxiesJam: '08480070:337736' }
};

/**
 * Laid-out parks and plazas (#2274, core/city/parkPlan): a park's lawn in
 * pieces between its paths and a plaza's green (the ground), their trees and
 * planters stood on the plan (the posts, and every list with them in it), and
 * benches and tables set out (the dressing). The draws are still spent, so
 * nothing outside the parks and plazas moved. Over every table above.
 */
export const AFTER_2274: Partial<Record<keyof typeof GOLDEN, Record<string, string>>> = {
	'cityLayout(7)': { ground: '675c6b09:587723', posts: 'd0fc636d:719694' },
	'macrossCity(7)': { ground: '5729b8d8:585622', posts: '811b8590:715343' },
	'macrossCity(31)': { ground: 'b17f23fc:491654', posts: '057b2c3e:706831' }
};

/**
 * The same (#2274), over PROPS_1045's lists with the new props. A moved tree
 * spends its accent draws where it was drawn (`Prop.drawnAt`), so no street
 * prop's pick outside the parks and plazas changed.
 */
export const PROPS_2274: Partial<
	Record<keyof typeof PROPS_1045, Partial<Record<'posts' | 'dressing' | 'proxiesJam', string>>>
> = {
	'cityLayout(7)': { posts: 'bf1db4d1:706885', dressing: '785f5e64:181405' },
	'macrossCity(7)': { posts: 'f4ecce82:704200', dressing: 'dfa1d873:179327' },
	'macrossCity(31)': { posts: '43c47659:687978', dressing: 'e9825cbf:158171' }
};

/**
 * The highway's jam faces the way the abandoned cars on its side do (#2545):
 * its four cars turned half round where they stand, so only their boxes'
 * yaws change. Over every table above, PROPS_1045's `proxiesJam` too.
 */
export const AFTER_2545: Record<
	keyof typeof PROPS_1045,
	Record<'proxiesJam' | 'undressed', string>
> = {
	'cityLayout(7)': { proxiesJam: 'ac439361:291351', undressed: '176df069:268062' },
	'macrossCity(7)': { proxiesJam: '637df7ee:341259', undressed: '5aade089:317703' },
	'macrossCity(31)': { proxiesJam: '5298786e:337740', undressed: '0f36d5ac:315746' }
};

/**
 * The boulevard's median level with the road (#2840): its boxes leave the
 * raised ground, and its trees stand on the road's level, so their trunks'
 * boxes in the posts come down with them. No other list moved: no car stands
 * on the grass. Over every table above.
 */
export const AFTER_2840: Record<keyof typeof PROPS_1045, Record<'ground' | 'posts', string>> = {
	'cityLayout(7)': { ground: '6f51cd04:585793', posts: '53ca2f68:719694' },
	'macrossCity(7)': { ground: '2c8f4bb5:583692', posts: 'bf963cc7:715343' },
	'macrossCity(31)': { ground: '9fbc6faa:489710', posts: 'fc6abb7c:706831' }
};

/** The same (#2840), over PROPS_1045's lists with the new props. */
export const PROPS_2840: Record<keyof typeof PROPS_1045, Record<'posts', string>> = {
	'cityLayout(7)': { posts: 'a3f152a0:706885' },
	'macrossCity(7)': { posts: 'f39fd949:704200' },
	'macrossCity(31)': { posts: '228a5313:687978' }
};

/**
 * The planters off the road, the doors, the lamps and each other (#3549,
 * core/city/planterSpots): about one in fourteen stood a step or two over, its
 * tree with it (the posts). No draw was added or spared, so nothing else
 * moved. Over every table above.
 */
export const AFTER_3549: Record<keyof typeof PROPS_1045, Record<'posts', string>> = {
	'cityLayout(7)': { posts: '54014a30:719694' },
	'macrossCity(7)': { posts: 'aafb62db:715343' },
	'macrossCity(31)': { posts: '00b787af:706830' }
};

/** The same (#3549), over PROPS_1045's lists: the planters' own boxes are in the dressing. */
export const PROPS_3549: Record<keyof typeof PROPS_1045, Record<'posts' | 'dressing', string>> = {
	'cityLayout(7)': { posts: '1398c5e8:706885', dressing: 'fa91a812:181405' },
	'macrossCity(7)': { posts: '016a48e1:704200', dressing: 'cee0f2d5:179327' },
	'macrossCity(31)': { posts: 'b92e7686:687977', dressing: '61746f00:158170' }
};

/**
 * The planters off street trees and benches too (#3778, core/city/planterSpots):
 * a few more planters stood a step over with their own trees (the posts). No
 * draw was added or spared, so nothing else moved.
 */
export const AFTER_3778: Record<keyof typeof PROPS_1045, Record<'posts', string>> = {
	'cityLayout(7)': { posts: '34d593de:719824' },
	'macrossCity(7)': { posts: '44d59605:715473' },
	'macrossCity(31)': { posts: '5196c01e:706830' }
};

/** The same (#3778), over PROPS_1045's lists: the planters' own boxes are in the dressing. */
export const PROPS_3778: Record<keyof typeof PROPS_1045, Record<'posts' | 'dressing', string>> = {
	'cityLayout(7)': { posts: 'dceb7c7e:707021', dressing: '0c008f52:181405' },
	'macrossCity(7)': { posts: 'b9e4bc9f:704336', dressing: '544060d5:179327' },
	'macrossCity(31)': { posts: 'eb281dc7:687977', dressing: '7afcb10d:158170' }
};

/**
 * Tall street poles stand by their drawn shaft's footprint rather than their
 * overhanging head or crossarm (#3965, core/city/kits ITEM_POSTS): street
 * lamps, signals and crossing poles in `posts`. Nothing else moved.
 */
export const AFTER_3965: Record<keyof typeof PROPS_1045, Record<'posts', string>> = {
	'cityLayout(7)': { posts: '7c31c466:741510' },
	'macrossCity(7)': { posts: '3409abe1:736608' },
	'macrossCity(31)': { posts: 'cefd0f5a:728580' }
};

/** The same (#3965), over PROPS_1045's lists: downtown lamps, utility poles and signals. */
export const PROPS_3965: Record<keyof typeof PROPS_1045, Record<'posts', string>> = {
	'cityLayout(7)': { posts: 'fa2d85db:723865' },
	'macrossCity(7)': { posts: '8c9ed57e:720705' },
	'macrossCity(31)': { posts: 'cdb33ce2:704808' }
};

/**
 * Bus shelters, bandstands and rotundas stand as the pieces they are drawn as
 * (#4222, core/city/solids KIT_SHAPES), not one box each: only the dressing
 * moved, over PROPS_1045's lists alone, as the old props have none of the three.
 */
export const PROPS_4222: Record<keyof typeof PROPS_1045, Record<'dressing', string>> = {
	'cityLayout(7)': { dressing: '0640324c:349402' },
	'macrossCity(7)': { dressing: '5141067a:346033' },
	'macrossCity(31)': { dressing: '713ec1d7:316803' }
};

/**
 * The bus shelters and vending machines that stood out on the road or in a shop
 * are gone (#4412, core/city/dressing onPavement): their boxes left `posts`
 * (and `dressing`, below). Nothing else moved.
 */
export const AFTER_4412: Record<keyof typeof PROPS_1045, Record<'posts', string>> = {
	'cityLayout(7)': { posts: 'c394f07f:741126' },
	'macrossCity(7)': { posts: '80fe968c:736224' },
	'macrossCity(31)': { posts: '055e8a59:728069' }
};

/** The same (#4412), over PROPS_1045's lists. */
export const PROPS_4412: Record<keyof typeof PROPS_1045, Record<'posts' | 'dressing', string>> = {
	'cityLayout(7)': { posts: '500a5e5c:723463', dressing: 'dddbb09b:344485' },
	'macrossCity(7)': { posts: 'da08e52f:720303', dressing: 'e2e7c299:342787' },
	'macrossCity(31)': { posts: 'a5dc419b:704273', dressing: '6566eb49:315179' }
};

/** The SDF-1's hull as its drawn plates (#2878), over GOLDEN's one box a part. */
export const AFTER_2878 = { sealed: '9a43bbb8:7223439', open: '82d30522:7241173' } as const;
