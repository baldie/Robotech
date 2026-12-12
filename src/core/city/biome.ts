import { clamp, type Vec3 } from '../math';
import { createGraze, type Graze, type GrazeResult, type GrazeTuning } from '../collision/graze';
import { box, shapeExtent, shapeReach, type Box } from '../collision/proxy';
import type { FootWorld } from '../onfoot/world';
import type { SpawnPose } from '../sdf1';
import {
	CITY,
	overhangs,
	PILASTER,
	pilasters,
	WINDOW_DEPTH,
	type CityLayout,
	type Part
} from './layout';
import { breakKindOf, TRUNK } from './breakables';
import { dressCity, deckCars, parkedCars, type Placement } from './dressing';
import { evacuate } from './evacuation';
import { depotsOf } from '../depot/depots';
import { pointAt } from './ways';
import { missMacross } from './billboard';
import { cassetteSites } from '../cassette/sites';
import { shopBoard } from '../cassette/boards';
import { itemSize } from './kits';
import { levelsOf, OVERPASS, TRAM, type Ramp } from './levels';
import { holdDress, holdDressSolids } from './holdDress';
import { hullDepth, hullFaces, type Hull } from './hull';
import { FOOTBRIDGE_DECK, highwaySlab } from './decks';

/**
 * Where the city run starts: over the boulevard at the far end from the
 * window wall, well above the roofs, flying toward the glass and the battle.
 * `?at=` picks a debug pose, like the space run's: `street` down in the
 * boulevard's lanes at Guardian height, `window` on the esplanade facing the
 * window wall, `highway` back along the elevated highway facing its curve,
 * `levels` down a street toward a road ramp and its terrace, `cut` down a cut
 * toward its road bridge, and `tram` along
 * the tram's street (#297, with the levels on), `deck` low over the
 * highway's road at Guardian height toward the cars left on it, `roofline` a fighter's
 * height over the roofs by the boulevard (#337), `bridge`
 * high down a cut toward its road bridge, at a fighter's height over the
 * roofs of the cut (#322, the levels on), `roofs` (the default) over the roofs, `wall`
 * and `wallnear` facing the hold walls (#359), `holdwall` low along the -z wall and
 * `holdceiling` high, nose up at the ceiling (#670), `breakables` a street corner thick with cars and poles (#224), `billboard` down the boulevard toward the Miss Macross billboard (#271), `records` and `radio` toward the record store's and the radio shop's rooftop billboards (#690), `reach` across the street from the record store's door (#701), `backtowall` a Battloid with its back to that door (#864), `backtohull` one with its back to the +z hull wall (#954). `streetback` and `rooflineback` are
 * `street` and `roofline` turned the other way (#334). `slant` off a slanted
 * roof's low side, level with the air over it (#793).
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
	if (at === 'street') {
		const lane = boulevard.at + boulevard.median / 2 + (boulevard.width - boulevard.median) / 4;
		// Forward of any signal gantry overhead or just behind, which would fill the chase camera's view.
		let x = CITY.x0 + 260;
		while (layout.gantries.some((g) => g.x0 > x - 70 && g.x0 < x + 31)) x += 10;
		return back
			? { position: { x: x + 380, y: 16, z: lane }, orientation: { x: 0, y: -half, z: 0, w: half } }
			: { position: { x, y: 16, z: lane }, orientation };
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
	if (at === 'depotrack') {
		// Capture pose (#756, with Repair on): the first depot's rack and its repair kit,
		// from 9 m up the street and a little above, a touch off to one side of the fighter.
		const d = depotsOf(layout)[0];
		if (d) {
			const from = 9,
				height = d.rack.y + 3.2;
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
			const tx = air ? cx : front.x,
				tz = air ? cz : front.z;
			const yaw = Math.atan2(-d.out.x, -d.out.z);
			const pitch = Math.atan2(height - (air ? d.ground + 9 : d.ground + 4), from);
			return {
				position: { x: tx + d.out.x * from, y: height, z: tz + d.out.z * from },
				orientation: aim(yaw, pitch)
			};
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
	if (at === 'breakables') {
		// Capture pose (#224): a street corner with cars, poles and a tree close together, from 24 m back at a Guardian's eye.
		const spot = breakablesSpot(layout);
		return {
			position: { x: spot.x - 100, y: 7, z: spot.z },
			orientation: { x: 0, y: half, z: 0, w: half }
		};
	}
	const hw = layout.highway;
	if (at === 'highway' && hw) {
		// Capture pose (#243): back along the highway's first street, above its deck, the curve ahead.
		const curve = hw.spans.filter((s) => Math.abs(Math.sin(2 * s.yaw)) > 0.2);
		const mid = curve[Math.floor(curve.length / 2)] ?? hw.spans[0]!;
		return { position: { x: mid.x - 200, y: hw.y + 30, z: hw.spans[0]!.z }, orientation };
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
		const board = sites && shopBoard(layout, at === 'records' ? sites.store : sites.stereo, at);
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
		// record store's door, 12 m out, so the chase seat would sit inside the store.
		const store = cassetteSites(layout)?.store;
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
		// store's door, facing it, with the tape in reach.
		const store = cassetteSites(layout)?.store;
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
	if (at === 'shopfront') {
		// Capture pose (#784): off the radio shop's pavement, 28 m out from its door, stood as a Battloid, looking at its fascia.
		const stereo = cassetteSites(layout)?.stereo;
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
		const count = { car: 0, pole: 0, tree: 0 };
		for (const p of found) if (Math.hypot(p.x - c.x, p.z - c.z) < 10) count[breakKindOf(p.item)!]++;
		const score = Math.min(count.car, 3) + 2 * Math.min(count.pole, 2) + Math.min(count.tree, 1);
		if (score > best.score) best = { score, x: c.x, z: c.z };
	}
	return best;
}

export { FOOTBRIDGE_DECK };

const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box =>
	box(
		{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
	);

/**
 * A building part's collision box: its rect from y0 to y1, a cylinder or a
 * chamfer by its bounding box. A wedge's box keeps its slant (#793), so the
 * air over a slanted roof is air to rounds, marks, landings and the sweep,
 * not the top storey of a flat-roofed box.
 */
