import type { Season } from './Seasons'

// ————————————————————————————————————————————————————————————————
// The reference hashes the ring sectorisation has to reproduce.
//
// They live in the repo, next to the code that produces them, because the
// previous reference lived in a note and did not survive: `e7cdb9f8` was
// written down as "the" semantic hash of the default seed, and re-measuring
// it on the same commit with clean storage gave `851a0eed`. A number nobody
// can reproduce is worse than no number — it makes a refactor look verified.
//
// So this table is captured by a documented ritual (see CAPTURE_RECIPE) and
// compared by `__checkWorld()` rather than by eye.
//
// WHAT EACH ONE MEANS AFTER SECTORISING:
//   semantic   — MUST still match. It is blind to how instances are parcelled
//                into meshes, which is the only thing a sector split changes.
//   structural — WILL change, and that is correct: it answers "is the scene
//                built the same way?", and after sectorising it is not.
//
// All four seasons are here on purpose: a partition can preserve spring and
// still break the seasonal recolor, because the season pass rewrites twelve
// instance-colour buffers and it has to find its pools after the split.
// ————————————————————————————————————————————————————————————————

export interface SeasonReference {
  /** Partition-blind. The gate for any refactor that moves geometry between meshes. */
  semantic: string
  /** Partition-sensitive. Expected to change when the ring is sectorised. */
  structural: string
}

