/**
 * A deep copy of plain data. Not `structuredClone`, which older TV browsers lack (LG webOS up to
 * 23 runs Chrome 79 to 94; it arrived in Chrome 98). The game state is plain JSON anyway: it travels
 * over MQTT and into storage as JSON. So a `Map`, `Set`, `Date` or function must never go into it,
 * and fields set to `undefined` are dropped, the same as on the way to a controller.
 */
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))