export function partBox(p: Part): Box {
	const b = span(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1);
	if (p.shape === 'wedge' && p.slope && p.slope.drop > 0)
		b.slope = {
			axis: p.slope.side[0] === 'x' ? 'x' : 'z',
			sign: p.slope.side[1] === '0' ? -1 : 1,
			drop: Math.min(p.slope.drop, p.y1 - p.y0)
		};
	return b;
}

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
 */
export function cityProxies(
	layout: CityLayout,
	extraCars: readonly Placement[] = [],
	{ cars = true, holdDress: dressed = true }: SolidOptions = {}
): Box[] {
	const out: Box[] = [];
	for (const b of layout.buildings) for (const p of b.parts) out.push(partBox(p));
	// A footbridge from its deck's underside as drawn (render/city/build bridge(), #721) up over its rails.
	for (const b of layout.bridges)
		out.push(span(b.x0, b.x1, b.y - FOOTBRIDGE_DECK, b.y + 1.5, b.z0, b.z1));
	out.push(...highwayBoxes(layout), ...gantryBoxes(layout), ...levelBoxes(layout));
	if (cars) out.push(...carBoxes(layout), ...placementBoxes(extraCars));
	const { z0, z1, ceiling } = CITY;
	for (const x of pilasters()) {
		// Not inside the hull (#672): it stands in front of the wall there, and is solid itself.
		if (!pilasterHidden(layout.hull, 'south', x))
			out.push(span(x - PILASTER.half, x + PILASTER.half, 0, ceiling, z0, z0 + PILASTER.depth));
		if (!pilasterHidden(layout.hull, 'north', x))
			out.push(span(x - PILASTER.half, x + PILASTER.half, 0, ceiling, z1 - PILASTER.depth, z1));
	}
	if (layout.hull) out.push(...hullBoxes(layout.hull));
	// The hold's dressing (#670): what stands out of the walls, and what hangs below the girders.
	if (dressed)
		for (const e of holdDressSolids(holdDress(layout)))
			out.push(span(e.x0, e.x1, e.y0, e.y1, e.z0, e.z1));
	out.push(...holdSlabs());
	return out;
}

