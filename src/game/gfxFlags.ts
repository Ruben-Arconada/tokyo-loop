import { isTesterMode } from '../tester.ts'
import { parseShadowStride } from './shadowRig.ts'
// ————————————————————————————————————————————————————————————————
// Graphics URL flags, read ONCE at startup.
//
// Every visual change of the release candidate ships behind a flag so it can
// be compared against the image it replaces and switched off one rung at a
// time if a device probe fails. They live together here for two reasons: a
// flag parsed in the middle of a builder is a flag nobody can list, and the
// performance log has to be able to say which ones were on — two laps driven
// under different flags are not the same experiment, however alike their
// numbers look.
//
// To add a flag: a field in `GfxFlags`, its shipped value in `GFX_DEFAULTS`,
// its parsing in `parseGfxFlags`. `activeGfxFlags()` then reports it in the
// PerfLog header by itself — it lists whatever differs from the defaults.
//
// Pure on purpose (no three, no DOM at import time): PerfLog imports it and
// PerfLog is exercised under node's own test runner.
// ————————————————————————————————————————————————————————————————

export interface GfxFlags {
  /** `?film=off` restores the original colours. `?film=grain` adds fine, stationary grain to the colour print. */
  readonly film: 'off' | 'on' | 'grain'
  /**
   * `?dpr=N` — forces the renderer's pixel ratio instead of the shipped rule
   * (`min(devicePixelRatio, 2)`). It exists to measure headroom: the same
   * probe at 2.6 on a phone that normally runs at 2 says how far the frame is
   * from the edge. A measuring tool, so it only answers in dev or tester mode;
   * `null` everywhere else, and `null` means "the shipped rule".
   */
  readonly dpr: number | null
  /**
   * `?warmup=off` skips the load-time program warm-up (see warmup.ts) and
   * leaves three to link every shader on its first draw, exactly as 0.2.3
   * did. It is the A/B for the dusk / tunnel / overcast hitches, and the
   * fuse if a device ever chokes on linking everything up front.
   */
  readonly warmup: boolean
  /**
   * `?occluder=legacy` restores the 0.2.3 opaque draw order: the cab drawn
   * LAST among the opaques (and fogged like any other basic material), the
   * sky dome wherever its material id happens to fall. Default: cab first,
   * sky last. The picture is the same either way — only what the GPU shades
   * and then throws away differs — so this flag exists to be measured, not
   * looked at: PerfLog laps with and without it, on a GPU without hidden
   * surface removal.
   */
  readonly occluder: boolean
  /** `?shadow=legacy` — the whole 0.2.3 shadow rig: ±300 box, far 3000, bias worth 4.5 world units, no texel snapping, no edge fade, and every caster of 0.2.3. The A/B for the shadow diet and the fitted box. */
  readonly shadowLegacy: boolean
  /** `?shadow=trunks` — tree trunks cast again (they are below a texel at the fitted box, so by default they do not). */
  readonly shadowTrunks: boolean
  /** `?shadow=nofences` turns this off: fences stop casting. They still cast by default — the team asked for an A/B capture before dropping them. */
  readonly shadowFences: boolean
  /** `?shadowStride=N` (2..8) — redraw the shadow map every Nth frame in the cab. 1 = every frame, the default: cadence stays off until a phone says otherwise. */
  readonly shadowStride: number
  /**
   * `?draw=legacy` submits everything at any distance, as 0.2.3 did: no name
   * board or level crossing is hidden once it sits past full fog. Default: on
   * (drawDistance.ts). The picture is the same either way — what gets hidden
   * is already drawn in pure fog colour — so this flag exists to be counted,
   * not looked at: `data-render-info` draws with and without it.
   */
  readonly drawDistance: boolean
  /**
   * `?terrain=lite` — the terrain shader's one-read variant (terrainMaterial.ts):
   * same palette and mean, less detail. The 'low' quality level takes it too.
   * An A/B for the fill cost of the three reads, and a rung of the fuse ladder.
   */
  readonly terrainLite: boolean
  /**
   * `?groundtone=off` — the ground without its per-district tone (WP-32,
   * zoneAmbience.ts `groundTone`): the same corridor grass on all thirty
   * stations, as before. The A/B for the zone gate and its own fuse rung.
   */
  readonly groundTone: boolean
  /**
   * `?seasons=legacy` — the seasons of the 0.2.4 release candidate: no spring
   * flecks or grade on the ground, summer's old 0.6 pull toward a mid green,
   * no seasonal tint on the sky and the same fair-weather clouds all year.
   * The blind test (ciego-0.2.4) had all seven judges swap spring and summer
   * at Takayama; this is the A/B for the fix (seasonLook.ts).
   */
  readonly seasons: 'rc' | 'legacy'
  /**
   * `?groundfar=legacy` — the ground's mid-scale mottle at full strength at
   * any distance. Default: it fades where the texture's footprint outgrows
   * what anisotropic filtering can resolve (terrainMaterial.ts), which is
   * what read as "water" on the far ground of the wide platform lens.
   */
  readonly groundFar: boolean
  /**
   * `?frame=legacy` — the 0.2.3 lens: a fixed 68° vertical field of view at
   * every aspect and no lens shift. Default 'fit': on screens wider than
   * 16:10 the windscreen is fitted to the gap the HUD leaves (framing.ts).
   * The LAST rung of the fuse ladder (acta C2), and the second run of every
   * probe, so the art can be measured on its own.
   */
  readonly frame: 'fit' | 'legacy'
  /**
   * `?light=legacy` — the whole 0.2.3 light: the clock's own sun path
   * (zenith at noon, azimuth 100 + 2t), the old keyframes, sky-blue hemisphere
   * with a 3 % bounce, sun and moon as TWO directionals, 256-px environment.
   * The A/B for LUZ-1 (sunPath.ts, DayNightCycle) and its last-resort fuse.
   */
  readonly lightLegacy: boolean
  /**
   * `?corridor=off` builds the ring without the railway corridor of 0.2.4
   * (Trackside.ts: fence, cable trough, ditch, hectometre posts). Not built
   * at all, so the world hash with it off is the hash without it.
   */
  readonly corridor: boolean
  /**
   * `?poles=legacy` lays the catenary masts and the utility poles exactly as
   * 0.2.3 did — through the slab and canopy of the stations on their side
   * (poleLayout.ts). Default: the instances in a platform's way are moved.
   * A fuse and an A/B for the CCTV captures; it changes the world hash, so
   * never compare a fingerprint taken with it against the reference table.
   */
  readonly poleClearance: boolean
  /**
   * `?stationkit=legacy` builds every station from the 0.2.3 platform pools,
   * as if no family file existed: no kit shell, nothing retired. The A/B for
   * each RC2 family train, and its fuse — honoured for everyone.
   */
  readonly stationKit: boolean
  /**
   * `?facade=legacy` puts back the 0.2.3 buildings: the stretched 256² window
   * grids, the near-black walls and the glowing landmark slabs. Default: the
   * metric facade shader (facadeShader.ts). A fuse and an A/B, honoured for
   * everyone — it changes materials only, never the world's data.
   */
  readonly facadeLegacy: boolean
  /**
   * `?hud=legacy` — the 0.2.3 HUD on a phone held sideways: two rows on top,
   * the tall left column, the printed lever scale always up, no dimming. The
   * landscape layout of WP-2H (style.css, last block) only applies while this
   * is on. A fuse, honoured for everyone; portrait and 4:3 are identical either way.
   */
  readonly hudLandscape: boolean
  /**
   * `?hudblur=legacy` keeps the chips' backdrop blur while the train runs, as
   * 0.2.3 did. By default a moving train drops it in the landscape HUD (and
   * the 'low' quality level drops it always): every blurred chip is a region
   * of the WebGL canvas the compositor re-blurs each frame. This is the A/B
   * the panel asked for, measured in PerfLog (`gapMs`), and the setting the
   * graphics comparison probes run under.
   */
  readonly hudBlurLegacy: boolean
  /**
   * `?houses=legacy` paints the house walls as 0.2.3 did: one 64² tile of two
   * dark windows stretched over every face. Default: the EDI-03 walls
   * (houseArt.ts) — a timber-and-plaster quiet variant and a rendered mid one,
   * laid out per bay and per storey. Texture and shader only, so the world
   * hash is the same either way. The A/B for the panel, and a fuse.
   */
  readonly houseArt: boolean
  /**
   * `?air=legacy` — the 0.2.3 fog: one flat density, no thinning with
   * height, no warm haze toward a low sun, and the sky's horizon band left
   * to its own keyframe instead of the fog's colour (atmosphere.ts). The sky
   * KEEPS its colour-space fix either way (acta, LUZ-3): that is a bug fix,
   * not a look, and the fuse ladder drops the haze without bringing back a
   * sky darker than the fog in front of it. Honoured for everyone.
   */
  readonly air: 'on' | 'legacy'
  /**
   * `?sky=lite` — the 0.2.3 clouds: flat white blobs tinted as one colour,
   * where the default lights a cumulus atlas with the real sun (top lit,
   * belly in shade). Same draw, same texture memory either way; the fuse
   * ladder's first rung (acta C2) and the A/B for WP-31. Honoured for
   * everyone.
   */
  readonly skyLite: boolean
  /**
   * `?boarding=off` leaves the six boarding marks (乗車位置) out of the common
   * railway layer of every kit station (stationKitRecipe.ts). They are in by
   * default — they mark where the passengers already queue — and this is
   * Rubén's veto switch for them (acta C10). Edge line, end fences and the
   * driver's name board stay either way.
   */
  readonly boardingMarks: boolean
  /**
   * `?hours=legacy` — the day of the 0.2.4 release candidate: its keyframe
   * table, no morning ground mist, and every lamp and window switching on
   * symmetrically around noon with `nightFactor`. Default: the hours that
   * order themselves (DayNightCycle `KEYFRAMES`, atmosphere `morningMist`,
   * sunPath `lampFactorAt`) — a cool, pale, misty morning, a neutral noon
   * under the deepest blue, a warm afternoon, a saturated orange sunset and
   * the lamps coming on a little before it. Light and air only: the world
   * hash is the same either way. The A/B for the blind hour test, and a fuse
   * honoured for everyone. `?light=legacy` still wins over it (0.2.3 whole).
   */
  readonly hours: 'on' | 'legacy'
  /**
   * `?scrub=legacy` plants the low scrub on mineral ground again, as the
   * release candidate did. By default a bush that lands in a mineral
   * district (zoneAmbience.ts `groundTone.mineral`) is dropped after its dice
   * are rolled: on paving, in the grey platform camera, a lone flattened lump
   * with no contact shadow read as a pale spindle floating over the ground
   * (blind test, Fukuoka). Changes the 'scrub' pool, so the world hash too.
   */
  readonly scrubOnMineral: boolean
  /**
   * `?soffit=legacy` — kit canopies without the platform's bounce light
   * (ArtKit.ts `makeArtKitSolidMaterial`, uKitBounce): the RC soffits, which
   * the monochrome platform camera crushed to black on the four dark
   * families. Uniform and shader only; the world hash is the same either way.
   */
  readonly soffitBounce: boolean
  /**
   * `?kitread=legacy` builds the station kit as the release candidate did,
   * without the blind test's readability fixes: the urban and youth canopies
   * as they read from under them, and Dōtonbori's blank end wall. Changes
   * the stationkit-urban and stationkit-youth groups.
   */
  readonly kitReading: boolean
  /**
   * `?cabnext=off` — the cab's next-stop LED without its 次は / NEXT label,
   * as in the RC (the start frame then shows 東京 on the board and YOKOHAMA
   * on the desk with nothing to say which is which).
   */
  readonly cabNextLabel: boolean
  /**
   * `?bridgecable=legacy` — the Rainbow Bridge's main cables as an unlit line
   * at full brightness at every hour: at night, past the fog, a loose white
   * streak in the sky with nothing around it (blind test, Dōtonbori).
   */
  readonly bridgeCableLegacy: boolean
  /**
   * `?cctv=legacy` — the RC's platform-camera filter, whose harder contrast
   * burnt blossom and sky to white and soffits to black (style.css).
   */
  readonly cctvLegacy: boolean
  /**
   * `?kanban=off` — the buildings without their shop signs (design meeting 2,
   * D2-1): no tategaki column on an edge, no band over the shop floor. The
   * signs are a layer of the SAME facade program (facadeShader.ts), switched
   * by a uniform, so the world hash and the program count are the same either
   * way. The A/B for the "no sign in sight at Dōtonbori" finding, and a fuse.
   */
  readonly kanban: boolean
  /**
   * `?facadefill=on` — a floor of indirect light and a minimum bay/wall
   * contrast on facade faces turned away from the sun (D2-1). OFF by default:
   * measured on, it raised `__frameDiff` at 80 km/h over the RC in Nagoya and
   * Tokyo and flattened the start frame's sun/shade ratio, and the acta's own
   * rule sends it back to legacy when that happens. Kept as an opt-in A/B.
   * Uniform only.
   */
  readonly facadeFill: boolean
  /**
   * `?fabric=off` builds the ring without the urban fabric of design meeting
   * 2 (D2-2, cityFabric.ts): the low blocks between the corridor fence and
   * the towers. Not built at all, on its own stream, so the world hash with
   * it off is the hash without it. The FIRST rung of the fuse ladder if a
   * phone probe fails (ahead of `sky=lite`): it is new geometry no phone has
   * measured.
   */
  readonly fabric: boolean
  /**
   * `?towergrid=legacy` turns each tower by its own free angle again, as the
   * release candidate did. Default: within ±8° of the track's tangent, so a
   * row of towers reads as a block and not as a hand of cards (D2-2). Same
   * dice either way; it moves the matrices of `city-buildings-*`.
   */
  readonly towerGrid: boolean
  /**
   * `?neonatlas=off` draws the station neon as six instanced pools again
   * (six draws in every pose). Default: one merged mesh on a six-cell atlas
   * (D2-3) — the same signs in the same places, five draws cheaper.
   */
  readonly neonAtlas: boolean
  /**
   * `?groves=off` builds the ring without the groves of D2-3 (groveLayout.ts):
   * the 雑木林 and 屋敷林 that give the green stretches a middle distance.
   * Own stream; not built at all when off.
   */
  readonly groves: boolean
  /** Bamboo avenue and the inn in the forest. */
  readonly quietJourney: boolean
  /**
   * `?ridge=legacy` — the far range as the release candidate drew it: up to
   * 24 separate cones. Default: a continuous ridge in three layers of aerial
   * perspective, in the same pool and the same single draw (D2-3).
   */
  readonly ridge: boolean
  /**
   * `?crowns=legacy` — tree crowns as the release candidate built them,
   * before the platform-camera fix of D2-3 (crowns that read as discs or
   * stood off their trunk).
   */
  readonly crowns: boolean
  /**
   * `?terminalfix=legacy` builds the terminal family as the release candidate
   * did (D2-4): the passengers' bench in its warm brown, which eight units
   * from the platform camera read as a stray orange wedge, and the skylight's
   * two slopes stopping short of the ridge, which read as a second canopy
   * (Tokyo and Otaru). Same boxes and triangles either way.
   */
  readonly terminalFix: boolean
  /**
   * `?nightground=legacy` — the ground at night as the release candidate left
   * it in the business and downtown districts (12 of the 30 stations; Nagoya
   * is downtown): light grey against the sky, where the "night untouched" gate
   * failed by +13 %. Default: darker (D2-4). From the cab the ground 300 u
   * ahead decides; from the orbit and the platform camera, the ground around
   * the train — so an orbit outside those districts does not change.
   */
  readonly nightGround: boolean
  /**
   * `?greentone=legacy` — the ground tone at its release-candidate chroma
   * around Nara and Nishiki, which read as lime in spring and summer (D2-4).
   * Those two stations and those two seasons only: in autumn and winter the
   * attribute is the candidate's either way (the same pull turned the straw
   * salmon), and the rest of the shitamachi ring keeps its green.
   */
  readonly greenTone: boolean
  /**
   * RESERVED — nothing reads it. The streets of D2-5 (asphalt ribbons in the
   * gaps the urban fabric leaves) were built, reviewed and did not go in:
   * from the cab a cross street is a sliver one or two pixels tall, they
   * changed at most 0.2 % of a frame in the blind poses and none of them at
   * first glance, and their finish gates could not be met without the
   * terrain shader. The branch `rc/d2-5-calles` keeps the work. The field
   * stays false so the PerfLog header never claims streets a build has not
   * got; `?streets=on` does nothing until a package reads it.
   */
  readonly streets: boolean
  /**
   * `?cabbake=on` — the cab's vertex colours baked by POSITION as well as by
   * the normal: light from the windscreen and the two side windows, soft
   * occlusion in the corners, energy-neutral per mesh (design meeting 3,
   * D3-1, cabBake.ts). Same material, same program, same draws; the fuse
   * picks which bake function runs at construction. Default 'legacy', one
   * value per face, as the release candidate baked it: the blind A/B it was
   * signed on did not pass (6 of 11 and 4 of 11, where 9 of 11 was asked),
   * nothing the two judges saw could be put down to the bake, and its build
   * time has not been measured on a phone. It needs an A/B of its own, with
   * the gate written before measuring.
   */
  readonly cabBake: 'on' | 'legacy'
  /** `?cabfinish=legacy` restores the old desk, instrument artwork and control sweep. */
  readonly cabFinish: boolean
  /** ?ride=off locks the suspension for a comparison without changing the saved setting. */
  readonly rideMotion: boolean
  /** 0.3.0 comparison switches. Only the development server reads these. */
  readonly cabDriver: boolean
  readonly showa: boolean
  readonly cabPatina: boolean
  readonly cabCraft: boolean
  /** Development comparisons against the 0.3.1 cab. */
  readonly portraitDesk: boolean
  readonly seatedDriver: boolean
  /** 0.3.3 independent comparisons for the crowd, crossing the sill and window occupancy. */
  readonly travellerArt: boolean
  readonly thresholdWalk: boolean
  readonly occupiedWindows: boolean
  /** The market at JL08, independently switchable in development. */
  readonly matsuri: boolean
  /** Across the tracks from the festival. Leave the platform active for the comparison. */
  readonly neighbours: boolean
  /** Local additions, independently removable for visual and timing comparisons. */
  readonly grove: boolean
  readonly shops: boolean
  readonly deer: boolean
  readonly shrines: boolean
  /** Moving road traffic, street ribbons and the Uji crossing. */
  readonly traffic: boolean
  /** Details on the mountain platforms, seasonal blossom, relief lines and ride response. */
  readonly mountainstops: boolean
  readonly hanami: boolean
  readonly passing: boolean
  /** ?junction=off removes the three-level crossing and restores the original streets. */
  readonly junction: boolean
  /** ?polish=off compares the 0.5.5 atmosphere, instruments and stamp with 0.5.4. */
  readonly polish: boolean
  readonly carriage: boolean
  /** `?plates=off` — original plain sleepers, including their original material. */
  readonly sleeperPlates: boolean
  /** `?tunnelwash=off` — uniform concrete in the tunnel instead of light under each tube. */
  readonly tunnelWash: boolean
  /** Compare the Dōtonbori interior, approach and enclosed exterior shot with 0.3.4. */
  readonly bore: boolean
  /** Local landmarks, keyed to the public station name. */
  readonly places: boolean
  /** Physical approach boards and a period driving interface. */
  readonly analog: boolean
  /** Keep a line of sight from the exterior orbit through station shells. */
  readonly canopy: boolean
  /**
   * `?cabceil=legacy` leaves out the non-functional fabrication of the cab's
   * upper third (a cornice, panel joints, the unlit lamp housing, an air
   * outlet, an access cover): the header as the release candidate built it, a
   * flat slab. Its own fuse because it changes the header's silhouette, not
   * only its shading. On by default, by an amendment the seven signed AFTER
   * the A/B and declared as such: the joint gate failed, but in the four
   * poses where the header is in frame both judges, blind, chose the built
   * ceiling four times of four and called the other "a hole nobody
   * modelled". Second rung of the fuse ladder.
   */
  readonly cabCeil: boolean
  /**
   * `?cabsky=on` — the hour's warmth in the cab's room multiplier: a capped
   * tint from the sky's horizon colour on the lining, luma untouched, gone in
   * the tunnel on the audio's own tunnel factor and mostly gone at night
   * (D3-2). OFF by default: two signed conditions cannot both hold on the
   * uguisu lining — the hue may not turn more than 10° (Yui) and the dusk has
   * to differ by ΔE ≥ 3 (Aiko); with the hue guard it measures ΔE 0.9, which
   * nobody sees. Kept as an opt-in A/B until the panel chooses.
   */
  readonly cabSky: boolean
  /**
   * `?trainroof=off` — the train seen from outside as the release candidate
   * built it: a roof in body green, bare, under a contact wire it never
   * touches. Default: a grey roof, air-conditioning units over the bogies and
   * a diamond pantograph up to the wire (single arm with ?showa=off). Nothing is drawn
   * from the cab.
   */
  readonly trainRoof: boolean
  /**
   * `?cabview=classic|wide` — which cab framing this load uses, when the URL
   * says so (design meeting 4, D4-1). 'auto', the default, means the URL did
   * not say: the player's own choice in Pause («Cab view», preference
   * `yamanote-cab-view`) decides, and without one it is the classic framing —
   * today's lens, exactly. A value from the URL wins over the preference and
   * is never saved; `?canon` without it is classic; `?frame=legacy` beats
   * both. 'wide' crops the header down to the visor's lip on 4:3 and 16:10
   * (a tighter lens and a view offset, the eye and the cab untouched). NOT a
   * rung of the fuse ladder: which one is the default is Rubén's to decide.
   * Resolved by `cabView.ts`, never read directly by the framing.
   */
  readonly cabView: 'auto' | 'classic' | 'wide'
  /**
   * `?fabrictall=off` — the urban fabric as the second design meeting built
   * it: one low block a lot, 3 to 8 storeys from 15 u out, dim at night
   * outside the youth streets. Default (D4-2): a one-or-two-storey podium
   * from 9 u with a tower of 7 to 14 storeys behind it, a wall of four to
   * eight storeys on the flank the orbit camera does not look over, a taller
   * second row, and the street lit at night (0.6, 0.96 on youth streets).
   * `?fabric=off` still removes all of it. First rung of the ladder if the
   * night probe fails, ahead of any sky fuse.
   */
  readonly fabricTall: boolean
  /**
   * `?facadefam=off` — towers and tall blocks in the one district wall they
   * had, and shop signs matched to the value of their facade. Default (D4-3):
   * finish families per building (tile, concrete, dark glass, sheet), signs
   * with a value of their own by day and their own night energy on youth and
   * downtown streets. Uniforms and a flat varying only: the same two facade
   * programs. `?facade=legacy` still exists and wins.
   */
  readonly facadeFamilies: boolean
  /** `?departure=legacy` restores the old Tokyo–Yokohama walls, shopfronts and paving. */
  readonly departure: boolean
  /**
   * `?nearrow=off` builds the ring without the lineside strip (D4-4,
   * nearRow.ts): the low houses, sheds, walls, hedges, vending machines and
   * bicycle racks between 8.5 and 14 u from the track (18 u on quiet
   * stretches) — the strip the earlier actas forbade building on, which is
   * half the ground a cab sees.
   */
  readonly nearRow: boolean
  /**
   * `?nearrownight=off` — the lineside strip's sheds, walls and shelters keep
   * their daytime albedo after dark. (Published for a few hours as
   * `?rownight`; the fifth meeting's acta gave that name to the houses' lit
   * windows, `rowNightLit` below, and this one took the name the acta uses
   * for it.) On (the default) they go down with the
   * lamps (DayNight.lampFactor), as every facade wall already does: the
   * second acceptance round found a pale shed the brightest unlit thing by
   * the line at dusk (71 to 83 against a ground of 12). A material colour, no
   * program, nothing per piece.
   */
  readonly nearRowNight: boolean
  /**
   * `?parcels=off` — the ground without its parcels (D4-5): no rice paddies
   * mirroring the sky in spring, no field rows, no jointed lots, in the
   * terrain shader. Off is today's ground, pixel for pixel. Lifts the old
   * "nothing painted on the ground" veto by the seven's vote.
   */
  readonly parcels: boolean
  // ── Fifth design meeting (acta-diseno-0.2.4-ronda5.md) ──────────────────
  // What ships ON and what ships OFF was decided on the INTEGRATED build, by a
  // blind look per fuse group and a paired GPU measurement against the
  // published tree (docs/panel-equipo/informe-integracion-tanda5.md). Every
  // one reads both positions (`off`/`legacy` and `on`).
  /**
   * `?rowlife=on` — D5-1, second version: the lineside strip's houses dressed
   * (three roof families in the published roof colours, gutters, 室外機,
   * laundry, a 下屋 with its windows; the pale published walls by day). OFF by
   * default: the blind look found it neutral by day (9 for, 5 against, 22
   * «the same») and it costs ≈ +3 % of desktop GPU — the team's rule is that
   * a package nobody sees does not ship on. Scenery's own houses do not
   * depend on it.
   */
  readonly rowLife: boolean
  /**
   * `?rowcars=on` — D5-1: cars parked on the asphalt lots by the line. OFF by
   * default: the judges saw them in one pose of thirteen, and on the legacy
   * lots (`lots5` off) nobody has judged where they stand.
   */
  readonly rowCars: boolean
  /**
   * `?rownight=on` (needs `rowlife`) — D5-1: after dusk the dressed houses'
   * walls go down with the lamps and their windows light. It is what the
   * blind look liked of the package (Nagoya at night, 11.5 to 13) and it
   * lifts the team's own «no piece of the strip emits» for the houses'
   * window cells only (signed by the seven); it ships OFF with the dress it
   * needs.
   */
  readonly rowNightLit: boolean
  /**
   * `?facstatic=legacy` — D5-2 (optimisation): the facade vertex stage walks
   * its 64 track points, 30 stops and 24 boards per vertex again. Default:
   * the per-building answer rides an attribute computed once (`aFacStatic`).
   * No change of image either way.
   */
  readonly facadeStatic: boolean
  /**
   * `?facdepth=off` — D5-2, what is BUILT: no first-row balconies in the
   * fabric and no finished edge at Susukino (awnings, framed shopfronts).
   * Also takes `facadeReveal` with it.
   */
  readonly facadeDepth: boolean
  /** `?facshade=off` restores the flat window heads and the previous house tiles. */
  readonly facadeShade: boolean
  /**
   * `?facreveal=on` — D5-2, what is PAINTED in the facade's fragment: the
   * window reveal with its sash, the sill, the shopfront ground floor and the
   * awnings of the fabric. OFF by default, and compiled out (a define). The
   * integrated measurement (docs/rc/rc-0.2.4/gpu-tanda5.json; six city stops
   * at 22:00, pairs against the published build) found this code in every
   * facade pixel whatever its fuse said — +9.8 % of the frame with every
   * fuse of the train OFF (8 of 8 pairs), because the GPU flattens a branch
   * on a uniform and runs both sides. Out of the program the train costs
   * what the published build does (−1.0 %, dearer in 2 of 12); asked for, it
   * costs +6.2 % (6 of 6). The team's own ladder cuts the reveal first; what
   * the blind look liked at Susukino is geometry (`facadeDepth`) and stays.
   * Needs `facadeDepth` and `facadeStatic` (no answer per building, no depth).
   */
  readonly facadeReveal: boolean
  /** `?kanbantext=off` — D5-2: the plain sign panels of today (also the automatic route without a CJK font). `?kanban=off` still removes every sign. */
  readonly kanbanText: boolean
  /**
   * `?parcelfast=legacy` — D5-3 (optimisation): the parcels' occupancy table
   * back in the shader's text, the double ribbon hash and no early branch.
   * Default: the optimised route. `?parcels=off` is still the ladder's rung.
   */
  readonly parcelFast: boolean
  /**
   * `?lots=on` (needs the fast parcels) — D5-3's declared ground: dark asphalt
   * lots with stalls, gravel lots, no 畑 beside a city stop, varied furrows,
   * paddies with their 畦. OFF (legacy) by default, by the acta's own rule:
   * the independent look on the integrated build had to give ≥ 13 in four of
   * its five poses and gave it in none (best 12); it is also the dearest
   * fuse of the train (≈ +5 % of desktop GPU at noon).
   */
  readonly lots5: boolean
  /** `?sode=off` — D5-4: no projecting 袖看板, their halos or their pools of light. On: Dōtonbori at night, 14 to 15 in the blind look. */
  readonly sodeKanban: boolean
  /** `?street=off` — D5-4: no pedestrians or bicycles on the pavements, and no street layer in the audio. On: preferred 24 to 0. */
  readonly streetLife: boolean
  // ── Characters in 2D, alive (Rubén, 2026-12-01) ──────────────────────────
  /**
   * `?npc3d=on` — the low-poly 3D figures of 0.2.1 at Susukino and Nishiki
   * (the twelve nearest queue slots and the attendant, HybridPassengers021).
   * OFF by default since Rubén's call: «todos los npc y personajes en 2D, no
   * con los 3D que metimos de prueba, porque aparecen ambos». Every character
   * is a sprite; the 3D figures are neither built nor drawn.
   */
  readonly npc3d: boolean
  /**
   * `?npclife=off` — the characters as they were published: platform crowds
   * still between boardings, the street at one pace everywhere. On (the
   * default): people move — «bullicioso en ciudad y algo más sosegado en
   * rurales» — more walkers and a quicker step where the district is urban,
   * fewer and slower where it is not, and the waiting crowd shifts, turns
   * and paces. Dynamic: no part of the world's fingerprint.
   */
  readonly npcLife: boolean
  /**
   * `?kids=off` — no schoolchildren. On (the default): primary-school
   * children with the yellow cap and the ランドセル, in file on the pavements
   * at school hours (and a few on platforms). Dynamic.
   */
  readonly schoolKids: boolean
  // ── A jingle of its own for every station (Rubén, 2026-12-04) ────────────
  /**
   * `?jingles=legacy` — the station melodies exactly as they were published:
   * one of six bell templates in one of six keys, picked by a hash of the
   * station's id (data/melodies.ts) — INCLUDING the eleven stations that hash
   * left without a key, which play nothing. Bug for bug on purpose: the A/B
   * has to be against what players actually had. Default 'on': the thirty
   * hand-written jingles of data/jingles.ts, each with its own mode, tempo,
   * instrument and opening. Not a graphics flag, but it lives here for the
   * reason every other one does: one list, one parser, and a place in the
   * PerfLog header (a pass of a jingle builds more nodes than the old bell).
   * Sound only: no part of the world's fingerprint.
   */
  readonly jingles: 'on' | 'legacy'
  /**
   * `?walkaround=on` — the riders getting off and the files walking to the
   * doors go round the columns, benches and pavilions of the platform
   * (walkAround.ts) instead of through them. Off (the default until it is
   * judged in the integrated build): their published straight walks, point
   * by point, same dice, same pace, same rule for who boards. Who boards
   * never depends on it. Dynamic.
   */
  readonly walkAround: boolean
}

