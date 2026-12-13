/**
 * Gives number fields a DOUBLE representation from birth, keeping their values.
 *
 * V8 lays a field out the way its first values were: a field that has only ever held whole numbers (an urbanity of
 * exactly 1, a bustle of 1) is a Smi field, and the first fraction written into it rewrites the object's map — and
 * every optimized function that read the object is thrown away and recompiled. Measured (Nagoya 8:00 in cab, 30
 * km/h): the eye enters a district of bustle 0.9 some 42 s into the drive; ~35 functions of the street and the
 * platforms are deoptimized in one frame ("not a Smi", then "wrong map" / "dependent prototype chain changed") and
 * Passengers.update runs 0.4–2 ms for a second while they recompile. Once per session, wherever the first fraction
 * arrives.
 *
 * Writing a fraction and the value back at construction makes that change happen before any code is optimized.
 * The values afterwards are exactly the ones the object had (the same number, now stored as a double).
 */
export function doubleFields<T extends object>(o: T, keys: readonly (keyof T)[]): T {
  const w = o as Record<keyof T, unknown>
  for (const k of keys) {
    const v = w[k]
    w[k] = 0.5
    w[k] = v
  }
  return o
}