/** How high the highway's barriers stand over its deck (render/city/build draws them). */
export const BARRIER = 1.2;
/** A highway pylon's half-width. */
export const PYLON = 1.5;

/** A highway barrier's width (render/city/build draws them 0.5 m at each edge of the deck). */
const BARRIER_WIDTH = 0.5;

/**
 * The highway (#243): each deck span a road slab (deck underside to road
 * surface) turned to its heading, with a barrier box along each edge standing
 * BARRIER above it, and each pylon a column from the street to the deck. The
 * Guardian stands on the road, not the barrier tops, and walks into the
 * barriers and the columns like any wall.
 */
function highwayBoxes(layout: CityLayout): Box[] {
	const hw = layout.highway;
	if (!hw) return [];
	const y0 = hw.y - hw.depth;
	const out: Box[] = [];
	for (const s of hw.spans) {
		const yaw = { x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) };
		const at = (across: number) => ({
			x: s.x + across * Math.cos(s.yaw),
			z: s.z - across * Math.sin(s.yaw)
		});
		out.push(highwaySlab(hw, s));
		for (const side of [-1, 1]) {
			const c = at(side * (hw.width / 2 - BARRIER_WIDTH / 2));
			out.push(
				box(
					{ x: c.x, y: hw.y + BARRIER / 2, z: c.z },
					{ x: BARRIER_WIDTH / 2, y: BARRIER / 2, z: s.length / 2 },
					yaw
				)
			);
		}
	}
	for (const p of hw.pylons)
		out.push(span(p.x - PYLON, p.x + PYLON, 0, y0, p.z - PYLON, p.z + PYLON));
	return out;
}

/**
 * Every abandoned car (dressing.ts parkedCars): its baked footprint and
 * height, turned to its heading, standing on its street or deck. One box a
 * car, in parkedCars' order, so a car knocked over later (#224) takes its box
 * with it. A fighter flying the street at 16 m clears them all; below about
 * 10 m it grazes them like any kerb.
 */
export function carBoxes(layout: CityLayout): Box[] {
	return placementBoxes(parkedCars(layout));
}

/** The boxes of cars placed beside the layout's (#336's jams), by the same rule. */
export function placementBoxes(cars: readonly Placement[]): Box[] {
	return cars.map((c) => {
		const [w, h, d] = itemSize(c.item);
		return box(
			{ x: c.x, y: c.y + h / 2, z: c.z },
			{ x: w / 2, y: h / 2, z: d / 2 },
			{ x: 0, y: Math.sin(c.yaw / 2), z: 0, w: Math.cos(c.yaw / 2) }
		);
	});
}

/** Each signal gantry's beam, and its posts from the street up to it. */
function gantryBoxes(layout: CityLayout): Box[] {
	const out: Box[] = [];
	for (const g of layout.gantries) {
		out.push(span(g.x0, g.x1, g.y0, g.y1, g.z0, g.z1));
		const x = (g.x0 + g.x1) / 2;
		for (const z of g.posts) out.push(span(x - 0.4, x + 0.4, 0, g.y0, z - 0.4, z + 0.4));
	}
	return out;
}

/**
 * The levels (#297): each terrace and deck solid from the street up, each road
 * bridge's slab, each ramp and flight of stairs as a staircase of boxes one
 * riser apart (a Guardian climbs a riser, and a whole flight's rise within its
 * legs' reach stays under its step), and the tram's beam, pylons and stations.
 * The train itself is no box: see `Tram` (levels.ts).
 */
