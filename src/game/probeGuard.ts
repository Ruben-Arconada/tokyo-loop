// ————————————————————————————————————————————————————————————————
// A change the PLAYER makes to the measured scene ends a running probe.
//
// A probe certifies a fixed scene (PROBE_SCENES: season, sky, hour, cab
// view). Pausing already abandoned it (Game.setPaused), but the Atmosphere
// panel does not pause — on purpose, it exists to watch the sky answer — and
// neither does the camera chip. Both stayed live through a probe: a tester
// who touched them got back a log labelled «winter + blizzard + 22:00, cab»
// that had been measured as something else, and the season or sky picked
// mid-run was saved as a preference the probe's restore never rewrote.
//
// The order is the point: the probe ends FIRST (endProbe puts back the scene
// from before the run), THEN the choice is applied, so what the tester picked
// is what stays on screen and in storage. The probe's own scene changes
// (startProbe/endProbe call setCameraMode and apply PROBE_SCENES directly)
// do not come through here, so they cannot cancel the run they belong to.
//
// Pure (no DOM, no WebGL) so it is tested under node; Game.ts cannot be.
// ————————————————————————————————————————————————————————————————

/** Runs a player's scene/camera change: ends the probe first if one is running, then applies. */
export function playerSceneChange(probeRunning: boolean, abortProbe: () => void, apply: () => void): void {
  if (probeRunning) abortProbe()
  apply()
}