/** What every player gets. A flag is "active" when it differs from this. */
export const GFX_DEFAULTS: GfxFlags = Object.freeze({
  film: 'on',
  dpr: null,
  warmup: true,
  occluder: true,
  shadowLegacy: false,
  shadowTrunks: false,
  shadowFences: true,
  shadowStride: 1,
  drawDistance: true,
  terrainLite: false,
  groundTone: true,
  seasons: 'rc',
  groundFar: true,
  frame: 'fit',
  lightLegacy: false,
  corridor: true,
  poleClearance: true,
  stationKit: true,
  facadeLegacy: false,
  hudLandscape: true,
  hudBlurLegacy: false,
  houseArt: true,
  air: 'on',
  skyLite: false,
  boardingMarks: true,
  hours: 'on',
  scrubOnMineral: false,
  soffitBounce: true,
  kitReading: true,
  cabNextLabel: true,
  bridgeCableLegacy: false,
  cctvLegacy: false,
  kanban: true,
  facadeFill: false,
  fabric: true,
  towerGrid: true,
  neonAtlas: true,
  groves: true,
  quietJourney: true,
  ridge: true,
  crowns: true,
  terminalFix: true,
  nightGround: true,
  greenTone: true,
  streets: false,
  cabBake: 'legacy',
  cabFinish: true,
  rideMotion: true,
  cabDriver: true,
  showa: true,
  cabPatina: true,
  cabCraft: true,
  portraitDesk: true,
  seatedDriver: true,
  travellerArt: true,
  thresholdWalk: true,
  occupiedWindows: true,
  matsuri: true,
  neighbours: true,
  grove: true,
  shops: true,
  deer: true,
  shrines: true,
  traffic: true,
  mountainstops: true,
  hanami: true,
  passing: true,
  junction: true,
  polish: true,
  carriage: true,
  sleeperPlates: true,
  tunnelWash: true,
  bore: true,
  places: true,
  analog: true,
  canopy: true,
  cabCeil: true,
  cabSky: false,
  trainRoof: true,
  cabView: 'auto',
  fabricTall: true,
  facadeFamilies: true,
  departure: true,
  nearRow: true,
  nearRowNight: true,
  parcels: true,
  rowLife: false,
  rowCars: false,
  rowNightLit: false,
  facadeStatic: true,
  facadeDepth: true,
  facadeShade: true,
  facadeReveal: false,
  kanbanText: true,
  parcelFast: true,
  lots5: false,
  sodeKanban: true,
  streetLife: true,
  npc3d: false,
  npcLife: true,
  schoolKids: true,
  jingles: 'on',
  walkAround: false,
})