/**
 * Captured 2026-07-28 on the canonical scenario (default seed, clear, auto
 * fronts off) with only the season varied — every entry taken from one clean
 * `?canon` load, which is also what `__checkWorld()` does.
 *
 * Re-captured the same day when polylines joined the walk: the utility wires
 * and the bridge cables are `LineSegments`, which the traversal used to skip,
 * so the first table described the world minus its wires.
 *
 * Re-captured 2026-07-30 after the GROUNDING BATCH — a deliberate world
 * change in one sweep (Rubén's lap report + the full grounding audit):
 * · neon signs down to earth via groundHeightAt + a real pylon per banner
 *   (new group `neon-sign-poles`) — they hung at an absolute height until
 *   the night halos exposed them as levitating lights;
 * · Kobe tower and the Kanazawa spire read the rolling relief instead of a
 *   flat-earth −0.58 (the noise swings ±11.5/±14 out there);
 * · platform slabs grew a 0.6 foundation (they ended at rail height, a
 *   ribbon of daylight under all 30 platforms);
 * · the platform map board became a floor-standing totem (it hovered 0.85
 *   over the slab with no leg).
 * Same recipe, all four seasons re-taken in one clean `?canon` load.
 *
 * Re-captured 2026-07-30 for the deliberate 0.2.1 visual slice:
 * · two authored, merged stations and near-track districts at Susukino/Nishiki;
 * · the legacy skyline pushed into the far layer there, with the district
 *   hand-off occurring before Nishiki instead of carrying 130 m towers to it;
 * · the four new snow meshes participate only in winter.
 * Hybrid passengers are dynamic by contract and therefore do not enter these
 * static references. Captured through `?canon&checkWorld`.
 *
 * Re-captured 2026-08-18 for 0.2.3's deliberate green vertical slice:
 * · Nara gains the fused timber/kawara station shell and park edge;
 * · ten loose trunks + ten loose crowns are removed from the legacy landmark;
 * · the new winter batch participates only in winter.
 * The thirty city-stream draws previously consumed by those trees remain in
 * place, so landmarks after Nara keep their historical deterministic layout.
 * Captured twice through `?canon&checkWorld` before accepting this table.
 *
 * Re-captured 2026-11-30 for the first train of the release candidate
 * (savings and track). Every group that moved was declared beforehand and the
 * per-group diff against 0.2.3 lists exactly these and nothing else:
 * · `catenary-wire` — four chords a span instead of eight;
 * · `house-walls`, `sakura-shadow`, `hill-shadow` — geometry nobody could see
 *   (108 → 22 triangles a wall, 20-triangle shadow proxies);
 * · the twelve `house-*` groups — 15 of 458 procedural houses removed from on
 *   top of the authored districts of Susukino and Nara (the house stream keeps
 *   its draw order: the rolls are burnt, not skipped);
 * · `neon-sign-poles`, `neon-signs-2/-4/-5` — pylons that stood inside the
 *   platforms of Nagoya, Himeji and Dotonbori;
 * · `station-landmarks` — Tokyo keeps two domes, not three.
 * The sleepers cut into 48 arcs move only the STRUCTURAL hash: same set of
 * planks, different partition. Two clean loads agreed before this was written.
 *
 * Re-captured 2026-12-01 at the close of the 0.2.4 release candidate
 * («stations and corridor»). The per-group diff against the table above
 * lists exactly what the packages declared and nothing else:
 * · NEW `stationkit-terminal/-market/-urban/-green/-bay/-youth/-substrate` —
 *   the 27 station shells and the three substrates (StationKit);
 * · GONE the sixteen legacy platform pools the shells replace
 *   (`platform-roof`, `-fascia`, `-columns`, `-column-bands`, `-struts`,
 *   `-beams`, `-lamp-housings`, `-sign-frames`, `-sign-rods`, `-benches`,
 *   `-clock-poles`, `-clock-faces`, `-map-boards`, `-windbreaks`, `-ridges`,
 *   `-lantern-posts`); the eight live-wired pools stay, and four of them move
 *   with the shells' anchors (`platform-lamp-bodies`, `-lanterns`,
 *   `-led-strips`, `-hanging-signs`);
 * · NEW `veg-corridor` — fences, cable trough and hectometre posts (Trackside);
 * · `catenary-poles/-arms`, `utility-poles/-arms/-wires` — no post inside a
 *   platform, no pole or span through a station shell (same counts);
 * · scenery that stood where a shell now stands is not planted, its dice still
 *   rolled: `sakura-trunks/-shadow`, `canopy-cards`, `petal-carpet`,
 *   `pine-trunks/-foliage`, `hill-trunks/-shadow/-walls`, eight `house-*`
 *   groups (3 houses), `neon-sign-poles` and `neon-signs-0/-1/-3/-4` (6 pylons);
 * · `station-landmarks` — Fushimi Inari's torii stands 21 u past the
 *   platform's outer edge instead of 10;
 * · NEW `neon-sign-shadow` — one shadow proxy for the six banner designs.
 * Light, air, sky, terrain, ground tone, facades and houses changed materials
 * and attributes only: none of them moved a hash. Two clean loads — a headless
 * Chrome and the app's browser pane, different viewports — agreed on all eight.
 *
 * Re-captured the same day after the team's first review round; against the
 * capture just above, two groups differ and nothing else:
 * · `station-landmarks` 91 → 93 — one shadow proxy each for Nagoya's six
 *   towers and for Fushimi's gate and pines (they cast as one draw, not
 *   fourteen);
 * · `stationkit-bay` — the roofing panels of Kamakura and Kobe, a value closer
 *   to the sheet (vertex colour only; lowered once more after the second
 *   round, which moved this group alone).
 * Two clean loads agreed on all eight.
 *
 * Re-captured 2026-12-01 after the team's blind test; three groups differ
 * from the capture just above and nothing else:
 * · `scrub` 520 → 310 — no bush on mineral ground (a bush on paving, with no
 *   contact shadow, was the «spindle floating over the ground» seven judges
 *   saw from Fukuoka's platform camera); every die still rolled;
 * · `stationkit-urban`, `stationkit-youth` — the pieces that tell the two
 *   canopies apart from below, and Dōtonbori's end wall.
 * The hours, the seasons and the kit's bounce light are uniforms and
 * keyframes: no hash. Two clean loads agreed on all eight.
 *
 * Re-captured 2026-12-01 as the second design meeting's packages were merged,
 * one capture per merge. With every fuse of a package off
 * (`?neonatlas=off&groves=off&ridge=legacy&crowns=legacy`, and so on) the
 * world is the table just above, eight of eight — that is how each package
 * was accepted. D2-1 (shop signs) is a layer of the facade program: no hash.
 * · D2-3 — `neon-signs` NEW and `neon-signs-0…5` GONE (six banner pools merged
 *   into one mesh over an atlas); `grove-crowns` NEW (261 crowns on the quiet
 *   stretches); `horizon-peaks` (a three-layer far range in the same pool);
 *   `pine-foliage` and `canopy-cards` (cones seated on their trunks, cherry
 *   crowns closed underneath — no tree added or removed).
 *   The package's own load and the integrator's agreed on all eight.
 * · D2-2 — the six `city-buildings-*` groups (towers on a grid: the same die
 *   read as a turn of at most 8° off the track's tangent, and the lots the
 *   fabric takes); `city-fabric-business` and `city-fabric-youth` NEW (638 low
 *   blocks between the corridor fence and the towers); `pine-foliage` and
 *   `pine-trunks` (13 pines that would have stood inside a block are not
 *   planted — every die still rolled). Taken on the integrated tree, where
 *   D2-3 is already in: `?fabric=off&towergrid=legacy` gives the D2-3 capture.
 * · D2-4 — `stationkit-terminal` (the bench repainted, the skylight's slopes
 *   reaching the ridge: same boxes, same triangles). The night ground and the
 *   green tone are a material colour and a terrain attribute: no hash.
 *   `?terminalfix=legacy` gives the D2-2 capture. Two clean loads agreed.
 *
 * Re-captured 2026-12-01 for the fourth design meeting's train, again one
 * capture per merge. D4-3 (finish families, signs) is uniforms and a varying
 * of the facade program and D4-5 (parcels) lines of the terrain shader: no
 * hash. The acceptance fix of the far range repaints a texture: no hash.
 * · D4-2 — `city-fabric-business` and `city-fabric-youth`: the street front
 *   tall and stepped (a one-storey podium from 9 u in front of a tower of 7
 *   to 14 storeys on the camera's flank, a wall of 4 to 8 on the other, a
 *   taller second row; the station's neon window is now the posts' own
 *   ground rather than a blanket 190 × 30 u), and `pine-foliage`/`-trunks`
 *   (pines that would stand in a podium are not planted; dice still rolled).
 *   `?fabrictall=off` gives the capture just above. The package's own load
 *   and the integrator's agreed on all eight.
 * · D4-4 — NEW `near-row-houses` and `near-row-pieces` (nearRow.ts): the
 *   lineside strip, 1,633 pieces between 8.5 and 14 u from the track (18 u
 *   on quiet stretches) — houses, sheds, kura, barns, walls, hedges, gardens,
 *   carports, vending machines, bicycle racks — on its own 'near-row' stream.
 *   Taken on the integrated tree, after D4-2: the strip reads the fabric's
 *   plan and stands aside for its podiums. `?nearrow=off` gives the D4-2
 *   capture. Two clean loads agreed on all eight.
 * · Integrated measurement — `near-row-houses` and `near-row-pieces` again:
 *   past each platform's end on its door side, for 95 u, the strip wears
 *   the sign side's dark dress and stands no taller than 3 u (no house, 蔵
 *   or barn): that stretch is what the stopped driver's 駅名標 is read
 *   against, and a white house there had taken Dōtonbori's board under the
 *   acta's contrast floor (NEAR_ROW.driverBackdrop). The shelter roofs' new
 *   grey and the approach boards' sign box are a vertex colour of a fused
 *   mesh and a uniform: no hash. Two clean loads agreed on all eight.
 *
 * Re-captured 2026-12-01 for the fifth design meeting's train, ONCE, on the
 * integrated tree with the defaults the integrated build decided (the row's
 * dress, its cars and the declared lots ship off: they move nothing here).
 * Three things move, each with the fuse that gives the capture above:
 * · D5-3 — the terrain's two materials now publish the parcels' occupancy
 *   table (`userData.worldBytes`, 4,096 bytes each) to both fingerprints. It
 *   always was world — it used to travel inside the shader's text, where no
 *   hash saw it — and it is published on BOTH of its paths, so
 *   `?parcelfast=legacy` gives these same eight. `?parcels=off`: none.
 * · D5-2 — `city-fabric-business` and `city-fabric-youth` gain one instance
 *   per first-row balcony (78 on the tall plan, after the orbit's gate), and
 *   Susukino's authored edge is the finished one. `?facdepth=off`: neither.
 *   (`aFacStatic`, the per-building answer, is marked `derived` and is in no
 *   hash; the painted reveal, `?facreveal`, is a program.)
 * · D5-4 — `neon-signs`: the 袖看板 fused into the neon mesh, on their own
 *   'neon-sode' stream. `?sode=off`: none. The people of the pavements are
 *   dynamic and in no hash.
 * `?parcels=off&facdepth=off&sode=off` gives the capture above, eight of
 * eight, and so does the published tree under `?parcels=off`: outside those
 * three the world is the published one. Two clean loads agreed on all eight.
 *
 * Re-captured 2026-12-13 for Takayama's festival. The only new group is
 * `station-matsuri` (one mesh). With `?matsuri=off`, all 406 previous parts
 * and both hashes in all four seasons match 63f04fd. Two clean
 * `?canon&checkWorld` loads per quality level agreed on the eight values.
 *
 * Re-captured 2026-12-13 for the four street fronts opposite Takayama.
 * Only `station-matsuri` changes (one of 407 static parts). With
 * `?neighbours=off` all parts and both hashes match c301ef9. Two clean
 * `?canon&checkWorld` loads each on high and low agreed in all four seasons.
 *
 * Re-captured 2026-12-13 for Nagoya's shops, Nara's herd, the shelter
 * belt at Takayama and the four temple and shrine sites. Eight new parts.
 * The existing Nara park now fingerprints the softer distant deer. The
 * ground and embankment occupancy tables see the new footprints too.
 * Two clean captures per quality agreed. With the four flags off
 * (shops, deer, grove, shrines) all 407 parts match 6b7bc97.
 *
 * Re-captured 2026-12-13 for road traffic. The two ten-piece crossing
 * posts give way to a single working crossing and twenty road sections.
 * The occupancy tables in ground and embankment change with their
 * footprints. Both qualities agreed on two fresh loads per season.
 * With ?traffic=off all 415 parts and both hashes match 89a19aa.
 *
 * Re-captured 2026-12-13 after resizing and relighting the deer and stall.
 * Only art023-nara-edge-opaque and nara-sika differ from b82d088 in
 * all four seasons. Two clean loads per quality agree on all eight values.
 *
 * 2026-12-13, 0.3.4. The windbreak and tea rows in the new roadside
 * shots change only uji-crossing vs d21b908. Two clean loads per quality
 * agree in every season. Camera cuts have no effect on the static scene.
 *
 * 2026-12-13, mountain stops and return service. Two loads per quality
 * gave the same eight values. Against 0739a2b only 19 groups change:
 * station-mountain-* (3), woodland-* (4), canopy-cards, hanami-branches,
 * petal-carpet, petal-drift, ground-plane and embankment (tree occupancy),
 * passing-bed, passing-rails, passing-sleepers, veg-corridor (fence),
 * catenary-arms and catenary-poles. The return train itself is dynamic.
 * ?mountainstops=off&hanami=off&passing=off restores the old landscape.
 *
 * 2026-12-14, 0.3.7. Two clean loads per quality. Nine groups differ
 * from 12c2b94 in each season: tunnel-gallery, tunnel-portal-boxes,
 * tunnel-portals, woodland-yoshino, city-buildings-business,
 * city-buildings-green, city-fabric-business, ground-plane and embankment.
 * The last two include the terrain occupancy below the lower roofline.
 *
 * 2026-12-14, 0.3.8. Two clean loads per quality. Added 24 local views
 * and JL15's river and avenue (the tram is dynamic). Six relocated street
 * scenes, Inari's stone foxes and sightline reservations change neighbouring
 * lots, signs, planting and ground occupancy. With ?places=off all eight
 * hashes reproduce 170bce1. No change to platform positions or track.
 *
 * 2026-12-14, 0.4.0. Two loads per quality. Against e626dfa only
 * stop-diamond and ground-plane (new static footprints) change in all
 * four seasons. The exterior cutaway leaves the static meshes intact.
 *
 * 2026-12-14, 0.4.1. The 30 m enamel shares the existing stop-diamond
 * mesh at each station. Only its extended terrain footprint (ground-plane,
 * embankment) changes semantic hashes. All three distant board pools match
 * the previous reference in every season and quality.
 *
 * 2026-12-14, Shinsekai. Two clean loads per season. Only trench-panels
 * differs from 1882699. The exit steps down before the 100 m sign and
 * leaves one bay open. All boards and posts retain their transforms.
 *
 * 2026-12-14, Fuji. Two clean loads per quality. Only fuji-body and
 * fuji-snow differ from 46a582f in each season. The adjoining profiles
 * replace overlapping surfaces. Placement and structural hashes agree.
 */
