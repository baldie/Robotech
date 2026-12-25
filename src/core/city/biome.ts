import type { Vec3 } from '../math';
import { withPrefabs } from './prefabs';
import { createGraze, type Graze, type GrazeResult, type GrazeTuning } from '../collision/graze';
import { shapeExtent, shapeReach, type Box } from '../collision/proxy';
import type { FootWorld } from '../onfoot/world';
import type { SpawnPose } from '../sdf1';
import { CITY, overhangs, pilasters, type CityLayout } from './layout';
import { breakKindOf } from './breakables';
import { dressCity, deckCars, type Placement } from './dressing';
import { evacuate } from './evacuation';
import { roadSurfaceOf } from './ground';
import { endDoors } from './endDoors';
import { ALLEY_ITEMS, alleys, PIPE_ITEMS } from './alleys';
import { holdWalls } from './holdDress';
import { depotsOf } from '../depot/depots';
import { pointAt } from './ways';
import { bulgeDepth, depthZ } from './hull';
import { missMacross } from './billboard';
import { cassetteSites } from '../cassette/sites';
import { shopBoard } from '../cassette/boards';
import { levelsOf, stairOf } from './levels';
import { pickOffices } from './pick';
import { windowDolls } from './windowDolls';
import { streetCharacters } from './streets';
import { cityRelief } from './relief';
import { cityTowers } from './towerRelief';
import { roofPlant } from './roofPlant';
import { FOOTBRIDGE_DECK } from './decks';
import {
	BARRIER,
	hullBoxes,
	pilasterHidden,
	carBoxes,
	cityWorld,
	partBox,
	placementBoxes,
	postsByBox,
	PYLON,
	solidBoxes,
	steps,
	type CityWorld
} from '../world/city';
import type { WorldBounds } from '../world/bounds';

/**
 * Where the city run starts: over the boulevard at the far end from the
 * window wall, well above the roofs, flying toward the glass and the battle.
 * `?at=` picks a debug pose, like the space run's: `street` down in the
 * boulevard's lanes at Guardian height, `window` on the esplanade facing the
 * window wall, `highway` back along the elevated highway facing its curve,
 * `levels` down a street toward a road ramp and its terrace, `cut` down a cut
 * toward its road bridge, and `tram` along
 * the tram's street (#297, with the levels on), `tramstair` low beside the first
 * station's stair (#932), `deck` low over the
 * highway's road at Guardian height toward the cars left on it, `roofline` a fighter's
 * height over the roofs by the boulevard (#337), `bridge`
 * high down a cut toward its road bridge, at a fighter's height over the
 * roofs of the cut (#322, the levels on), `roofs` (the default) over the roofs, `wall`
 * and `wallnear` facing the hold walls (#359), `holdwall` low along the -z wall,
 * `hullbulge` low beside a hull bulge with the chase seat swung at its face (#1401), and
 * `holdceiling` high, nose up at the ceiling (#670), `breakables` a street corner thick with cars and poles (#224), `cars` the same corner closer (#1044), `carside` a Guardian stood beside its car, to get out on foot, and `carpass` a fighter low past it (#1081), `shotengai` a Guardian down a shopping street toward a crossing and its stop word and `shotengaiover` over it (#1046), `billboard` down the boulevard toward the Miss Macross billboard (#271), `records` and `radio` toward the record store's and the radio shop's rooftop billboards (#690), `reach` across the street from the record store's door (#701), `backtowall` a Battloid with its back to that door (#864), `backtohull` one with its back to the +z hull wall (#954), `guardianstreet` a Guardian stood in `street`'s lane (#983), `enddoor` over the highway toward its closed door in the end wall (#863), `checkpoint` low toward the UN Spacy checkpoint before a street's door in it (#1211), `alley` a Guardian stood behind a building toward its dumpster and bags (#1216), and with the tunnel (#671) `tunnel` and `intunnel`. `streetback` and `rooflineback` are
 * `street` and `roofline` turned the other way (#334). `landing` a fighter low and slow down `street`'s lane, its gear down, to land (#1513), and `landingroof` the same just over a helipad roof's edge (#1630 review). `slant` off a slanted
 * roof's low side, level with the air over it (#793). `slantroof` a Guardian let go over one, to land on it (#3079). `shoplane` low down the
 * longest shotengai street (#1045). `lowrise` low down the street whose walls
 * wear the most facade relief (#1051), and `towers` the street whose towers
 * wear the most of theirs (#1052). `roofplant` a Guardian stood on the roof that
 * carries the most rooftop plant (#1215). `prefab` a Guardian stood across the street
 * from a pre-built building (#1295). `pipes` a Guardian stood out from a back
 * wall toward its downpipe, and `cafe` one in the street before a bakery's or a
 * cafe's pavement toward the stools, trays and menu boards left there (#1280).
 */