function levelBoxes(layout: CityLayout): Box[] {
	const lv = levelsOf(layout);
	const out: Box[] = [];
	for (const t of lv.terraces) out.push(span(t.x0, t.x1, 0, t.y, t.z0, t.z1));
	for (const o of lv.overpasses) out.push(span(o.x0, o.x1, o.y - OVERPASS.depth, o.y, o.z0, o.z1));
	for (const r of lv.ramps) out.push(...steps(r));
	const tram = lv.tram;
	if (tram) {
		const { y, z } = tram;
		const half = TRAM.beam / 2;
		const under = y - TRAM.depth;
		out.push(span(tram.x0, tram.x1, under, y, z - half, z + half));
		for (const x of tram.pylons) {
			out.push(span(x - TRAM.pylon, x + TRAM.pylon, 0, under, z - TRAM.pylon, z + TRAM.pylon));
			out.push(span(x - 1, x + 1, under - 1.4, under, z - 3, z + 3));
		}
		const edge = half + 0.3;
		for (const s of tram.stations) {
			out.push(span(s.x0, s.x1, y - 1, y + TRAM.floor, z + edge, z + edge + TRAM.platform));
			out.push(span(s.x0, s.x1, y - 1, y + TRAM.floor, z - edge - TRAM.platform, z - edge));
			const roof = y + TRAM.canopy;
			out.push(
				span(
					s.x0 + 2,
					s.x1 - 2,
					roof,
					roof + 0.6,
					z - edge - TRAM.platform,
					z + edge + TRAM.platform
				)
			);
		}
	}
	return out;
}

/**
 * A ramp's or a flight's staircase: one box per riser, from the street up to
 * that step's top, each covering its own run along the climb. Stairs are drawn
 * as exactly these steps; a road ramp is drawn smooth over them.
 */
export function steps(r: Ramp): Box[] {
	const n = Math.max(1, Math.ceil((r.y1 - r.y0) / r.riser - 1e-9));
	const alongX = r.high[0] === 'x';
	const up = r.high[1] === '1';
	const a = alongX ? r.x0 : r.z0;
	const b = alongX ? r.x1 : r.z1;
	const run = (b - a) / n;
	const out: Box[] = [];
	for (let k = 0; k < n; k++) {
		const top = r.y0 + ((k + 1) * (r.y1 - r.y0)) / n;
		const s0 = up ? a + k * run : b - (k + 1) * run;
		const s1 = s0 + run;
		out.push(alongX ? span(s0, s1, 0, top, r.z0, r.z1) : span(r.x0, r.x1, 0, top, s0, s1));
	}
	return out;
}

/** Whether the pilaster at x on a long wall stands inside the hull (#672): neither drawn nor solid. */
export function pilasterHidden(
	hull: Hull | null | undefined,
	wall: 'south' | 'north',
	x: number
): boolean {
	return (
		!!hull && [x - PILASTER.half, x + PILASTER.half].some((px) => hullDepth(hull, wall, px) > 0.5)
	);
}

/**
 * The hull's corners and bulges (#672), solid: a box behind each piece of
 * its face, from the street to the ceiling, turned to the piece and deep
 * enough to reach back past the wall, so a craft at any speed grazes the face
 * and the pieces overlap where the face bends.
 */