// 2026-12-14 · 0.5.0. Longer closed line, 47 station scenes, 74 sleeper arcs,
// woodland, inn, bamboo, immutable props in sectors. Two cold loads in each
// quality yielded identical fingerprints for all four seasons.
// 2026-12-14 · Late Showa scenery. Against 8c89515, only the red tower,
// TV relay, brick terminal, payphones and neighbourhood power lines
// change. Two independent starts per quality agree across all seasons.
// 2026-12-14 · 0.5.3. Tokyo adds one interchange, with openings in the
// ground and the four local building groups (downtown, business, youth
// and near row). All other groups still match the late Showa pass.
// 2026-12-14 · Fuji crater. Two independent starts per quality. Only
// fuji-body and fuji-snow differ from c62fefd. The topology totals and
// the registered footprint remain the same through all four seasons.
// 2026-12-14 · Tokyo viaduct. Railway profile, finer running rails,
// mast and board heights, street reservations, spans and shopping blocks.
// Two clean loads per quality. Pedestrians and moving fleets are dynamic.
// Alba 86 · Only the urban station canopy and parapet change.
// Two clean canonical starts per quality, four seasons. Lights keep their height.
export const WORLD_REFERENCES: Record<Season, SeasonReference> = {
  spring: { semantic: '65e4f821', structural: '7e606ba7' },
  summer: { semantic: 'ff860b7e', structural: '3339a1dd' },
  autumn: { semantic: 'aa623529', structural: 'eec27a67' },
  winter: { semantic: 'e7a4fda0', structural: 'bd46f4f4' },
}

