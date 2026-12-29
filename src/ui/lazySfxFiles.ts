// Every sound the game fetches only where it is needed, by file name (#570):
// the city's bed and breaks, the car alarms, the glass, the footsteps and the
// doors, the blast doors (#658), the trams' run (#1016), the driven car (#810), the fighter's landing gear (#1513, #1838), the gun pod's brass (#2310), the fires on Earth (#3452), the sandstorm's wind on Earth (#3464). Their modules load lazily in play (main.ts), so the audio check, which
// never leaves space, would otherwise never learn their built URLs. Imported
// only by the check's probe (engineAudio AudioProbe.lazyFiles).
import { BED, CITY_URLS } from './cityAudio';
import { ALARM_URLS } from './carAlarmAudio';
import { ARMOUR_CHANGE_URLS } from './armourChangeAudio';
import { MINE_URLS } from './mineAudio';
import { BLAST_URLS } from './blastDoorAudio';
import { REPAIR_URLS } from './repairAudio';
import { BEACON_URLS } from './beaconAudio';
import { DOOR_URLS } from './doorAudio';
import { driveUrls } from './driveAudio';
import { ARMOUR_JETS_URLS } from './armourJetsAudio';
import { FIRE_URLS } from './fireAudio';
import { GEAR_URLS } from './gearAudio';
import { SHELL_URLS } from './casingsAudio';
import { SHOP_URLS } from './shopAudio';
import { glassFiles } from './glassAudio';
import { STEP_URLS } from './stepAudio';
import { SWING_DOOR_URLS } from './swingDoorAudio';
import { TRAM_URLS } from './tramAudio';
import { WIND_URLS } from './windAudio';

type Urls = { readonly ogg: string | null; readonly aac: string | null };

/** `name.ogg` and `name.m4a` for each sound, as the check's judge names them. */
export function byFileName(sounds: Readonly<Record<string, Urls>>): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [name, { ogg, aac }] of Object.entries(sounds)) {
		if (ogg) out[`${name}.ogg`] = ogg;
		if (aac) out[`${name}.m4a`] = aac;
	}
	return out;
}

export function lazySfxFiles(): Record<string, string> {
	return byFileName({
		city_ambiance_loop: BED,
		...CITY_URLS,
		...ALARM_URLS,
		...Object.fromEntries(glassFiles().map(({ name, ogg, aac }) => [name, { ogg, aac }])),
		...STEP_URLS,
		...DOOR_URLS,
		...SWING_DOOR_URLS,
		...BLAST_URLS,
		...REPAIR_URLS,
		...BEACON_URLS,
		...TRAM_URLS,
		// The Cyclone armour's back jets on Earth (#3449).
		...ARMOUR_JETS_URLS,
		...driveUrls(),
		// The gear's own clip; its tire squeals are the driven car's, above.
		landing_gear: GEAR_URLS.landing_gear,
		...FIRE_URLS,
		...WIND_URLS,
		...ARMOUR_CHANGE_URLS,
		...MINE_URLS,
		...SHOP_URLS,
		...SHELL_URLS
	});
}