export function hullBoxes(hull: Hull): Box[] {
	const out: Box[] = [];
	const { ceiling } = CITY;
	for (const f of hullFaces(hull)) {
		const sign = f.wall === 'south' ? -1 : 1;
		for (let i = 1; i < f.points.length; i++) {
			const a = f.points[i - 1]!,
				b = f.points[i]!;
			if (a.depth < 0.01 && b.depth < 0.01) continue;
			const l = Math.hypot(b.x - a.x, b.z - a.z);
			const ux = (b.x - a.x) / l,
				uz = (b.z - a.z) / l;
			// Behind the face: away from the city, which lies to +z of the south wall's faces.
			let nx = uz,
				nz = -ux;
			if (nz * sign < 0) {
				nx = -nx;
				nz = -nz;
			}
			const deep = Math.max(a.depth, b.depth) + 30;
			const yaw = Math.atan2(ux, uz);
			out.push(
				box(
					{
						x: (a.x + b.x) / 2 + (nx * deep) / 2,
						y: ceiling / 2,
						z: (a.z + b.z) / 2 + (nz * deep) / 2
					},
					{ x: deep / 2, y: ceiling / 2, z: l / 2 + 1 },
					{ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
				)
			);
		}
	}
	return out;
}

const SLAB = 60;
function holdSlabs(): Box[] {
	const t = SLAB;
	const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
	const end = x1 - WINDOW_DEPTH;
	return [
		span(x0 - t, x1 + t, -t, 0, z0 - t, z1 + t),
		span(x0 - t, x1 + t, ceiling - girderDepth, ceiling + t, z0 - t, z1 + t),
		span(x0 - t, x0, 0, ceiling, z0 - t, z1 + t),
		span(end, end + t, 0, ceiling, z0 - t, z1 + t),
		span(x0, end, 0, ceiling, z0 - t, z0),
		span(x0, end, 0, ceiling, z1, z1 + t)
	];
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
	const proxies = cityProxies(layout, extraCars, solid);
	const slabs = proxies.length - 6;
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
	// Inside this box (by the craft's radius and a margin) no slab can touch it.
	const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
	const clear = (p: Vec3, r: number) =>
		p.x > x0 + r &&
		p.x < x1 - WINDOW_DEPTH - r &&
		p.z > z0 + r &&
		p.z < z1 - r &&
		p.y > r &&
		p.y < ceiling - girderDepth - r;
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
		return contain(result, shape ? shapeExtent(shape, result.state.orientation) : tuning.radius);
	};
	return { near, graze, proxies };
}

/**
 * The safety net (#295): whatever got it there, a craft outside the hold is
 * put back just inside the nearest surface in the same step, heading and speed
 * kept. Silently: the gap is ours, so the correction is no contact of its own
 * and costs no shield; a contact the sweep found passes on unchanged.
 */
export function contain(result: GrazeResult, radius: number | Vec3): GrazeResult {
	const p = result.state.position;
	const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
	// A shape (#721) reaches its own way along each axis; the sphere, the same way along all.
	const r = typeof radius === 'number' ? { x: radius, y: radius, z: radius } : radius;
	const x = clamp(p.x, x0 + r.x, x1 - WINDOW_DEPTH - r.x);
	const y = clamp(p.y, r.y, ceiling - girderDepth - r.y);
	const z = clamp(p.z, z0 + r.z, z1 - r.z);
	if (x === p.x && y === p.y && z === p.z) return result;
	return { state: { ...result.state, position: { x, y, z } }, contact: result.contact };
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
}

/** A post's or a trunk's box for the pilot on foot, by kind: a tree's trunk is this tall at scale 1. */
const TRUNK_HEIGHT = 3;

/**
 * The street's poles and trees as boxes, for the pilot on foot (#412): a
 * person cannot knock over a lamp post or a tree, so each stops them, as a
 * car does. A pole by its post's footprint, a tree by its trunk. Each box
 * maps to its prop, so `standingPosts` can drop it once the prop is down.
 */
export function postsByBox(placements: readonly Placement[]): Map<Box, Placement> {
	const out = new Map<Box, Placement>();
	for (const p of placements) {
		const kind = breakKindOf(p.item);
		if (kind !== 'pole' && kind !== 'tree') continue;
		const [w, h, d] = itemSize(p.item);
		const r = kind === 'tree' ? TRUNK * p.scale : Math.min(w, d) * 0.5 * p.scale;
		const tall = kind === 'tree' ? TRUNK_HEIGHT * p.scale : h * p.scale;
		out.set(box({ x: p.x, y: p.y + tall / 2, z: p.z }, { x: r, y: tall / 2, z: r }), p);
	}
	return out;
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