/** Below this the picture is not the game any more; above it a phone runs out of memory before it runs out of time. */
const DPR_MIN = 0.5
const DPR_MAX = 4

/**
 * Pure parser, so the rules can be tested without a browser.
 * `tools` says whether measuring flags are honoured at all — see `gfxToolsAllowed`.
 */
export function parseGfxFlags(search: string, tools: boolean): GfxFlags {
  const params = new URLSearchParams(search)
  const film = params.get('film')
  let dpr: number | null = null
  const rawDpr = params.get('dpr')
  if (tools && rawDpr !== null && rawDpr.trim() !== '') {
    const n = Number(rawDpr)
    // Garbage falls back to the shipped rule rather than to a guess: a typo
    // must not quietly become a third configuration nobody asked for.
    if (Number.isFinite(n) && n > 0) dpr = Math.min(DPR_MAX, Math.max(DPR_MIN, n))
  }
  // Not a measuring tool but a fuse: honoured for everyone.
  const warmup = params.get('warmup') !== 'off'
  const occluder = params.get('occluder') !== 'legacy'
  // `?shadow=` takes a comma-separated list: legacy, trunks, nofences.
  const shadow = new Set((params.get('shadow') ?? '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean))
  // The fifth meeting's fuses read BOTH positions (`off`/`legacy` and `on`), so each A/B survives whichever
  // side ships as the default — the integrated blind look decides that per fuse, not the package that built it.
  const fuse = (name: string, off: string, shipped: boolean) => {
    const v = params.get(name)
    return v === off ? false : v === 'on' ? true : shipped
  }
  const parcels = params.get('parcels') !== 'off'
  const parcelFast = fuse('parcelfast', 'legacy', GFX_DEFAULTS.parcelFast)
  const nearRow = params.get('nearrow') !== 'off'
  // The dress, the cars and the lit windows are the strip's: without it (or, for the cars, without the parcels
  // they park on) the flag says what is drawn, as lots5 and facadeReveal do.
  const rowLife = nearRow && fuse('rowlife', 'off', GFX_DEFAULTS.rowLife)
  const facadeStatic = fuse('facstatic', 'legacy', GFX_DEFAULTS.facadeStatic)
  const facadeDepth = fuse('facdepth', 'off', GFX_DEFAULTS.facadeDepth)
  return {
    film: film === 'off' || film === 'on' || film === 'grain' ? film : GFX_DEFAULTS.film,
    dpr,
    warmup,
    occluder,
    shadowLegacy: shadow.has('legacy'),
    shadowTrunks: shadow.has('trunks'),
    shadowFences: !shadow.has('nofences'),
    shadowStride: parseShadowStride(params.get('shadowStride')),
    drawDistance: params.get('draw') !== 'legacy',
    terrainLite: params.get('terrain') === 'lite',
    groundTone: params.get('groundtone') !== 'off',
    seasons: params.get('seasons') === 'legacy' ? 'legacy' : 'rc',
    groundFar: params.get('groundfar') !== 'legacy',
    frame: params.get('frame') === 'legacy' ? 'legacy' : 'fit',
    lightLegacy: params.get('light') === 'legacy',
    corridor: params.get('corridor') !== 'off',
    poleClearance: params.get('poles') !== 'legacy',
    stationKit: params.get('stationkit') !== 'legacy',
    facadeLegacy: params.get('facade') === 'legacy',
    hudLandscape: params.get('hud') !== 'legacy',
    hudBlurLegacy: params.get('hudblur') === 'legacy',
    houseArt: params.get('houses') !== 'legacy',
    air: params.get('air') === 'legacy' ? 'legacy' : 'on',
    skyLite: params.get('sky') === 'lite',
    boardingMarks: params.get('boarding') !== 'off',
    hours: params.get('hours') === 'legacy' ? 'legacy' : 'on',
    scrubOnMineral: params.get('scrub') === 'legacy',
    soffitBounce: params.get('soffit') !== 'legacy',
    kitReading: params.get('kitread') !== 'legacy',
    cabNextLabel: params.get('cabnext') !== 'off',
    bridgeCableLegacy: params.get('bridgecable') === 'legacy',
    cctvLegacy: params.get('cctv') === 'legacy',
    kanban: params.get('kanban') !== 'off',
    facadeFill: params.get('facadefill') === 'on',
    fabric: params.get('fabric') !== 'off',
    towerGrid: params.get('towergrid') !== 'legacy',
    neonAtlas: params.get('neonatlas') !== 'off',
    groves: params.get('groves') !== 'off',
    quietJourney: params.get('quietJourney') !== 'off',
    ridge: params.get('ridge') !== 'legacy',
    crowns: params.get('crowns') !== 'legacy',
    terminalFix: params.get('terminalfix') !== 'legacy',
    nightGround: params.get('nightground') !== 'legacy',
    greenTone: params.get('greentone') !== 'legacy',
    streets: params.get('streets') === 'on',
    // Both positions are spelled out, so the A/B survives whichever one ships as the default.
    cabFinish: params.get('cabfinish') !== 'legacy',
    rideMotion: params.get('ride') !== 'off',
    cabDriver: params.get('driver') !== 'off',
    showa: params.get('showa') !== 'off',
    cabPatina: params.get('patina') !== 'off',
    cabCraft: params.get('craft') !== 'off',
    portraitDesk: params.get('portraitdesk') !== 'off',
    seatedDriver: params.get('seated') !== 'off',
    travellerArt: params.get('travellers') !== 'off',
    thresholdWalk: params.get('threshold') !== 'off',
    occupiedWindows: params.get('occupied') !== 'off',
    matsuri: params.get('matsuri') !== 'off',
    neighbours: params.get('neighbours') !== 'off',
    grove: params.get('grove') !== 'off',
    shops: params.get('shops') !== 'off',
    deer: params.get('deer') !== 'off',
    shrines: params.get('shrines') !== 'off',
    traffic: params.get('traffic') !== 'off',
    mountainstops: params.get('mountainstops') !== 'off',
    hanami: params.get('hanami') !== 'off',
    passing: params.get('passing') !== 'off',
    junction: params.get('junction') !== 'off',
    polish: params.get('polish') !== 'off',
    carriage: params.get('carriage') !== 'off',
    sleeperPlates: params.get('plates') !== 'off',
    tunnelWash: params.get('tunnelwash') !== 'off',
    bore: params.get('bore') !== 'off',
    places: params.get('places') !== 'off',
    analog: params.get('analog') !== 'off',
    canopy: params.get('canopy') !== 'off',
    cabBake: params.get('cabbake') === 'legacy' ? 'legacy' : params.get('cabbake') === 'on' ? 'on' : GFX_DEFAULTS.cabBake,
    cabCeil: params.get('cabceil') === 'legacy' ? false : params.get('cabceil') === 'on' ? true : GFX_DEFAULTS.cabCeil,
    cabSky: params.get('cabsky') === 'on',
    trainRoof: params.get('trainroof') !== 'off',
    cabView: params.get('cabview') === 'wide' ? 'wide' : params.get('cabview') === 'classic' ? 'classic' : 'auto',
    fabricTall: params.get('fabrictall') !== 'off',
    facadeFamilies: params.get('facadefam') !== 'off',
    departure: params.get('departure') !== 'legacy',
    nearRow,
    nearRowNight: params.get('nearrownight') !== 'off',
    parcels,
    rowLife,
    rowCars: nearRow && parcels && fuse('rowcars', 'off', GFX_DEFAULTS.rowCars),
    // The houses' windows only light on the dressed houses: without the dress the flag says what is drawn.
    rowNightLit: rowLife && fuse('rownight', 'off', GFX_DEFAULTS.rowNightLit),
    facadeStatic,
    facadeDepth,
    facadeShade: fuse('facshade', 'off', GFX_DEFAULTS.facadeShade),
    // Painted depth needs what it is painted over and the per-building answer; the flag says what is drawn.
    facadeReveal: facadeDepth && facadeStatic && fuse('facreveal', 'off', GFX_DEFAULTS.facadeReveal),
    kanbanText: fuse('kanbantext', 'off', GFX_DEFAULTS.kanbanText),
    parcelFast,
    // The declared ground exists only in the fast parcels' text (terrainMaterial): with the parcels off or on
    // their legacy path nothing of it is painted, and the flag — and the PerfLog header that reads it — says so.
    lots5: parcels && parcelFast && fuse('lots', 'legacy', GFX_DEFAULTS.lots5),
    sodeKanban: fuse('sode', 'off', GFX_DEFAULTS.sodeKanban),
    streetLife: fuse('street', 'off', GFX_DEFAULTS.streetLife),
    npc3d: fuse('npc3d', 'off', GFX_DEFAULTS.npc3d),
    npcLife: fuse('npclife', 'off', GFX_DEFAULTS.npcLife),
    schoolKids: fuse('kids', 'off', GFX_DEFAULTS.schoolKids),
    // Both positions spelled out, like cabBake: the A/B survives whichever one ships.
    jingles: params.get('jingles') === 'legacy' ? 'legacy' : params.get('jingles') === 'on' ? 'on' : GFX_DEFAULTS.jingles,
    walkAround: fuse('walkaround', 'off', GFX_DEFAULTS.walkAround),
  }
}

export function gfxToolsAllowed(): boolean {
  return import.meta.env?.DEV === true && isTesterMode()
}

// Only shareable viewing preferences may override the shipping graphics.
// Keep the full A/B parser out of published bundles, even with old tester links.
export function playerGfxFlags(search: string): GfxFlags {
  const params = new URLSearchParams(search)
  const view = params.get('cabview')
  return {
    ...GFX_DEFAULTS,
    cabView: view === 'classic' || view === 'wide' ? view : GFX_DEFAULTS.cabView,
    rideMotion: params.get('ride') === 'off' ? false : GFX_DEFAULTS.rideMotion,
  }
}

export const GFX: GfxFlags = Object.freeze(
  typeof window === 'undefined' ? GFX_DEFAULTS
    // Vite sets DEV to false in both published builds. Plain Node has
    // no import.meta.env and runs the same A/B fixtures as the dev server.
    : import.meta.env?.DEV === false ? playerGfxFlags(window.location.search)
    : parseGfxFlags(window.location.search, gfxToolsAllowed()),
)

/**
 * The flags that differ from what ships, as `name=value` — the form the
 * PerfLog header carries. Generic over the fields, so a flag added above is
 * reported without anyone remembering to list it here.
 */
export function activeGfxFlags(flags: GfxFlags = GFX, defaults: GfxFlags = GFX_DEFAULTS): string[] {
  const out: string[] = []
  const a = flags as unknown as Record<string, unknown>
  const d = defaults as unknown as Record<string, unknown>
  for (const key of Object.keys(a).sort()) {
    if (a[key] !== d[key]) out.push(`${key}=${String(a[key])}`)
  }
  return out
}

/**
 * `renderOrder` slots for OPAQUE meshes.
 *
 * three sorts the opaque list by renderOrder, then by material id, and only
 * then front to back — so between two different materials there is no depth
 * order at all, just the order their materials happened to be constructed in.
 * That put the cab (built last, highest ids) at the very end of the list: the
 * whole world was shaded with PBR, shadows and environment, and then roughly
 * two thirds of it was painted over by an unlit desk. And it put the sky dome
 * ahead of the ground that covers its lower half.
 *
 * Two slots fix both ends without touching the middle:
 *
 * · `cab` — before the world. It is the nearest thing in every cab frame, so
 *   it lays its depth first and the early depth test rejects what is behind it.
 * · `sky` — after every other opaque. The dome writes no depth and sits at the
 *   far plane, so drawn last it only shades the pixels nothing else claimed.
 *   Far above 0 on purpose: a later package may give the ground plane a slot
 *   of its own after the world, and the sky must still come after that.
 *
 * · `fabric` — the urban fabric (cityFabric.ts), between the two. Its blocks
 *   stand in front of the ground and of the towers behind them, so drawn
 *   right after the cab they lay depth over most of the middle distance
 *   before the terrain's three-read shader runs there. Fractional on purpose:
 *   three compares renderOrder as a number, and the world keeps its 0.
 *
 * Opaque only. A transparent mesh that took the cab's slot would jump ahead of
 * the clouds, halos and rain (renderOrder 2–3) in the transparent list — the
 * windscreen pane and the annunciator lamps keep their 0. And never on a
 * Group: three reads a Group's renderOrder as `groupOrder`, which drags every
 * child along, transparent ones included.
 */
export const OPAQUE_ORDER = Object.freeze({
  cab: GFX.occluder ? -1 : 0,
  fabric: GFX.occluder ? -0.5 : 0,
  sky: GFX.occluder ? 100 : 0,
})
