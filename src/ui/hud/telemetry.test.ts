import { describe, expect, it } from 'vitest';
import { BOOT_MS, createTelemetry, pickTelemetry, telemetryPhase } from './telemetry';

describe("the Veritech's telemetry, cockpit only (#552)", () => {
	it('hides on foot by default; ?telemetry=always keeps it as before', () => {
		expect(pickTelemetry('')).toBe(true);
		expect(pickTelemetry('?telemetry=on')).toBe(true);
		expect(pickTelemetry('?telemetry=always')).toBe(false);
		expect(pickTelemetry('?telemetry=ALWAYS ')).toBe(false);
	});

	it('reads off on foot, boots on the way back in, then reads on', () => {
		expect(telemetryPhase(true, null)).toBe('off');
		expect(telemetryPhase(true, 10)).toBe('off');
		expect(telemetryPhase(false, null)).toBe('on');
		expect(telemetryPhase(false, 0)).toBe('boot');
		expect(telemetryPhase(false, BOOT_MS - 1)).toBe('boot');
		expect(telemetryPhase(false, BOOT_MS)).toBe('on');
	});

	function rig(hide = true) {
		let t = 0;
		const body = { dataset: {} as Record<string, string | undefined> };
		const tel = createTelemetry(body, { hide, now: () => t });
		return { tel, body, at: (ms: number) => (t = ms) };
	}

	it('starts on with no boot: the run opens in the cockpit', () => {
		const { tel, body } = rig();
		expect(tel.update(false)).toBe(true);
		expect(body.dataset['telemetry']).toBe('on');
	});

	it('goes dark the frame the pilot is out, and boots up on getting back in', () => {
		const { tel, body, at } = rig();
		tel.update(false);
		at(1000);
		expect(tel.update(true)).toBe(false);
		expect(body.dataset['telemetry']).toBe('off');
		at(5000);
		expect(tel.update(true)).toBe(false);
		at(6000);
		// Shown at once, booting: the bars and marker are there, flickering up.
		expect(tel.update(false)).toBe(true);
		expect(body.dataset['telemetry']).toBe('boot');
		at(6000 + BOOT_MS - 1);
		tel.update(false);
		expect(body.dataset['telemetry']).toBe('boot');
		at(6000 + BOOT_MS);
		tel.update(false);
		expect(body.dataset['telemetry']).toBe('on');
	});

	it('a pilot out from the first frame boots on boarding', () => {
		const { tel, body, at } = rig();
		expect(tel.update(true)).toBe(false);
		at(200);
		expect(tel.update(false)).toBe(true);
		expect(body.dataset['telemetry']).toBe('boot');
	});

	it('with ?telemetry=always it is always on, on foot too', () => {
		const { tel, body } = rig(false);
		expect(tel.update(true)).toBe(true);
		expect(tel.update(false)).toBe(true);
		expect(body.dataset['telemetry']).toBe('on');
	});
});