// ————————————————————————————————————————————————————————————————
// WHAT THESE HASHES DO NOT COVER — read before quoting them as "same world".
//
// 1. Only `Mesh`, `Points` and `Line` are walked. `Sprite` is not: the sun and
//    the moon are the only ones, they are repositioned every frame from the
//    clock, and they carry `userData.dynamic` to say so deliberately rather
//    than by omission. Anything else drawable that gets added later is
//    invisible here until this walk learns about it.
// 2. A `Points` or `Line` mesh is digested as ONE record holding its whole
//    buffer, unlike instances which are flattened individually. That is fine
//    while each of them is a single object — and it stops being fine the day
//    stars, petals or the catenary get split across sectors, because the
//    partition would then change the record. Flatten them like the instances
//    before sectorising any of those.
//
// So the guarantee the ring sectorisation may lean on is precise: INSTANCED
// POOLS can be repartitioned freely and the semantic hash will hold. It is not
// a blanket "the whole world is verified".
// ————————————————————————————————————————————————————————————————

export const CAPTURE_RECIPE =
  'Arranca dev (http://localhost:5173 — en el Mac de Rubén 127.0.0.1:5173 puede ser otro proyecto), ' +
  'vacía localStorage/sessionStorage y abre http://localhost:5173/?canon&checkWorld. El mundo completo se mide en ' +
  'spring→summer→autumn→winter; repite la carga y copia los ocho valores calculados a worldReferences.ts.'

