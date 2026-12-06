/** Body-local signed rotation commands, plus a retained throttle fraction in [0, 1]. */
export interface InputIntent {
	pitch: number;
	yaw: number;
	roll: number;
	throttle: number;
	boost: boolean;
}