export function citySpawn(layout: CityLayout, search = ''): SpawnPose {
	const asked = new URLSearchParams(search).get('at')?.trim().toLowerCase();
	// `streetback` and `rooflineback` (#334): the same poses turned about, the sun behind the camera,
	// where the shadows fall across the street ahead instead of toward the lens.
	const back = asked === 'streetback' || asked === 'rooflineback';
	const at = back ? asked.slice(0, -4) : asked;
	const boulevard = layout.streets.find((s) => s.median > 0)!;
	// +90 degrees about +Y: the nose (+Z) points down +X.
	const half = Math.SQRT1_2;
	const orientation = { x: 0, y: half, z: 0, w: half };
	if (at === 'street' || at === 'guardianstreet' || at === 'landing') {
		const lane = boulevard.at + boulevard.median / 2 + (boulevard.width - boulevard.median) / 4;
		// Forward of any signal gantry overhead or just behind, which would fill the chase camera's view.
		let x = CITY.x0 + 260;
		while (layout.gantries.some((g) => g.x0 > x - 70 && g.x0 < x + 31)) x += 10;
		// Capture pose (#983): Guardian stood in the same lane, the pivot its
		// foot height (guardian/mode, 6.47 m) over the street, still.
		if (at === 'guardianstreet')
			return { position: { x, y: 6.47, z: lane }, orientation, stood: 'guardian' };
		// Capture pose (#1513): on approach down the lane, low and slow, the gear already down.
		if (at === 'landing') return { position: { x, y: 30, z: lane }, orientation, speed: 45 };
		return back
			? { position: { x: x + 380, y: 16, z: lane }, orientation: { x: 0, y: -half, z: 0, w: half } }
			: { position: { x, y: 16, z: lane }, orientation };
	}
	if (at === 'landingroof') {
		// Capture pose (#1630 review): just over the -x (or -z) edge of the longest bare
		// helipad roof, 5 m up and slow, the gear down, nose down its long side: it sets down
		// on the roof and, taxiing, reaches the far edge and drops off it into flight.
		const pads = layout.buildings
			.filter((b) => b.roof === 'pad' && !b.parapet && !b.depot)
			.map((b) => b.parts.at(-1)!)
			.filter((p) => p.shape === 'box' && p.y1 <= 60);
		const long = (p: (typeof pads)[number]) => Math.max(p.x1 - p.x0, p.z1 - p.z0);
		const p = pads.sort((a, b) => long(b) - long(a))[0];
		if (p) {
			const alongX = p.x1 - p.x0 >= p.z1 - p.z0;
			const y = p.y1 + 5;
			return alongX
				? { position: { x: p.x0 + 2, y, z: (p.z0 + p.z1) / 2 }, orientation, speed: 30 }
				: { position: { x: (p.x0 + p.x1) / 2, y, z: p.z0 + 2 }, orientation: aim(0, 0), speed: 30 };
		}
	}
	// Capture pose (#1045): low down a shotengai street, the longest, toward its far end,
	// for its lamps, utility poles, bicycles and lanterns.
	if (at === 'shoplane') {
		const characters = streetCharacters(layout);
		const s = layout.streets
			.filter((_, i) => characters[i] === 'shotengai')
			.sort((a, b) => b.to - b.from - (a.to - a.from))[0];
		if (s) {
			const lane = s.at + s.width / 2 - 4;
			const along = s.from + 40;
			return s.axis === 'x'
				? { position: { x: along, y: 5, z: lane }, orientation }
				: { position: { x: lane, y: 5, z: along }, orientation: { x: 0, y: 0, z: 0, w: 1 } };
		}
	}
	// Capture and debug poses (#1258, with Options > Experimental > U.N. Spacy hangar on): `hangar`
	// a Guardian stood on the hangar's lift, facing the street; `hangarhall` one stood in its hall
	// before the lift's foot, facing the Destroids; `hangarrig` one before a Veritech on its rig.
	// The first depot's hangar (#1771: every depot has one).
	const hangar = layout.spacyHangars?.[0];
	if (hangar && (at === 'hangar' || at === 'hangarhall')) {
		const [ox, oz] = hangar.out;
		const yaw = at === 'hangar' ? Math.atan2(ox, oz) : Math.atan2(-ox, -oz);
		const turn = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
		const position =
			at === 'hangar'
				? { x: hangar.at.x, y: hangar.ground + 6.47, z: hangar.at.z }
				: {
						x: hangar.at.x - ox * 10,
						y: hangar.floor + 6.47,
						z: hangar.at.z - oz * 10
					};
		return { position, orientation: turn, stood: 'guardian' };
	}
	const rig = hangar && at === 'hangarrig' ? hangar.veritechs[0] : null;
	if (hangar && rig) {
		// Capture pose (#1258): toward the hall's middle from the first Veritech, facing its side.
		const sx = -Math.cos(rig.yaw),
			sz = Math.sin(rig.yaw);
		const yaw = Math.atan2(-sx, -sz);
		return {
			position: { x: rig.x + sx * 24, y: hangar.floor + 6.47, z: rig.z + sz * 24 },
			orientation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
			stood: 'guardian'
		};
	}
	// Capture and debug poses (#671, with the tunnel on): `tunnel` low over the boulevard short
	// of the west mouth, nose at it; `intunnel` flying inside, past the west portal, down its length.
	const tunnel = layout.tunnel;
	if (tunnel && at === 'tunnel') {
		const m = tunnel.mouths[0];
		// Off the median: a signal gantry's post can stand in it short of the mouth.
		return { position: { x: m.x0 - 90, y: 14, z: tunnel.z - 12 }, orientation };
	}
	if (tunnel && at === 'intunnel') {
		const m = tunnel.mouths[0];
		return {
			position: { x: m.portal + 90, y: tunnel.road + 8, z: tunnel.z - 6 },
			orientation
		};
	}
	if (at === 'slant') {
		// Capture pose (#793): off a slanted roof's low side, level with the air
		// over its slant, nose at it: rounds fired from here cross that air.
		const wedges = layout.buildings
			.flatMap((b) => b.parts)
			.filter((p) => p.shape === 'wedge' && p.slope && p.y1 <= 80);
		const p = wedges.sort((a, b) => b.slope!.drop - a.slope!.drop)[0];
		if (p) {
			const side = p.slope!.side;
			const out =
				side === 'x0'
					? { x: -1, z: 0 }
					: side === 'x1'
						? { x: 1, z: 0 }
						: side === 'z0'
							? { x: 0, z: -1 }
							: { x: 0, z: 1 };
			const edge = {
				x: side === 'x0' ? p.x0 : side === 'x1' ? p.x1 : (p.x0 + p.x1) / 2,
				z: side === 'z0' ? p.z0 : side === 'z1' ? p.z1 : (p.z0 + p.z1) / 2
			};
			const from = 110;
			return {
				position: {
					x: edge.x + out.x * from,
					y: p.y1 - p.slope!.drop * 0.35,
					z: edge.z + out.z * from
				},
				orientation: aim(Math.atan2(-out.x, -out.z), 0.04)
			};
		}
	}
	if (at === 'slantroof') {
		// Capture pose (#3079): a Guardian let go 10 m over the slanted roof with the most
		// drop, 60% of the way down its slant, facing down it, to land on it.
		const p = layout.buildings
			.map((b) => b.parts.at(-1)!)
			.filter((q) => q.shape === 'wedge' && q.slope && q.y1 <= 80)
			.sort((a, b) => b.slope!.drop - a.slope!.drop)[0];
		if (p) {
			const { side, drop } = p.slope!;
			const k = side === 'x1' || side === 'z1' ? 0.6 : 0.4;
			const alongX = side === 'x0' || side === 'x1';
			const out = (side === 'x1' || side === 'z1' ? 1 : -1) as number;
			return {
				position: {
					x: p.x0 + (p.x1 - p.x0) * (alongX ? k : 0.5),
					y: p.y1 - drop * 0.6 + 6.47 + 10,
					z: p.z0 + (p.z1 - p.z0) * (alongX ? 0.5 : k)
				},
				orientation: aim(alongX ? Math.atan2(out, 0) : Math.atan2(0, out), 0),
				stood: 'guardian'
			};
		}
	}
	if (at === 'depotrack') {
		// Capture pose (#756, with Repair on): the first depot's rack and its repair kit,
		// from 9 m up the street and a little above, a touch off to one side of the fighter.
		const d = depotsOf(layout)[0];
		if (d) {
			// In a bunker (#1074) the rack is in its room: from closer, under its ceiling.
			const from = d.bunker ? 4.5 : 9,
				height = d.rack.y + (d.bunker ? 2.2 : 3.2);
			const yaw = Math.atan2(-d.out.x, -d.out.z) + 0.35;
			const pitch = Math.atan2(height - (d.rack.y + 0.8), from);
			return {
				position: {
					x: d.rack.x - Math.sin(yaw) * from,
					y: height,
					z: d.rack.z - Math.cos(yaw) * from
				},
				orientation: aim(yaw, pitch)
			};
		}
	}
	if (at === 'depot' || at === 'depotair') {
		// Capture poses (#446, with Repair on): the first depot's front from across the
		// street at a Guardian's eye, or from the air, looking down at its roof mark.
		const d = depotsOf(layout)[0];
		if (d) {
			const cx = (d.foot.x0 + d.foot.x1) / 2,
				cz = (d.foot.z0 + d.foot.z1) / 2;
			const air = at === 'depotair';
			const from = air ? 70 : 24;
			const height = d.ground + (air ? 85 : 9);
			const front = d.doors[Math.floor(d.doors.length / 2)]!;
			// A bunker (#1074): its blockhouse, looked at a touch off to one side of the fighter.
			const house = d.bunker?.house;
			const tx = air ? (house ? (house.x0 + house.x1) / 2 : cx) : front.x,
				tz = air ? (house ? (house.z0 + house.z1) / 2 : cz) : front.z;
			const yaw = Math.atan2(-d.out.x, -d.out.z) + (house ? 0.4 : 0);
			const pitch = Math.atan2(height - (air ? d.ground + 9 : d.ground + 4), from);
			return {
				position: { x: tx + d.out.x * from, y: height, z: tz + d.out.z * from },
				orientation: aim(yaw, pitch)
			};
		}
	}
	if (at === 'prefab') {
		// Capture pose (#1295): a Guardian stood across the street from a pre-built building,
		// a touch off to one side, looking at its front: the first whose spot is in the city.
		const laid = layout.buildings.some((q) => q.prefab) ? layout : withPrefabs(layout);
		const from = 34;
		for (const b of laid.buildings) {
			const p = b.prefab;
			if (!p) continue;
			const out = { x: Math.round(Math.sin(p.yaw)), z: Math.round(Math.cos(p.yaw)) };
			const top = b.parts.at(-1)!;
			const tx = (top.x0 + top.x1) / 2,
				tz = (top.z0 + top.z1) / 2;
			const yaw = Math.atan2(-out.x, -out.z) + 0.35;
			const x = tx - Math.sin(yaw) * from,
				z = tz - Math.cos(yaw) * from;
			if (x < CITY.x0 + 60 || x > CITY.x1 - 60 || z < CITY.z0 + 60 || z > CITY.z1 - 60) continue;
			return { position: { x, y: p.y + 6.47, z }, orientation: aim(yaw, 0), stood: 'guardian' };
		}
	}
	if (at === 'smoke' || at === 'fire' || at === 'jam' || at === 'left') {
		// Capture poses (#336, with the evacuation signs on): a column and its fire from 150 m off and a little above;
		// the first queue of jammed cars from 55 m; the first thing left behind from 18 m. The last two look down.
		const e = evacuate(layout, { lowPower: false }, dressCity(layout, { lowPower: false }));
		// `&thing=<kind>` picks which left-behind thing, for a capture.
		const kind = new URLSearchParams(search).get('thing');
		const burning = e.smokes.filter((s) => s.kind === 'car').length;
		const thing =
			at === 'left' ? (e.things.find((t) => t.kind === kind) ?? e.things[0]) : undefined;
		const target =
			at === 'smoke' || at === 'fire' ? e.smokes[0]?.fire : at === 'jam' ? e.cars[burning] : thing;
		if (target) {
			const from =
				at === 'smoke'
					? 150
					: at === 'fire'
						? 30
						: at === 'jam'
							? 55
							: at === 'left' && kind
								? 11
								: 18;
			const height = at === 'smoke' ? 45 : at === 'fire' ? 12 : at === 'jam' ? 22 : kind ? 6 : 9;
			const pitch = Math.atan2(height - 1, from);
			// Looking along +x or -x, whichever has the room behind.
			// A touch off to one side, so the fighter is not in front of it.
			const yaw =
				(target.x < 0 ? Math.PI / 2 : -Math.PI / 2) +
				(at === 'smoke' ? 0 : at === 'fire' ? 0.42 : 0.2);
			const [cy, sy, cx, sx] = [
				Math.cos(yaw / 2),
				Math.sin(yaw / 2),
				Math.cos(pitch / 2),
				Math.sin(pitch / 2)
			];
			return {
				position: {
					// Behind it along the way it looks.
					x: target.x - Math.sign(Math.sin(yaw)) * from,
					y: height,
					z: target.z
				},
				orientation: { x: cy * sx, y: cx * sy, z: -sy * sx, w: cy * cx }
			};
		}
	}
	if (at === 'overhang' || at === 'overhangside') {
		// Capture pose (#401): 55 m west of the block standing over a lobby that is nearest the middle
		// of the city, looking east: low, up at its underside, or at the height of its soffit, side on.
		let best: { x: number; z: number; y: number; d: number } | undefined;
		for (const b of layout.buildings)
			b.parts.forEach((p, i) => {
				if (!overhangs(b.parts, i)) return;
				const d = Math.hypot(p.x0, (p.z0 + p.z1) / 2);
				if (d < (best?.d ?? Infinity)) best = { x: p.x0, z: (p.z0 + p.z1) / 2, y: p.y0, d };
			});
		if (best)
			return {
				position: {
					x: best.x - 55,
					y: at === 'overhang' ? 5 : best.y + 2,
					z: best.z
				},
				orientation
			};
	}
	const look = lookPose(layout, at);
	if (look) return look;
	// Capture pose (#1051): low down the street whose walls wear the most facade relief,
	// for its window heads and sills, balconies and shopfronts.
	if (at === 'lowrise' || at === 'towers') {
		// `towers` (#1052): the same, by the towers' fins, bands and canopies.
		const pieces =
			at === 'lowrise' ? cityRelief(layout) : cityTowers(layout).filter((p) => p.kind !== 'crown');
		let best: { s: (typeof layout.streets)[number]; n: number } | null = null;
		for (const s of layout.streets) {
			if (s.median > 0) continue;
			let n = 0;
			for (const p of pieces) {
				const [along, across] =
					s.axis === 'x' ? [p.placement.x, p.placement.z] : [p.placement.z, p.placement.x];
				if (
					along > s.from + 20 &&
					along < s.from + 160 &&
					Math.abs(across - s.at) < s.width / 2 + 10
				)
					n++;
			}
			if (!best || n > best.n) best = { s, n };
		}
		if (best) {
			const s = best.s;
			const lane = s.at + s.width / 4;
			if (at === 'towers') {
				// A Guardian stood still in the lane (#1052), to look up the towers' walls.
				const position =
					s.axis === 'x'
						? { x: s.from + 10, y: 6.47, z: lane }
						: { x: lane, y: 6.47, z: s.from + 10 };
				return {
					position,
					orientation: s.axis === 'x' ? orientation : { x: 0, y: 0, z: 0, w: 1 },
					stood: 'guardian'
				};
			}
			return s.axis === 'x'
				? { position: { x: s.from + 10, y: 7, z: lane }, orientation }
				: { position: { x: lane, y: 7, z: s.from + 10 }, orientation: { x: 0, y: 0, z: 0, w: 1 } };
		}
	}
	if (at === 'roofplant') {
		// Capture pose (#1215): a Guardian stood on the roof with the most rooftop plant on it,
		// for its ducts, turbines and cabinets.
		const count = new Map<number, number>();
		for (const p of roofPlant(layout).pieces)
			count.set(p.building, (count.get(p.building) ?? 0) + 1);
		let best = -1;
		for (const [id, n] of count)
			if (layout.buildings[id]!.parts.at(-1)!.y1 < 60 && (best < 0 || n > count.get(best)!))
				best = id;
		const top = layout.buildings[best]?.parts.at(-1);
		if (top) {
			const cz = (top.z0 + top.z1) / 2;
			// A Guardian stood still at the roof's -x edge (as `towers`), looking across it.
			return {
				position: { x: top.x0 + 4, y: top.y1 + 6.47, z: cz },
				orientation,
				stood: 'guardian'
			};
		}
	}
	if (at === 'shotengai' || at === 'shotengaiover') {
		// Capture poses (#1046): toward a shopping street's crossing with its stop word,
		// the kerb strips, the stop line, the zebra and the small pavers.
		const word = roadSurfaceOf(layout).marks.find((m) => m.kind === 'word');
		if (word) {
			const s = word.street;
			const yaw =
				s.axis === 'x' ? (word.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : word.dir > 0 ? 0 : Math.PI;
			const turn = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
			const spot = (a: number, o: number, y: number) =>
				s.axis === 'x' ? { x: a, y, z: s.at + o } : { x: s.at + o, y, z: a };
			if (at === 'shotengaiover') {
				// 22 m up over the middle of the street, nose 29 degrees down (hold it with `?perf=hold`).
				const p = 0.5;
				const position = spot(word.a1 - word.dir * 22, 0, 22);
				const orientation = {
					x: turn.w * Math.sin(p / 2),
					y: turn.y * Math.cos(p / 2),
					z: -turn.y * Math.sin(p / 2),
					w: turn.w * Math.cos(p / 2)
				};
				return { position, orientation };
			}
			// A Guardian stood still (as `guardianstreet`): a fighter here would be at the wall in
			// a second. In the other lane, so the word shows beside it rather than behind it.
			return {
				position: spot(word.a1 - word.dir * 26, -(word.o0 + word.o1) / 2, 6.47),
				orientation: turn,
				stood: 'guardian'
			};
		}
	}
	if (at === 'breakables' || at === 'cars') {
		// Capture pose (#224): a street corner with cars, poles and a tree close together, from 24 m back at a Guardian's eye.
		// `cars` (#1044): the same corner from 45 m back, close enough to read a car's wheels.
		const spot = breakablesSpot(layout);
		return {
			position: { x: spot.x - (at === 'cars' ? 45 : 100), y: 7, z: spot.z },
			orientation: { x: 0, y: half, z: 0, w: half }
		};
	}
	if (at === 'carside' || at === 'carpass') {
		// Capture poses (#1081): that corner's car up close, to see into its cabin.
		// `carside` a Guardian stood 10 m west of it, to get out on foot (F) beside it;
		// `carpass` a fighter 6 m up, 16 m west and 6 m to its side, nosed down past it (with `perf=hold`, still).
		const spot = breakablesSpot(layout);
		if (at === 'carside')
			return { position: { x: spot.x - 10, y: 6.47, z: spot.z }, orientation, stood: 'guardian' };
		const pitch = Math.atan2(5, 16);
		const [c, s] = [Math.cos(pitch / 2), Math.sin(pitch / 2)];
		return {
			position: { x: spot.x - 16, y: 6, z: spot.z + 6 },
			orientation: { x: half * s, y: half * c, z: -half * s, w: half * c }
		};
	}
	const hw = layout.highway;
	if (at === 'highway' && hw) {
		// Capture pose (#243): back along the highway's first street, above its deck, the curve ahead.
		const curve = hw.spans.filter((s) => Math.abs(Math.sin(2 * s.yaw)) > 0.2);
		const mid = curve[Math.floor(curve.length / 2)] ?? hw.spans[0]!;
		return { position: { x: mid.x - 200, y: hw.y + 30, z: hw.spans[0]!.z }, orientation };
	}
	if (at === 'enddoor' && hw) {
		// Capture pose (#863): beside the highway's deck, 200 m out from the end wall, nose
		// toward the closed door where the deck meets it, the street's door under it.
		const first = hw.spans[0]!;
		return {
			position: { x: CITY.x0 + 200, y: hw.y + 8, z: first.z + 26 },
			orientation: aim(-Math.PI / 2 + 0.08, 0.03)
		};
	}
	if (at === 'checkpoint') {
		// Capture pose (#1211): a Guardian stood in a street 30 m out from the end wall, toward the
		// UN Spacy checkpoint in front of its closed door. The street door nearest 120 m north
		// of the boulevard: a plain street, off its median.
		const walls = holdWalls();
		const want = boulevard.at + 120;
		const door = endDoors(layout, walls)
			.filter((d) => d.road === 'street')
			.map((d) => ({ d, w: walls[d.wall]! }))
			.sort(
				(a, b) =>
					Math.abs(a.w.a.z + a.w.along.z * a.d.s - want) -
					Math.abs(b.w.a.z + b.w.along.z * b.d.s - want)
			)[0];
		if (door) {
			// A Guardian stood off to one side of the road, turned a little past the line, so it
			// stands beside the checkpoint in the chase camera's view, not in front of it.
			const { d, w } = door;
			const out = 30,
				side = -d.half * 0.55;
			const x = w.a.x + w.along.x * (d.s + side) + w.inward.x * out;
			const z = w.a.z + w.along.z * (d.s + side) + w.inward.z * out;
			const yaw = Math.atan2(
				-w.inward.x * out - w.along.x * side,
				-w.inward.z * out - w.along.z * side
			);
			return {
				position: { x, y: d.y0 + 6.47, z },
				orientation: aim(yaw - 0.5, 0),
				stood: 'guardian'
			};
		}
	}
	if (at === 'alley') {
		// Capture pose (#1216): a Guardian stood down a building's back, toward the clutter
		// on its wall: the wall with a dumpster and the most else on it, with open ground
		// 7 m out from it and 22 m along it (a lot gap, not a slot between two walls),
		// nearest the boulevard's middle.
		const inBuilding = (x: number, z: number) =>
			layout.buildings.some((b) =>
				b.parts.some((q) => x > q.x0 - 0.5 && x < q.x1 + 0.5 && z > q.z0 - 0.5 && z < q.z1 + 0.5)
			);
		const best = alleys(layout, [], { lowPower: false })
			.map((a) => {
				const d = a.pieces.find((p) => p.item === ALLEY_ITEMS.dumpster);
				if (!d) return null;
				const ox = Math.sin(d.yaw),
					oz = Math.cos(d.yaw);
				for (const k of [1, -1]) {
					let open = true;
					for (let u = 0; u <= 22 && open; u += 2)
						for (let v = 1; v <= 7 && open; v += 2)
							if (inBuilding(d.x + oz * u * k + ox * v, d.z - ox * u * k + oz * v)) open = false;
					if (open)
						return { a, d, k, score: a.pieces.length * 40 - Math.hypot(d.x, d.z - boulevard.at) };
				}
				return null;
			})
			.filter((x) => x !== null)
			.sort((p, q) => q.score - p.score)[0];
		if (best) {
			// 20 m along the wall and 4.5 m out, turned toward the dumpster and a little past it.
			const { d, k } = best;
			const ox = Math.sin(d.yaw),
				oz = Math.cos(d.yaw);
			const x = d.x + oz * 20 * k + ox * 4.5;
			const z = d.z - ox * 20 * k + oz * 4.5;
			const yaw = Math.atan2(d.x - x, d.z - z);
			return {
				position: { x, y: best.a.y + 6.47, z },
				orientation: aim(yaw - 0.75 * k, 0),
				stood: 'guardian'
			};
		}
	}
	if (at === 'pipes') {
		// Capture pose (#1280): a Guardian stood out from a back wall toward its downpipe,
		// the one with open ground 14 m out from it and the most else on its wall.
		const inBuilding = (x: number, z: number) =>
			layout.buildings.some((b) =>
				b.parts.some((q) => x > q.x0 - 0.5 && x < q.x1 + 0.5 && z > q.z0 - 0.5 && z < q.z1 + 0.5)
			);
		const best = alleys(layout, [], { lowPower: false })
			.map((a) => {
				const d = a.pieces.find((p) => p.item === PIPE_ITEMS.straight && p.roll);
				if (!d) return null;
				const ox = Math.sin(d.yaw),
					oz = Math.cos(d.yaw);
				for (let v = 1; v <= 14; v += 1.5)
					for (const u of [-4, 0, 4])
						if (inBuilding(d.x + ox * v + oz * u, d.z + oz * v - ox * u)) return null;
				return { a, d, score: a.pieces.length };
			})
			.filter((x) => x !== null)
			.sort((p, q) => q.score - p.score)[0];
		if (best) {
			const { d } = best;
			const ox = Math.sin(d.yaw),
				oz = Math.cos(d.yaw);
			const x = d.x + ox * 12 + oz * 5;
			const z = d.z + oz * 12 - ox * 5;
			return {
				position: { x, y: best.a.y + 6.47, z },
				orientation: aim(Math.atan2(d.x - x, d.z - z), 0),
				stood: 'guardian'
			};
		}
	}
	if (at === 'cafe') {
		// Capture pose (#1280): a Guardian in the street before a bakery's or a cafe's
		// pavement, toward the most of its stools, trays and menu boards together.
		const things = evacuate(
			layout,
			{ lowPower: false },
			dressCity(layout, { lowPower: false })
		).things;
		const own = things.filter((t) => t.kind === 'stool' || t.kind === 'tray' || t.kind === 'menu');
		const best = own
			.map((t) => ({ t, n: own.filter((q) => Math.hypot(q.x - t.x, q.z - t.z) < 14).length }))
			.sort((p, q) => q.n - p.n)[0];
		const sign = best
			? layout.signs
					.filter((f) => !f.roof)
					.sort(
						(p, q) =>
							Math.hypot(p.x - best.t.x, p.z - best.t.z) -
							Math.hypot(q.x - best.t.x, q.z - best.t.z)
					)[0]
			: undefined;
		if (best && sign) {
			const ox = Math.sin(sign.yaw),
				oz = Math.cos(sign.yaw);
			// Turned a little past them, so the Guardian's own back does not hide them.
			const x = best.t.x + ox * 7 + oz * 3;
			const z = best.t.z + oz * 7 - ox * 3;
			return {
				position: { x, y: 6.47, z },
				orientation: aim(Math.atan2(best.t.x - x, best.t.z - z) - 0.75, 0),
				stood: 'guardian'
			};
		}
	}
	if (at === 'deck' && hw) {
		// Capture pose (#322): on a straight run, 60 m short of a car left on the road.
		const yawQ = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
		for (const c of deckCars(layout)) {
			if (c.y !== hw.y) continue;
			const s = hw.spans.find(
				(s) =>
					Math.abs((c.x - s.x) * Math.sin(s.yaw) + (c.z - s.z) * Math.cos(s.yaw)) <= s.length / 2
			);
			if (!s) continue;
			const x = c.x - Math.sin(s.yaw) * 60,
				z = c.z - Math.cos(s.yaw) * 60;
			const on = hw.spans.some(
				(t) =>
					Math.abs(t.yaw - s.yaw) < 1e-9 &&
					Math.abs((x - t.x) * Math.sin(t.yaw) + (z - t.z) * Math.cos(t.yaw)) <= t.length / 2
			);
			// On the crown, between the lanes: clear of the cars either side.
			const cx =
				s.x + Math.sin(s.yaw) * ((x - s.x) * Math.sin(s.yaw) + (z - s.z) * Math.cos(s.yaw));
			const cz =
				s.z + Math.cos(s.yaw) * ((x - s.x) * Math.sin(s.yaw) + (z - s.z) * Math.cos(s.yaw));
			if (on) return { position: { x: cx, y: hw.y + 9, z: cz }, orientation: yawQ(s.yaw) };
		}
	}
	const lv = levelsOf(layout);
	const ramp = lv.ramps.find((r) => r.kind === 'road');
	if (at === 'levels' && ramp) {
		// Capture pose (#297): down the street a road ramp climbs, toward it and its terrace.
		const alongX = ramp.high[0] === 'x';
		const out = ramp.wall[1] === '0' ? 1 : -1;
		const c = alongX ? (ramp.z0 + ramp.z1) / 2 + out * 6 : (ramp.x0 + ramp.x1) / 2 + out * 6;
		const s0 = alongX ? ramp.x0 : ramp.z0;
		const yaw = alongX ? Math.PI / 2 : 0;
		const q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
		return alongX
			? { position: { x: s0 - 90, y: 26, z: c }, orientation: q }
			: { position: { x: c, y: 26, z: s0 - 90 }, orientation: q };
	}
	const cut = lv.overpasses[0];
	if (at === 'cut' && cut) {
		// Capture pose (#297): down a cut between raised blocks, its road bridge ahead.
		if (cut.axis === 'x')
			return {
				position: { x: (cut.x0 + cut.x1) / 2, y: 18, z: cut.z0 - 70 },
				orientation: { x: 0, y: 0, z: 0, w: 1 }
			};
		return { position: { x: cut.x0 - 70, y: 18, z: (cut.z0 + cut.z1) / 2 }, orientation };
	}
	if (at === 'bridge' && cut) {
		// Capture pose (#322): high down the cut toward its bridge, turned a little off
		// it so the fighter leaves the deck in view.
		const y = cut.y + 32;
		const turn = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
		if (cut.axis === 'x')
			return {
				position: { x: (cut.x0 + cut.x1) / 2, y, z: cut.z0 - 150 },
				orientation: turn(0.2)
			};
		return {
			position: { x: cut.x0 - 150, y, z: (cut.z0 + cut.z1) / 2 },
			orientation: turn(Math.PI / 2 + 0.2)
		};
	}
	if (at === 'tram' && lv.tram) {
		// Capture pose (#297): back along the tram's street, above the beam, the first station ahead.
		const s = lv.tram.stations[0]!;
		return { position: { x: s.x0 - 140, y: lv.tram.y + 16, z: lv.tram.z }, orientation };
	}
	if (at === 'tramstair' && lv.tram) {
		// Capture pose (#932): a Battloid stood in the far lane of the tram's
		// street, 50 m on from the first station's stair, turned to it.
		const s = lv.tram.stations[0]!;
		const r = stairOf(lv.tram, s).rect;
		const cx = (r.x0 + r.x1) / 2;
		const x = cx + s.stair.dir * 50,
			z = lv.tram.z - s.stair.side * 9;
		return {
			position: { x, y: 11.37, z },
			orientation: aim(Math.atan2(cx - x, (r.z0 + r.z1) / 2 - z), 0),
			stood: true
		};
	}
	if (at === 'roofline') {
		// Capture pose (#337): a fighter's height over the roofs either side of the boulevard, close enough to read them.
		return back
			? {
					position: { x: CITY.x0 + 500, y: 110, z: boulevard.at },
					orientation: { x: 0, y: -half, z: 0, w: half }
				}
			: { position: { x: CITY.x0 + 120, y: 110, z: boulevard.at }, orientation };
	}
	if (at === 'wall') {
		// Capture pose (#359): a fighter's height over the roofs mid-city, the long -z wall 700 m off.
		return { position: { x: -300, y: 150, z: 0 }, orientation: { x: 0, y: 1, z: 0, w: 0 } };
	}
	if (at === 'wallnear') {
		// Capture pose (#359): down in the boulevard's end, the -x wall 90 m ahead.
		return {
			position: { x: CITY.x0 + 90, y: 18, z: boulevard.at },
			orientation: { x: 0, y: -half, z: 0, w: half }
		};
	}
	if (at === 'holdwall') {
		// Capture pose (#670): low on the -z wall's perimeter road, looking along the wall's dressing.
		return {
			position: { x: CITY.x0 + 300, y: 14, z: CITY.z0 + 24 },
			orientation: aim(Math.PI / 2 + 0.3, -0.12)
		};
	}
	if (at === 'hullbulge') {
		// Capture pose (#1401): a fighter low beside the first hull bulge (#672),
		// on its far shoulder, flying on away from it and turned a little off the
		// face, so the chase seat behind swings toward the face where it stands
		// deeper: before the fix the eye sat behind the face and drew space.
		const b = layout.hull?.bulges.find((h) => h.wall === 'south');
		const x = b ? b.x + b.top + b.ramp * 0.3 : CITY.x0 + 600;
		const face = b ? bulgeDepth(b, x) : 0;
		return {
			position: { x, y: 24, z: depthZ('south', face + 10) },
			orientation: aim(Math.PI / 2 - 0.35, 0)
		};
	}
	if (at === 'holdceiling') {
		// Capture pose (#670): high mid-hold, nose up toward the ceiling's bays, pipes and housings.
		return {
			position: { x: -500, y: 320, z: -60 },
			orientation: aim(Math.PI / 2, -0.5)
		};
	}
	if (at === 'poster') {
		// Capture pose (#271): the first Miss Macross poster, from across its sidewalk, a little to one side.
		const poster = missMacross(layout).posters[0];
		if (poster) {
			const out = { x: Math.sin(poster.yaw), z: Math.cos(poster.yaw) };
			return {
				position: { x: poster.x - 17 + out.x * 20, y: 6, z: poster.z + out.z * 20 },
				orientation: aim(poster.yaw + Math.PI, 0.1)
			};
		}
	}
	if (at === 'billboard') {
		// Capture pose (#271): coming down the boulevard at a fighter's height, the
		// Miss Macross billboard ahead.
		const board = missMacross(layout).billboard;
		if (board)
			return {
				position: { x: board.x - 200, y: board.y + board.height / 2 - 4, z: boulevard.at },
				orientation
			};
	}
	if (at === 'records' || at === 'radio') {
		// Capture pose (#690): a fighter's height off the record store's (or the
		// radio shop's) rooftop billboard, out along its facing, nose down at it.
		const sites = cassetteSites(layout);
		const shop = sites && (at === 'records' ? sites.stores[0] : sites.stereos[0]);
		const board = shop && shopBoard(layout, shop, at);
		if (board) {
			const up = 150;
			// In front of its face, or behind it (it is lettered both sides) if in front is past the hold.
			const ahead = (k: number) => ({
				x: board.x + Math.sin(board.yaw) * k,
				z: board.z + Math.cos(board.yaw) * k
			});
			const inside = (p: { x: number; z: number }) =>
				p.x > CITY.x0 + 20 && p.x < CITY.x1 - 20 && p.z > CITY.z0 + 20 && p.z < CITY.z1 - 20;
			const out = inside(ahead(170)) ? 170 : -170;
			const turn = board.yaw + (out > 0 ? Math.PI : 0),
				dip = Math.atan2(up, Math.abs(out));
			const sy = Math.sin(turn / 2),
				cy = Math.cos(turn / 2),
				sx = Math.sin(dip / 2),
				cx = Math.cos(dip / 2);
			return {
				position: {
					...ahead(out),
					y: board.y + board.height / 2 + up
				},
				// The turn about +y, then the dip about the turned +x.
				orientation: { x: cy * sx, y: cx * sy, z: -sy * sx, w: cy * cx }
			};
		}
	}
	if (at === 'backtowall') {
		// Capture pose (#864): a Battloid stood on the pavement with its back to the
		// first record store's door, 12 m out, so the chase seat would sit inside the store.
		const store = cassetteSites(layout)?.stores[0];
		if (store) {
			const { a, b, out, y0 } = store.door;
			const from = 12;
			return {
				position: {
					x: (a[0] + b[0]) / 2 + out[0] * from,
					y: y0 + 11.37,
					z: (a[1] + b[1]) / 2 + out[1] * from
				},
				orientation: aim(Math.atan2(out[0], out[1]), 0),
				stood: true
			};
		}
	}
	if (at === 'backtohull') {
		// Capture pose (#954): a Battloid stood 8 m off the +z hull wall, between
		// two pilasters, turned down the hold and away from the wall, so its seat
		// behind and right of it would sit past the wall, showing space and the
		// Earth (David's shot): the seat must stay in the hold, only city in frame.
		const x = pilasters().find((p) => p > 0)! - 80;
		return {
			position: { x, y: 11.37, z: CITY.z1 - 8 },
			orientation: aim(-2, 0),
			stood: true
		};
	}
	if (at === 'reach') {
		// Capture pose (#701): a Battloid stood on the pavement before the record
		// store's door (the first), facing it, with the tape in reach.
		const store = cassetteSites(layout)?.stores[0];
		if (store) {
			const { a, b, out, y0 } = store.door;
			const from = 7.5;
			const x = (a[0] + b[0]) / 2 + out[0] * from;
			const z = (a[1] + b[1]) / 2 + out[1] * from;
			return {
				// The pivot over the pavement at the door, stood as a Battloid (11.37 m, guardian/mode).
				position: { x, y: y0 + 11.37, z },
				orientation: aim(Math.atan2(-out[0], -out[1]), 0),
				stood: true
			};
		}
	}
	// Capture poses (#1483): `windowdoll` a
	// Battloid stood 8 m out from the first window doll's pane, facing it, in reach;
	// `windowdollfar` a Guardian stood down the street from it, `windowdollfly` a fighter
	// low there, both facing the glint.
	if (at === 'windowdoll' || at === 'windowdollfar' || at === 'windowdollfly') {
		const d = windowDolls(layout, { offices: pickOffices(search) })[0];
		if (d) {
			const w = d.window;
			const ground = layout.buildings[d.building]?.parts[0]?.y0 ?? 0;
			if (at === 'windowdoll') {
				const x = w.x + w.out[0] * 8,
					z = w.z + w.out[1] * 8;
				return {
					position: { x, y: ground + 11.37, z },
					orientation: aim(Math.atan2(-w.out[0], -w.out[1]), 0),
					stood: true
				};
			}
			// Down the street: out across it as far as is open (up to 36 m), and up to 25 m along the
			// wall on whichever side is open, so the window is seen at a slant, not edge on.
			const along = [-w.out[1], w.out[0]] as const;
			const inLot = (x: number, z: number) =>
				layout.buildings.some((b) => x > b.lot.x0 && x < b.lot.x1 && z > b.lot.z0 && z < b.lot.z1);
			let off = 8;
			while (off < 36 && !inLot(w.x + w.out[0] * (off + 4), w.z + w.out[1] * (off + 4))) off += 2;
			const clear = (side: number) => {
				for (let k = 5; k <= 25; k += 5)
					if (
						inLot(
							w.x + w.out[0] * off + along[0] * side * k,
							w.z + w.out[1] * off + along[1] * side * k
						)
					)
						return k - 5;
				return 25;
			};
			const side = clear(1) >= clear(-1) ? 1 : -1;
			const k = Math.max(10, clear(side));
			const x = w.x + w.out[0] * off + along[0] * side * k,
				z = w.z + w.out[1] * off + along[1] * side * k;
			const yaw = Math.atan2(w.x - x, w.z - z);
			return at === 'windowdollfar'
				? { position: { x, y: ground + 6.47, z }, orientation: aim(yaw, 0), stood: 'guardian' }
				: { position: { x, y: ground + 14, z }, orientation: aim(yaw, 0) };
		}
	}
	if (at === 'shopfront') {
		// Capture pose (#784): off the radio shop's pavement, 28 m out from its door, stood as a Battloid, looking at its fascia.
		const stereo = cassetteSites(layout)?.stereos[0];
		if (stereo) {
			const { a, b, out, y0 } = stereo.door;
			const from = 28;
			return {
				position: {
					x: (a[0] + b[0]) / 2 + out[0] * from,
					y: y0 + 11.37,
					z: (a[1] + b[1]) / 2 + out[1] * from
				},
				orientation: aim(Math.atan2(-out[0], -out[1]), 0.12),
				stood: true
			};
		}
	}
	if (at === 'window') {
		// Down the boulevard, the window wall filling the end of it.
		return { position: { x: CITY.x1 - CITY.esplanade - 160, y: 40, z: boulevard.at }, orientation };
	}
	return { position: { x: CITY.x0 + 120, y: 230, z: boulevard.at }, orientation };
}

/** Yaw about +y (0 faces +z), then pitch (positive noses down), as a quaternion. */
function aim(yaw: number, pitch: number): SpawnPose['orientation'] {
	const [cy, sy, cx, sx] = [
		Math.cos(yaw / 2),
		Math.sin(yaw / 2),
		Math.cos(pitch / 2),
		Math.sin(pitch / 2)
	];
	return { x: cy * sx, y: cx * sy, z: -sy * sx, w: cy * cx };
}

/**
 * Capture poses matched to the reference stills (#419), for comparing the
 * buildings against them: `canyon` low down a plain street (city_street.jpg),
 * `lobby` at a glass-drum corner (city_street_3.jpg), `vanish` at eye height
 * down the longest plain street (city_street_2.jpg), `lookup` from the street
 * up to the hold's ceiling (inside_sdf_roof_open.jpg), `aerial` down over the
 * blocks (robotech_com_macross_city_streets.jpg). Debug only.
 */
function lookPose(layout: CityLayout, at: string | undefined): SpawnPose | undefined {
	if (!at || !['canyon', 'lobby', 'vanish', 'lookup', 'aerial', 'overview', 'avenue'].includes(at))
		return undefined;
	// #664's: `overview` high over the -x end, looking down the hold over the roofs; `avenue` a fighter's
	// height down the diagonal avenue toward the window wall.
	if (at === 'overview')
		return { position: { x: -1150, y: 260, z: 0 }, orientation: aim(Math.PI / 2, -0.42) };
	const way = layout.ways?.find((w) => w.kind === 'avenue');
	if (at === 'avenue' && way) {
		const p = pointAt(way, 140);
		return { position: { x: p.x, y: 16, z: p.z }, orientation: aim(p.yaw, 0.02) };
	}
	const plain = layout.streets.filter((s) => s.median === 0 && s.width < 30 && s.to - s.from > 300);
	// The plain street nearest the middle of the city, and the longest one.
	const middle = [...plain].sort((a, b) => Math.abs(a.at) - Math.abs(b.at))[0];
	const longest = [...plain].sort((a, b) => b.to - b.from - (a.to - a.from))[0];
	const along = (s: (typeof plain)[number], d: number, side: number, y: number, pitch: number) => {
		const yaw = s.axis === 'x' ? Math.PI / 2 : 0;
		const u = s.from + d;
		const v = s.at + side;
		return s.axis === 'x'
			? { position: { x: u, y, z: v }, orientation: aim(yaw, pitch) }
			: { position: { x: v, y, z: u }, orientation: aim(yaw, pitch) };
	};
	if (at === 'canyon' && middle) return along(middle, (middle.to - middle.from) * 0.4, 3, 9, 0.05);
	if (at === 'vanish' && longest) return along(longest, 60, -4, 10, 0);
	if (at === 'lookup' && middle) return along(middle, (middle.to - middle.from) * 0.5, 0, 12, -0.6);
	if (at === 'aerial')
		return { position: { x: -420, y: 130, z: -160 }, orientation: aim(Math.PI / 2, 0.5) };
	if (at === 'lobby') {
		const lobbies = layout.buildings.filter((b) => b.archetype === 'lobby');
		const b = lobbies.sort(
			(p, q) => Math.hypot(p.lot.x0, p.lot.z0) - Math.hypot(q.lot.x0, q.lot.z0)
		)[0];
		if (!b) return undefined;
		// Down the street along one of its faces, 50 m short of the lot and turned a
		// little toward it: the first such spot with open street all the way to the drum.
		const { x0, x1, z0, z1 } = b.lot;
		const open = (x: number, z: number) =>
			!layout.buildings.some(
				(o) =>
					o !== b && x > o.lot.x0 - 1 && x < o.lot.x1 + 1 && z > o.lot.z0 - 1 && z < o.lot.z1 + 1
			);
		const r = Math.PI / 2,
			t = 0.3;
		const ways: [number, number, number, number, number][] = [
			// x, z of the spot; yaw; the corner of the lot it looks to.
			[x0 - 50, z0 - 9, r - t, x0, z0],
			[x1 + 50, z0 - 9, -r + t, x1, z0],
			[x0 - 9, z0 - 50, t, x0, z0],
			[x0 - 9, z1 + 50, Math.PI - t, x0, z1],
			[x0 - 50, z1 + 9, r + t, x0, z1],
			[x1 + 50, z1 + 9, -r - t, x1, z1],
			[x1 + 9, z0 - 50, -t, x1, z0],
			[x1 + 9, z1 + 50, Math.PI + t, x1, z1]
		];
		const clear = ([x, z, , cx, cz]: (typeof ways)[number]) => {
			for (let i = 0; i <= 20; i++)
				if (!open(x + ((cx - x) * i) / 20, z + ((cz - z) * i) / 20)) return false;
			return true;
		};
		const [x, z, yaw] = ways.find(clear) ?? ways[0]!;
		return { position: { x, y: 12, z }, orientation: aim(yaw, -0.06) };
	}
	return undefined;
}

/**
 * Where the street dressing packs the most breakables into one place (#224's
 * capture pose): a car at the middle of the most cars, poles and trees within
 * 10 m of it, on the street. Cheap enough for a debug pose, never run in play.
 */
export function breakablesSpot(layout: CityLayout): { x: number; z: number } {
	const found = dressCity(layout, { lowPower: false }).filter(
		(p) => p.y === 0 && breakKindOf(p.item)
	);
	let best = { score: -1, x: 0, z: 0 };
	for (const c of found) {
		if (breakKindOf(c.item) !== 'car') continue;
		const count = { car: 0, pole: 0, tree: 0, heap: 0 };
		for (const p of found) if (Math.hypot(p.x - c.x, p.z - c.z) < 10) count[breakKindOf(p.item)!]++;
		const score = Math.min(count.car, 3) + 2 * Math.min(count.pole, 2) + Math.min(count.tree, 1);
		if (score > best.score) best = { score, x: c.x, z: c.z };
	}
	return best;
}

export { FOOTBRIDGE_DECK };
// The city's boxes are built once, by layer, in core/world/city (#971 S1); these names stay for their readers.
export {
	BARRIER,
	carBoxes,
	hullBoxes,
	partBox,
	pilasterHidden,
	placementBoxes,
	postsByBox,
	PYLON,
	steps
};

/**
 * Collision boxes for the city: every building part (partBox: a cylinder or
 * a chamfer by its bounding box, a wedge with its slanted roof), the walkways, the highway and the signal gantries (#243),
 * the pilasters down the long walls, and last the hold's six slabs (street,
 * ceiling at the girders' underside, the walls; the window end's stands at the
 * frame's face). The abandoned cars, street and deck alike (#322), are boxes
 * too, so a Guardian or Battloid walks into one rather than through it; the
 * rest of the props, awnings and signs are too small to graze.
 *
 * `cars: false` (breakables standing, #413) leaves the cars out: a car that
 * breaks is run through and slows you (core/city/breakThrough), never a wall.
 *
 * A view of the city's one box set (core/world/city, #971 S1): its SOLID layers.
 */
export function cityProxies(
	layout: CityLayout,
	extraCars: readonly Placement[] = [],
	{
		cars = true,
		holdDress = true,
		endDoors = true,
		tramStairs = true,
		twinTracks = true
	}: SolidOptions = {}
): Box[] {
	return solidBoxes(cityWorld(layout, { extraCars, holdDress, endDoors, tramStairs, twinTracks }), {
		cars
	});
}

/** A box's half-size along world x and z: turned about +y only (the highway's spans). */
function extent(b: Box): [number, number] {
	const yaw = 2 * Math.atan2(b.orientation.y, b.orientation.w);
	const c = Math.abs(Math.cos(yaw)),
		s = Math.abs(Math.sin(yaw));
	return [c * b.half.x + s * b.half.z, s * b.half.x + c * b.half.z];
}

const CELL = 100;
/**
 * How far past its cell a cell's graze reaches: the craft's radius and more
 * than a step at boost (320 m/s is about 5 m a step). A longer step (a
 * teleport, a reset) falls back to sweeping everything.
 */
const REACH = 30;

export interface CityCollider {
	/** The graze for the grid cell `p` stands in, built once and kept. */
	near(p: Vec3): Graze;
	readonly graze: Graze;
	/** The boxes it sweeps, the buildings' parts first (#454 brings a fallen one's down in place). */
	readonly proxies: readonly Box[];
}

/**
 * The SDF-1's graze, against the city. Hundreds of boxes are too many to
 * sweep every step, so each grid cell gets its own graze over the boxes
 * within reach of it, made the first time a craft is there and kept. The
 * hold's slabs enclose everything, so they would defeat any early-out: they
 * are their own graze, run only when the craft is near a wall, floor or
 * ceiling.
 */
export function cityCollider(
	layout: CityLayout,
	tuning: GrazeTuning,
	extraCars: readonly Placement[] = [],
	solid: SolidOptions = {}
): CityCollider {
	const { cars = true, ...options } = solid;
	const world = cityWorld(layout, { ...options, extraCars });
	return colliderOver(solidBoxes(world, { cars }), tuning, world);
}

/**
 * `cityCollider` over boxes already made: a view of the city's box set
 * (core/world/city solidBoxes, #971 S1), the slabs that close `world` in last:
 * the hold's six, or an open place's floor alone (#2806).
 */
export function colliderOver(
	proxies: readonly Box[],
	tuning: GrazeTuning,
	world: Pick<CityWorld, 'bounds' | 'slabs'>
): CityCollider {
	const { bounds } = world;
	const slabs = proxies.length - world.slabs;
	const solids = proxies.slice(0, slabs);
	const hold = createGraze(proxies.slice(slabs), tuning);
	const everything = createGraze(solids, tuning);
	const cells = new Map<number, Graze>();
	const cellOf = (x: number, z: number) =>
		(Math.floor(x / CELL) + 1000) * 4096 + (Math.floor(z / CELL) + 1000);
	const near = (p: Vec3): Graze => {
		const key = cellOf(p.x, p.z);
		let graze = cells.get(key);
		if (!graze) {
			const cx = Math.floor(p.x / CELL) * CELL;
			const cz = Math.floor(p.z / CELL) * CELL;
			const mine = solids.filter((b) => {
				const [ex, ez] = extent(b);
				return (
					b.center.x + ex >= cx - REACH &&
					b.center.x - ex <= cx + CELL + REACH &&
					b.center.z + ez >= cz - REACH &&
					b.center.z - ez <= cz + CELL + REACH
				);
			});
			graze = createGraze(mine, tuning);
			cells.set(key, graze);
		}
		return graze;
	};
	// Inside the hold (by the craft's radius and a margin) no slab can touch it.
	const clear = (p: Vec3, r: number) => bounds.inside(p, r);
	const graze: Graze = (previous, next, dtMs, shape) => {
		const a = previous.position;
		const b = next.position;
		const reach = shape ? shapeReach(shape) : tuning.radius;
		const step = Math.hypot(b.x - a.x, b.z - a.z);
		const solid = step < REACH - reach - 1 ? near(a) : everything;
		const first = solid(previous, next, dtMs, shape);
		const r = reach + 1;
		if (clear(a, r) && clear(first.state.position, r)) return first;
		const walls = hold(previous, first.state, dtMs, shape);
		const result = walls.contact ? walls : first;
		return contain(
			result,
			shape ? shapeExtent(shape, result.state.orientation) : tuning.radius,
			bounds
		);
	};
	return { near, graze, proxies };
}

/**
 * The safety net (#295): whatever got it there, a craft outside its place's
 * bounds (the hold, or an open place's own ground) is put back just inside the
 * nearest surface in the same step, heading and speed kept. Silently: the gap
 * is ours, so the correction is no contact of its own and costs no shield; a
 * contact the sweep found passes on unchanged.
 */
export function contain(
	result: GrazeResult,
	radius: number | Vec3,
	bounds: WorldBounds
): GrazeResult {
	const p = result.state.position;
	// A shape (#721) reaches its own way along each axis; the sphere, the same way along all.
	// The tunnel's air too (#671): a craft in it is inside, never lifted through the street.
	const back = bounds.clamp(p, radius);
	if (back === p) return result;
	return { state: { ...result.state, position: back }, contact: result.contact };
}

export function createCityGraze(
	layout: CityLayout,
	tuning: GrazeTuning,
	extraCars: readonly Placement[] = [],
	solid: SolidOptions = {}
): Graze {
	return cityCollider(layout, tuning, extraCars, solid).graze;
}

/** What of the street is solid to a craft. */
export interface SolidOptions {
	/** The parked and jammed cars as boxes (false while the street breaks, #413; true with `?breakables=off`). */
	readonly cars?: boolean;
	/** The hold's dressing (#670): standard; false with `?holddress=off`. */
	readonly holdDress?: boolean;
	/** The closed doors where the roads meet the walls (#863): standard; false with `?enddoors=off`. */
	readonly endDoors?: boolean;
	/** Each tram station's stair from the street (#932): standard; false only to compare with the world before it. */
	readonly tramStairs?: boolean;
	/** The tram's two tracks (#1016): standard; false only to compare with the world before it. */
	readonly twinTracks?: boolean;
}

/** `postsByBox`'s boxes alone. */
export function postBoxes(placements: readonly Placement[]): Box[] {
	return [...postsByBox(placements).keys()];
}

/**
 * The foot world with a fallen prop's box gone (#412): once a lamp, sign or
 * tree is knocked down (by the craft, a round, a missile) the pilot walks
 * over the spot, never into a wall where it stood. `posts` are the boxes the
 * world was built with (`postsByBox`); `isDown` asks the street's breakables.
 */
export function standingPosts(
	world: FootWorld,
	posts: ReadonlyMap<Box, Placement>,
	isDown: (p: Placement) => boolean,
	lying?: (x: number, z: number, reach: number) => readonly Box[]
): FootWorld {
	const out: Box[] = [];
	return {
		...world,
		near(x, z, reach, y0, y1) {
			const all = world.near(x, z, reach, y0, y1);
			out.length = 0;
			for (const b of all) {
				const p = posts.get(b);
				if (!p || !isDown(p)) out.push(b);
			}
			// A fallen tree lies where it fell (#485): its trunk is in the way there instead.
			if (lying)
				for (const b of lying(x, z, reach))
					if (b.center.y - b.half.y <= y1 && b.center.y + b.half.y >= y0) out.push(b);
			return out;
		}
	};
}
