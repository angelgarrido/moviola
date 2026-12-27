// Fills in what older TV browsers lack and our dependencies still call. LG webOS up to 23 runs
// Chrome 79 to 94. Our own code avoids these instead (see clone.ts); this is only for code we can't change.

/**
 * `Array.prototype.at` arrived in Chrome 92. mqtt.js calls `packets.at(-1)` after every subscribe;
 * without it the subscribe callback gets a TypeError and the screen shows «Sin conexión» while connected.
 */
export function fillArrayAt(proto: any = Array.prototype) {
	if (typeof proto.at === 'function') return
	Object.defineProperty(proto, 'at', {
		configurable: true,
		writable: true,
		value(this: ArrayLike<unknown>, index: number) {
			const whole = Math.trunc(index) || 0
			const position = whole < 0 ? this.length + whole : whole
			return position >= 0 && position < this.length ? this[position] : undefined
		},
	})
}

fillArrayAt()
