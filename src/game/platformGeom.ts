/**
 * The platform footprint, as plain numbers.
 *
 * It lived in City.ts, which is the right owner — but City imports three,
 * the canvas texture makers and half the world, so nothing that runs under
 * node's test runner could read the one set of numbers every platform test
 * needs. The values moved here unchanged and City re-exports them: there is
 * still exactly ONE footprint (AGENTS.md, rule 7), it is just reachable now.
 *
 * Station-local units, in City's own frame: `inner`/`outer` are lateral
 * distances from the track centreline on the door side, `len` runs along the
 * direction of travel centred on the station marker, `top` is the walking
 * surface above the rail head.
 */
export const PLATFORM_GEOM: { readonly top: number; readonly inner: number; readonly outer: number; readonly len: number } = {
  top: 1.2,
  inner: 3,
  outer: 14,
  len: 70,
}