export interface ReferenceResult {
  season: Season
  semantic: string
  structural: string
  /** The one that must hold across a partition change. */
  semanticOk: boolean
  /** Informational: false after sectorising is expected, not a failure. */
  structuralOk: boolean
}

export function compareToReference(season: Season, semantic: string, structural: string): ReferenceResult {
  const ref = WORLD_REFERENCES[season]
  return {
    season,
    semantic,
    structural,
    semanticOk: semantic === ref.semantic,
    structuralOk: structural === ref.structural,
  }
}

/** Human-readable verdict — the line that says whether a refactor kept the world. */
export function summariseReferences(results: ReferenceResult[]): string {
  const broken = results.filter((r) => !r.semanticOk)
  const restructured = results.filter((r) => r.semanticOk && !r.structuralOk)
  if (broken.length) {
    return `❌ EL MUNDO CAMBIÓ en ${broken.map((r) => r.season).join(', ')} — el hash semántico no coincide con la referencia.`
  }
  if (restructured.length) {
    return `✅ Mismo mundo, construido distinto (${restructured.map((r) => r.season).join(', ')}): es lo que se espera tras sectorizar. Re-captura el estructural cuando el refactor esté cerrado.`
  }
  return '✅ Idéntico a la referencia en las cuatro estaciones, semántico y estructural.'
}
