// Explicit `.ts` imports: test/streetLife.test.ts runs this under node's own runner.
import * as THREE from 'three'
import { STATIONS } from '../data/stations.ts'
import { groundHeightAt } from './Track.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { ART021_STATIONS } from './art021Contract.ts'
import { KANBAN_APPROACH_BOX } from './facadeLayout.ts'
import { PARCEL_LOTS5, cityParcelStops, parcelAt, parcelHash, type UrbanStop } from './terrainArt.ts'
import { GFX } from './gfxFlags.ts'
import { CORRIDOR } from './corridorLayout.ts'

// ————————————————————————————————————————————————————————————————
// The street that is lived in (design meeting 5, D5-4, `?street=off`).
//
// The seven blind judges said it of every downtown pose: «la calle no tiene
// nada» — no people, no bicycles. This puts people on the pavements beside
// the line, and parked bicycles, in the SAME instanced sprite draw as the
// platforms' crowd (Passengers.ts): no draw, no program, no texture.
//
// Two halves, both here so a node test can drive them without a browser:
//
//   · planStreetSpots — WHERE a person may stand. Static: computed once from
//     the built world, its jitter rolled from the 'street-life' stream (no
//     other system draws from it). A spot is refused in the gauge and the
//     corridor (inside the fence), in a station's volume (the 70 m platform
//     and the cameras around it, both sides), at a level crossing and on its
//     road, behind an approach board (its whole KANBAN_APPROACH_BOX) and
//     wherever something already stands on the ground (the obstacle grid
//     below: the strip's pieces, the fabric, the houses, the authored edges,
//     the station kits, the poles). Consecutive free spots of one lane and
//     side are a RUN: what a walker walks along.
//   · StreetLife — WHO stands there now. Dynamic and unseeded on purpose (it
//     is life, not the map; userData.dynamic keeps it out of the
//     fingerprints): ≤ STREET.maxActive slots recycled around the eye. A slot
//     appears or leaves only out of the view frustum or beyond the 108 u at
//     which the platform crowd already turns to sprites — except on a cut
//     (a teleport, a change of camera), which may reseed everything at once.
//
// Frame cost: positions of the active walkers only, one bounded update range,
// no allocation (typed arrays and scratch vectors made once).
// ————————————————————————————————————————————————————————————————

export const STREET = Object.freeze({
  /**
   * Live slots, walkers + standers + bicycles (acta: ≤ 120). 4 triangles each
   * (the sprite and its contact shadow), drawn or not: with the 袖看板's cap
   * (neonAtlas.SODE.max) that is the acta's +1.000 at night.
   */
  maxActive: 105,
  /** Slots live within this distance of the eye (acta: 160 u). */
  radius: 160,
  /** Nothing appears or leaves inside the frustum nearer than this (the 3D crowd's sprite cut, acta: 108 u). */
  lodDistance: 108,
  /** The frustum test's margin: a sprite is 1.15 u wide and the frustum is the previous frame's. */
  frustumPad: 2.5,
  /** Spots along a lane, world units. */
  pitch: 2.5,
  /** Lane laterals from the centreline: just behind the corridor fence (7.0 / −6.6), then out toward the buildings. */
  lanes: [7.9, 9.5, 11.3, 13.3, 15.4, 17.6] as readonly number[],
  /** ± this much per run start (the 'street-life' stream). */
  laneJitter: 0.25,
  /** Nothing nearer the centreline than this — the fence, and 4 u clear of the outer rail many times over. (A quiet zone's path: STREET_QUIET.pathBehindFence.) */
  innerMin: 7.6,
  /**
   * A station's volume, either side of its marker and on both sides of the
   * line: the 70 m platform, its 3 u ends, the CCTV mount beyond, and as much
   * again so nobody on the street reads as standing at the platform's head
   * beside the 駅員 (revision: Nagoya).
   */
  stationHalf: PLATFORM_GEOM.len / 2 + 14,
  /** The level crossing's cone and road (terrainArt.PARCEL.crossingClear 30 + its fade 8, plus a body). */
  crossingClear: 39,
  /** A body is a column from just above the ground to above head height; anything solid in it refuses the spot. */
  bodyFrom: 0.15,
  bodyTo: 2.0,
  bodyR: 0.45,
  /** Share of spots that hold a parked bicycle instead of a walkway (they break the run there). */
  bikeShare: 0.07,
  /** Share of the people that stand (talking, waiting) instead of walking. */
  standShare: 0.15,
  /** A walkway shorter than this many spots holds people standing, never walking (one spot: a walk on the spot). */
  minWalkRun: 3,
  /**
   * The walk cycle the sprite sheet draws: 4 frames at 7.5 frames/s
   * (Passengers.ts' vertex shader), two steps of 0.4 u. A walker moves at
   * stride / cycle ± speedJitter — the feet do not slide (acta: ±15 %).
   */
  frames: 4,
  frameRate: 7.5,
  stride: 0.8,
  speedJitter: 0.1,
  /** No two walkers nearer than this share a phase (frame offset of the cycle). */
  phaseRadius: 10,
  /** An eye that jumps this far in one frame was cut (teleport, change of view): the street may reseed. */
  cut: 30,
  /** Density by the eye's urbanity (AmbienceTrack.sample at the EYE's t): a floor for the Kyoto market streets, all slots downtown. */
  densityFloor: 0.4,
  /** On a reseed, this share of the slots goes to spots inside the frustum (a cut is the only time a slot may appear in view). */
  seedInView: 0.85,
  /** …and of those, this share within seedNearDistance of the eye (the density near the eye comes first: acta, Aiko). */
  seedNear: 0.8,
  seedNearDistance: 60,
  /** Non-roof triangles whose lowest point is above this are not stored (no body on the walked ground reaches them). */
  wallSkipAbove: 4,
  /**
   * The ground round a spot that must be walked ground too (the four
   * neighbours at this distance, along the line and across it): a person
   * at the very edge of a paddy or a 畑 reads as standing in it (the blind
   * look: «de pie sobre los arrozales inundados» at Nara, figures on the
   * furrows at Enoshima).
   */
  groundAround: 2,
  /**
   * In a car park with painted stalls or rope markers (lotMarked), further
   * than this from an OUTER joint (one with something that is not a marked
   * lot on its other side) is the middle of the lot: nobody stands there and
   * no bicycle is left there, people only walk through it (the blind look:
   * «gente de pie en medio de las plazas de un aparcamiento vacío»; the
   * brief: «en el borde/acera del solar o caminando por él»).
   */
  lotEdge: 1.2,
  /** A walker arrives in the middle of a marked car park only with at most this many walkers within phaseRadius. */
  lotWalkersNear: 2,
  /** At night (the day cycle's nightFactor over this) no bicycle is parked out: one in a dark street read as clutter. */
  bikeNight: 0.5,
  /** Two people never closer than this when one appears. */
  personal: 1.4,
  /** …and no more than `clusterMax` within `clusterRadius` of a newcomer: a street, not a gathering on one lot (revision: Nishiki). */
  clusterRadius: 7,
  clusterMax: 3,
})

/**
 * The street with life in it (Rubén, 2026-12-01: «bullicioso en ciudad y
 * algo más sosegado en rurales», `GFX.npcLife`) and the schoolchildren
 * (`GFX.schoolKids`). Nothing of STREET above changes: where a person may be
 * is the plan's, and `?npclife=off&kids=off` is the published street to the
 * number. What changes with them is WHO is out, how many and at what pace.
 *
 * The walk cycle is driven per person on the CPU (the sprite's fixed-frame
 * mode, MODE_POSE): the shader's walk runs every walker at 7.5 frames/s, so a
 * hurried walker and a slow one cannot both keep their feet planted on it.
 * Here a walker's frame advances by the ground it covers (framesPerUnit at
 * the drawn stride, scaled with the sprite): the feet do not slide at any pace.
 */
export const STREET_LIFE = Object.freeze({
  /** Live slots (the acta's ceiling, 120). */
  maxActive: 120,
  /** Density at urbanity 0 (a 下町 street, a village), and the curve up to all slots downtown. */
  densityFloor: 0.12,
  densityPower: 1.3,
  /** Share of the adults that stand (talking, waiting), rural → urban. */
  standRural: 0.3,
  standUrban: 0.05,
  /** Rural pace: everyone at an unhurried walk. */
  ruralSpeedMin: 0.9,
  ruralSpeedMax: 1.1,
  /** Urban paces: a share in a hurry, most at a normal pace, a few slow. */
  hurryShare: 0.26,
  hurryMin: 1.85,
  hurryMax: 2.2,
  slowShare: 0.08,
  slowMin: 1.1,
  slowMax: 1.3,
  normalMin: 1.4,
  normalMax: 1.7,
  /** Walk frames per unit of ground at sprite scale 1: 4 frames per 0.8 u (two steps of 0.4 u). */
  framesPerUnit: STREET.frames / STREET.stride,
  /** A walker stops a moment and walks on: every this many seconds (min, max), for this long, rural → urban. */
  pauseEveryRural: [8, 18] as readonly number[],
  pauseEveryUrban: [9, 26] as readonly number[],
  pauseRural: [2.2, 5] as readonly number[],
  pauseUrban: [0.8, 2.2] as readonly number[],
  /** A stander shifts its weight / turns this often (s), rural → urban. */
  shiftRural: [2.8, 6.5] as readonly number[],
  shiftUrban: [1.2, 3] as readonly number[],
  /** Share of walking arrivals that bring company (2–3 walking together), rural → urban; rural standers talk in pairs. */
  groupRural: 0.12,
  groupUrban: 0.2,
  chatRural: 0.35,
  /** Spacing of people walking together, and of a pair talking (spots of STREET.pitch: 1.5 u). */
  groupGap: 0.6,
  /** At full urbanity this share of the arrivals is sought within nearArrival of the eye (out of view still): the crowd fills near first. */
  nearShare: 0.65,
  nearArrival: 70,
  /** On a cut at full urbanity: this share of the slots within seedNearDistance. */
  seedNear: 0.9,
  /**
   * What the player sees of a city street is its FRONT: the walkways with
   * nothing solid between them and the line (StreetSpots.front). At full
   * bustle a spot behind a house is refused this often (the dice of
   * pickSpot): the crowd is spent where it can be seen (the moving look:
   * «la calle de ciudad desde la cabina se ve igual de concurrida»).
   */
  frontBias: 0.85,
  /**
   * …and this share of the arrivals, at full bustle, is sought AHEAD of the
   * camera (in front of its plane, beyond the sprite cut: out of view, about
   * to come into it), where a cab running forward will meet them.
   */
  aheadShare: 0.75,
  /** Out of view and this far behind the camera's plane, a person leaves: its slot is wanted ahead. */
  behindRelease: 25,
  /**
   * An adult meeting a file of children (or the file meeting a stander) on
   * its walkway steps aside this far, eased over sideRate u/s: nobody walks
   * through a file (the moving look: an adult walking through Nagoya's file).
   */
  sideStep: 1,
  sideRate: 1.6,
  /** …when a child of a file is within this distance of it. */
  sideNear: 2.6,
  /**
   * Two bodies and a hand (2·STREET.bodyR and a margin): no grown-up walks,
   * steps aside or stands nearer a child than this, nor a waiting child steps
   * nearer a grown-up (the moving look: an adult walked through a group
   * waiting at the end of its walkway, 0.00 u at Nara 15:00). A walker that
   * would come nearer waits (kidHold) and, after `kidHoldMax` s, turns back.
   */
  kidRoom: 0.95,
  /** …but a child passes a grown-up waiting stepped aside for it this near (2·STREET.bodyR and a hand: adultCloser). */
  passRoom: 0.92,
  kidHoldMax: 4,
  /**
   * Standing is the shader's sway (MODE_IDLE, as published), the life laid ON
   * it (Rubén: «están estáticos»): a look holds a profile that still sways
   * (frames 3 and 5 at the shader's cadence, `swayRate` Hz), as the platform's
   * crowd does (Passengers.ts' pose).
   */
  swayRate: 1.7,
  /**
   * Nobody is drawn on top of anybody for long (measured at 2413d75: pairs
   * under 0.4 u for 5 s and more of a minute, 6–14 a case at Tokyo against
   * 0–2 published — two walkers going one way at nearly one pace on one
   * walkway, the quicker walking through the slower for 10–25 s; two on a
   * walkway of a few spots crossing at every turn; a stop on top of someone).
   * A walker closing on one walking its way ahead of it keeps this far behind
   * (u along the walkway, two bodies): it follows at that one's pace and
   * takes its own again when the other turns or stops.
   */
  followGap: 0.9,
  /**
   * Passing somebody on its walkway — one coming the other way, or one
   * standing, stopped or waiting — a grown-up keeps to its side by this much
   * (u, eased at sideRate, to the side the plan validated for its way,
   * StreetSpots.aside; for one still, either) while they are within
   * swerveNear along it: two people pass a body apart instead of walking
   * through each other (two on a walkway of a few spots crossed at every
   * turn, ≈ 10 s of a minute on top of each other).
   */
  swerve: 0.45,
  swerveNear: 1.5,
  /**
   * …but on a walkway shorter than this (spots) with a spot where the plan
   * left no side free nobody can pass anybody: it is stood on, not walked
   * (one who would walk it stands at its spot). Two pacing one crossed at
   * every turn, one pacing past one standing passed it as often.
   */
  narrowRun: 6,
  /** A walker stops a moment only where nobody else is within this (u): a stop lasts seconds. */
  stopRoom: 0.9,
  /** People walking together come only where their walkway leaves them this much (spots) past their own length. */
  groupWalk: 2,
})

/**
 * The 小学生 on their way to and from school (集団登校): a file of 3 to 6,
 * all one way, at their pace, ≈ 0.72 of an adult. Hours of the game's clock.
 */
export const SCHOOL = Object.freeze({
  /**
   * [from, to) in hours: going in, coming out. The game's day lasts 480 real
   * seconds (an hour is 20 s) and a session starts at 7:30: at 7–8.5 and
   * 14.5–16.5 there were children 70 s of every 480, and a player who drove
   * two minutes saw none (revision). 6:45–9:15 and 14:00–17:15 are 115 s.
   */
  windows: [
    [6.75, 9.25],
    [14, 17.25],
  ] as readonly (readonly [number, number])[],
  /**
   * Night: from this hour until `nightTo`, no child comes out (none arrives;
   * one still out leaves out of view).
   */
  nightFrom: 19,
  nightTo: 6.5,
  /**
   * The backstop for a camera that never looks away: from this hour (until
   * nightTo) a child still out leaves even in view. Every other departure of a
   * child is out of view, like an adult's (revision: whole files used to
   * vanish at the end of their walkway, and every child left at 19:00 on one
   * frame).
   */
  leaveBy: 20,
  /** …a camera standing still: it moves slower than this (u/s; a cab at a platform, a still view, a crawl below 3.4 km/h). */
  stillEye: 0.3,
  /**
   * 遠足 / お散歩: between the two windows, by day, a class out in file with
   * its teacher in front — in part of the zones at a time (excursionHour),
   * one file in the reach at most.
   */
  excursionFrom: 9.25,
  excursionTo: 14,
  /** A zone hosts the outing in the hours where (zone + hour) % excursionCycle ≠ 0: two of three. */
  excursionCycle: 3,
  /**
   * The file of an outing, its two grown-ups included: one at each end, so
   * whichever way the file walks a teacher leads it (a file turns as one at
   * its walkway's end; with a single teacher she closed it after the turn).
   */
  excursionMin: 5,
  excursionMax: 7,
  fileMin: 3,
  fileMax: 6,
  /** Gap between two children of a file (u). */
  gap: 1.1,
  /** …and between two of a file stopped at the end of its walkway going home (bunched as at a crossing, never heaped). */
  endGap: 0.55,
  /**
   * A file only takes a walkway with this much free ground past its own
   * length (spots of STREET.pitch: 12.5 u). On a walkway of 3 to 5 spots a
   * file of 5 turned every few seconds and walked on the spot for a minute
   * (the moving look: Nagoya, 16:20 → 19:58, the file on one pixel).
   */
  walkFree: 5,
  /**
   * Which walkways a file prefers (StreetSpots.sight): from eyes this far
   * short of a spot along the line (the cab's approach), a child's shoulder
   * (`sightY` over its feet) is seen over whatever stands between. A walkway
   * whose spots are seen on average from `sightRun` of the eyes weighs
   * `sightWeight` times one that is not (behind Kamakura's and Yokohama's
   * houses the files were alive and nobody saw them).
   */
  sightEyes: [20, 40, 70] as readonly number[],
  sightY: 0.9,
  sightRun: 1.5,
  sightWeight: 12,
  /**
   * A child is seen whole or not at all (StreetSpots.veil; «mejor nadie que
   * cabezas flotando»): from eyes every `veilEvery` u from `veilNear` to
   * `veilFar` short of a spot along the line (the cab's approach and the
   * platform it stops at, out to STREET.lodDistance), nothing lower than
   * `veilTall` over the ground may cross the line to its waist (`veilWaist`
   * over its feet): over such a thing its cap would show and its body not
   * (the low dark blocks past Tokyo's platform, the corridor hedge: for 8–11 s
   * at the start of a session only the yellow caps glided along their edge).
   * Its feet (`veilFeet`) likewise, the platform's slab included. Such a spot
   * is veiled; the children keep to the longest unveiled stretch of their
   * walkway (StreetSpots.kidLo/kidHi), the rest is the grown-ups'. Behind what
   * is taller — the line to the cap (`veilCap`) crossed too — the child is
   * simply not seen, which is allowed. The line is asked every `veilStep` u in
   * plan with a probe `veilProbe` wide, from past the corridor's fence to short
   * of the body, and only what stays across it `veilRun` probes in a row
   * counts: a post or a rail the line passes by hides no body (revision: at
   * Karuizawa a fence's rail «hid» the waist of children seen whole). (Every
   * 0.5 u, 4 in a row: the same cover, twice the plan's time.)
   */
  veilNear: 12,
  veilFar: 108,
  veilEvery: 12,
  veilStep: 1,
  veilProbe: 0.3,
  /** …the line asked from this far off the track (CORRIDOR: nothing stands nearer than the ballast's foot, 4.8). */
  veilFrom: 4.8,
  veilRun: 2,
  veilTall: 2.4,
  veilWaist: 0.5,
  veilFeet: 0.15,
  veilCap: 1.17,
  /**
   * 集合場所: where the cab sees no walkway long enough for a file (Kamakura's
   * and Yokohama's seen stretches are 2 to 10 u: the houses stand behind
   * them), the children of a file wait together for the rest of it on a
   * short stretch it does see (≥ `gatherRun` spots, its lane within
   * `gatherLat` of the line) — standing, shifting, looking about; they leave
   * as a file does. Never more than `gatherMax` of them.
   */
  gatherRun: 2,
  gatherLat: 11.6,
  gatherMax: 5,
  /**
   * A group that waits does not wait for ever, nor stand like posts (Rubén:
   * «se deben mover un poco más, están estáticos»; revision: at Tokyo's start
   * seven children stood 20 s and none was seen to do anything from the cab).
   * Waiting, each child now and then (every `millEvery` s) turns to a
   * friend, takes a step or two and back (at most `millReach` u along its
   * stretch or a validated step aside, at `millSpeed`, its feet by the ground
   * covered), marks time a moment, or shifts its weight. Once all are there
   * and `gatherWait` s have passed, the group sets off as a file (the one
   * nearest the way first) where the plan found a walkway within `linkReach`
   * u of an end of its stretch (StreetSpots.linkRun, asked of the world every
   * `linkProbe` u) that no other file walks; where there is none it goes on
   * waiting, alive.
   */
  millEvery: [0.9, 2.2] as readonly number[],
  millReach: 0.9,
  millRoom: 0.6,
  millSpeed: 0.85,
  millMarch: [0.5, 0.9] as readonly number[],
  /**
   * A waiting child that has not stepped for this long (s) takes the next
   * step it has room for — also with a grown-up near, a step that takes it no
   * nearer one (revision: a group 15 s still at Tokyo, 9:10, an adult turning
   * at its walkway's end beside them, then a run of looks and marches).
   */
  millForce: 5,
  gatherWait: [5, 9] as readonly number[],
  /** …but kept from setting off by a grown-up, it asks again after this (s): one pacing its stretch is behind it only a moment. */
  adultRetry: 1,
  /** A file on its walkway kept from a grown-up (crossHold, STREET_LIFE.kidRoom) waits this long (s), then turns (turnFile). */
  adultWait: 1.5,
  linkReach: 12,
  linkProbe: 0.5,
  /**
   * The step across keeps this far (u) from every other walkway (StreetSpots.linkRun), and a child crossing waits
   * while a child of another group is nearer than it (crossHold): two bodies and a hand, never through anyone.
   */
  linkClear: 1,
  /**
   * A file that turned round for a grown-up with nowhere to step aside does
   * not turn again for this long (s): turning every frame left it trembling
   * on the spot over the adult (revision: 0.00 u, 8.000 turns).
   */
  turnCool: 4,
  /**
   * A file turns round at the end of its walkway at most once in this long (s).
   * Sooner (a short walkway, in view: revision, Takayama and Nara, a file going
   * to and fro over 4–6 m every 7–9 s "on guard") it waits there as a group
   * waits — milling (SCHOOL.mill*) — for the rest of it, and walks back.
   * That wait is by design: this figure, then the children back at their
   * places — a moment and a step at most once the wait is over (mill stops
   * them; tested). Measured (96 runs of 2 min, 8 zones, 7:24 and 14:30,
   * stopped and at 20 km/h): 59 waits, median 16.9 s, p90 24.1 s, longest
   * 41.1 s — the two over 34 s a child held off its place by a grown-up
   * standing by it, which it does not step toward. (Before the stop, a
   * walkway without a link let the children mill on: median 19.1 s, p90
   * 41.1 s, up to 50.1 s, n = 47 — the old «at most ≈ 34 s» was not so.)
   */
  turnAgain: 32,
  /**
   * A file going home that stops in line at the end of its walkway while that
   * end is still seen (it cannot walk off there) waits as a group waits —
   * milling — this long (s) at a time, and walks off as soon as the end is
   * out of view (revision: Takayama 9:33, three children stood 29–34 s on
   * one frame in view).
   */
  homeWait: [5, 9] as readonly number[],
  speedMin: 1.1,
  speedMax: 1.3,
  /** Sprite scale of a child (an adult's is 0.92–1.06). */
  scaleMin: 0.7,
  scaleMax: 0.76,
  /** Each child's stride differs by up to this (the file never marches in step, the feet slide ≤ 6 %). */
  strideJitter: 0.06,
  /** Children out at school hours (slots), at urbanity 0 (residential) and 1 (downtown). */
  slotsResidential: 12,
  slotsUrban: 6,
  /** Out of the windows, by day: the chance a cut finds one stray file. */
  strayChance: 0.2,
})

/**
 * The quiet zones' street (GFX.npcLife; Rubén: «algo más sosegado en
 * rurales», not nobody). A village by the line has no pavement: it has the
 * path that runs along the railway fence and past the front of the houses.
 * There only the lanes nearest the fence are walked (the path), every rule of
 * where nobody may be still holds, and few are out, slowly: about a tenth of
 * a city street, more of them standing or talking, nobody in a hurry, the
 * village almost empty at night, and at school time one file of children
 * down the path (集団登校). With `?npclife=off` none of it exists: no street
 * in the quiet zones, as published.
 *
 * The districts do not tell a tourist town (Kiyomizu, Arashiyama) from a
 * village (both are `green` / `shitamachi`): they are walked alike.
 */
export const STREET_QUIET = Object.freeze({
  /** How many of STREET.lanes (from the fence out) a quiet zone walks: 7.9 / 9.5 / 11.3 u, the path. */
  lanes: 3,
  /**
   * The first of them, in a quiet zone, is the path itself, pressed to the
   * railway fence: this far behind it (u; the fence stands at +7.0 / −6.6,
   * CORRIDOR.fence), its run's lane jitter scaled by `pathJitter`. At 7.9 the
   * spot's outer neighbour (STREET.groundAround) lies in the first row of
   * fields almost everywhere, so the rule that keeps people off a 畑's edge
   * left no path at all; pressed to the fence it is the verge the terrain
   * leaves between the fence and the fields (parcels fade in from 9 u).
   */
  pathBehindFence: 0.8,
  pathJitter: 0.3,
  /** …and only where the fence stands in front of it (a body's probe this wide on the fence line meets it): no fence, no path. */
  fenceProbe: 0.15,
  /** Live slots with the eye in a quiet zone by day (people and their company; Nagoya has 120). */
  slotsDay: 14,
  /** …and at night (nightFrom → nightTo): one or two people in the whole reach. */
  slotsNight: 2,
  nightFrom: 20,
  nightTo: 5.5,
  /** Share of the arrivals that stand (talking, waiting at a gate): more than a city's, more than a 下町's. */
  standShare: 0.3,
  /** Children out at school hours (slots): one file, at most a short second one. */
  kids: 6,
  /** Their pace in the village (u/s): nobody in a hurry, not even to school. */
  kidSpeedMin: 0.95,
  kidSpeedMax: 1.1,
  /** Share of the arrivals sought ahead of the camera (out of view, about to come into it): a cab meets the few there are. */
  aheadShare: 0.6,
  /** A path spot behind a shed or a wall is passed over this often: the village's few are spent where the cab sees them. */
  frontBias: 0.85,
  /** Spots tried per arrival with the eye on a path (a city street tries 12): its spots are few and far between. */
  tries: 40,
  /**
   * With the eye in a quiet zone a newcomer finds at most `spreadMax − 1`
   * others within `spreadRadius` (u): the arrivals sought ahead all fell on
   * the few path buckets just beyond the next platform, seven people within
   * ten units at the vanishing point (approach series, Kōyasan).
   */
  spreadRadius: 16,
  spreadMax: 3,
  /** With the eye in a city zone, a spot of the neighbouring village is taken this often: the city's crowd does not spill into it. */
  spill: 0.12,
  /**
   * Where the line runs between the hill's stone walls (石垣, Scenery's
   * HILL_WALLS at ±8.35 — the corridor fence stops where they stand: a wall
   * `wallProbe` wide meets the probe at `wallLateral`, no fence at the
   * fence's) nobody walks in a quiet zone, on any lane. The wall stands 1.4
   * over the crown behind it and the cab's eye 3.6: from anywhere on the
   * approach the wall's top cuts a person there at the neck, and the crown
   * opened for Kiyomizu and Shirakawa-gō showed heads gliding along the
   * wall's top (the moving look). Nobody is better than floating heads.
   * `wallReach` steps either side of a walled one are kept clear too (a
   * wall's end).
   */
  wallLateral: 8.35,
  wallProbe: 0.15,
  wallReach: 1,
})

/**
 * Quiet zones whose open ground is a few patches between the paddies (their
 * approach runs between the hill's walls and rice fields; nobody may stand in
 * either): with the eye there, the slots by day, the share of walkers that
 * bring company (a city's is STREET_LIFE.groupUrban) and how many may gather
 * within STREET_QUIET.spreadRadius (`spreadMax`). 清水寺's hill is walked by
 * tourists, in pairs and small groups at the few places to stand; Shirakawa-gō
 * keeps a village's few, but two or three neighbours may meet at one gate.
 */
export const STREET_QUIET_STATION: Readonly<Record<string, { slotsDay: number; group: number; spreadMax: number }>> = Object.freeze({
  kiyomizu: { slotsDay: 22, group: 0.3, spreadMax: 6 },
  'shirakawa-go': { slotsDay: 14, group: 0.12, spreadMax: 4 },
})

/** Is the game's clock in the quiet zones' night (STREET_QUIET.nightFrom → nightTo)? */
export function quietNight(hour: number): boolean {
  const h = ((hour % 24) + 24) % 24
  return h >= STREET_QUIET.nightFrom || h < STREET_QUIET.nightTo
}

/** A quiet zone's street (GFX.npcLife): a quiet tier that is not one of the authored edges (those are streets already). */
export function quietStreetZone(stationIndex: number): boolean {
  const st = STATIONS[stationIndex]
  if (!st) return false
  return st.theme.tier === 'quiet' && !(ART021_STATIONS as readonly number[]).includes(stationIndex)
}

/**
 * How busy a district's street is (GFX.npcLife): the pace, who stands, who
 * walks together, how many are out. Not AmbienceTrack's urbanity, which
 * puts the business districts (Tokyo, Ginza, Yokohama) with the bay at 0.5:
 * the street of 東京 is a city's. Game hands the value of the zone the eye
 * is in (StreetFrame.bustle).
 */
export const STREET_BUSTLE: Readonly<Record<string, number>> = Object.freeze({
  downtown: 1,
  youth: 1,
  business: 0.9,
  bay: 0.45,
  shitamachi: 0.1,
  green: 0,
})

/**
 * A station whose street is not its district's (by id): 錦市場 is a covered
 * market, Kyoto's busiest street, in a 下町 district — with the district's
 * 0.1 it fell from 12 people in view to 4 (revision). «Sosegado» is for the
 * quiet zones' paths, not for a market.
 */
export const STREET_BUSTLE_STATION: Readonly<Record<string, number>> = Object.freeze({
  nishiki: 0.85,
})

/** How busy the street of station `stationIndex`'s zone is (Game hands it as StreetFrame.bustle). */
export function streetBustle(stationIndex: number): number {
  const st = STATIONS[stationIndex]
  if (!st) return 0
  return STREET_BUSTLE_STATION[st.id] ?? STREET_BUSTLE[st.theme.district] ?? 0
}

/** Is the game's clock in a school window? (Indexed: it runs every frame.) */
export function schoolHour(hour: number): boolean {
  const h = ((hour % 24) + 24) % 24
  const W = SCHOOL.windows
  for (let k = 0; k < W.length; k++) {
    const w = W[k]
    if (h >= w[0] && h < w[1]) return true
  }
  return false
}

/** Is it night for the children (none comes out)? */
export function schoolNight(hour: number): boolean {
  const h = ((hour % 24) + 24) % 24
  return h >= SCHOOL.nightFrom || h < SCHOOL.nightTo
}

/** Past the backstop (SCHOOL.leaveBy → nightTo): a child still out leaves even in view. */
export function schoolLate(hour: number): boolean {
  const h = ((hour % 24) + 24) % 24
  return h >= SCHOOL.leaveBy || h < SCHOOL.nightTo
}

/** Does zone `zone` host a class's outing (遠足) at this hour? Between the windows, by day, two zones of three at a time. */
export function excursionHour(zone: number, hour: number): boolean {
  const h = ((hour % 24) + 24) % 24
  if (h < SCHOOL.excursionFrom || h >= SCHOOL.excursionTo || zone < 0) return false
  return (zone + Math.floor(h)) % SCHOOL.excursionCycle !== 0
}

/** Live slots of the street block: the published 105, or 120 with life or children (the acta's ceiling). */
export function streetCapacity(life: boolean, kids: boolean): number {
  return life || kids ? STREET_LIFE.maxActive : STREET.maxActive
}

/** How many of the slots are live at an eye of this urbanity, with life (GFX.npcLife): a village is not half of Tokyo. */
export function streetDensityLife(urbanity: number): number {
  const u = Math.min(1, Math.max(0, urbanity))
  return STREET_LIFE.densityFloor + (1 - STREET_LIFE.densityFloor) * Math.pow(u, STREET_LIFE.densityPower)
}

/**
 * A walker's pace (u/s) at this urbanity from two dice: rural walkers all
 * unhurried; urban ones a mix of hurry, normal and slow. In between, the
 * first die picks which of the two the walker is.
 */
export function streetPace(urbanity: number, a: number, b: number): number {
  const u = Math.min(1, Math.max(0, urbanity))
  const L = STREET_LIFE
  if (a >= u) return L.ruralSpeedMin + (L.ruralSpeedMax - L.ruralSpeedMin) * b
  // a < u: an urban walker; reuse the die's position within [0, u) for its kind.
  const k = u > 0 ? a / u : 0
  if (k < L.hurryShare) return L.hurryMin + (L.hurryMax - L.hurryMin) * b
  if (k < L.hurryShare + L.slowShare) return L.slowMin + (L.slowMax - L.slowMin) * b
  return L.normalMin + (L.normalMax - L.normalMin) * b
}

/**
 * An approach board as the cab reads it (Scenery.buildApproachBoards: a
 * 1.7 × 1.25 plate 2.15 over the ground, 7.5 u to the driver's left), its
 * rectangle grown by half its size on every side, and the eye distances it
 * is read from (36 u in: further, the plate is a few pixels and a figure
 * beside it is a figure in the street). A pedestrian whose body
 * falls inside that rectangle from any of those eyes is refused: nothing
 * walks behind or in front of the board's face as the driver reads it
 * (measured against the tableros of ed1fc43, night and day). Everywhere else on
 * the board's side the street is the street (revision: the whole
 * KANBAN_APPROACH_BOX emptied the pavements of every reclaimed pose; the box
 * is for loud emitters, and still holds for the 袖看板).
 */
export const BOARD_SIGHT = Object.freeze({
  lateral: 7.5,
  halfW: 0.85,
  y: 2.15,
  halfH: 0.625,
  grow: 0.5,
  eyeY: 3.15,
  eyes: [10, 13, 16, 20, 24, 28, 32, 36] as readonly number[],
})

/**
 * The parcel families nobody walks on (terrainArt.parcelAt): a 畑's furrows
 * and a paddy's water or crop. The lots of the town (asphalt, gravel, earth),
 * a meadow and the verge inside the first row are ground a person crosses.
 */
export const STREET_UNWALKABLE: readonly string[] = Object.freeze(['paddy', 'field'])

/**
 * Is the ground at (x, z), `lateral` from the centreline, ground a person
 * walks on? A parcel that is a 畑 or a paddy is not (the revision found
 * people on furrows at Nishiki and on a flooded paddy at Nara). The verge
 * inside the first row of parcels is: a path between the fence and the
 * fields, the 畦道 of a farmed stretch. `parcel` is terrainArt.parcelAt at
 * the spot's own t (Game supplies it).
 */
export function streetGroundWalkable(x: number, z: number, lateral: number, parcel: (x: number, z: number, lateral: number) => { strength: number; family: string }): boolean {
  return groundWalkable(parcel(x, z, lateral))
}

/** The parcel the terrain paints at a point, as far as the street needs it (terrainArt.ParcelSample). */
export interface StreetGround {
  strength: number
  family: string
  /** Distance to the nearest 畦 / joint (u). */
  edge: number
  /** parcelKey(row, cell): the cell's own hash, which decides its markings. */
  key: number
}

/** A parcel a person walks on: faint (the fence's verge, a crossing) or not a 畑 or a paddy. */
export function groundWalkable(p: { strength: number; family: string }): boolean {
  return p.strength < 0.5 || !STREET_UNWALKABLE.includes(p.family)
}

/**
 * A car park the terrain marks out: asphalt (stalls) or, with D5-3's lots
 * (`lots5`), the gravel lots whose cell die is under ropeShare (トラロープ)
 * — the shader's own test (terrainArt's lot branch: fo = the hash's low
 * byte). Parcels the terrain paints at less than half weight are not.
 */
export function lotMarked(p: StreetGround, lots5: boolean): boolean {
  if (p.strength < 0.5) return false
  if (p.family === 'asphalt') return true
  return lots5 && p.family === 'gravel' && (parcelHash(p.key) & 255) / 256 < PARCEL_LOTS5.ropeShare
}

/** The graphics fuses the street's ground answers to (gfxFlags' names; Game hands GFX itself). */
export interface StreetGroundFlags {
  readonly parcels: boolean
  readonly groundTone: boolean
  readonly lots5: boolean
}

/**
 * The parcel the terrain PAINTS at a street spot (D5-4), asked of
 * terrainArt.parcelAt exactly as nearRow.ts' nearRowLife asks it for its
 * cars — TWIN of its `mineralAt`: the same three conditions, changed
 * together.
 *   · `?groundtone=off`: the mineral weight is 0 (writeGroundTone writes k = 0).
 *   · a trench (trenchDepthAt > 0.4): 0 (the ribbon writes 0 there).
 *   · `?parcels=off`: no parcel is painted, so there is no ground to ask —
 *     undefined, and every spot is walked ground.
 * Otherwise the AmbienceTrack's mineral (`mineralOf`, Game's
 * ambience.sample(t).groundMineral.w), in 4 u bins like nearRow's. With
 * D5-3's lots (`?lots`, GFX.lots5) the city stops go in too, the ones
 * createTerrainMaterial hands the shader (cityParcelStops from the station
 * markers): a 畑 by a city station is painted as a gravel lot there.
 */
export function streetGroundSampler(
  track: StreetTrack,
  mineralOf: (t: number) => number,
  flags: StreetGroundFlags,
): ((x: number, z: number, t: number, lateral: number) => StreetGround) | undefined {
  if (!flags.parcels) return undefined
  const L = track.getLength()
  // One number per 4 u bin of the ring (NaN: not asked yet); a bin off the ring (never, s is wrapped) in a map.
  const mineralBins = new Float64Array(Math.max(0, Math.floor(L / 4) + 1)).fill(NaN)
  const mineralCache = new Map<number, number>()
  const mineralAt = (s: number) => {
    if (!flags.groundTone) return 0
    const bin = Math.floor(s / 4)
    const inRing = bin >= 0 && bin < mineralBins.length
    let m = inRing ? mineralBins[bin] : mineralCache.get(bin)
    if (m === undefined || m !== m) {
      const t = ((((bin + 0.5) * 4) / L) % 1 + 1) % 1
      if (track.trenchDepthAt(t) > 0.4) m = 0
      else m = mineralOf(t)
      if (inRing) mineralBins[bin] = m
      else mineralCache.set(bin, m)
    }
    return m
  }
  let urban: UrbanStop[] | null = null
  if (flags.lots5) {
    const p = new THREE.Vector3()
    urban = cityParcelStops(
      STATIONS.map((st, i) => {
        const t = track.markerFor(i).tFraction
        track.pointAt(t, p)
        return { x: p.x, z: p.z, s: t * L, district: st.theme.district }
      }),
    )
  }
  const opts = { urban }
  return (x, z, t, lateral) => {
    const s = (((t * L) % L) + L) % L
    return parcelAt(x, z, mineralAt(s), lateral, s, 0, opts)
  }
}

/** The walk speed whose cycle matches the drawn stride. */
export const STREET_WALK_SPEED = STREET.stride / (STREET.frames / STREET.frameRate)

/** How many of the slots are live at an eye of this urbanity. */
export function streetDensity(urbanity: number): number {
  const u = Math.min(1, Math.max(0, urbanity))
  return STREET.densityFloor + (1 - STREET.densityFloor) * u
}

// ——— Where a person may stand ——————————————————————————————————————

export interface StreetTrack {
  getLength(): number
  pointAt(t: number, target?: THREE.Vector3): THREE.Vector3
  tangentAt(t: number, target?: THREE.Vector3): THREE.Vector3
  markerFor(s: number): { tFraction: number }
  trenchDepthAt(t: number): number
}

export interface StreetWorld {
  /** Additional right-of-way on the two double-track approaches. */
  insideFence?(t: number, lateral: number, radius: number): boolean
  /** Something solid stands in a body column at (x, z) whose ground is `y`? (ObstacleGrid.blocked, the fabric, the station shells.) */
  blocked(x: number, z: number, y: number, r: number): boolean
  /** World (x, z) of each level crossing (terrainArt.PARCEL_CROSSINGS). */
  crossings: readonly (readonly [number, number])[]
  /** Every approach board: (x, y) the track point abreast of it, (z, w) the direction of travel (facadeShader's layout). */
  boards: readonly { x: number; y: number; z: number; w: number }[]
  /**
   * The parcel the terrain paints at (x, z), track fraction t, signed
   * lateral `lateral`: Game asks terrainArt.parcelAt with the mineral the
   * ground is painted with, the same numbers that paint the fields.
   * A spot needs walked ground under it AND around it (STREET.groundAround).
   * Omitted (or `?parcels=off`, where no parcel is painted): everything is
   * walked ground and no lot is marked.
   */
  ground?(x: number, z: number, t: number, lateral: number): StreetGround
  /** D5-3's lots are drawn (GFX.lots5): the gravel lots carry rope markers. */
  lotMarks?: boolean
}

/** The spots, as flat arrays (one entry per spot), and the runs over them. */
export interface StreetSpots {
  count: number
  x: Float32Array
  y: Float32Array
  z: Float32Array
  /** Track fraction of the spot. */
  t: Float32Array
  /** −1 / +1, frameAt's convention (normal = (−tz, 0, tx) is +1). */
  side: Int8Array
  /** Signed lateral offset from the centreline. */
  lateral: Float32Array
  /** Run index of a walkway spot, −1 for a bicycle's. */
  run: Int32Array
  /** Bicycle spots, by spot index. */
  bikes: Int32Array
  /** Per run: its first spot and how many it has (walkway spots are consecutive in the arrays). */
  runStart: Int32Array
  runLength: Int32Array
  runCount: number
  /** Spots bucketed by track fraction (BUCKET_U of arc each): bucketStart[b]…bucketStart[b+1] index into bucketSpots. */
  bucketStart: Int32Array
  bucketSpots: Int32Array
  buckets: number
  /** Where each kind of refusal fell (the dev report). */
  refused: Record<StreetRefusal, number>
  /**
   * 1 where the spot is the middle of a marked car park (refused.lot counts
   * them): somebody may walk through it, nobody stands in it and no bicycle
   * is left there.
   */
  walkOnly: Uint8Array
  /**
   * 1 where nothing solid stands between the spot and the line, square to it
   * (no inner lane of the same side refused as 'solid' at its step or the two
   * beside it): the street's front, what the cab and the outside view see.
   * Read only by the life's preference (GFX.npcLife); WHERE a spot is, and
   * the 'street-life' dice, do not depend on it.
   */
  front: Uint8Array
  /** 1 where the spot is a quiet zone's path (STREET_QUIET; only planned with GFX.npcLife). */
  quiet: Uint8Array
  /** Per bucket: 1 where its middle lies in a quiet zone with a path (the eye's zone, for StreetLife). */
  bucketQuiet: Uint8Array
  /** Per bucket: the station whose zone holds its middle (zoneOfT; the outings' zones, SCHOOL.excursion*). */
  bucketZone: Int16Array
  /**
   * Per bucket: 1 where it holds some spot of the street's front. The life's
   * preference for the front (STREET_LIFE.frontBias) is only asked where there
   * is a front to prefer: Dōtonbori's whole zone stands behind something (0
   * front spots of 327 in the real world), and passing over 85 % of its spots
   * left the street at half the published one's people.
   */
  bucketFront: Uint8Array
  /**
   * Per spot: where a person may step aside to let a file of children by
   * (STREET_LIFE.sideStep), asked of the world exactly as the spot itself was
   * — the same body, grid, ground, crossings and board sightlines:
   * ASIDE_OUT (away from the line), ASIDE_IN (towards it, never nearer than
   * the lane's own minimum: innerMin, the quiet path never). 0: nowhere —
   * the file waits or turns instead. Rolls no die.
   */
  aside: Uint8Array
  /**
   * Per spot of a walkway long enough for a file of children (SCHOOL.walkFree
   * past the shortest file), or for its children to gather on (SCHOOL.gather*):
   * from how many of SCHOOL.sightEyes a child's
   * shoulder there is seen over what stands between it and the line, asked of
   * the world along the sightline (whatever stands above the line's height
   * at each point: a house, a wall, a station shell; never a garden fence the
   * line passes over). 0 elsewhere, and everywhere without the children
   * (StreetPlanOptions.sight). Rolls no die; only the files read it.
   */
  sight: Uint8Array
  /**
   * Per spot of the same walkways as `sight`: 1 where, from some eye of
   * SCHOOL.veil*, something low crosses the line to a child's waist: only its
   * head would show there. A walkway with any such spot is no child's
   * (StreetLife), nor is a gathering stretch, nor the walkway a stretch would
   * set off for (linkRun). Asked of the world along the sightline; rolls no
   * die. Optional: absent, nowhere.
   */
  veil?: Uint8Array
  /**
   * Per run: the children's stretch of it, spots kidLo…kidHi from its start
   * (the longest without a veiled spot; kidHi < kidLo: none). A file walks,
   * waits and turns within it; the grown-ups keep the whole walkway.
   * Optional: absent, the whole walkway.
   */
  kidLo?: Int32Array
  kidHi?: Int32Array
  /**
   * Per run: where the children waiting on a gathering stretch (SCHOOL.gather*)
   * may set off for as a file (SCHOOL.link*): the walkway (−1: none), its spot
   * they step onto, and which end of the stretch they leave by (0: its first
   * spot, 1: its last). Asked of the world as a spot is; only with the
   * children. Optional: a plan without them has nowhere to set off for.
   */
  linkRun?: Int32Array
  linkSpot?: Int32Array
  linkEnd?: Uint8Array
}

/** StreetSpots.aside bits. */
export const ASIDE_OUT = 1
export const ASIDE_IN = 2

export type StreetRefusal = 'zone' | 'trench' | 'station' | 'crossing' | 'board' | 'surface' | 'lot' | 'solid'

/** Arc length of a spot bucket. */
export const BUCKET_U = 20

/**
 * Districts whose streets are walked: the tiers with a street front, and the
 * authored Susukino and Nishiki edges — and with `quiet` (GFX.npcLife) the
 * quiet zones' paths too (STREET_QUIET).
 */
export function streetZone(stationIndex: number, quiet = false): boolean {
  const st = STATIONS[stationIndex]
  if (!st) return false
  return st.theme.tier !== 'quiet' || (ART021_STATIONS as readonly number[]).includes(stationIndex) || (quiet && quietStreetZone(stationIndex))
}

/** What the plan adds beyond the published street. */
export interface StreetPlanOptions {
  /** The quiet zones' paths (STREET_QUIET). Default: GFX.npcLife — `?npclife=off` plans the published street. */
  quiet?: boolean
  /** StreetSpots.sight, the files' preference for walkways the cab sees. Default: GFX.schoolKids (the files' fuse). */
  sight?: boolean
}

/** The shortest walkway a file of `n` takes (spots): its own length and SCHOOL.walkFree of free ground. */
export function fileRunMin(n: number): number {
  return Math.ceil((n - 1) * (SCHOOL.gap / STREET.pitch) + SCHOOL.walkFree)
}

/** Index of the station whose zone (midpoint to midpoint between markers) holds track fraction t. */
export function zoneOfT(markers: readonly number[], t: number): number {
  const n = markers.length
  let best = 0
  let bestD = Infinity
  for (let s = 0; s < n; s++) {
    let d = Math.abs(t - markers[s])
    d = Math.min(d, 1 - d)
    if (d < bestD) {
      bestD = d
      best = s
    }
  }
  return best
}

/** Signed arc fraction from `from` to `to`, wrapped into (−½, ½]. */
function wrapDelta(to: number, from: number): number {
  let d = to - from
  d -= Math.round(d)
  return d
}

/**
 * Is a body at (x, z) inside an approach board's box (KANBAN_APPROACH_BOX)?
 * `boards` are every board of the ring as the scene holds them — (x, z) the
 * track point abreast of the board, (z, w) the direction of travel there,
 * facadeShader's layout. All of them, not only the loud ones: a pedestrian
 * is no shop sign, but a figure walking in the ring round a board's face is
 * exactly what the board's contrast is measured against.
 */
export function behindApproachBoard(boards: readonly { x: number; y: number; z: number; w: number }[], x: number, z: number, r: number): boolean {
  const B = KANBAN_APPROACH_BOX
  for (const bd of boards) {
    const dx = x - bd.x
    const dz = z - bd.y
    const a = dx * bd.z + dz * bd.w
    const l = dx * bd.w - dz * bd.z
    if (a + r > -B.back && a - r < B.ahead && l + r > B.inner && l - r < B.outer) return true
  }
  return false
}

/**
 * Does a body (0.15–1.9 over the ground, radius r) at (x, z) fall inside an
 * approach board's grown rectangle as the cab reads it from any of
 * BOARD_SIGHT.eyes? The eye sits on the axis, 3.15 over the ground; for a
 * point `a` along the line past the board and `l` toward its side, the ray
 * from an eye `D` short of the board crosses the board's plane at
 * f = D / (D + a) of the way: lateral l·f, height eye + (y − eye)·f.
 */
export function inBoardSightline(boards: readonly { x: number; y: number; z: number; w: number }[], x: number, z: number, r: number): boolean {
  for (const bd of boards) if (boardSees(bd, x, z, r)) return true
  return false
}

/** inBoardSightline's grown rectangle, half its width and height. */
const BOARD_HALF_W = BOARD_SIGHT.halfW * (1 + 2 * BOARD_SIGHT.grow)
const BOARD_HALF_H = BOARD_SIGHT.halfH * (1 + 2 * BOARD_SIGHT.grow)

/** inBoardSightline for one board. */
function boardSees(bd: { x: number; y: number; z: number; w: number }, x: number, z: number, r: number): boolean {
  const B = BOARD_SIGHT
  const half = BOARD_HALF_W
  const halfH = BOARD_HALF_H
  const dx = x - bd.x
  const dz = z - bd.y
  // The infinite projection cone can reach an entire remote bend. Its
  // pedestrians cannot exist in a driver's view of this board: live slots
  // are bounded by STREET.radius around the eye. Include the furthest eye
  // and a body on the boundary before rejecting a distant candidate.
  const limit = STREET.radius + BOARD_EYE_MAX + r
  if (dx * dx + dz * dz > limit * limit) return false
  const a = dx * bd.z + dz * bd.w
  const l = dx * bd.w - dz * bd.z
  if (l + r < B.lateral - half) return false
  for (const D of B.eyes) {
    if (D + a < 1) continue
    const f = D / (D + a)
    if (l * f + r * f < B.lateral - half || (l - r) * f > B.lateral + half) continue
    const yLow = B.eyeY + (STREET.bodyFrom - B.eyeY) * f
    const yHigh = B.eyeY + (STREET.bodyTo - B.eyeY) * f
    if (Math.max(yLow, yHigh) < B.y - halfH || Math.min(yLow, yHigh) > B.y + halfH) continue
    return true
  }
  return false
}

/**
 * Could a body of radius r within `reach` of (x, z) be in board `bd`'s sightline (inBoardSightline)? A bound, never
 * an answer: `a` and `l` of a point within `reach` are within `reach` of the centre's (the board's axes are unit),
 * and a board answers only for l + r ≥ lateral − half, D + a ≥ 1 for some eye D, and a ≤ D·((l + r) / (lateral −
 * half) − 1) for that D (the line's lateral l·f + r·f must reach the rectangle, f = D / (D + a)). A unit of margin each.
 */
export function boardMayMeet(bd: { x: number; y: number; z: number; w: number }, x: number, z: number, r: number, reach: number): boolean {
  const B = BOARD_SIGHT
  const c = B.lateral - BOARD_HALF_W
  const dx = x - bd.x
  const dz = z - bd.y
  const limit = STREET.radius + BOARD_EYE_MAX + r + reach + 1
  if (dx * dx + dz * dz > limit * limit) return false
  const a = dx * bd.z + dz * bd.w
  const l = dx * bd.w - dz * bd.z
  const lMax = l + reach + r
  if (lMax < c - 1) return false
  if (a + reach < 1 - BOARD_EYE_MAX - 1) return false
  // (D·k grows with D where k ≥ 0, shrinks where it is negative: the bound is at the farthest eye or the nearest.)
  const k = lMax / c - 1
  return a - reach <= (k >= 0 ? BOARD_EYE_MAX : BOARD_EYE_MIN) * k + 1
}
const BOARD_EYE_MAX = Math.max(...BOARD_SIGHT.eyes)
const BOARD_EYE_MIN = Math.min(...BOARD_SIGHT.eyes)


/**
 * Do `run` probes IN A ROW answer `bit`, anywhere among the `n` of a line?
 * Not every probe need be asked: any such stretch holds exactly one probe
 * whose index is run − 1 modulo run, so those are asked and, round one that
 * answers, its neighbours — to the left AND to the right (a stretch of
 * exactly `run` probes that starts just after an asked one is found only by
 * the right-hand scan; without it the real plan's veil let 66 veiled spots
 * through and no test noticed). `at(k)` is asked at most once per probe by
 * its caller's memo; this asks no probe it does not need.
 */
export function probesInARow(n: number, run: number, bit: number, at: (k: number) => number): boolean {
  for (let m = run - 1; m < n; m += run) {
    if (!(at(m) & bit)) continue
    let c = 1
    for (let k = m - 1; k > m - run && k >= 0 && at(k) & bit; k--) c++
    for (let k = m + 1; c < run && k < n && at(k) & bit; k++) c++
    if (c >= run) return true
  }
  return false
}

/**
 * Every spot of the ring. `rng` is the 'street-life' stream; it is rolled a
 * fixed number of times per candidate (two) BEFORE any refusal, so what the
 * world refuses never shifts the dice of a later spot.
 */
export function planStreetSpots(track: StreetTrack, world: StreetWorld, rng: () => number, opts: StreetPlanOptions = {}): StreetSpots {
  const L = track.getLength()
  const n = STATIONS.length
  const markers = Array.from({ length: n }, (_, s) => track.markerFor(s).tFraction)
  const quietOn = opts.quiet ?? GFX.npcLife
  const quietZone = Array.from({ length: n }, (_, s) => quietOn && quietStreetZone(s))
  const eligible = Array.from({ length: n }, (_, s) => streetZone(s, quietOn))
  // Steps in a quiet zone: only the path (the first STREET_QUIET.lanes lanes) is walked there.
  const quietStep = new Uint8Array(perLaneOf(L))
  const perLane = perLaneOf(L)
  const refused: Record<StreetRefusal, number> = { zone: 0, trench: 0, station: 0, crossing: 0, board: 0, surface: 0, lot: 0, solid: 0 }
  const xs: number[] = []
  const ys: number[] = []
  const zs: number[] = []
  const ts: number[] = []
  // The step of each spot (its t is that step's, (k + 0.5) / perLane, whatever its lane and side): the eyes below.
  const stepOf: number[] = []
  const sides: number[] = []
  const lats: number[] = []
  const runs: number[] = []
  const bikes: number[] = []
  const runStart: number[] = []
  const runLength: number[] = []
  const walkOnly: number[] = []
  // What does not depend on the lane, once per step along the line.
  const why = new Int8Array(perLane) // 0 open, else the refusal's index + 1
  const REASON: StreetRefusal[] = ['zone', 'trench', 'station']
  const px = new Float32Array(perLane)
  const py = new Float32Array(perLane)
  const pz = new Float32Array(perLane)
  const tx = new Float32Array(perLane)
  const tz = new Float32Array(perLane)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (let k = 0; k < perLane; k++) {
    const t = (k + 0.5) / perLane
    const zone = zoneOfT(markers, t)
    if (!eligible[zone]) {
      why[k] = 1
      continue
    }
    quietStep[k] = quietZone[zone] ? 1 : 0
    if (track.trenchDepthAt(t) > 0.25) {
      why[k] = 2
      continue
    }
    let inStation = false
    for (let s = 0; s < n && !inStation; s++) if (Math.abs(wrapDelta(t, markers[s])) * L < STREET.stationHalf) inStation = true
    if (inStation) {
      why[k] = 3
      continue
    }
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    px[k] = p.x
    py[k] = p.y
    pz[k] = p.z
    tx[k] = tg.x
    tz[k] = tg.z
  }

  // The crossings and the boards a step's bodies can meet at all (refusal asks them at every lateral up to `reach`
  // and a step aside beyond: a bound, a unit of margin, never an answer), each step's in the order of the world's
  // lists: refusal asks those only, with the same arithmetic. (Every board of the ring for every body was a twentieth
  // of the plan's time.)
  const reach = STREET.lanes[STREET.lanes.length - 1] + STREET.laneJitter + STREET_LIFE.sideStep + 1
  const nearCross = stepLists(perLane, why, world.crossings.length, (k, i) => {
    const c = world.crossings[i]
    return Math.hypot(px[k] - c[0], pz[k] - c[1]) < STREET.crossingClear + reach + 1
  })
  const nearBoard = stepLists(perLane, why, world.boards.length, (k, i) => boardMayMeet(world.boards[i], px[k], pz[k], STREET.bodyR, reach))

  /** Why a body may not stand at lateral `lat` of step k (null: it may). The dice are rolled before, never here. */
  const refusal = (k: number, t: number, side: number, lat: number): StreetRefusal | null => {
    if (world.insideFence?.(t, side * lat, STREET.bodyR)) return 'solid'
    const x = px[k] - tz[k] * side * lat
    const z = pz[k] + tx[k] * side * lat
    if (lat <= reach && !why[k]) {
      for (let j = nearCross.start[k]; j < nearCross.start[k + 1]; j++) {
        const c = world.crossings[nearCross.list[j]]
        if (Math.hypot(x - c[0], z - c[1]) < STREET.crossingClear) return 'crossing'
      }
      for (let j = nearBoard.start[k]; j < nearBoard.start[k + 1]; j++) if (boardSees(world.boards[nearBoard.list[j]], x, z, STREET.bodyR)) return 'board'
    } else {
      for (const [cx, cz] of world.crossings) if (Math.hypot(x - cx, z - cz) < STREET.crossingClear) return 'crossing'
      if (inBoardSightline(world.boards, x, z, STREET.bodyR)) return 'board'
    }
    if (world.blocked(x, z, groundHeightAt(py[k], lat), STREET.bodyR)) return 'solid'
    // (After the cheaper grid: five parcel lookups a candidate.)
    // A pavement or a street, never a field, nor its very edge: the reviewers found people walking on 畑 furrows and
    // standing on a flooded paddy. The spot and its four neighbours (along the line and across it) are walked ground.
    if (!world.ground) return null
    const marks = !!world.lotMarks
    const c = world.ground(x, z, t, side * lat)
    if (!groundWalkable(c)) return 'surface'
    const d = STREET.groundAround
    // …and never in the middle of a marked car park: on its edge, its curb. An edge is a joint with something that
    // is not a marked lot on its other side (a neighbour that is not one): the joint between two stall cells, or two
    // rows of one car park, is the middle of the car park (revision: the aisle at Enoshima).
    let outerEdge = false
    for (let q = 0; q < 4; q++) {
      const along = q === 0 ? d : q === 1 ? -d : 0
      const across = q === 2 ? d : q === 3 ? -d : 0
      const nx = x + tx[k] * along - tz[k] * side * across
      const nz = z + tz[k] * along + tx[k] * side * across
      const nt = (((t + along / L) % 1) + 1) % 1
      const n = world.ground(nx, nz, nt, side * (lat + across))
      if (!groundWalkable(n)) return 'surface'
      if (!lotMarked(n, marks)) outerEdge = true
    }
    if (lotMarked(c, marks) && (c.edge > STREET.lotEdge || !outerEdge)) return 'lot'
    return null
  }

  const fronts: number[] = []
  const quiets: number[] = []
  const asides: number[] = []
  for (const side of [1, -1] as const) {
    // Steps where an inner lane of this side met something solid: what stands between the line and the lanes beyond.
    const wallInner = new Uint8Array(perLane)
    const wallLane = new Uint8Array(perLane)
    // Quiet steps of this side between the hill's walls (STREET_QUIET.wallLateral): no fence, a stone wall instead.
    const hillWall = new Uint8Array(perLane)
    const fenceAt = side > 0 ? CORRIDOR.fence.right : -CORRIDOR.fence.left
    for (let k = 0; k < perLane; k++) {
      if (!quietStep[k] || why[k]) continue
      const at = (lat: number, r: number) => world.blocked(px[k] - tz[k] * side * lat, pz[k] + tx[k] * side * lat, py[k], r)
      if (!at(fenceAt, STREET_QUIET.fenceProbe) && at(STREET_QUIET.wallLateral, STREET_QUIET.wallProbe)) {
        for (let d = -STREET_QUIET.wallReach; d <= STREET_QUIET.wallReach; d++) hillWall[(k + d + perLane) % perLane] = 1
      }
    }
    for (let li = 0; li < STREET.lanes.length; li++) {
      const lane = STREET.lanes[li]
      wallLane.fill(0)
      let open = -1
      let jitter = 0
      const close = () => {
        if (open >= 0) {
          runLength.push(xs.length - runStart[open])
          open = -1
        }
      }
      for (let k = 0; k < perLane; k++) {
        const t = (k + 0.5) / perLane
        // Fixed dice per candidate, whatever happens to it.
        const jRoll = rng()
        const kindRoll = rng()
        if (why[k]) {
          refused[REASON[why[k] - 1]]++
          close()
          continue
        }
        // A quiet zone has no pavements: beyond its path (the lanes nearest the fence) nobody walks — and behind the
        // hill's walls nobody at all (STREET_QUIET.wallLateral: only a head would show over them).
        if (quietStep[k] && (li >= STREET_QUIET.lanes || hillWall[k])) {
          refused.zone++
          close()
          continue
        }
        // Each quiet lane ends at the district boundary. Otherwise the rural run's jitter carries on
        // into town and moves or removes urban spots when quiet paths are enabled.
        const path = li === 0 && quietStep[k] === 1
        if (open >= 0 && k > 0 && quietStep[k - 1] !== quietStep[k]) close()
        // A run takes its lane offset once, at its first spot: a walker does not weave.
        if (open < 0) jitter = (jRoll - 0.5) * 2 * STREET.laneJitter
        const fence = side > 0 ? CORRIDOR.fence.right : -CORRIDOR.fence.left
        const lat = path ? fence + STREET_QUIET.pathBehindFence + jitter * STREET_QUIET.pathJitter : Math.max(STREET.innerMin, lane + jitter)
        // Pressed to the fence only where there is one (not at a crossing's gap, a hill wall's, a platform's).
        if (path && !world.blocked(px[k] - tz[k] * side * fence, pz[k] + tx[k] * side * fence, py[k], STREET_QUIET.fenceProbe)) {
          refused.zone++
          close()
          continue
        }
        const no = refusal(k, t, side, lat)
        if (no === 'solid' || no === 'crossing' || no === 'board' || no === 'surface') {
          refused[no]++
          if (no === 'solid') wallLane[k] = 1
          close()
          continue
        }
        // The middle of a marked car park is a place to walk THROUGH, never to stand or leave a bicycle in (the
        // brief: «en el borde/acera del solar o caminando por él»). Refusing it emptied the lot nearest the cab at
        // Nishiki (revision: 14 figures of ≥ 12 px down to 3); its walkway goes on through it instead.
        const lotMiddle = no === 'lot'
        if (lotMiddle) refused.lot++
        const x = px[k] - tz[k] * side * lat
        const z = pz[k] + tx[k] * side * lat
        const y = groundHeightAt(py[k], lat)
        walkOnly.push(lotMiddle ? 1 : 0)
        // A step aside, either way, asked as the spot was (no die: what the world refuses never shifts a roll).
        // (Only with life, whose adults step aside: `?npclife=off` plans at the published cost.)
        let bits = 0
        const sideStep = STREET_LIFE.sideStep
        const outNo = quietOn ? refusal(k, t, side, lat + sideStep) : 'solid'
        if (outNo === null || outNo === 'lot') bits |= ASIDE_OUT
        if (quietOn && !path && lat - sideStep >= STREET.innerMin) {
          const inNo = refusal(k, t, side, lat - sideStep)
          if (inNo === null || inNo === 'lot') bits |= ASIDE_IN
        }
        asides.push(bits)
        if (kindRoll < STREET.bikeShare && !lotMiddle) {
          // A parked bicycle stands where it is and ends the walkway there.
          close()
          bikes.push(xs.length)
          runs.push(-1)
        } else {
          if (open < 0) {
            open = runStart.length
            runStart.push(xs.length)
          }
          runs.push(open)
        }
        xs.push(x)
        ys.push(y)
        zs.push(z)
        ts.push(t)
        stepOf.push(k)
        sides.push(side)
        lats.push(side * lat)
        fronts.push(wallInner[k] || wallInner[(k + perLane - 1) % perLane] || wallInner[(k + 1) % perLane] ? 0 : 1)
        quiets.push(quietStep[k])
      }
      close()
      for (let k = 0; k < perLane; k++) wallInner[k] |= wallLane[k]
    }
  }
  // Buckets by arc, for the per-frame search near the eye (and the links below).
  const buckets = Math.max(1, Math.ceil(L / BUCKET_U))
  const counts = new Int32Array(buckets + 1)
  const bucketOf = (t: number) => Math.min(buckets - 1, Math.floor(t * buckets))
  for (const t of ts) counts[bucketOf(t) + 1]++
  for (let b = 0; b < buckets; b++) counts[b + 1] += counts[b]
  const bucketSpots = new Int32Array(ts.length)
  const fill = counts.slice(0, buckets)
  ts.forEach((t, i) => {
    bucketSpots[fill[bucketOf(t)]++] = i
  })
  // What the cab sees of the walkways a file may take (StreetSpots.sight): no die, only the world asked.
  const sight = new Uint8Array(xs.length)
  const veil = new Uint8Array(xs.length)
  const runVeil = new Uint8Array(runStart.length)
  const linkRun = new Int32Array(runStart.length).fill(-1)
  // The children's stretch of each walkway (StreetSpots.kidLo/kidHi): all of it where nothing is veiled.
  const kidLo = new Int32Array(runStart.length)
  const kidHi = Int32Array.from(runLength, (n) => n - 1)
  const linkSpot = new Int32Array(runStart.length).fill(-1)
  const linkEnd = new Uint8Array(runStart.length)
  if (opts.sight ?? GFX.schoolKids) {
    const shortest = fileRunMin(SCHOOL.fileMin)
    const e = new THREE.Vector3()
    // A probe `step` wide every `step` along the line: the band is continuous (a wall a hand thick is not missed).
    const step = 1.2
    // From just past the corridor's fence (a mesh at knee-to-chest height the line passes over; the rails nearer the
    // line) to just short of the body, a probe every `step` of lateral: anything above the line from the eye at `e`
    // (height ey) to a point `h` over spot q's feet?
    const clearTo = (q: number, ey: number, h: number) => {
      const lat = Math.abs(lats[q])
      const ty = ys[q] + h
      for (let l = Math.max(CORRIDOR.fence.left, CORRIDOR.fence.right) + step / 2 + 0.05; l < lat - 0.6; l += step) {
        const f = l / lat
        const x = e.x + (xs[q] - e.x) * f
        const z = e.z + (zs[q] - e.z) * f
        const y = ey + (ty - ey) * f
        // blocked() asks a body's column over a ground: the column standing from the line's height up.
        if (world.blocked(x, z, y - STREET.bodyFrom, step / 2)) return false
      }
      return true
    }
    // Does something LOW cross the line from the eye at `e` (height ey) to a point `h` over spot q's feet? Asked
    // densely (every SCHOOL.veilStep in plan, a probe SCHOOL.veilProbe wide: the band is continuous however oblique
    // the line), from just past the corridor's fence (a mesh the eye sees through; a hedge against it is not) to just
    // short of the body. By lateral steps from 7.65 a spot nearer the line than 8.25 was never asked, and a long
    // oblique line was asked every several units (revision: caps over the corridor hedge at Tokyo's start).
    // blocked() asks a body's column (STREET.bodyFrom to bodyTo over the ground it is given): something crosses the
    // line's height y where the column from y up AND the column down to y both touch it. What reaches SCHOOL.veilTall
    // over the ground (a house, a wall, a roof — whose box the grid takes down to the ground —, the station's canopy
    // the cab stops under, the city's fabric, which the world answers at every height) is not asked: it hides the
    // child whole, or hangs over it.
    // The grid behind the world's `blocked` (ObstacleGrid.asked), to ask one box at a time (lowAcross). A world
    // without one (the tests' walls) is asked by columns, as before.
    // (Only inside this window does `blocked` leave its grid there: anywhere else — the 袖看板 hung under
    // `?street=off`, which plans nothing — the static would keep ~15 MiB of boxes for the whole session.)
    ObstacleGrid.asked = null
    ObstacleGrid.listen = true
    try {
      if (xs.length > 0) world.blocked(xs[0], zs[0], ys[0], STREET.bodyR)
    } finally {
      ObstacleGrid.listen = false
    }
    const lowGrid = ObstacleGrid.asked as ObstacleGrid | null
    ObstacleGrid.asked = null
    // The platforms (PLATFORM_GEOM, City's slab on the station's door side: a group looking along the tangent, its
    // +X the driver's left, i.e. this plan's side −1): a slab PLATFORM_GEOM.top over the rail the line to a child
    // beyond a station passes over (revision: caps over Tokyo's platform on the approach at 8:00). Not in the grid:
    // the corridor mask drops what stands where no spot is.
    const plat: { x: number; y: number; z: number; tx: number; tz: number; side: number; t: number }[] = []
    for (let k = 0; k < n; k++) {
      const P = track.pointAt(markers[k], new THREE.Vector3())
      const T = track.tangentAt(markers[k], new THREE.Vector3())
      T.y = 0
      T.normalize()
      plat.push({ x: P.x, y: P.y, z: P.z, tx: T.x, tz: T.z, side: STATIONS[k]?.doorSide === 'left' ? -1 : 1, t: markers[k] })
    }
    const platReach = (SCHOOL.veilFar + PLATFORM_GEOM.len) / L
    // The platforms within platReach of the spot being asked (platAt), in order: one spot asks them from every eye.
    const platNear = new Int32Array(plat.length)
    let platN = 0
    const platAt = (q: number) => {
      platN = 0
      for (let i = 0; i < plat.length; i++) if (!(Math.abs(wrapDelta(ts[q], plat[i].t)) > platReach)) platNear[platN++] = i
    }
    // Over a platform, the line from the eye at `e` (height ey) to heights h (the body) and hc (the cap) over spot q's
    // feet: does the slab hide the body along veilRun probes while the cap clears it? (Hidden whole: allowed.)
    const platformHides = (q: number, ey: number, h: number, hc: number) => {
      for (let pi = 0; pi < platN; pi++) {
        const k = plat[platNear[pi]]
        // Station-local along (a) and across (l, positive on the platform's side) at both ends of the line.
        const ax = e.x - k.x, az = e.z - k.z, bx = xs[q] - k.x, bz = zs[q] - k.z
        const a0 = ax * k.tx + az * k.tz, a1 = bx * k.tx + bz * k.tz
        const l0 = k.side * (-ax * k.tz + az * k.tx), l1 = k.side * (-bx * k.tz + bz * k.tx)
        let f0 = 0, f1 = 1
        const clip = (v0: number, v1: number, lo: number, hi: number) => {
          const d = v1 - v0
          if (Math.abs(d) < 1e-9) {
            if (v0 < lo || v0 > hi) f1 = -1
            return
          }
          const u = (lo - v0) / d, w = (hi - v0) / d
          f0 = Math.max(f0, Math.min(u, w))
          f1 = Math.min(f1, Math.max(u, w))
        }
        clip(a0, a1, -PLATFORM_GEOM.len / 2, PLATFORM_GEOM.len / 2)
        clip(l0, l1, PLATFORM_GEOM.inner, PLATFORM_GEOM.outer)
        if (f1 <= f0) continue
        const top = k.y + PLATFORM_GEOM.top
        const yAt = (f: number, hh: number) => ey + (ys[q] + hh - ey) * f
        // The cap clears the slab over its whole crossing (lines are straight: the ends say it), or nothing shows.
        if (Math.min(yAt(f0, hc), yAt(f1, hc)) < top) continue
        // The body's line under the top along at least veilRun probes' worth of plan.
        const y0 = yAt(f0, h), y1 = yAt(f1, h)
        let g0 = f0, g1 = f1
        if (y0 >= top && y1 >= top) continue
        if (y0 >= top) g0 = f0 + ((f1 - f0) * (y0 - top)) / (y0 - y1)
        else if (y1 >= top) g1 = f0 + ((f1 - f0) * (y0 - top)) / (y0 - y1)
        const plan = Math.hypot(xs[q] - e.x, zs[q] - e.z)
        if ((g1 - g0) * plan >= SCHOOL.veilRun * SCHOOL.veilStep) return true
      }
      return false
    }
    // Does something LOW cross the line from the eye at `e` (height ey) to a point `h` over spot q's feet, while the
    // line to its cap (`hc`) passes over it? Asked densely (every SCHOOL.veilStep in plan, a probe SCHOOL.veilProbe
    // wide: the band is continuous however oblique the line), from the ballast's foot (CORRIDOR: nothing stands
    // inside it; without a grid, from past the corridor's fence) to just short of the body. The corridor's fence is
    // asked too: its rail hides no body (a box hides a line only if it also reaches down to the feet's line there),
    // its curb does where the ground falls away behind it (revision: Tokyo's start, children 0.48 under the rail
    // seen from the cap down to the chest over the curb, 3 of 3 loads). By lateral steps from 7.65 a spot nearer
    // the line than 8.25 was never asked, and a long oblique line was asked every several units (revision: caps over
    // the corridor hedge at Tokyo's start). Low: one box across the line (ObstacleGrid.lowAcross) whose top is under
    // the cap's line there and under SCHOOL.veilTall over the ground; what is taller hides the cap too (a child
    // hidden whole is allowed). Without a grid, by columns: what crosses the line's height y has the column from y
    // up AND the column down to y touching it, and nothing at SCHOOL.veilTall over the ground.
    // One box across height y at (x, z) whose top is under `under` (with the grid), or by columns (without).
    const lowAt = (x: number, z: number, y: number, under: number, ground: number) =>
      lowGrid
        ? lowGrid.lowAcross(x, z, y, SCHOOL.veilProbe, under)
        : world.blocked(x, z, y - STREET.bodyFrom, SCHOOL.veilProbe) &&
          world.blocked(x, z, y - STREET.bodyTo, SCHOOL.veilProbe) &&
          !world.blocked(x, z, ground + SCHOOL.veilTall - STREET.bodyFrom, SCHOOL.veilProbe)
    // The probes of one line, where the loop that walked it put them (s from its start, += SCHOOL.veilStep, under
    // `to`: the very sums), and what each answered (−1 not asked yet). The answer is whether veilRun probes IN A ROW
    // answer the same bit — wherever along the line —, so not every probe need be asked: every such run holds
    // exactly one probe whose index is veilRun − 1 modulo veilRun. Those are asked; round one that answers, its
    // neighbours (revision: the veil asked the grid 1.2 M times a load, 97 % of them for nothing — 60 % of the
    // plan's time).
    let probeS = new Float64Array(256)
    let probeBits = new Int8Array(256)
    let probeN = 0
    const lineProbes = (s0: number, to: number) => {
      probeN = 0
      for (let s = s0; s < to; s += SCHOOL.veilStep) {
        if (probeN === probeS.length) {
          const grown = new Float64Array(probeN * 2)
          grown.set(probeS)
          probeS = grown
          probeBits = new Int8Array(probeN * 2)
        }
        probeS[probeN++] = s
      }
      probeBits.fill(-1, 0, probeN)
    }
    // The line asked: from the eye at `e` (height ey) to spot q, `len` long in plan; the waist's and the feet's
    // heights over its feet (crossesLow) or the cap's and the feet's (capHidden), the cap's for `under`.
    let lq = 0, ley = 0, llen = 1, la = 0, lb = 0, lc = 0, lcap = false
    const probeAt = (k: number) => {
      if (probeBits[k] >= 0) return probeBits[k]
      const f = probeS[k] / llen
      const x = e.x + (xs[lq] - e.x) * f
      const z = e.z + (zs[lq] - e.z) * f
      const ya = ley + (la - ley) * f
      const yb = ley + (lb - ley) * f
      let bits: number
      if (lcap) {
        // (The cap's line crossed by something that reaches down to the feet's line: a rail hides no child.)
        bits = lowGrid!.capAcross(x, z, ya, yb, SCHOOL.veilProbe) ? 1 : 0
      } else {
        const ground = e.y + (ys[lq] - e.y) * f
        const under = Math.min(ley + (lc - ley) * f, ground + SCHOOL.veilTall)
        bits = lowGrid
          ? lowGrid.lowAcrossBoth(x, z, ya, yb, SCHOOL.veilProbe, under)
          : (lowAt(x, z, ya, under, ground) ? 1 : 0) | (lowAt(x, z, yb, under, ground) ? 2 : 0)
      }
      probeBits[k] = bits
      return bits
    }
    // veilRun probes in a row answering `bit` (1 or 2), anywhere on the line?
    const inARow = (bit: number) => probesInARow(probeN, SCHOOL.veilRun, bit, probeAt)
    const crossesLow = (q: number, ey: number, hw: number, hf: number, hc: number) => {
      const lat = Math.abs(lats[q])
      const fromLat = lowGrid
        ? SCHOOL.veilFrom
        : (lats[q] > 0 ? CORRIDOR.fence.right : -CORRIDOR.fence.left) + SCHOOL.veilProbe + 0.15
      if (lat <= fromLat) return false
      // The two lines of the body (waist, feet) asked at the same probes: one pass.
      const tc = ys[q] + hc
      const len = Math.hypot(xs[q] - e.x, zs[q] - e.z)
      const to = len - SCHOOL.veilProbe - 0.25
      lineProbes((fromLat / lat) * len, to)
      lq = q
      ley = ey
      llen = len
      la = ys[q] + hw
      lb = ys[q] + hf
      lc = tc
      lcap = false
      // (A post or a rail the line passes by hides no body: what hides one stays across the line veilRun probes.)
      if (!inARow(1) && !inARow(2)) return false
      return !lowGrid || !capHidden(q, ey, tc, fromLat, lat, len, to)
    }
    // With the grid: is the line to the cap crossed too (anything across it veilRun probes in a row)? Then from this
    // eye nothing of the child shows over the low thing either — hidden whole, which is allowed (revision: of 360
    // walkways veiled, 198 by an eye that, asked in the real scene, saw nothing of the child at all).
    const capHidden = (q: number, ey: number, tc: number, fromLat: number, lat: number, len: number, to: number) => {
      lineProbes((fromLat / lat) * len, to)
      lq = q
      ley = ey
      llen = len
      la = tc
      lb = ys[q] + SCHOOL.veilFeet
      lcap = true
      return inARow(1)
    }
    // The eyes, per step and distance (NaN: not asked yet): the spots of a step share its t, so the eye D short of it is
    // one point for all its lanes and both sides — track.pointAt once, not once per spot.
    let veilEyes = 0
    for (let D = SCHOOL.veilNear; D <= SCHOOL.veilFar; D += SCHOOL.veilEvery) veilEyes++
    const sightEyeAt = new Float64Array(perLane * SCHOOL.sightEyes.length * 3).fill(NaN)
    const veilEyeAt = new Float64Array(perLane * veilEyes * 3).fill(NaN)
    /** The eye D short of spot q (slot `di` of `slots` in `cache`) into `e`. */
    const eyeAt = (cache: Float64Array, di: number, slots: number, q: number, D: number) => {
      const o = (stepOf[q] * slots + di) * 3
      if (cache[o] === cache[o]) {
        e.x = cache[o]
        e.y = cache[o + 1]
        e.z = cache[o + 2]
        return
      }
      track.pointAt((((ts[q] - D / L) % 1) + 1) % 1, e)
      cache[o] = e.x
      cache[o + 1] = e.y
      cache[o + 2] = e.z
    }
    for (let r = 0; r < runStart.length; r++) {
      if (runLength[r] < shortest && !(runLength[r] >= SCHOOL.gatherRun && Math.abs(lats[runStart[r]]) <= SCHOOL.gatherLat)) continue
      // Every other spot is asked (a walkway is read as a whole), its neighbour takes its answer: a third of the cost.
      for (let q = runStart[r]; q < runStart[r] + runLength[r]; q += 2) {
        let seen = 0
        for (let di = 0; di < SCHOOL.sightEyes.length; di++) {
          eyeAt(sightEyeAt, di, SCHOOL.sightEyes.length, q, SCHOOL.sightEyes[di])
          if (clearTo(q, e.y + BOARD_SIGHT.eyeY, SCHOOL.sightY)) seen++
        }
        sight[q] = seen
        if (q + 1 < runStart[r] + runLength[r]) sight[q + 1] = seen
      }
      // Seen whole or not at all (SCHOOL.veil*): every spot, from every eye, something low across the line to its
      // waist or its feet while its cap clears it is one too many — over it the cap shows. Behind what is taller (a
      // house, a wall) the child is not seen at all, which is allowed (revision: veiling on whatever hid the waist,
      // the city's fabric and the canopies included, left Fukuoka, Fushimi-inari and Dotonbori without a single
      // schoolchild). Every spot of a file's walkway is asked: the children keep to its longest unveiled stretch
      // (kidLo…kidHi), the rest is the grown-ups' (revision: veiling the whole walkway on its first veiled spot left
      // Hiroshima and Fushimi-inari without a child). A gathering stretch is short: one veiled spot is no child's.
      const gather = runLength[r] < shortest
      let veiled = false
      for (let q = runStart[r]; q < runStart[r] + runLength[r] && !(gather && veiled); q++) {
        platAt(q)
        for (let D = SCHOOL.veilNear, di = 0; D <= SCHOOL.veilFar; D += SCHOOL.veilEvery, di++) {
          if (D < Math.abs(lats[q])) continue
          eyeAt(veilEyeAt, di, veilEyes, q, D)
          const ey = e.y + BOARD_SIGHT.eyeY
          // The body is its waist and its feet (SCHOOL.veilWaist, veilFeet): either hidden under a cap that shows.
          if (
            platformHides(q, ey, SCHOOL.veilFeet, SCHOOL.veilCap) ||
            crossesLow(q, ey, SCHOOL.veilWaist, SCHOOL.veilFeet, SCHOOL.veilCap)
          ) {
            veil[q] = 1
            runVeil[r] = 1
            veiled = true
            break
          }
        }
      }
      // The children's stretch: the longest run of unveiled spots (the first such, on a tie).
      let best = 0
      let bestAt = 0
      let at = 0
      for (let k = 0; k <= runLength[r]; k++) {
        if (k < runLength[r] && !veil[runStart[r] + k]) continue
        if (k - at > best) {
          best = k - at
          bestAt = at
        }
        at = k + 1
      }
      kidLo[r] = best > 0 ? bestAt : 0
      kidHi[r] = best > 0 ? bestAt + best - 1 : -1
    }
    // The veil was the low cells' only reader: let them go (asked again, they are made again, the same).
    lowGrid?.releaseLow()
    // Where a gathering stretch's children may set off for (SCHOOL.link*): from one of its ends, straight across
    // ground asked as a spot is (no wall, crossing, board sightline, field, bicycle), to the nearest spot of a
    // walkway long enough for a file. No die.
    const bikeAt = new Uint8Array(xs.length)
    for (const b of bikes) bikeAt[b] = 1
    // The bicycles by cells of BIKE_CELL u: a step is asked only of those in the cells round its line (within two
    // bodies of it, and a unit of margin). Every bicycle of the ring for every step was a fortieth of the plan.
    const BIKE_CELL = 8
    const bikeCells = new Map<number, number[]>()
    const bikeKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768)
    for (const b of bikes) {
      const key = bikeKey(Math.floor(xs[b] / BIKE_CELL), Math.floor(zs[b] / BIKE_CELL))
      const list = bikeCells.get(key)
      if (list) list.push(b)
      else bikeCells.set(key, [b])
    }
    /** A parked bicycle within two bodies of the line e → k? */
    const bikeOnLine = (e: number, k: number) => {
      const pad = STREET.bodyR * 2 + 1
      const cx0 = Math.floor((Math.min(xs[e], xs[k]) - pad) / BIKE_CELL), cx1 = Math.floor((Math.max(xs[e], xs[k]) + pad) / BIKE_CELL)
      const cz0 = Math.floor((Math.min(zs[e], zs[k]) - pad) / BIKE_CELL), cz1 = Math.floor((Math.max(zs[e], zs[k]) + pad) / BIKE_CELL)
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cz = cz0; cz <= cz1; cz++) {
          const list = bikeCells.get(bikeKey(cx, cz))
          if (list) for (const b of list) if (segDist2(xs[b], zs[b], xs[e], zs[e], xs[k], zs[k]) < (STREET.bodyR * 2) ** 2) return true
        }
      }
      return false
    }
    // Candidates and neighbours from the arc buckets round the end (a reach in world units is more arc on a curve's
    // inside: twice it, and a bucket more). In plan order, as reading the whole plan was (revision: +200 ms a load).
    const reachB = Math.min(buckets >> 1, Math.ceil((2 * SCHOOL.linkReach) / BUCKET_U) + 1)
    // (A typed scratch, sorted as numbers: the same order a comparator gave, without one.)
    let nearBuf = new Int32Array(256)
    let near = nearBuf.subarray(0, 0)
    const nearAt = (e: number) => {
      let n = 0
      const c = bucketOf(ts[e])
      for (let o = -reachB; o <= reachB; o++) {
        const b = (((c + o) % buckets) + buckets) % buckets
        if (n + counts[b + 1] - counts[b] > nearBuf.length) {
          const grown = new Int32Array(Math.max(nearBuf.length * 2, n + counts[b + 1] - counts[b]))
          grown.set(nearBuf.subarray(0, n))
          nearBuf = grown
        }
        for (let q = counts[b]; q < counts[b + 1]; q++) nearBuf[n++] = bucketSpots[q]
        if (buckets === 1) break
      }
      const sorted = nearBuf.subarray(0, n).sort()
      let w = 0
      for (let q = 0; q < n; q++) if (q === 0 || sorted[q] !== sorted[q - 1]) sorted[w++] = sorted[q]
      near = nearBuf.subarray(0, w)
    }
    for (let r = 0; r < runStart.length; r++) {
      const a = runStart[r]
      const len = runLength[r]
      if (len >= shortest || len < SCHOOL.gatherRun || Math.abs(lats[a]) > SCHOOL.gatherLat || runVeil[r]) continue
      let best: number = SCHOOL.linkReach
      for (let end = 0; end < 2; end++) {
        const e = end === 0 ? a : a + len - 1
        nearAt(e)
        for (const k of near) {
          const rk = runs[k]
          // (Never to a walkway where only a child's head would show: SCHOOL.veil*.)
          // (Onto its children's stretch only, kidLo…kidHi, long enough for a file.)
          if (rk < 0 || rk === r || kidHi[rk] - kidLo[rk] + 1 < shortest || sides[k] !== sides[e] || quiets[k] !== quiets[e]) continue
          const at = k - runStart[rk]
          if (at < kidLo[rk] || at > kidHi[rk]) continue
          const d = Math.hypot(xs[k] - xs[e], zs[k] - zs[e])
          if (d >= best || d < 0.5) continue
          // Room on the walkway past that spot for the whole group, the last of them still crossing (setOff).
          if (Math.max(at - kidLo[rk], kidHi[rk] - at) * STREET.pitch < (SCHOOL.gatherMax - 1) * SCHOOL.gap + d + SCHOOL.gap) continue
          // The step off the stretch goes on the way it was going (never back through the group): out past its end.
          const ax = xs[e] - xs[end === 0 ? Math.min(a + 1, a + len - 1) : Math.max(a, a + len - 2)]
          const az = zs[e] - zs[end === 0 ? Math.min(a + 1, a + len - 1) : Math.max(a, a + len - 2)]
          if (ax * (xs[k] - xs[e]) + az * (zs[k] - zs[e]) < 0) continue
          let ok = true
          const steps = Math.ceil(d / SCHOOL.linkProbe)
          for (let j = 1; j < steps && ok; j++) {
            const f = j / steps
            const x = xs[e] + (xs[k] - xs[e]) * f
            const z = zs[e] + (zs[k] - zs[e]) * f
            const y = ys[e] + (ys[k] - ys[e]) * f
            for (const [cx, cz] of world.crossings) if (Math.hypot(x - cx, z - cz) < STREET.crossingClear) ok = false
            if (!ok || inBoardSightline(world.boards, x, z, STREET.bodyR) || world.blocked(x, z, y, STREET.bodyR)) ok = false
            if (ok && world.ground && !groundWalkable(world.ground(x, z, ts[e] + (ts[k] - ts[e]) * f, lats[e] + (lats[k] - lats[e]) * f))) ok = false
          }
          // Nobody walks through a parked bicycle.
          if (ok && bikeOnLine(e, k)) ok = false
          // Nor through another walkway's people (revision: a group crossing passed 0.42 u from a child of another
          // group waiting on its stretch): the step keeps SCHOOL.linkClear from every other walkway's spots and
          // the line between them.
          const c2 = SCHOOL.linkClear * SCHOOL.linkClear
          for (let qi = 0; qi < near.length && ok; qi++) {
            const q = near[qi]
            const rq = runs[q]
            if (rq < 0 || rq === r || rq === rk) continue
            if (segDist2(xs[q], zs[q], xs[e], zs[e], xs[k], zs[k]) < c2) ok = false
            else if (q + 1 < xs.length && runs[q + 1] === rq && segSegDist2(xs[q], zs[q], xs[q + 1], zs[q + 1], xs[e], zs[e], xs[k], zs[k]) < c2) ok = false
          }
          if (!ok) continue
          best = d
          linkRun[r] = rk
          linkSpot[r] = k
          linkEnd[r] = end
        }
      }
    }
  }
  const bucketQuiet = new Uint8Array(buckets)
  const bucketZone = new Int16Array(buckets)
  for (let b = 0; b < buckets; b++) {
    bucketZone[b] = zoneOfT(markers, (b + 0.5) / buckets)
    bucketQuiet[b] = quietZone[bucketZone[b]] ? 1 : 0
  }
  const bucketFront = new Uint8Array(buckets)
  for (let b = 0; b < buckets; b++) {
    for (let q = counts[b]; q < counts[b + 1] && !bucketFront[b]; q++) if (fronts[bucketSpots[q]]) bucketFront[b] = 1
  }
  // (Nothing to let go here: `blocked` sets ObstacleGrid.asked only inside the veil's window above, which empties
  // it. The static would keep ~15 MiB of boxes in a production build, where nothing else holds the grid once the
  // street is planned — Game's closures die with the build; only DEV's line of sight, Passengers' occluder, keeps
  // it on purpose.)
  return {
    count: xs.length,
    x: Float32Array.from(xs),
    y: Float32Array.from(ys),
    z: Float32Array.from(zs),
    t: Float32Array.from(ts),
    side: Int8Array.from(sides),
    lateral: Float32Array.from(lats),
    run: Int32Array.from(runs),
    bikes: Int32Array.from(bikes),
    runStart: Int32Array.from(runStart),
    runLength: Int32Array.from(runLength),
    runCount: runStart.length,
    bucketStart: counts,
    bucketSpots,
    buckets,
    refused,
    walkOnly: Uint8Array.from(walkOnly),
    front: Uint8Array.from(fronts),
    quiet: Uint8Array.from(quiets),
    bucketQuiet,
    bucketZone,
    bucketFront,
    aside: Uint8Array.from(asides),
    sight,
    veil,
    kidLo,
    kidHi,
    linkRun,
    linkSpot,
    linkEnd,
  }
}

/**
 * Per step k of a lane (those `why` leaves open), the items i < n for which `may(k, i)` holds, in order: list[start[k]
 * … start[k + 1]).
 */
function stepLists(perLane: number, why: Int8Array, n: number, may: (k: number, i: number) => boolean): { start: Int32Array; list: Int32Array } {
  const start = new Int32Array(perLane + 1)
  const list: number[] = []
  for (let k = 0; k < perLane; k++) {
    if (!why[k]) for (let i = 0; i < n; i++) if (may(k, i)) list.push(i)
    start[k + 1] = list.length
  }
  return { start, list: Int32Array.from(list) }
}

/** Steps along a lane of a ring this long. */
function perLaneOf(L: number): number {
  return Math.floor(L / STREET.pitch)
}

/**
 * A coarse mask of the ground the streets can touch: cells of 16 u within
 * the outermost lane (plus a body) of a track sample in a walked zone. The
 * obstacle grid drops everything outside it before storing a box.
 */
export function streetCorridorMask(track: StreetTrack, quiet: boolean = GFX.npcLife): StreetCorridorMask {
  const CELL = 16
  const L = track.getLength()
  const n = STATIONS.length
  const markers = Array.from({ length: n }, (_, s) => track.markerFor(s).tFraction)
  const reach = STREET.lanes[STREET.lanes.length - 1] + STREET.laneJitter + STREET.bodyR + CELL
  const steps = Math.ceil(L / 8)
  const pts: number[] = []
  const quietPts: number[] = []
  const otherPts: number[] = []
  const p = new THREE.Vector3()
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let k = 0; k < steps; k++) {
    const t = k / steps
    const zone = zoneOfT(markers, t)
    if (!streetZone(zone, quiet)) continue
    track.pointAt(t, p)
    pts.push(p.x, p.z)
    if (quiet && quietStreetZone(zone)) quietPts.push(p.x, p.z)
    else otherPts.push(p.x, p.z)
    minX = Math.min(minX, p.x - reach)
    maxX = Math.max(maxX, p.x + reach)
    minZ = Math.min(minZ, p.z - reach)
    maxZ = Math.max(maxZ, p.z + reach)
  }
  if (pts.length === 0) return () => false
  // A flat bitmap over the walked stretches' bounds: one array read per question.
  const x0 = Math.floor(minX / CELL)
  const z0 = Math.floor(minZ / CELL)
  const cols = Math.floor(maxX / CELL) - x0 + 1
  const rows = Math.floor(maxZ / CELL) - z0 + 1
  // 1: a walked zone's ground; 2: a quiet zone's path, and no other zone's street within reach (the grid is exact
  // there; next to a street it stays the published one).
  const bits = new Uint8Array(cols * rows)
  const mark = (list: number[], v: number) => {
    for (let i = 0; i < list.length; i += 2) {
      for (let cx = Math.floor((list[i] - reach) / CELL); cx <= Math.floor((list[i] + reach) / CELL); cx++) {
        for (let cz = Math.floor((list[i + 1] - reach) / CELL); cz <= Math.floor((list[i + 1] + reach) / CELL); cz++) bits[(cz - z0) * cols + (cx - x0)] = v
      }
    }
  }
  mark(quietPts, 2)
  mark(otherPts, 1)
  const at = (x: number, z: number) => {
    const cx = Math.floor(x / CELL) - x0
    const cz = Math.floor(z / CELL) - z0
    return cx >= 0 && cz >= 0 && cx < cols && cz < rows ? bits[cz * cols + cx] : 0
  }
  const mask = ((x: number, z: number) => at(x, z) !== 0) as StreetCorridorMask
  if (quietPts.length > 0) mask.fine = (x, z) => at(x, z) === 2
  return mask
}

/**
 * The corridor mask, and where (GFX.npcLife) the grid must keep its boxes
 * tight: the quiet zones' paths (STREET_QUIET), a body's width behind the
 * railway fence.
 */
export type StreetCorridorMask = ((x: number, z: number) => boolean) & {
  /**
   * Cells where the railway's long pieces (STREET_FINE_GROUPS) block a body
   * by their own plan, not by their box (ObstacleGrid.FINE). Absent: nowhere
   * (the published grid, `?npclife=off`).
   */
  fine?: (x: number, z: number) => boolean
}

// ——— What stands on the ground (built once, from the scene) ——————————————

/**
 * Axis-aligned boxes of what stands near the street, in a flat grid. Built
 * from the scene AFTER every builder ran, so whatever the strip, the fabric
 * or the kits put down — today's or a later package's — is what the
 * pedestrians keep out of. For a fused mesh each triangle gives a box (a
 * box's top face or a gable covers its footprint); an instanced pool gives
 * one per instance.
 */
export class ObstacleGrid {
  static readonly CELL = 4
  /**
   * Where the corridor mask asks for it (StreetCorridorMask.fine: the quiet
   * zones' paths), a triangle of the railway's own long pieces
   * (STREET_FINE_GROUPS: the corridor fence, the hill walls) wider than this in plan keeps its
   * triangle too, and a body is blocked by it only within reach of the
   * triangle itself, not of its box: the corridor fence's 20 u rail
   * on a diagonal stretch is one box 14 u square, which closed the whole path
   * behind it (revision: «Karuizawa y Kōyasan, nadie a ninguna hora»). What
   * asks only for the hard ones (the 袖看板, the pools of light,
   * `blocked(…, hardOnly)`) still meets a hill wall's box: it sees the grid
   * it always saw.
   */
  static readonly FINE = 0.5
  /**
   * Floats per box: x0, x1, y0, y1, z0, z1, kind (0 hard, 1 soft; ±(2 + i): soft / hard, a body decided by its
   * plan triangle i), and its plan shape's index in `shapes` (lowAcross only).
   */
  static readonly STRIDE = 8
  private readonly minX: number
  private readonly minZ: number
  private readonly cols: number
  private readonly rows: number
  private readonly start: Int32Array
  /**
   * Each cell's boxes, by index (start[c]…start[c + 1]): a box over several cells is stored once. (A copy per cell
   * was 22 MB on a load — five cells a box — and the longest single step of building the grid.)
   */
  private readonly refs: Int32Array
  private readonly boxes: Float32Array
  /** Plan triangles (ax, az, bx, bz, cx, cz) of the boxes of kind ≥ 2 (ObstacleGrid.FINE). */
  private readonly tris: Float32Array
  /**
   * Every box's plan shape, four corners (x, z) in order: a triangle's three (its last repeated), an instance's
   * rectangle. Only lowAcross reads it: `blocked` answers by the boxes as it always did.
   */
  private readonly shapes: Float32Array
  /**
   * lowAcross's own order of each cell's boxes, by their top (ascending), built the first time the veil asks the
   * cell: it reads only the boxes whose top lies between the line's height and `under` (revision: of 25 M boxes the
   * veil read on a load, 22 M were above `under` or under the line). The answer is an OR over the boxes, so their
   * order does not change it.
   */
  private lowRef: Int32Array | null = null
  private lowTop: Float32Array | null = null
  private lowReady: Uint8Array | null = null
  readonly boxCount: number

  /**
   * `near(x, z)` says whether a box there can matter at all (a coarse corridor
   * mask); everything else is dropped before it is stored. `soft(mesh)` marks
   * what a body cannot walk through but light can lie under (a hedge, a
   * shrub): `blocked(…, hardOnly)` skips it.
   */
  constructor(meshes: readonly THREE.Mesh[], near: StreetCorridorMask, soft: (mesh: THREE.Mesh) => boolean = () => false) {
    const B = ObstacleGrid.STRIDE
    // Room for every box the meshes can give (an instance two, where its plan is kept; a triangle one), written in
    // place: the numbers a box is made of, in doubles, as the list of numbers they were pushed to (the cells are cut
    // from them; the stored boxes round them to floats once, as before).
    let cap = 0
    for (const mesh of meshes) {
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) cap += 2 * (mesh as THREE.InstancedMesh).count
      else {
        const pos = mesh.geometry.getAttribute('position')
        if (!pos) continue
        const idx = mesh.geometry.getIndex()
        cap += Math.ceil(idx ? idx.count / 3 : pos.count / 3)
      }
    }
    const list = new Float64Array(cap * B)
    let n = 0
    const shapes = new Float32Array(cap * 8)
    let ns = 0
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
    const put = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, kind: number, shape: number) => {
      const o = n * B
      list[o] = x0
      list[o + 1] = x1
      list[o + 2] = y0
      list[o + 3] = y1
      list[o + 4] = z0
      list[o + 5] = z1
      list[o + 6] = kind
      list[o + 7] = shape
      n++
      minX = Math.min(minX, x0)
      maxX = Math.max(maxX, x1)
      minZ = Math.min(minZ, z0)
      maxZ = Math.max(maxZ, z1)
    }
    const fine = near.fine
    const tris: number[] = []
    const m = new THREE.Matrix4()
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false)
      const kind = soft(mesh) ? 1 : 0
      // Only the railway's own long pieces keep their triangles (the corridor fence, the hill walls).
      let group: unknown = undefined
      // (A mesh takes its group from the nearest ancestor that declares one, as Game reads it.)
      for (let a: THREE.Object3D | null = mesh; fine && a && group === undefined; a = a.parent) group = a.userData.semanticGroup
      const thin = !!fine && STREET_FINE_GROUPS.test((group as string) ?? '')
      const geo = mesh.geometry
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
        const inst = mesh as THREE.InstancedMesh
        if (!geo.boundingBox) geo.computeBoundingBox()
        // Each instance's box by its centre and the absolute matrix (Arvo): six numbers, not eight corners.
        const bb = geo.boundingBox!
        const cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2, cz = (bb.min.z + bb.max.z) / 2
        const hx = (bb.max.x - bb.min.x) / 2, hy = (bb.max.y - bb.min.y) / 2, hz = (bb.max.z - bb.min.z) / 2
        const world = inst.matrixWorld
        const identity = world.equals(IDENTITY)
        for (let i = 0; i < inst.count; i++) {
          inst.getMatrixAt(i, m)
          if (!identity) m.premultiply(world)
          const e = m.elements
          const X = e[0] * cx + e[4] * cy + e[8] * cz + e[12]
          const Z = e[2] * cx + e[6] * cy + e[10] * cz + e[14]
          if (!near(X, Z)) continue
          const Y = e[1] * cx + e[5] * cy + e[9] * cz + e[13]
          const ex = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz
          const ey = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz
          const ez = Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz
          // An upright box in plan: its rectangle (the up axis's lean pads both sides).
          const pad = Math.hypot(e[4], e[6]) * hy
          const ul = Math.hypot(e[0], e[2]) * hx, vl = Math.hypot(e[8], e[10]) * hz
          const ku = ul > 0 ? (ul + pad) / ul : 1, kv = vl > 0 ? (vl + pad) / vl : 1
          const ux = e[0] * hx * ku, uz = e[2] * hx * ku, vx = e[8] * hz * kv, vz = e[10] * hz * kv
          const shape = ns
          const so = ns++ * 8
          shapes[so] = X - ux - vx
          shapes[so + 1] = Z - uz - vz
          shapes[so + 2] = X + ux - vx
          shapes[so + 3] = Z + uz - vz
          shapes[so + 4] = X + ux + vx
          shapes[so + 5] = Z + uz + vz
          shapes[so + 6] = X - ux + vx
          shapes[so + 7] = Z - uz + vz
          if (thin && Math.max(ex, ez) * 2 > ObstacleGrid.FINE && fine!(X, Z)) {
            // …as two triangles.
            const sign = kind === 1 ? 1 : -1
            put(X - ex, X + ex, Y - ey, Y + ey, Z - ez, Z + ez, sign * (2 + tris.length / 6), shape)
            tris.push(X - ux - vx, Z - uz - vz, X + ux - vx, Z + uz - vz, X + ux + vx, Z + uz + vz)
            put(X - ex, X + ex, Y - ey, Y + ey, Z - ez, Z + ez, sign * (2 + tris.length / 6), shape)
            tris.push(X - ux - vx, Z - uz - vz, X + ux + vx, Z + uz + vz, X - ux + vx, Z - uz + vz)
          } else put(X - ex, X + ex, Y - ey, Y + ey, Z - ez, Z + ez, kind, shape)
        }
        continue
      }
      const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined
      if (!pos) continue
      const idx = geo.getIndex()
      const triCount = idx ? idx.count / 3 : pos.count / 3
      // Raw arrays and the matrix's own numbers: this loop sees every triangle
      // of the strip, the edges and the kits (≈ 10⁵), once, at load.
      const P = pos.array as ArrayLike<number>
      const stride = (pos as THREE.BufferAttribute & { data?: { stride: number } }).data ? -1 : pos.itemSize
      const I = idx ? (idx.array as ArrayLike<number>) : null
      const e = mesh.matrixWorld.elements
      const tx = new Float64Array(3)
      const ty = new Float64Array(3)
      const tz = new Float64Array(3)
      for (let f = 0; f < triCount; f++) {
        for (let c = 0; c < 3; c++) {
          const vi = I ? I[f * 3 + c] : f * 3 + c
          let px: number, py: number, pz: number
          if (stride > 0) {
            px = P[vi * stride]
            py = P[vi * stride + 1]
            pz = P[vi * stride + 2]
          } else {
            px = pos.getX(vi)
            py = pos.getY(vi)
            pz = pos.getZ(vi)
          }
          tx[c] = e[0] * px + e[4] * py + e[8] * pz + e[12]
          ty[c] = e[1] * px + e[5] * py + e[9] * pz + e[13]
          tz[c] = e[2] * px + e[6] * py + e[10] * pz + e[14]
        }
        const x0 = Math.min(tx[0], tx[1], tx[2])
        const x1 = Math.max(tx[0], tx[1], tx[2])
        const z0 = Math.min(tz[0], tz[1], tz[2])
        const z1 = Math.max(tz[0], tz[1], tz[2])
        if (!near((x0 + x1) / 2, (z0 + z1) / 2)) continue
        let y0 = Math.min(ty[0], ty[1], ty[2])
        const y1 = Math.max(ty[0], ty[1], ty[2])
        // A roof, a flat top or a soffit: what it covers is solid down to the
        // ground (a body inside a house touches none of its walls' slabs).
        // Walls keep their own height: a sign hanging above the pavement does
        // not close the pavement under it.
        const ax = tx[1] - tx[0], ay = ty[1] - ty[0], az = tz[1] - tz[0]
        const bx = tx[2] - tx[0], by = ty[2] - ty[0], bz = tz[2] - tz[0]
        const nx = ay * bz - az * by
        const ny = az * bx - ax * bz
        const nz = ax * by - ay * bx
        if (roofLike(nx, ny, nz)) y0 = -Infinity
        // A wall that starts above any walked ground's head height cannot touch a body (the walked zones lie within a few units of 0).
        else if (y0 > STREET.wallSkipAbove) continue
        const shape = ns
        const so = ns++ * 8
        shapes[so] = tx[0]
        shapes[so + 1] = tz[0]
        shapes[so + 2] = tx[1]
        shapes[so + 3] = tz[1]
        shapes[so + 4] = tx[2]
        shapes[so + 5] = tz[2]
        shapes[so + 6] = tx[2]
        shapes[so + 7] = tz[2]
        if (thin && Math.max(x1 - x0, z1 - z0) > ObstacleGrid.FINE && fine!((x0 + x1) / 2, (z0 + z1) / 2)) {
          // Its box finds it, its plan decides: kind ±(2 + its index in `tris`), + soft, − hard (hardOnly keeps the box).
          put(x0, x1, y0, y1, z0, z1, (kind === 1 ? 1 : -1) * (2 + tris.length / 6), shape)
          tris.push(tx[0], tz[0], tx[1], tz[1], tx[2], tz[2])
        } else put(x0, x1, y0, y1, z0, z1, kind, shape)
      }
    }
    const count = n
    this.boxCount = count
    if (count === 0) {
      minX = minZ = 0
      maxX = maxZ = 1
    }
    const C = ObstacleGrid.CELL
    this.minX = minX
    this.minZ = minZ
    const cols = (this.cols = Math.max(1, Math.ceil((maxX - minX) / C) + 1))
    this.rows = Math.max(1, Math.ceil((maxZ - minZ) / C) + 1)
    const cells = cols * this.rows
    const counts = new Int32Array(cells + 1)
    for (let i = 0; i < count; i++) {
      const o = i * B
      const cx0 = Math.floor((list[o] - minX) / C)
      const cx1 = Math.floor((list[o + 1] - minX) / C)
      const cz0 = Math.floor((list[o + 4] - minZ) / C)
      const cz1 = Math.floor((list[o + 5] - minZ) / C)
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) counts[cz * cols + cx + 1]++
    }
    for (let c = 0; c < cells; c++) counts[c + 1] += counts[c]
    const fill = counts.slice(0, cells)
    const refs = new Int32Array(counts[cells])
    for (let i = 0; i < count; i++) {
      const o = i * B
      const cx0 = Math.floor((list[o] - minX) / C)
      const cx1 = Math.floor((list[o + 1] - minX) / C)
      const cz0 = Math.floor((list[o + 4] - minZ) / C)
      const cz1 = Math.floor((list[o + 5] - minZ) / C)
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) refs[fill[cz * cols + cx]++] = i
    }
    this.start = counts
    this.refs = refs
    // Each box once, its numbers rounded to floats as they always were.
    this.boxes = new Float32Array(list.subarray(0, count * B))
    this.tris = Float32Array.from(tris)
    this.shapes = shapes.slice(0, ns * 8)
  }

  /** Is (x, z) within r of plan shape `i` of `shapes` (a convex quad, or a triangle with its last corner twice)? */
  private nearShape(i: number, x: number, z: number, r: number): boolean {
    const S = this.shapes
    const o = i * 8
    let pos = 0
    let neg = 0
    const r2 = r * r
    for (let k = 0; k < 4; k++) {
      const ax = S[o + k * 2], az = S[o + k * 2 + 1]
      const bx = S[o + ((k + 1) % 4) * 2], bz = S[o + ((k + 1) % 4) * 2 + 1]
      const c = (bx - ax) * (z - az) - (bz - az) * (x - ax)
      if (c > 0) pos++
      else if (c < 0) neg++
      if (segDist2(x, z, ax, az, bx, bz) <= r2) return true
    }
    return (pos === 0 || neg === 0) && pos + neg > 0
  }

  /**
   * The grid the last `blocked` call asked. planStreetSpots finds through it
   * the grid behind a StreetWorld's `blocked` (Game's asks the grid first),
   * so the veil can ask one box at a time (lowAcross); a world without one
   * (the tests' walls) keeps the column test. Read and cleared at once.
   * Set only while `listen` is on (planStreetSpots' own window): a grid
   * asked anywhere else — `?street=off` hangs the 袖看板 from it and plans
   * nothing — is never kept by the static.
   */
  static asked: ObstacleGrid | null = null
  /** planStreetSpots' window for `asked` (see there). Off everywhere else. */
  static listen = false

  /**
   * Does ONE stored box (soft or hard) span height `y` at (x, z) within r,
   * its top under `under`? The veil's «something low across the line»
   * (StreetSpots.veil). `blocked` answers a body's column, so a box above the
   * line and another below it — the corridor fence's rail and plinth, whose
   * boxes on a curve are many units wide — answered as one across it
   * (revision: 56 of 146 veiled walkways in Tokyo, Nagoya, Hiroshima and
   * Fukuoka were veiled by that pair alone, the children seen whole).
   */
  lowAcross(x: number, z: number, y: number, r: number, under: number): boolean {
    return this.lowAcrossBoth(x, z, y, y, r, under) !== 0
  }

  /**
   * lowAcross at two heights in one walk of the grid (the veil asks a body's
   * waist and feet at every probe): bit 2 for `yb` (the lower line), bit 1
   * for `ya` from a box that also reaches down to `yb` — what crosses the
   * waist's line and not the feet's (a fence's rail, a sign's bottom) leaves
   * the body under it in view.
   */
  lowAcrossBoth(x: number, z: number, ya: number, yb: number, r: number, under: number): number {
    const lo = Math.min(ya, yb)
    const hi = Math.max(ya, yb)
    let bits = 0
    const C = ObstacleGrid.CELL
    const cols = this.cols
    const rows = this.rows
    const cx0 = Math.floor((x - r - this.minX) / C)
    const cx1 = Math.floor((x + r - this.minX) / C)
    const cz0 = Math.floor((z - r - this.minZ) / C)
    const cz1 = Math.floor((z + r - this.minZ) / C)
    this.ensureLow()
    const ready = this.lowReady!
    const ref = this.lowRef!
    const top = this.lowTop!
    const start = this.start
    const B = this.boxes
    const xl = x - r
    const xh = x + r
    const zl = z - r
    const zh = z + r
    for (let cz = Math.max(0, cz0); cz <= cz1 && cz < rows; cz++) {
      for (let cx = Math.max(0, cx0); cx <= cx1 && cx < cols; cx++) {
        const c = cz * cols + cx
        const s0 = start[c]
        const s1 = start[c + 1]
        if (s0 === s1) continue
        if (!ready[c]) this.sortLow(c)
        // (Every top under the line's lower height, or every one at `under`: nothing between.)
        if (top[s1 - 1] < lo || top[s0] >= under) continue
        // The first box whose top reaches the line's lower height (binary search), up to the first at `under`.
        let a = s0
        let e = s1
        while (a < e) {
          const m = (a + e) >> 1
          if (top[m] < lo) a = m + 1
          else e = m
        }
        for (let i = a; i < s1; i++) {
          const y1 = top[i]
          if (y1 >= under) break
          const b = ref[i] * ObstacleGrid.STRIDE
          const y0 = B[b + 2]
          if (hi < y0) continue
          if (xh < B[b] || xl > B[b + 1] || zh < B[b + 4] || zl > B[b + 5]) continue
          const got = (ya >= y0 && ya <= y1 && yb >= y0 ? 1 : 0) | (yb >= y0 && yb <= y1 ? 2 : 0)
          if ((got & ~bits) === 0) continue
          // (Its plan shape, not its box: a diagonal low wall's box is many units wider than the wall.)
          if (!this.nearShape(B[b + 7], x, z, r)) continue
          bits |= got
          if (bits === 3) return 3
        }
      }
    }
    return bits
  }

  /**
   * `lowAcrossBoth(x, z, ya, yb, r, Infinity) & 1`, the veil's cap line (ya) crossed by a box that reaches down to
   * `yb`: only the boxes whose top reaches `ya` can answer it, and the first that does is the answer.
   */
  capAcross(x: number, z: number, ya: number, yb: number, r: number): boolean {
    const C = ObstacleGrid.CELL
    const cx0 = Math.floor((x - r - this.minX) / C)
    const cx1 = Math.floor((x + r - this.minX) / C)
    const cz0 = Math.floor((z - r - this.minZ) / C)
    const cz1 = Math.floor((z + r - this.minZ) / C)
    this.ensureLow()
    const ready = this.lowReady!
    const ref = this.lowRef!
    const top = this.lowTop!
    const B = this.boxes
    const cols = this.cols
    const rows = this.rows
    const start = this.start
    const xl = x - r
    const xh = x + r
    const zl = z - r
    const zh = z + r
    for (let cz = Math.max(0, cz0); cz <= cz1 && cz < rows; cz++) {
      for (let cx = Math.max(0, cx0); cx <= cx1 && cx < cols; cx++) {
        const c = cz * cols + cx
        const s0 = start[c]
        const s1 = start[c + 1]
        if (s0 === s1) continue
        if (!ready[c]) this.sortLow(c)
        if (top[s1 - 1] < ya) continue
        let a = s0
        let e = s1
        while (a < e) {
          const m = (a + e) >> 1
          if (top[m] < ya) a = m + 1
          else e = m
        }
        for (let i = a; i < s1; i++) {
          const b = ref[i] * ObstacleGrid.STRIDE
          const y0 = B[b + 2]
          if (ya < y0 || yb < y0 || top[i] < ya) continue
          if (xh < B[b] || xl > B[b + 1] || zh < B[b + 4] || zl > B[b + 5]) continue
          if (!this.nearShape(B[b + 7], x, z, r)) continue
          return true
        }
      }
    }
    return false
  }

  /** lowAcross's order of the cells (lowRef, lowTop), each cell's sorted the first time it is asked (sortLow). */
  private ensureLow() {
    if (this.lowReady) return
    this.lowRef = new Int32Array(this.start[this.start.length - 1])
    this.lowTop = new Float32Array(this.lowRef.length)
    this.lowReady = new Uint8Array(this.start.length - 1)
  }

  /**
   * Let go of lowAcross's order (lowRef, lowTop, lowReady: 1 byte a cell and 8 a reference, 6.6 MB on the canonical
   * load): the plan's veil is its only reader at load. Asked again, it is made again, the same.
   */
  releaseLow() {
    this.lowRef = null
    this.lowTop = null
    this.lowReady = null
  }

  /** Cell c's boxes into lowRef/lowTop by their top, ascending (lowAcrossBoth; once per cell, at load). */
  private sortLow(c: number) {
    const s0 = this.start[c]
    const s1 = this.start[c + 1]
    const ref = this.lowRef!
    const top = this.lowTop!
    // Insertion sort: a cell holds a few dozen boxes.
    for (let k = s0; k < s1; k++) {
      const box = this.refs[k]
      const y1 = this.boxes[box * ObstacleGrid.STRIDE + 3]
      let i = k
      while (i > s0 && top[i - 1] > y1) {
        top[i] = top[i - 1]
        ref[i] = ref[i - 1]
        i--
      }
      top[i] = y1
      ref[i] = box
    }
    this.lowReady![c] = 1
  }

  /** Is (x, z) within r of triangle `i` of `tris`, in plan? */
  private nearTri(i: number, x: number, z: number, r: number): boolean {
    const T = this.tris
    const o = i * 6
    const ax = T[o], az = T[o + 1], bx = T[o + 2], bz = T[o + 3], cx = T[o + 4], cz = T[o + 5]
    const d1 = (bx - ax) * (z - az) - (bz - az) * (x - ax)
    const d2 = (cx - bx) * (z - bz) - (cz - bz) * (x - bx)
    const d3 = (ax - cx) * (z - cz) - (az - cz) * (x - cx)
    if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) {
      if (d1 !== 0 || d2 !== 0 || d3 !== 0) return true
    }
    const r2 = r * r
    return segDist2(x, z, ax, az, bx, bz) <= r2 || segDist2(x, z, bx, bz, cx, cz) <= r2 || segDist2(x, z, cx, cz, ax, az) <= r2
  }

  /**
   * Does a body column of radius r on ground y at (x, z) touch a stored box
   * (only the hard ones — walls, not hedges — with `hardOnly`; from `from`
   * over the ground up to head height: from 1.6, a wall but not a garden fence)?
   */
  blocked(x: number, z: number, y: number, r: number, hardOnly = false, from: number = STREET.bodyFrom): boolean {
    if (ObstacleGrid.listen) ObstacleGrid.asked = this
    const C = ObstacleGrid.CELL
    const y0 = y + from
    const y1 = y + STREET.bodyTo
    const cols = this.cols
    const rows = this.rows
    const cx0 = Math.floor((x - r - this.minX) / C)
    const cx1 = Math.floor((x + r - this.minX) / C)
    const cz0 = Math.floor((z - r - this.minZ) / C)
    const cz1 = Math.floor((z + r - this.minZ) / C)
    const start = this.start
    const refs = this.refs
    const B = this.boxes
    const xl = x - r
    const xh = x + r
    const zl = z - r
    const zh = z + r
    for (let cz = Math.max(0, cz0); cz <= cz1 && cz < rows; cz++) {
      for (let cx = Math.max(0, cx0); cx <= cx1 && cx < cols; cx++) {
        const c = cz * cols + cx
        for (let k = start[c], k1 = start[c + 1]; k < k1; k++) {
          const b = refs[k] * ObstacleGrid.STRIDE
          if (hardOnly && B[b + 6] > 0) continue
          if (xh < B[b] || xl > B[b + 1]) continue
          if (zh < B[b + 4] || zl > B[b + 5]) continue
          if (y1 < B[b + 2] || y0 > B[b + 3]) continue
          const kind = B[b + 6]
          if (kind >= 2 && !this.nearTri(kind - 2, x, z, r)) continue
          // A hard one answers hardOnly (the 袖看板, the pools of light) by its box, as it always did.
          if (kind <= -2 && !hardOnly && !this.nearTri(-kind - 2, x, z, r)) continue
          return true
        }
      }
    }
    return false
  }

  /**
   * Does the segment a → b pass through a stored box (soft ones too: a hedge
   * hides)? The first `skipNear` units from a are not asked: a roof's box
   * reaches down to the ground (see the constructor), so the canopy over a
   * stopped cab or a platform camera would hide the whole street. For the
   * dev report's line of sight (≤ 1 Hz), never inside the frame.
   */
  sightBlocked(ax: number, ay: number, az: number, bx: number, by: number, bz: number, skipNear = 8): boolean {
    const C = ObstacleGrid.CELL
    const dx = bx - ax
    const dy = by - ay
    const dz = bz - az
    const len = Math.hypot(dx, dy, dz)
    if (len <= skipNear) return false
    const t0 = skipNear / len
    const steps = Math.ceil(len / (C * 0.5))
    let lastCell = -1
    for (let k = 0; k <= steps; k++) {
      const t = t0 + ((1 - t0) * k) / steps
      const cx = Math.floor((ax + dx * t - this.minX) / C)
      const cz = Math.floor((az + dz * t - this.minZ) / C)
      if (cx < 0 || cx >= this.cols || cz < 0 || cz >= this.rows) continue
      const c = cz * this.cols + cx
      if (c === lastCell) continue
      lastCell = c
      for (let q = this.start[c]; q < this.start[c + 1]; q++) {
        const o = this.refs[q] * ObstacleGrid.STRIDE
        // Slab test of the segment's [t0, 1] against the box.
        let lo = t0
        let hi = 1
        const B = this.boxes
        const axes = 3
        let miss = false
        for (let a = 0; a < axes && !miss; a++) {
          const p = a === 0 ? ax : a === 1 ? ay : az
          const d = a === 0 ? dx : a === 1 ? dy : dz
          const mn = a === 0 ? B[o] : a === 1 ? B[o + 2] : B[o + 4]
          const mx = a === 0 ? B[o + 1] : a === 1 ? B[o + 3] : B[o + 5]
          if (Math.abs(d) < 1e-9) {
            if (p < mn || p > mx) miss = true
            continue
          }
          let u0 = (mn - p) / d
          let u1 = (mx - p) / d
          if (u0 > u1) {
            const w = u0
            u0 = u1
            u1 = w
          }
          if (u0 > lo) lo = u0
          if (u1 < hi) hi = u1
          if (lo > hi) miss = true
        }
        if (!miss) return true
      }
    }
    return false
  }
}

/**
 * The groups whose meshes stand on the ground near the streets. Ground, track,
 * sky and far scenery are left out on purpose (they would block everything or
 * nothing), and so is what hangs above head height (it fails the column test
 * anyway). A new group of standing things belongs here.
 */
/** A pool of light is refused by what stands above this over the ground: a wall, not a garden fence (neonAtlas, through Game). */
export const POOL_WALL_FROM = 1.6

/** What a body cannot cross but light lies under: vegetation of the corridor and the scatter. */
/** The groups whose long triangles the grid keeps by a quiet zone's path (ObstacleGrid.FINE): the corridor fence, the hill walls. */
export const STREET_FINE_GROUPS = /^(veg-corridor|hill-walls)/

/**
 * Is a triangle with this normal a roof, a flat top or a soffit (ObstacleGrid: |ny| / |n| > ½ and |n| > 1e-9)?
 * Math.hypot's own answer, asked only where the squares cannot tell (a margin of 1e-12 round the threshold, or
 * numbers the squares would lose): the same answer for every triangle, at a fraction of the cost.
 */
export function roofLike(nx: number, ny: number, nz: number): boolean {
  const s2 = nx * nx + ny * ny + nz * nz
  if (s2 > 1e-16 && s2 < 1e300) {
    const q = 4 * ny * ny
    if (q > s2 * (1 + 1e-12)) return true
    if (q < s2 * (1 - 1e-12)) return false
  }
  const len = Math.hypot(nx, ny, nz)
  return len > 1e-9 && Math.abs(ny) / len > 0.5
}

/** Squared distance from (x, z) to the segment a → b, in plan. */
function segDist2(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const ux = bx - ax, uz = bz - az
  const len2 = ux * ux + uz * uz
  const q = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / len2)) : 0
  const dx = ax + ux * q - x, dz = az + uz * q - z
  return dx * dx + dz * dz
}

/** Squared distance between segments AB and CD on the ground (0 where they cross). */
function segSegDist2(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): number {
  const o1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax)
  const o2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax)
  const o3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx)
  const o4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx)
  if (o1 * o2 < 0 && o3 * o4 < 0) return 0
  return Math.min(segDist2(ax, az, cx, cz, dx, dz), segDist2(bx, bz, cx, cz, dx, dz), segDist2(cx, cz, ax, az, bx, bz), segDist2(dx, dz, ax, az, bx, bz))
}

export const STREET_SOFT_GROUPS = /^(scrub|veg-corridor|pine-trunks|sakura-trunks|hill-trunks)/

export const STREET_OBSTACLE_GROUPS =
  /^(near-row|city-fabric|city-buildings|art021-|art023-|stationkit-|house-(walls|gables|hips|fences|gate-posts|decks|deck-posts|doors|awnings)|utility-poles|neon-sign-poles|approach-poles|platform-|scrub|pine-trunks|sakura-trunks|hill-(walls|trunks)|veg-corridor|catenary-poles|landmark|tunnel-|trench-)/

// ——— Who stands there now ————————————————————————————————————————————

const IDENTITY = new THREE.Matrix4()

/** At most this many arrivals and departures are logged per frame (the step spawns ≤ 4; departures are bounded by maxActive). */
const STREET_EVENTS_MAX = 96

/** aData.y modes of Passengers.ts' sprite shader. */
export const STREET_MODE = Object.freeze({ idle: 0, walk: 1, hidden: 2, pose: 3 })
/** Kinds of a live slot. */
const WALK = 0
const STAND = 1
const BIKE = 2

/** Where the street's slots live in the sprite attributes, and what they may draw. */
export interface StreetSink {
  /** aOffset (vec3 per instance). */
  offsets: Float32Array
  /** aData (row, mode, phase per instance). */
  data: Float32Array
  /** aMisc (scale, flip per instance). */
  misc: Float32Array
  /** First instance of the street's block. */
  base: number
  /** Sprite rows a person may wear (the commuter archetypes). */
  peopleRows: number
  /** The bicycles' cells: a row and the fixed frames (MODE_POSE). */
  bikeRow: number
  bikeFrames: readonly number[]
  /** The schoolchildren's rows of the sheet (GFX.schoolKids); absent or empty: no child on the street. */
  kidRows?: readonly number[]
}

/** What one update wrote, for the attribute owner. */
export interface StreetWrites {
  /** Instance range of aOffset rewritten (count 0: none). */
  offsetFrom: number
  offsetCount: number
  dataDirty: boolean
  miscDirty: boolean
  /** vec3 writes this frame (the acta's ≤ 120). */
  vec3Writes: number
  /** Slots that appeared or left this frame, and whether the street was reseeded. */
  appeared: number
  left: number
  reseeded: boolean
}

/** Inputs of one frame. Plain numbers and one frustum, so a test can drive it. */
export interface StreetFrame {
  dt: number
  eye: THREE.Vector3
  /** Track fraction of the eye (Game's viewT). */
  eyeT: number
  urbanity: number
  /** The camera's frustum, or null (then nothing is "in view" and only distance decides). */
  frustum: THREE.Frustum | null
  /** Camera right on the ground plane, for which way a walker's profile faces. */
  rightX: number
  rightZ: number
  /** Camera forward on the ground plane (with life: where newcomers are wanted, and who is behind). Omitted: none. */
  fwdX?: number
  fwdZ?: number
  /** The day cycle's nightFactor (0 day … 1 night): no bicycle is parked out after dark (STREET.bikeNight). Omitted: day. */
  night?: number
  /** The game's clock (hours): when the schoolchildren are out (SCHOOL). Omitted: noon. */
  hour?: number
  /** With life: how busy the eye's district is (STREET_BUSTLE). Omitted: the urbanity. */
  bustle?: number
}

/** What the street does beyond the published one (GFX.npcLife, GFX.schoolKids). Both off: the published street. */
export interface StreetLifeOptions {
  life?: boolean
  kids?: boolean
}

/**
 * What hides a body from an eye (the dev report's line of sight): the
 * street's ObstacleGrid answers it. Never asked inside the frame.
 */
export interface StreetOccluder {
  sightBlocked(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean
}

/** The street as the dev report reads it (`data-npc`): what is out, and what of it is in view. */
export interface StreetCensus {
  alive: number
  kidsAlive: number
  /** In the camera's frustum within the sprite cut (what the previous report called «a la vista»). */
  inFrame: number
  /** …and actually seen (the census' `seen`: nothing solid between, inside the windscreen from the cab). The rest counts only these. */
  inView: number
  walking: number
  standing: number
  /** Sum of the in-view walkers' speeds (u/s): velocidadMedia = speedSum / walking. */
  speedSum: number
  /** The same, of the adults only (the children walk at their own pace). */
  adultWalking: number
  adultSpeedSum: number
  kids: number
  /** Files of children in view, and how many of them have every child walking the same way. */
  kidFiles: number
  kidFilesOneWay: number
}

export function emptyStreetCensus(): StreetCensus {
  return { alive: 0, kidsAlive: 0, inFrame: 0, inView: 0, walking: 0, standing: 0, speedSum: 0, adultWalking: 0, adultSpeedSum: 0, kids: 0, kidFiles: 0, kidFilesOneWay: 0 }
}

export class StreetLife {
  readonly spots: StreetSpots
  private readonly sink: StreetSink
  private readonly rng: () => number
  /** Live slots this street holds (streetCapacity): 105 published, 120 with life or children. */
  readonly cap: number
  /** GFX.npcLife: paces by urbanity, pauses, company, standers that shift (STREET_LIFE). */
  private readonly lifeOn: boolean
  /** GFX.schoolKids: the sheet's children rows (SCHOOL); empty without them. */
  private readonly kidRows: readonly number[]
  /** Per slot: kind (−1 free), spot (stand/bike) or run (walk), position along the run in spots, direction, speed in spots/s, phase. */
  private readonly kind: Int8Array
  private readonly spot: Int32Array
  private readonly run: Int32Array
  private readonly pos: Float32Array
  private readonly dir: Int8Array
  private readonly speed: Float32Array
  private readonly phase: Int8Array
  private readonly flip: Int8Array
  private readonly wx: Float32Array
  private readonly wz: Float32Array
  /** 1: the slot's frame is chosen here (MODE_POSE) — a walk cycle by ground covered, a stander's shifts. */
  private readonly gait: Uint8Array
  /** Walk frames per unit of ground (STREET_LIFE.framesPerUnit at the sprite's scale and stride). */
  private readonly fpu: Float32Array
  /** Walk-cycle accumulator, in frames. */
  private readonly cyc: Float32Array
  /** Frame on show (gait slots), −1 none yet. */
  private readonly shown: Int8Array
  /** > 0: a walker stopped for this long still; and the time to its next stop. */
  private readonly pauseT: Float32Array
  private readonly nextPause: Float32Array
  /** A stander's (or a stopped walker's) next shift of weight or turn. */
  private readonly idleT: Float32Array
  private readonly kid: Uint8Array
  /** −1 alone; else the id of the group or file this slot walks (or talks) with. */
  private readonly grp: Int32Array
  /** A stander talking to its partner (faces it, profile). */
  private readonly chat: Uint8Array
  /** With life: how far aside (u, signed outward from the line) a person stands to let a file of children by, eased. */
  private readonly aside: Float32Array
  /** The live children's slots this frame (step), for the adults stepping aside. */
  private readonly kidScratch: Int32Array
  /** How many of kidScratch makeWay filled (kidCloser reads them, not every slot). */
  private kidN = 0
  /** The live grown-ups' slots (crossHold, for adultCloser). */
  private readonly adultScratch: Int32Array
  /** pickRun: the walkways a child is on or on its way to, marked with runTakenStamp (one pass, not one per walkway). */
  private readonly runTaken: Int32Array
  private runTakenStamp = 0
  /** The grown-up at the head of a class's outing (SCHOOL.excursion*): walks in the file, an adult's row and size. */
  private readonly teacher: Uint8Array
  /** 1: the slot walks in a class's outing (wanted between the windows), 0: on its way to or from school. */
  private readonly exc: Uint8Array
  /** With life, this frame: 1 where an adult waits at the side for a file of children to pass (makeWay). */
  private readonly hold: Uint8Array
  /** Groups whose head passed an end of their walkway this frame, and by how much (spots): they turn as one after the step. */
  private readonly turnGrp: Int32Array
  private readonly turnBy: Float32Array
  private turnN = 0
  private groupSeq = 0
  /**
   * The walkways a file of children may take (SCHOOL.walkFree past the
   * shortest file), by the bucket of their middle spot: fileRuns[fileRunStart[b]
   * … fileRunStart[b+1]]. fileRunSeen: 1 where the cab sees the walkway
   * (StreetSpots.sight, SCHOOL.sightRun) — weighed SCHOOL.sightWeight times.
   */
  private readonly fileRuns: Int32Array
  private readonly fileRunStart: Int32Array
  private readonly fileRunSeen: Uint8Array
  /** Per run: the children's stretch, kLo…kHi (StreetSpots.kidLo/kidHi; the whole walkway without them). */
  private readonly kLo: Int32Array
  private readonly kHi: Int32Array
  /** The short stretches the cab sees where a file's children wait together (SCHOOL.gather*), bucketed likewise. */
  private readonly gatherRuns: Int32Array
  private readonly gatherRunStart: Int32Array
  /** A child's file may not turn round for a grown-up again until this runs out (SCHOOL.turnCool). */
  private readonly kidTurnT: Float32Array
  /** 1: the child's file has turned for the end of its walkway nobody sees (SCHOOL.nightFrom). */
  private readonly home: Uint8Array
  /** A waiting child (SCHOOL.gather*, SCHOOL.mill*): its own place in the group along the stretch (spots). */
  private readonly millHome: Float32Array
  /** …where its step or two goes (spots along, u aside), and 1 while it walks there, 2 back, 3 while it marks time. */
  private readonly millTo: Float32Array
  private readonly millAside: Float32Array
  private readonly millState: Uint8Array
  /**
   * 1 while a grown-up holds the child's step off its place (mill: out, it turned back; back, it waits where it is),
   * until it is home again. A file resting at an end with its wait over keeps milling while one of its children is
   * held (mill), so the others do not stand frozen waiting for it.
   */
  private readonly millHeld: Uint8Array
  /** Seconds since the child last stepped while waiting (SCHOOL.millForce). */
  private readonly millStill: Float32Array
  /** The group's wait before it sets off (SCHOOL.gatherWait), counted down on each of its children. */
  private readonly waitT: Float32Array
  /**
   * A child of a waiting group that set off (SCHOOL.link*): the walkway it is
   * going to (−1: none), the spot it steps onto, the way it then walks, and
   * 1 while it crosses to it (`crossP` u along the step), else 0.
   */
  private readonly toRun: Int32Array
  private readonly toSpot: Int32Array
  private readonly toDir: Int8Array
  private readonly crossing: Uint8Array
  private readonly crossP: Float32Array
  /** 1: the group waits this frame, mid-step, for a grown-up to pass (crossHold). */
  private readonly crossWait: Uint8Array
  /** Seconds a file has waited for a grown-up in its way (crossHold): past SCHOOL.adultWait it turns (turnFile). */
  private readonly adultWaitT: Float32Array
  /** Seconds since the child's file last turned round (SCHOOL.turnAgain). */
  private readonly turnedT: Float32Array
  /** 1: the child's file is waiting at the end of its walkway before it walks back (SCHOOL.turnAgain). */
  private readonly rest: Uint8Array
  /** Live children with somebody of their file in view, this frame (the files leave as one, out of view). */
  private readonly fileSeen: Uint8Array
  /** 1: a gait slot holds a look (a profile, frames 3 and 5 swaying at STREET_LIFE.swayRate); 0: its own frame. */
  private readonly look: Uint8Array
  /** Each slot's own offset of the sway (the shader's aData.z of MODE_IDLE; no die: from its index). */
  private readonly swayPh: Float32Array
  /** 1 while an adult eases aside on the spot (makeWay): it steps there, its feet by the ground covered. */
  private readonly easing: Uint8Array
  /** Seconds an adult has been waiting (hold) without a break: past STREET_LIFE.kidHoldMax it turns back. */
  private readonly holdT: Float32Array
  /** 1: this frame the adult waits because walking on would bring it within STREET_LIFE.kidRoom of a child. */
  private readonly kidHold: Uint8Array
  /** 1: a child of a file going home stopped in line at the end of its walkway this frame (homeRest). */
  private readonly endStop: Uint8Array
  /**
   * With life, this frame: the people of each stretch of a walkway — by the spot at or below where each is (a
   * stander at its own), a list through spotNext from spotHead[spot] (−1 ends it) — for a walker to find the
   * one ahead of it going its way (followGap) or one to pass (swerve) in the three spots around it, not along
   * its whole walkway. Built at the top of step (listWalkers).
   */
  private readonly spotHead: Int32Array
  private readonly spotNext: Int32Array
  /** The spots whose spotHead listWalkers set (spotUsedN of them), to clear next frame. */
  private readonly spotUsed: Int32Array
  private spotUsedN = 0
  /** 1: listed this frame with somebody within a spot of it (listWalkers); passBy is asked only then. */
  private readonly hasCompany: Uint8Array
  /** spots.runStart / runLength, held here: asked of every walker every frame, whatever plan object came in. */
  private readonly runStartOf: Int32Array
  private readonly runLengthOf: Int32Array
  /** passBy's answer for swerveStep: whom walker i meets this frame (0 nobody, 1 one coming, 2 one still). */
  private meetNow = 0
  /** passBy's last look, for the frame between (passByAgain): the one walker i follows (−1 none) and whom it met. */
  private readonly leadOf: Int32Array
  private readonly meetOf: Uint8Array
  /** This frame looks again (listWalkers, passBy): every other one. */
  private scanNow = true
  /** With life: how far (u, signed as aside) a grown-up walker keeps to its side to pass someone on its walkway (STREET_LIFE.swerve). */
  private readonly swerve: Float32Array
  /** With life: how far makeWay moved each one's aside (u) on frame asideTick[i] (swerveStep's ease shares sideRate with it). */
  private readonly asideMoved: Float32Array
  private readonly asideTick: Int32Array
  /** Frames since this street was built (asideTick's clock). */
  private tick = 0
  /** The street's own clock (s), for the looks' sway. */
  private clock = 0
  /** Which spot is held by a standing person or a parked bicycle (one each). */
  private readonly held: Uint8Array
  /** Live adults (and bicycles) — what the density target counts — and live children. */
  private active = 0
  private kidsLive = 0
  private urbanity = 0
  /** With life: the eye's zone is a quiet one with a path (STREET_QUIET): its few people, its pace. */
  private quietEye = false
  /** …and the live slots wanted there this frame (people, not children). */
  private quietTarget = 0
  /** The station whose zone the eye is in (StreetSpots.bucketZone), −1 none; school or an outing now (kidTarget). */
  private eyeZone = -1
  /** Per station: its zone's STREET_QUIET_STATION (slots by day, company share), 0 where it has none. */
  private readonly zoneSlotsDay: Int16Array
  private readonly zoneGroup: Float32Array
  private readonly zoneSpread: Int16Array
  private schoolNow = false
  /** The eye moves slower than SCHOOL.stillEye: the backstop's camera that never looks away. */
  private eyeStill = false
  private excursionNow = false
  private readonly lastEye = new THREE.Vector3(Infinity, 0, 0)
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), STREET.frustumPad)
  /** Free slots found for a file or a group (≤ SCHOOL.fileMax). */
  private readonly freeScratch = new Int32Array(8)
  /** A point of a run (runPoint's answer). */
  private qx = 0
  private qy = 0
  private qz = 0
  readonly writes: StreetWrites = { offsetFrom: 0, offsetCount: 0, dataDirty: false, miscDirty: false, vec3Writes: 0, appeared: 0, left: 0, reseeded: false }
  /**
   * Where this frame's arrivals and departures happened (x, y, z each, in that
   * order; `eventCount` of them): what the test holds against the frustum.
   */
  readonly events = new Float32Array(STREET_EVENTS_MAX * 3)
  eventCount = 0

  constructor(spots: StreetSpots, sink: StreetSink, rng: () => number = Math.random, opts: StreetLifeOptions = {}) {
    this.spots = spots
    this.sink = sink
    this.rng = rng
    this.lifeOn = !!opts.life
    this.kidRows = opts.kids && sink.kidRows ? sink.kidRows : []
    // The urbanity is 0 or 1 for whole drives and a fraction in between: a double from birth (see doubleFields.ts,
    // the same two writes) — its first fraction, mid-drive, would otherwise rewrite this object's map then.
    this.urbanity = 0.5
    this.urbanity = 0
    const n = streetCapacity(this.lifeOn, this.kidRows.length > 0)
    this.cap = n
    this.kind = new Int8Array(n).fill(-1)
    this.spot = new Int32Array(n)
    this.run = new Int32Array(n)
    this.pos = new Float32Array(n)
    this.dir = new Int8Array(n)
    this.speed = new Float32Array(n)
    this.phase = new Int8Array(n)
    this.flip = new Int8Array(n).fill(1)
    this.wx = new Float32Array(n)
    this.wz = new Float32Array(n)
    this.gait = new Uint8Array(n)
    this.fpu = new Float32Array(n)
    this.cyc = new Float32Array(n)
    this.shown = new Int8Array(n).fill(-1)
    this.pauseT = new Float32Array(n)
    this.nextPause = new Float32Array(n)
    this.idleT = new Float32Array(n)
    this.kid = new Uint8Array(n)
    this.grp = new Int32Array(n).fill(-1)
    this.chat = new Uint8Array(n)
    this.aside = new Float32Array(n)
    this.kidScratch = new Int32Array(n)
    this.adultScratch = new Int32Array(n)
    this.teacher = new Uint8Array(n)
    this.exc = new Uint8Array(n)
    this.hold = new Uint8Array(n)
    this.turnGrp = new Int32Array(n)
    this.turnBy = new Float32Array(n)
    this.held = new Uint8Array(spots.count)
    this.zoneSlotsDay = new Int16Array(STATIONS.length)
    this.zoneGroup = new Float32Array(STATIONS.length)
    this.zoneSpread = new Int16Array(STATIONS.length)
    for (let s = 0; s < STATIONS.length; s++) {
      const q = STREET_QUIET_STATION[STATIONS[s].id]
      if (!q) continue
      this.zoneSlotsDay[s] = q.slotsDay
      this.zoneGroup[s] = q.group
      this.zoneSpread[s] = q.spreadMax
    }
    this.kidTurnT = new Float32Array(n)
    this.home = new Uint8Array(n)
    this.millHome = new Float32Array(n)
    this.millTo = new Float32Array(n)
    this.millAside = new Float32Array(n)
    this.millState = new Uint8Array(n)
    this.millHeld = new Uint8Array(n)
    this.millStill = new Float32Array(n)
    this.waitT = new Float32Array(n)
    this.toRun = new Int32Array(n).fill(-1)
    this.toSpot = new Int32Array(n).fill(-1)
    this.toDir = new Int8Array(n)
    this.crossing = new Uint8Array(n)
    this.crossP = new Float32Array(n)
    this.crossWait = new Uint8Array(n)
    this.adultWaitT = new Float32Array(n)
    this.turnedT = new Float32Array(n)
    this.rest = new Uint8Array(n)
    this.fileSeen = new Uint8Array(n)
    this.look = new Uint8Array(n)
    this.swayPh = new Float32Array(n)
    // Spread over the cycle by the golden ratio: neighbours never sway in step, and nothing is rolled.
    for (let i = 0; i < n; i++) this.swayPh[i] = ((i * 0.6180339887) % 1) * 2
    this.easing = new Uint8Array(n)
    this.holdT = new Float32Array(n)
    this.kidHold = new Uint8Array(n)
    this.endStop = new Uint8Array(n)
    this.spotHead = new Int32Array(spots.count).fill(-1)
    this.spotNext = new Int32Array(n).fill(-1)
    this.spotUsed = new Int32Array(n)
    this.hasCompany = new Uint8Array(n)
    this.leadOf = new Int32Array(n).fill(-1)
    this.meetOf = new Uint8Array(n)
    this.runStartOf = spots.runStart
    this.runLengthOf = spots.runLength
    this.swerve = new Float32Array(n)
    this.asideMoved = new Float32Array(n)
    this.asideTick = new Int32Array(n).fill(-1)
    // The files' walkways, bucketed (built once; the children only).
    const shortest = fileRunMin(SCHOOL.fileMin)
    const runBucket = new Int32Array(spots.runCount).fill(-1)
    const counts = new Int32Array(spots.buckets + 1)
    this.fileRunSeen = new Uint8Array(spots.runCount)
    this.runTaken = new Int32Array(spots.runCount)
    // The children keep to their stretch of a walkway (StreetSpots.kidLo/kidHi: where only a child's head would show
    // is no child's, SCHOOL.veil*); without one, the whole walkway.
    this.kLo = spots.kidLo ?? new Int32Array(spots.runCount)
    this.kHi = spots.kidHi ?? Int32Array.from(spots.runLength, (n) => n - 1)
    // A walkway where only a child's head would show is no child's (StreetSpots.veil, SCHOOL.veil*).
    const veiled = (r: number) => {
      if (!spots.veil) return false
      for (let q = 0; q < spots.runLength[r]; q++) if (spots.veil[spots.runStart[r] + q]) return true
      return false
    }
    if (this.kidRows.length > 0) {
      for (let r = 0; r < spots.runCount; r++) {
        const len = this.kHi[r] - this.kLo[r] + 1
        if (spots.runLength[r] < shortest || len < shortest) continue
        const a = spots.runStart[r] + this.kLo[r]
        const mid = a + (len >> 1)
        const b = Math.min(spots.buckets - 1, Math.floor(spots.t[mid] * spots.buckets))
        runBucket[r] = b
        counts[b + 1]++
        let seen = 0
        if (spots.sight) for (let q = 0; q < len; q++) seen += spots.sight[a + q]
        this.fileRunSeen[r] = seen / len >= SCHOOL.sightRun ? 1 : 0
      }
    }
    for (let b = 0; b < spots.buckets; b++) counts[b + 1] += counts[b]
    this.fileRunStart = counts.slice()
    this.fileRuns = new Int32Array(counts[spots.buckets])
    for (let r = 0; r < spots.runCount; r++) if (runBucket[r] >= 0) this.fileRuns[counts[runBucket[r]]++] = r
    // The gathering stretches: short, near the line, and seen.
    const gBucket = new Int32Array(spots.runCount).fill(-1)
    const gCounts = new Int32Array(spots.buckets + 1)
    if (this.kidRows.length > 0 && spots.sight) {
      for (let r = 0; r < spots.runCount; r++) {
        const len = spots.runLength[r]
        const a = spots.runStart[r]
        if (len >= shortest || len < SCHOOL.gatherRun || Math.abs(spots.lateral[a]) > SCHOOL.gatherLat || veiled(r)) continue
        let seen = 0
        for (let q = 0; q < len; q++) seen += spots.sight[a + q]
        if (seen / len < SCHOOL.sightRun) continue
        const b = Math.min(spots.buckets - 1, Math.floor(spots.t[a + (len >> 1)] * spots.buckets))
        gBucket[r] = b
        gCounts[b + 1]++
      }
    }
    for (let b = 0; b < spots.buckets; b++) gCounts[b + 1] += gCounts[b]
    this.gatherRunStart = gCounts.slice()
    this.gatherRuns = new Int32Array(gCounts[spots.buckets])
    for (let r = 0; r < spots.runCount; r++) if (gBucket[r] >= 0) this.gatherRuns[gCounts[gBucket[r]]++] = r
    for (let i = 0; i < n; i++) this.hide(i)
  }

  /** Live slots right now (adults, bicycles and children). */
  get activeCount(): number {
    return this.active + this.kidsLive
  }

  /** Live children right now, with the teachers of their excursions (one count: they live and leave as a class). */
  get kidCount(): number {
    return this.kidsLive
  }

  /** Slot i's kind: 'walk' | 'stand' | 'bike' | null — for the tests and the dev report. */
  kindOf(i: number): 'walk' | 'stand' | 'bike' | null {
    const k = this.kind[i]
    return k === WALK ? 'walk' : k === STAND ? 'stand' : k === BIKE ? 'bike' : null
  }

  /** Sample only when dressing a new arrival. A chatting partner stands
   * between two spots, like a walker, rather than holding a spot of its own. */
  quietOriginOf(i: number): boolean {
    if (this.kind[i] !== STAND && this.kind[i] !== WALK) return false
    const run = this.run[i]
    const spot = this.kind[i] === STAND && this.spot[i] >= 0
      ? this.spot[i]
      : this.spots.runStart[run] + Math.floor(this.pos[i])
    return this.spots.quiet[spot] === 1
  }

  /** The existing pair shares a group id and two facing directions.
   * Looking at a partner is distinct from pausing between steps. */
  chatting(i: number): boolean {
    return this.chat[i] === 1
  }

  looking(i: number): boolean {
    return this.look[i] === 1
  }

  /** World (x, z) of slot i (valid while live). */
  positionOf(i: number): { x: number; z: number } {
    return { x: this.wx[i], z: this.wz[i] }
  }

  phaseOf(i: number): number {
    return this.phase[i]
  }

  /** Is slot i a child, and the group (file) it walks in (−1 alone)? */
  isKid(i: number): boolean {
    return this.kind[i] >= 0 && this.kid[i] === 1 && this.teacher[i] === 0
  }

  /** Is slot i the teacher at the head of a class's outing (it walks in the file; not a child)? */
  isTeacher(i: number): boolean {
    return this.kind[i] >= 0 && this.teacher[i] === 1
  }

  /** Does slot i walk in a class's outing (SCHOOL.excursion*)? */
  onOuting(i: number): boolean {
    return this.kind[i] >= 0 && this.exc[i] === 1
  }

  /** Is an adult waiting at the side for a file of children (GFX.npcLife), and how far aside (u, + away from the line)? */
  waitingOf(i: number): boolean {
    return this.kind[i] >= 0 && this.hold[i] === 1
  }

  /** How far off its walkway's line it is drawn (u, + away from the line): its step aside and its swerve together. */
  asideOf(i: number): number {
    return this.kind[i] >= 0 ? this.aside[i] + this.swerve[i] : 0
  }

  groupOf(i: number): number {
    return this.kind[i] >= 0 ? this.grp[i] : -1
  }

  /** Way along its walkway (+1 / −1) of a walker. */
  wayOf(i: number): number {
    return this.dir[i]
  }

  /** Is a walker stopped for a moment (GFX.npcLife)? */
  pausedOf(i: number): boolean {
    return this.kind[i] === WALK && this.pauseT[i] > 0
  }

  /** The frame a gait slot shows (−1 for the shader's own cycle). */
  frameOf(i: number): number {
    return this.gait[i] ? this.shown[i] : -1
  }

  /** Walk frames per unit of ground of a gait walker (0 for the shader's own cycle). */
  framesPerUnitOf(i: number): number {
    return this.gait[i] ? this.fpu[i] : 0
  }

  /** Speed of a walker in world units per second (0 for the others). */
  worldSpeedOf(i: number): number {
    return this.kind[i] === WALK ? this.speed[i] * STREET.pitch : 0
  }

  /**
   * What is out and what of it the frame `f` sees (the dev report, ≤ 1 Hz):
   * written into `out`, nothing allocated.
   */
  census(f: StreetFrame, out: StreetCensus, seen?: (x: number, y: number, z: number) => boolean): StreetCensus {
    out.alive = 0
    out.kidsAlive = 0
    out.inFrame = 0
    out.inView = 0
    out.walking = 0
    out.standing = 0
    out.speedSum = 0
    out.adultWalking = 0
    out.adultSpeedSum = 0
    out.kids = 0
    out.kidFiles = 0
    out.kidFilesOneWay = 0
    for (let i = 0; i < this.cap; i++) {
      const k = this.kind[i]
      if (k < 0) continue
      out.alive++
      if (this.kid[i] && !this.teacher[i]) out.kidsAlive++
      if (k === BIKE) continue
      const y = this.sink.offsets[(this.sink.base + i) * 3 + 1]
      if (!this.inView(f, this.wx[i], y, this.wz[i])) continue
      out.inFrame++
      if (seen && !seen(this.wx[i], y, this.wz[i])) continue
      out.inView++
      if (k === WALK && this.pauseT[i] <= 0) {
        out.walking++
        out.speedSum += this.speed[i] * STREET.pitch
        if (!this.kid[i]) {
          out.adultWalking++
          out.adultSpeedSum += this.speed[i] * STREET.pitch
        }
      } else out.standing++
      if (!this.kid[i] || this.teacher[i]) continue
      out.kids++
      // A file is counted once, at its first child in view; one way if every live child of it shares this one's.
      let first = true
      for (let j = 0; j < i && first; j++) {
        if (this.kind[j] >= 0 && this.grp[j] === this.grp[i] && this.inView(f, this.wx[j], this.sink.offsets[(this.sink.base + j) * 3 + 1], this.wz[j]) && (!seen || seen(this.wx[j], this.sink.offsets[(this.sink.base + j) * 3 + 1], this.wz[j]))) first = false
      }
      if (!first) continue
      out.kidFiles++
      let oneWay = true
      for (let j = 0; j < this.cap; j++) if (this.kind[j] >= 0 && this.grp[j] === this.grp[i] && this.dir[j] !== this.dir[i]) oneWay = false
      if (oneWay) out.kidFilesOneWay++
    }
    return out
  }

  update(f: StreetFrame): StreetWrites {
    const w = this.writes
    w.offsetFrom = Infinity
    w.offsetCount = 0
    w.dataDirty = false
    w.miscDirty = false
    w.vec3Writes = 0
    w.appeared = 0
    w.left = 0
    w.reseeded = false
    this.eventCount = 0
    // (Wrapped at a whole number of sway cycles: 3600 s × 1.7 Hz is even.)
    this.clock += f.dt
    this.tick = (this.tick + 1) & 0x3fffffff
    if (this.clock > 3600) this.clock -= 3600
    // With life, the district's bustle decides (STREET_BUSTLE); published, only the density, by the urbanity.
    this.urbanity = Math.min(1, Math.max(0, this.lifeOn ? (f.bustle ?? f.urbanity) : f.urbanity))
    // A quiet zone's path (STREET_QUIET): a village's pace and its few people, by the hour.
    const sp = this.spots
    const eb = sp.count > 0 ? Math.min(sp.buckets - 1, Math.floor((((f.eyeT % 1) + 1) % 1) * sp.buckets)) : -1
    // With short approaches (Otsu and Naruto) a cut can still be in the country
    // while the first city pavement fills the cab view. Start its daytime
    // population two buckets early, before a visible arrival would be barred.
    // The usual spill limit keeps the crowd off the quiet lanes behind it.
    this.quietEye = this.lifeOn && eb >= 0 && sp.bucketQuiet[eb] === 1
      && (quietNight(f.hour ?? 12) || sp.bucketQuiet[(eb + 2) % sp.buckets] === 1)
    this.eyeZone = eb >= 0 ? sp.bucketZone[eb] : -1
    if (this.quietEye) {
      this.urbanity = 0
      this.quietTarget = quietNight(f.hour ?? 12) ? STREET_QUIET.slotsNight : this.eyeZone >= 0 && this.zoneSlotsDay[this.eyeZone] > 0 ? this.zoneSlotsDay[this.eyeZone] : STREET_QUIET.slotsDay
    }
    // The children's hours: school (both ways), else a class's outing in two zones of three by day (SCHOOL).
    const hour = f.hour ?? 12
    this.schoolNow = schoolHour(hour)
    this.excursionNow = !this.schoolNow && excursionHour(this.eyeZone, hour)
    const kids = this.kidTarget()
    // With life a street is never emptier than the published one at the same eye (revision: a market, Nishiki,
    // and the bay, Kamakura, lost people to their district's bustle): bustle sets the pace and who stands;
    // the count is the busier of the two.
    const published = Math.min(STREET.maxActive, Math.round(STREET.maxActive * streetDensity(f.urbanity)))
    const target = this.quietEye
      ? Math.min(this.cap - kids, this.quietTarget)
      : this.lifeOn
        ? Math.min(this.cap - kids, Math.max(published, Math.round(this.cap * streetDensityLife(this.urbanity))))
        : published
    const moved2 = this.lastEye.distanceToSquared(f.eye)
    const jumped = moved2 > STREET.cut * STREET.cut
    this.eyeStill = moved2 < SCHOOL.stillEye * SCHOOL.stillEye * f.dt * f.dt
    this.lastEye.copy(f.eye)
    if (jumped) {
      this.reseed(f, target, kids)
    } else {
      this.step(f, target, kids)
    }
    if (w.offsetCount === 0) w.offsetFrom = 0
    else w.offsetCount = w.offsetCount - w.offsetFrom
    return w
  }

  // ——— internals ———

  /** Children out now (slots): at school hours by the urbanity; one class's outing between them; else none. */
  private kidTarget(): number {
    if (this.kidRows.length === 0) return 0
    if (this.excursionNow) return SCHOOL.excursionMax
    if (!this.schoolNow) return 0
    if (this.quietEye) return STREET_QUIET.kids
    return Math.round(SCHOOL.slotsResidential + (SCHOOL.slotsUrban - SCHOOL.slotsResidential) * this.urbanity)
  }

  /** Rural → urban blend of two ranges, rolled. */
  private byUrbanity(rural: readonly number[], urban: readonly number[]): number {
    const u = this.urbanity
    const a = rural[0] + (urban[0] - rural[0]) * u
    const b = rural[1] + (urban[1] - rural[1]) * u
    return a + (b - a) * this.rng()
  }

  private logEvent(x: number, y: number, z: number) {
    if (this.eventCount >= STREET_EVENTS_MAX) return
    const o = this.eventCount * 3
    this.events[o] = x
    this.events[o + 1] = y
    this.events[o + 2] = z
    this.eventCount++
  }

  private hide(i: number) {
    const d = this.sink.data
    const o = (this.sink.base + i) * 3
    d[o + 1] = STREET_MODE.hidden
  }

  /**
   * Is a body standing on (x, y, z) — its middle, 0.9 over its feet — in the
   * frustum and nearer than the sprite cut? The cut is padded like the
   * frustum (the frame read is the previous one, and the eye closes in at
   * speed): a body just past 108 u does not come or go in front of a cab
   * that will be within 108 of it next frame.
   */
  private inView(f: StreetFrame, x: number, y: number, z: number): boolean {
    const dx = x - f.eye.x
    const dz = z - f.eye.z
    const dy = y + 0.9 - f.eye.y
    const reach = STREET.lodDistance + STREET.frustumPad
    if (dx * dx + dy * dy + dz * dz >= reach * reach) return false
    if (!f.frustum) return false
    this.sphere.center.set(x, y + 0.9, z)
    return f.frustum.intersectsSphere(this.sphere)
  }

  private wroteOffset(i: number) {
    const w = this.writes
    if (i < w.offsetFrom) w.offsetFrom = i
    if (i + 1 > w.offsetCount) w.offsetCount = i + 1
    w.vec3Writes++
  }

  /** The point `p` spots along run `run` (clamped to it), into qx/qy/qz. */
  private runPoint(run: number, p: number) {
    const s = this.spots
    const start = s.runStart[run]
    const len = s.runLength[run]
    const c = Math.min(Math.max(p, 0), len - 1)
    const k0 = Math.floor(c)
    const k1 = Math.min(len - 1, k0 + 1)
    const u = c - k0
    const a = start + k0
    const b = start + k1
    this.qx = s.x[a] + (s.x[b] - s.x[a]) * u
    this.qy = s.y[a] + (s.y[b] - s.y[a]) * u
    this.qz = s.z[a] + (s.z[b] - s.z[a]) * u
  }

  /** Where a walker is: between its run's spots. */
  private place(i: number) {
    this.runPoint(this.run[i], this.pos[i])
    const by = this.aside[i] + this.swerve[i]
    if (by !== 0) this.stepAside(this.run[i], this.pos[i], by)
    const o = (this.sink.base + i) * 3
    this.sink.offsets[o] = this.qx
    this.sink.offsets[o + 1] = this.qy
    this.sink.offsets[o + 2] = this.qz
    this.wx[i] = this.qx
    this.wz[i] = this.qz
    this.wroteOffset(i)
  }

  private placeAtSpot(i: number, spot: number) {
    const s = this.spots
    if (this.aside[i] !== 0 && s.run[spot] >= 0) {
      // A stander moved aside: the same point of its walkway, off it by `aside`.
      this.runPoint(s.run[spot], spot - s.runStart[s.run[spot]])
      this.stepAside(s.run[spot], spot - s.runStart[s.run[spot]], this.aside[i])
    } else {
      this.qx = s.x[spot]
      this.qy = s.y[spot]
      this.qz = s.z[spot]
    }
    const o = (this.sink.base + i) * 3
    this.sink.offsets[o] = this.qx
    this.sink.offsets[o + 1] = this.qy
    this.sink.offsets[o + 2] = this.qz
    this.wx[i] = this.qx
    this.wz[i] = this.qz
    this.wroteOffset(i)
  }

  /** Moves the point in qx/qz `by` units square to run `run` at `p` (positive: away from the line). */
  private stepAside(run: number, p: number, by: number) {
    const s = this.spots
    const start = s.runStart[run]
    const len = s.runLength[run]
    if (len < 2) return
    const k = Math.min(len - 2, Math.max(0, Math.floor(p)))
    const dx = s.x[start + k + 1] - s.x[start + k]
    const dz = s.z[start + k + 1] - s.z[start + k]
    const d = Math.hypot(dx, dz) || 1
    // Runs are laid in the track's direction, so (−dz, dx) is the line's normal; the spot's side says which way is out.
    const out = s.side[start + k]
    this.qx += (-dz / d) * out * by
    this.qz += (dx / d) * out * by
  }

  /** Walkers within phaseRadius of (x, z), other than i. */
  private walkersNear(i: number, x: number, z: number): number {
    let n = 0
    const r2 = STREET.phaseRadius * STREET.phaseRadius
    for (let j = 0; j < this.cap; j++) {
      if (j === i || this.kind[j] !== WALK) continue
      const dx = this.wx[j] - x
      const dz = this.wz[j] - z
      if (dx * dx + dz * dz < r2) n++
    }
    return n
  }

  /** A phase no walker within phaseRadius holds, or −1. */
  private freePhase(i: number, x: number, z: number): number {
    let used = 0
    const r2 = STREET.phaseRadius * STREET.phaseRadius
    for (let j = 0; j < this.cap; j++) {
      if (j === i || this.kind[j] !== WALK) continue
      const dx = this.wx[j] - x
      const dz = this.wz[j] - z
      if (dx * dx + dz * dz < r2) used |= 1 << this.phase[j]
    }
    const start = Math.floor(this.rng() * STREET.frames)
    for (let k = 0; k < STREET.frames; k++) {
      const ph = (start + k) % STREET.frames
      if (!(used & (1 << ph))) return ph
    }
    return -1
  }

  /** Writes a slot's sprite cell, mode and phase. */
  private dress(i: number, mode: number, row: number, z: number, scale: number) {
    const o = (this.sink.base + i) * 3
    this.sink.data[o] = row
    this.sink.data[o + 1] = mode
    this.sink.data[o + 2] = z
    this.sink.misc[(this.sink.base + i) * 2] = scale
    this.writes.dataDirty = true
    this.writes.miscDirty = true
  }

  /**
   * A gait slot shows `frame`: standing (0, 1) is the shader's sway (MODE_IDLE on the slot's own offset, as
   * published: nobody stands like a post), a walk frame is held (MODE_POSE). Written only when it changes.
   */
  private show(i: number, frame: number) {
    if (this.shown[i] === frame && !this.look[i]) return
    this.shown[i] = frame
    this.look[i] = 0
    if (frame <= 1) this.draw(i, STREET_MODE.idle, this.swayPh[i])
    else this.draw(i, STREET_MODE.pose, frame)
  }

  /** A look (a profile: a turn to a friend, a partner, the way it waits for): frames 3 and 5 swaying (STREET_LIFE.swayRate). */
  private showLook(i: number) {
    if (this.look[i]) return
    this.look[i] = 1
    this.shown[i] = 3
    this.draw(i, STREET_MODE.pose, this.swayFrame(i))
  }

  /** The frame of a look now: the shader's cadence on the street's clock, the slot's own offset. */
  private swayFrame(i: number): number {
    return (Math.floor(this.clock * STREET_LIFE.swayRate + this.swayPh[i]) & 1) === 0 ? 3 : 5
  }

  /** Writes slot i's mode and frame (aData.y, aData.z) where they differ. */
  private draw(i: number, mode: number, z: number) {
    const d = this.sink.data
    const o = (this.sink.base + i) * 3
    if (d[o + 1] === mode && d[o + 2] === z) return
    d[o + 1] = mode
    d[o + 2] = z
    this.writes.dataDirty = true
  }

  /** The walk frame of a gait walker: the cycle by the ground it covered, offset by its phase. */
  private showWalk(i: number) {
    this.show(i, 2 + ((Math.floor(this.cyc[i]) + this.phase[i]) & 3))
  }

  /** Readies slot i's own frames (GFX.npcLife, or a child): the walk by ground covered, its stops, its shifts. */
  private startGait(i: number, scale: number, stride: number) {
    this.gait[i] = 1
    this.shown[i] = -1
    this.look[i] = 0
    this.easing[i] = 0
    this.holdT[i] = 0
    this.fpu[i] = STREET_LIFE.framesPerUnit / (scale * stride)
    this.cyc[i] = 0
    this.pauseT[i] = 0
    this.nextPause[i] = this.byUrbanity(STREET_LIFE.pauseEveryRural, STREET_LIFE.pauseEveryUrban)
    this.idleT[i] = this.byUrbanity(STREET_LIFE.shiftRural, STREET_LIFE.shiftUrban)
  }

  /** Nobody else within arm's length of (x, z)? (A file or a group is placed member by member.) */
  private elbowRoom(x: number, z: number): boolean {
    const r2 = STREET.personal * STREET.personal
    for (let j = 0; j < this.cap; j++) {
      if (this.kind[j] < 0) continue
      const dx = this.wx[j] - x
      const dz = this.wz[j] - z
      if (dx * dx + dz * dz < r2) return false
    }
    return true
  }

  /** Up to `n` free slots into freeScratch; how many were found. */
  private freeSlots(n: number): number {
    let got = 0
    for (let i = 0; i < this.cap && got < n; i++) if (this.kind[i] < 0) this.freeScratch[got++] = i
    return got
  }

  /**
   * Brings slot i to life on spot `spot`. False if nothing fits there now.
   * On a quiet zone's path (GFX.npcLife) the village's ways hold, wherever
   * the eye is: its pace, who stands, its company.
   */
  private spawn(i: number, spot: number, f: StreetFrame, wantView = 0): boolean {
    if (!this.lifeOn || !this.spots.quiet[spot]) return this.spawnAt(i, spot, f, wantView)
    const u = this.urbanity
    this.urbanity = 0
    const ok = this.spawnAt(i, spot, f, wantView)
    this.urbanity = u
    return ok
  }

  private spawnAt(i: number, spot: number, f: StreetFrame, wantView: number): boolean {
    const s = this.spots
    const r = this.rng
    this.kid[i] = 0
    this.teacher[i] = 0
    this.exc[i] = 0
    this.grp[i] = -1
    this.chat[i] = 0
    this.gait[i] = 0
    if (s.run[spot] < 0) {
      // A parked bicycle: its own cell of the staff row, a fixed frame.
      if (this.held[spot]) return false
      this.held[spot] = 1
      this.kind[i] = BIKE
      this.spot[i] = spot
      this.placeAtSpot(i, spot)
      const frame = this.sink.bikeFrames[Math.floor(r() * this.sink.bikeFrames.length)]
      this.dress(i, STREET_MODE.pose, this.sink.bikeRow, frame, 1.35)
      this.setFlip(i, r() < 0.5 ? 1 : -1)
      return true
    }
    const row = Math.floor(r() * this.sink.peopleRows)
    const scale = 0.92 + r() * 0.14
    // The die is always rolled (every arrival draws the same count up to here), but a walkway too short to walk
    // along keeps its person standing: on a run of one spot a walker stepped on the spot, on two it paced 2.5 u.
    // A walker that cannot walk here still rolls its way and its pace (two dice): every arrival on a walkway draws
    // the same count whatever the run's length (revision: the short-run branch used to skip them).
    // With life (GFX.npcLife) the share that stands follows the district: a village talks, downtown walks.
    const standShare = this.lifeOn && s.quiet[spot] ? STREET_QUIET.standShare : this.lifeOn ? STREET_LIFE.standRural + (STREET_LIFE.standUrban - STREET_LIFE.standRural) * this.urbanity : STREET.standShare
    const walks = r() >= standShare
    // Through the middle of a car park, only where the walkers round it leave phases to spare: there a walker that
    // later finds every phase taken cannot stop and stand (resolvePhases), so it should rarely have to. (Asked at the
    // spot, before anything is written.)
    const crowdedLot = s.walkOnly[spot] === 1 && this.walkersNear(i, s.x[spot], s.z[spot]) > STREET.lotWalkersNear
    // With life, a short walkway with no side to keep to (STREET_LIFE.narrowRun) is stood on, not walked: two
    // walking it, or one walking it past one standing, walk through each other at every turn. Who would walk it
    // stands there instead — also downtown: the people stay, they stop crossing through each other.
    const narrow = this.lifeOn && this.narrowRun(s.run[spot])
    if (walks && (s.runLength[s.run[spot]] < STREET.minWalkRun || crowdedLot || narrow)) {
      r()
      r()
      // Downtown a walker does not turn into a stander for want of a walkway: it goes to another spot (life only).
      // (On a village's path it stands: its spots are few, and a walkway long enough to walk is rarer still.)
      if (this.lifeOn && this.urbanity > 0.5 && !narrow) {
        this.kind[i] = -1
        return false
      }
    } else if (walks) {
      this.kind[i] = WALK
      this.run[i] = s.run[spot]
      this.pos[i] = spot - s.runStart[s.run[spot]]
      this.dir[i] = r() < 0.5 ? 1 : -1
      // With life the pace is the district's (streetPace: two dice); published, the drawn stride ± speedJitter.
      this.speed[i] = this.lifeOn ? streetPace(this.urbanity, r(), r()) / STREET.pitch : (STREET_WALK_SPEED * (1 + (r() * 2 - 1) * STREET.speedJitter)) / STREET.pitch
      this.place(i)
      const ph = this.freePhase(i, this.wx[i], this.wz[i])
      if (ph >= 0) {
        this.phase[i] = ph
        if (this.lifeOn) {
          this.startGait(i, scale, 1)
          this.dress(i, STREET_MODE.pose, row, 2 + ph, scale)
          this.shown[i] = 2 + ph
        } else {
          // The shader's walk frame is 2 + mod(floor(uTime·7.5 + aData.z·7), 4): z = ph/7 offsets it by whole frames.
          this.dress(i, STREET_MODE.walk, row, ph / 7, scale)
        }
        this.facing(i, f)
        // (A tourists' hill brings more company than a village: STREET_QUIET_STATION, with the eye there.)
        const group = this.quietEye && this.eyeZone >= 0 && this.zoneGroup[this.eyeZone] > 0 ? this.zoneGroup[this.eyeZone] : STREET_LIFE.groupRural + (STREET_LIFE.groupUrban - STREET_LIFE.groupRural) * this.urbanity
        if (this.lifeOn && r() < group && this.roomFor(2)) this.company(i, f, wantView)
        return true
      }
      // Every walking phase is taken here: this one waits instead.
    }
    // Nobody stands in the middle of a marked car park: there one only walks through.
    if (this.held[spot] || s.walkOnly[spot]) {
      this.kind[i] = -1
      return false
    }
    this.held[spot] = 1
    this.kind[i] = STAND
    this.spot[i] = spot
    this.placeAtSpot(i, spot)
    const idle = Math.floor(r() * 2)
    if (this.lifeOn) {
      this.startGait(i, scale, 1)
      this.dress(i, STREET_MODE.pose, row, idle, scale)
      this.show(i, idle)
    } else this.dress(i, STREET_MODE.idle, row, idle, scale)
    // (The die is rolled either way; with life a front frame is never mirrored, see idle().)
    const flip = r() < 0.5 ? 1 : -1
    this.setFlip(i, this.lifeOn ? 1 : flip)
    // In a quiet street a stander is often two, talking (GFX.npcLife).
    if (this.lifeOn && r() < STREET_LIFE.chatRural * (1 - this.urbanity) && this.roomFor(1)) this.talk(i, f, wantView)
    return true
  }

  /** In a quiet zone a newcomer brings company only within the zone's few (at night: one or two in all). */
  private roomFor(more: number): boolean {
    return !this.quietEye || this.active + 1 + more <= this.quietTarget
  }

  /**
   * Company for walker `lead` (GFX.npcLife): one or two more on its walkway,
   * behind it at groupGap, its way and its pace — friends walking together.
   * Each placed as an arrival is (out of view unless the street is reseeding
   * in view), or not at all.
   */
  private company(lead: number, f: StreetFrame, wantView: number) {
    const s = this.spots
    const run = this.run[lead]
    const len = s.runLength[run]
    const n = this.rng() < 0.35 ? 2 : 1
    if (this.freeSlots(n) < n) return
    const gap = STREET_LIFE.groupGap
    // Company only where the group has its own length and two spots more to walk: on a shorter walkway it turns
    // every couple of metres and each of it paces a third of the walkway (revision: three, 20 s in view at Tokyo).
    if (len - 1 - n * gap < STREET_LIFE.groupWalk) return
    for (let k = 1; k <= n; k++) {
      const p = this.pos[lead] - this.dir[lead] * k * gap
      if (p < 0 || p > len - 1) return
      this.runPoint(run, p)
      if (wantView === 0 && this.inView(f, this.qx, this.qy, this.qz)) return
      if (!this.elbowRoom(this.qx, this.qz)) return
    }
    const id = ++this.groupSeq
    this.grp[lead] = id
    for (let k = 1; k <= n; k++) {
      const i = this.freeScratch[k - 1]
      this.kind[i] = WALK
      this.kid[i] = 0
      this.teacher[i] = 0
      this.exc[i] = 0
      this.chat[i] = 0
      this.grp[i] = id
      this.run[i] = run
      this.pos[i] = this.pos[lead] - this.dir[lead] * k * gap
      this.dir[i] = this.dir[lead]
      this.speed[i] = this.speed[lead]
      this.phase[i] = (this.phase[lead] + 2 * k + 1) & 3
      const scale = 0.92 + this.rng() * 0.14
      this.startGait(i, scale, 1)
      this.dress(i, STREET_MODE.pose, Math.floor(this.rng() * this.sink.peopleRows), 2 + this.phase[i], scale)
      this.shown[i] = 2 + this.phase[i]
      this.place(i)
      this.facing(i, f)
      this.active++
      if (wantView === 0) {
        this.logEvent(this.wx[i], this.sink.offsets[(this.sink.base + i) * 3 + 1], this.wz[i])
        this.writes.appeared++
      }
    }
  }

  /** A partner for stander `a` (GFX.npcLife): beside it on its walkway, the two turned to each other. */
  private talk(a: number, f: StreetFrame, wantView: number) {
    const s = this.spots
    const spot = this.spot[a]
    const run = s.run[spot]
    const len = s.runLength[run]
    if (len < 2 || this.freeSlots(1) < 1) return
    const way = this.rng() < 0.5 ? 1 : -1
    const p0 = spot - s.runStart[run]
    const p = p0 + way * STREET_LIFE.groupGap
    if (p < 0 || p > len - 1) return
    this.runPoint(run, p)
    if (wantView === 0 && this.inView(f, this.qx, this.qy, this.qz)) return
    if (!this.elbowRoom(this.qx, this.qz)) return
    if (s.walkOnly[s.runStart[run] + Math.floor(p)] || s.walkOnly[s.runStart[run] + Math.min(len - 1, Math.ceil(p))]) return
    const b = this.freeScratch[0]
    const id = ++this.groupSeq
    // `a` faces its partner, the partner faces back: profiles, flipped as the camera sees each.
    this.run[a] = run
    this.pos[a] = p0
    this.dir[a] = way
    this.grp[a] = id
    this.chat[a] = 1
    this.kind[b] = STAND
    this.spot[b] = -1
    this.kid[b] = 0
    this.teacher[b] = 0
    this.exc[b] = 0
    this.grp[b] = id
    this.chat[b] = 1
    this.run[b] = run
    this.pos[b] = p
    this.dir[b] = -way as -1 | 1
    const scale = 0.92 + this.rng() * 0.14
    this.startGait(b, scale, 1)
    this.dress(b, STREET_MODE.pose, Math.floor(this.rng() * this.sink.peopleRows), 3, scale)
    this.showLook(b)
    this.place(b)
    this.showLook(a)
    this.facing(a, f)
    this.facing(b, f)
    this.active++
    if (wantView === 0) {
      this.logEvent(this.wx[b], this.sink.offsets[(this.sink.base + b) * 3 + 1], this.wz[b])
      this.writes.appeared++
    }
  }

  /**
   * A file of schoolchildren (集団登校) on a walkway near `spot`: 3 to 6, one
   * way, one pace, SCHOOL.gap apart, every child placed as an arrival is
   * (out of view unless the street is reseeding in view). All or none.
   * `outing`: a class's 遠足 instead, 4 to 6 with its teacher at the head.
   */
  private kidFile(f: StreetFrame, wantView: number, maxDist: number, ahead = false, outing = false): boolean {
    const s = this.spots
    const r = this.rng
    const n = outing ? SCHOOL.excursionMin + Math.floor(r() * (SCHOOL.excursionMax - SCHOOL.excursionMin + 1)) : SCHOOL.fileMin + Math.floor(r() * (SCHOOL.fileMax - SCHOOL.fileMin + 1))
    const gap = SCHOOL.gap / STREET.pitch
    const way = r() < 0.5 ? 1 : -1
    // A village sees one file at a time (a short second one at most): never more children than STREET_QUIET.kids.
    if (this.quietEye && this.kidsLive + n > STREET_QUIET.kids) return false
    // A walkway with room to walk (SCHOOL.walkFree past the file), the ones the cab sees first; where the cab sees
    // none, on the way to school, the children wait together where it does (kidGather).
    const run = this.pickFileRun(f, fileRunMin(n), maxDist, ahead)
    // A cut shows the street in view: after the first group, a walkway in the camera's frame is taken whatever the
    // approach's eyes said of it — they stand inside a station's shell there, and at a session's start every
    // walkway in the windscreen counted unseen: two groups waited and no file walked (revision: Tokyo, 7:30). Only
    // when no group already waiting will set off itself (SCHOOL.link*): a file nobody sees would take its slots.
    // A group that will set off (a linked stretch) comes first even then: the frame does not say what hides a walkway.
    const framed = wantView === 1 && this.kidsLive > 0 && !this.linkWanted()
    if (!outing && this.schoolNow && framed && (run < 0 || this.fileRunSeen[run] === 0) && this.kidGather(f, wantView, maxDist, ahead, true)) return true
    const seen = run >= 0 && (this.fileRunSeen[run] === 1 || (framed && this.runInFrame(f, run)))
    // (At a cut a stretch the group will set off from comes first: a group that only waits is half the picture —
    // revision: at Tokyo's start a group of four by the fence never set off in 6 of 6 loads.)
    if (!outing && this.schoolNow && !seen && ((wantView === 1 && this.kidGather(f, wantView, maxDist, ahead, true)) || this.kidGather(f, wantView, maxDist, ahead))) return true
    if (run < 0) return false
    if (this.freeSlots(n) < n) return false
    // The head somewhere along it, the file behind it — every child on its stretch (kLo…kHi); a few tries for one
    // that fits.
    const kLo = this.kLo[run]
    const kHi = this.kHi[run]
    let p0 = -1
    for (let tries = 0; tries < 4 && p0 < 0; tries++) {
      const lo = kLo + (way > 0 ? (n - 1) * gap : 0)
      const hi = way > 0 ? kHi : kHi - (n - 1) * gap
      const p = lo + (hi - lo) * r()
      let ok = true
      for (let k = 0; k < n && ok; k++) {
        this.runPoint(run, p - way * k * gap)
        if (wantView === 0 && this.inView(f, this.qx, this.qy, this.qz)) ok = false
        else if (wantView === 1 && k === 0 && !this.inView(f, this.qx, this.qy, this.qz)) ok = false
        else if (!this.elbowRoom(this.qx, this.qz)) ok = false
      }
      if (ok) p0 = p
    }
    if (p0 < 0) return false
    const spot = s.runStart[run] + Math.round(p0)
    const id = ++this.groupSeq
    // On a village's path the file keeps the village's pace (STREET_QUIET.kidSpeed*).
    const slow = this.lifeOn && s.quiet[spot] === 1
    const speed = ((slow ? STREET_QUIET.kidSpeedMin : SCHOOL.speedMin) + ((slow ? STREET_QUIET.kidSpeedMax : SCHOOL.speedMax) - (slow ? STREET_QUIET.kidSpeedMin : SCHOOL.speedMin)) * r()) / STREET.pitch
    for (let k = 0; k < n; k++) {
      const i = this.freeScratch[k]
      this.kind[i] = WALK
      this.kid[i] = 1
      // An outing's two ends are its teachers: an adult's row and size, the children's pace — one leads either way.
      const teacher = outing && (k === 0 || k === n - 1)
      this.teacher[i] = teacher ? 1 : 0
      this.exc[i] = outing ? 1 : 0
      this.chat[i] = 0
      this.grp[i] = id
      this.run[i] = run
      this.pos[i] = p0 - way * k * gap
      this.dir[i] = way
      this.speed[i] = speed
      this.phase[i] = k & 3
      const scale = teacher ? 0.92 + r() * 0.14 : SCHOOL.scaleMin + (SCHOOL.scaleMax - SCHOOL.scaleMin) * r()
      this.startGait(i, scale, teacher ? 1 : 1 + (r() * 2 - 1) * SCHOOL.strideJitter)
      this.cyc[i] = r() * 4
      this.dress(i, STREET_MODE.pose, teacher ? Math.floor(r() * this.sink.peopleRows) : this.kidRows[Math.floor(r() * this.kidRows.length)], 2, scale)
      this.place(i)
      this.showWalk(i)
      this.facing(i, f)
      this.kidTurnT[i] = 0
      this.turnedT[i] = SCHOOL.turnAgain
      this.rest[i] = 0
      this.home[i] = 0
      this.kidsLive++
      if (wantView === 0) {
        this.logEvent(this.wx[i], this.sink.offsets[(this.sink.base + i) * 3 + 1], this.wz[i])
        this.writes.appeared++
      }
    }
    return true
  }

  /**
   * A walkway for a file of children (fileRuns): at least `minLen` spots, its
   * middle within `maxDist` of the eye (with `ahead`, in front of the camera's
   * plane past half the sprite cut; else not far behind it), in the eye's kind
   * of zone (a city's files in the city, a village's on its path). One of
   * them at random, those the cab sees (fileRunSeen) weighed
   * SCHOOL.sightWeight times; −1 none. Nothing allocated.
   */
  private pickFileRun(f: StreetFrame, minLen: number, maxDist: number, ahead: boolean): number {
    return this.pickRun(this.fileRuns, this.fileRunStart, true, f, minLen, maxDist, ahead)
  }

  /** Will a waiting group set off from its stretch (StreetSpots.linkRun)? */
  private linkWanted(): boolean {
    const links = this.spots.linkRun
    if (!links) return false
    for (let j = 0; j < this.cap; j++) if (this.kind[j] === STAND && this.kid[j] === 1 && links[this.run[j]] >= 0) return true
    return false
  }

  /** Is at least half of walkway `run` in the camera's frame (inView, at a child's height)? */
  private runInFrame(f: StreetFrame, run: number): boolean {
    const s = this.spots
    // (The children's stretch of it: kLo…kHi.)
    const a = s.runStart[run] + this.kLo[run]
    const len = this.kHi[run] - this.kLo[run] + 1
    let n = 0
    for (let q = 0; q < len; q++) if (this.inView(f, s.x[a + q], s.y[a + q], s.z[a + q])) n++
    return n * 2 >= len
  }

  /** pickFileRun over `runs` / `starts` (fileRuns or gatherRuns); `weighed`: the seen ones SCHOOL.sightWeight times. */
  private pickRun(runs: Int32Array, starts: Int32Array, weighed: boolean, f: StreetFrame, minLen: number, maxDist: number, ahead: boolean, linked = false): number {
    const s = this.spots
    if (s.count === 0 || runs.length === 0) return -1
    const centre = Math.floor((((f.eyeT % 1) + 1) % 1) * s.buckets)
    const reach = Math.min(s.buckets >> 1, Math.ceil(maxDist / BUCKET_U) + 1)
    const r2 = maxDist * maxDist
    const fx = f.fwdX ?? 0
    const fz = f.fwdZ ?? 0
    const aimed = this.lifeOn && fx * fx + fz * fz > 0.25
    let best = -1
    let weight = 0
    // One file to a walkway: two would meet head-on and walk through each other. The walkways taken, marked once.
    const stamp = ++this.runTakenStamp
    if (this.kidsLive > 0) {
      for (let j = 0; j < this.cap; j++) {
        if (this.kind[j] < 0 || this.kid[j] !== 1) continue
        if (this.run[j] >= 0) this.runTaken[this.run[j]] = stamp
        if (this.toRun[j] >= 0) this.runTaken[this.toRun[j]] = stamp
      }
    }
    for (let o = -reach; o <= reach; o++) {
      const b = (((centre + o) % s.buckets) + s.buckets) % s.buckets
      for (let q = starts[b]; q < starts[b + 1]; q++) {
        const run = runs[q]
        // (The children's stretch of it: kLo…kHi.)
        const len = this.kHi[run] - this.kLo[run] + 1
        if (len < minLen) continue
        if (linked && !(s.linkRun && s.linkRun[run] >= 0)) continue
        const mid = s.runStart[run] + this.kLo[run] + (len >> 1)
        if (this.lifeOn && (s.quiet[mid] === 1) !== this.quietEye) continue
        if (this.runTaken[run] === stamp) continue
        const dx = s.x[mid] - f.eye.x
        const dz = s.z[mid] - f.eye.z
        if (dx * dx + dz * dz > r2) continue
        if (aimed) {
          const along = dx * fx + dz * fz
          if (ahead ? along < STREET.lodDistance * 0.5 : along < -STREET_LIFE.behindRelease) continue
        }
        // (A gathering stretch the group can set off from, SCHOOL.link*, weighs as a seen walkway does.)
        const w = weighed ? (this.fileRunSeen[run] ? SCHOOL.sightWeight : 1) : s.linkRun && s.linkRun[run] >= 0 ? SCHOOL.sightWeight : 1
        weight += w
        if (this.rng() * weight < w) best = run
      }
    }
    return best
  }

  /**
   * 集合場所 (SCHOOL.gather*): a file's children waiting together on a short
   * stretch the cab sees, SCHOOL.gap apart along it, standing — each its own
   * shifts and looks (idle). Placed as a file is (out of view unless the
   * street is reseeding in view), all or none; they leave as a file does.
   */
  private kidGather(f: StreetFrame, wantView: number, maxDist: number, ahead: boolean, linked = false): boolean {
    const s = this.spots
    const r = this.rng
    const run = this.pickRun(this.gatherRuns, this.gatherRunStart, false, f, SCHOOL.gatherRun, maxDist, ahead, linked)
    if (run < 0) return false
    const len = s.runLength[run]
    const gap = SCHOOL.gap / STREET.pitch
    let n = Math.min(SCHOOL.gatherMax, SCHOOL.fileMin + Math.floor(r() * (SCHOOL.gatherMax - SCHOOL.fileMin + 1)), 1 + Math.floor((len - 1) / gap))
    // A linked group needs room both to cross and to walk afterwards.
    // The destination may fit a file of three but not one of five.
    const dest = s.linkRun?.[run] ?? -1
    if (dest >= 0) {
      const room = this.kHi[dest] - this.kLo[dest] + 1
      while (n >= SCHOOL.fileMin && fileRunMin(n) > room) n--
    }
    if (n < SCHOOL.fileMin || (this.quietEye && this.kidsLive + n > STREET_QUIET.kids)) return false
    if (this.freeSlots(n) < n) return false
    const p0 = (len - 1 - (n - 1) * gap) * r()
    for (let k = 0; k < n; k++) {
      this.runPoint(run, p0 + k * gap)
      if (wantView === 0 && this.inView(f, this.qx, this.qy, this.qz)) return false
      if (wantView === 1 && k === 0 && !this.inView(f, this.qx, this.qy, this.qz)) return false
      if (!this.elbowRoom(this.qx, this.qz)) return false
    }
    const id = ++this.groupSeq
    const wait = SCHOOL.gatherWait[0] + (SCHOOL.gatherWait[1] - SCHOOL.gatherWait[0]) * r()
    for (let k = 0; k < n; k++) {
      const i = this.freeScratch[k]
      this.kind[i] = STAND
      this.spot[i] = -1
      this.kid[i] = 1
      this.teacher[i] = 0
      this.exc[i] = 0
      this.chat[i] = 0
      this.grp[i] = id
      this.run[i] = run
      this.pos[i] = p0 + k * gap
      this.dir[i] = 1
      this.speed[i] = 0
      this.phase[i] = k & 3
      const scale = SCHOOL.scaleMin + (SCHOOL.scaleMax - SCHOOL.scaleMin) * r()
      this.startGait(i, scale, 1)
      const frame = Math.floor(r() * 2)
      this.dress(i, STREET_MODE.pose, this.kidRows[Math.floor(r() * this.kidRows.length)], frame, scale)
      this.show(i, frame)
      this.idleT[i] = r() * SCHOOL.millEvery[1]
      this.millHome[i] = this.pos[i]
      this.millState[i] = 0
      this.millHeld[i] = 0
      this.waitT[i] = wait
      this.place(i)
      this.setFlip(i, 1)
      this.kidTurnT[i] = 0
      this.turnedT[i] = SCHOOL.turnAgain
      this.rest[i] = 0
      this.home[i] = 0
      this.kidsLive++
      if (wantView === 0) {
        this.logEvent(this.wx[i], this.sink.offsets[(this.sink.base + i) * 3 + 1], this.wz[i])
        this.writes.appeared++
      }
    }
    return true
  }

  /**
   * A waiting child's moment (SCHOOL.mill*): a turn to a friend, a step or two
   * and back, marking time, or the weight on the other foot — each its own,
   * every SCHOOL.millEvery s. The steps go along its stretch or to a side the
   * plan validated (StreetSpots.aside), never nearer than SCHOOL.gap·millRoom to
   * anyone, and the walk frames follow the ground covered.
   */
  private mill(i: number, f: StreetFrame) {
    this.waitT[i] -= f.dt
    this.millStill[i] += f.dt
    const st = this.millState[i]
    if (st === 1 || st === 2) {
      const toP = st === 1 ? this.millTo[i] : this.millHome[i]
      const toA = st === 1 ? this.millAside[i] : 0
      const dp = (toP - this.pos[i]) * STREET.pitch
      const da = toA - this.aside[i]
      const d = Math.hypot(dp, da)
      const step = SCHOOL.millSpeed * f.dt
      const k = d <= step ? 1 : step / d
      // A grown-up came by meanwhile (revision: a child's step aside ended 0.64 u from one waiting at the side): the
      // step is not taken nearer it — out, the child turns back to its place; back, it waits a moment where it is.
      const np = this.pos[i] + (dp * k) / STREET.pitch
      const na = this.aside[i] + da * k
      this.runPoint(this.run[i], np)
      if (na !== 0) this.stepAside(this.run[i], np, na)
      // (A hand more than kidRoom: the grown-up's own step this frame comes after the child's.)
      if (this.adultCloser(i, this.qx, this.qz, 0.05)) {
        this.millHeld[i] = 1
        if (st === 1) this.millState[i] = 2
        else {
          this.millState[i] = 4
          this.idleT[i] = SCHOOL.millEvery[0]
        }
        this.show(i, 0)
        return
      }
      const ox = this.wx[i]
      const oz = this.wz[i]
      this.pos[i] += (dp * k) / STREET.pitch
      this.aside[i] += da * k
      this.place(i)
      const mx = this.wx[i] - ox
      const mz = this.wz[i] - oz
      const moved = Math.hypot(mx, mz)
      this.cyc[i] += moved * this.fpu[i]
      if (this.cyc[i] > 4096) this.cyc[i] -= 4096
      if (moved > 1e-4) {
        this.millStill[i] = 0
        const dot = (f.rightX * mx + f.rightZ * mz) / moved
        if (Math.abs(dot) > 0.25) this.setFlip(i, dot >= 0 ? 1 : -1)
      }
      if (k === 1) {
        // There: a moment, then back (state 4); home: standing again.
        this.millState[i] = st === 1 ? 4 : 0
        if (st === 2) this.millHeld[i] = 0
        this.show(i, this.rng() < 0.5 ? 0 : 1)
        this.idleT[i] = SCHOOL.millEvery[0] + (SCHOOL.millEvery[1] - SCHOOL.millEvery[0]) * this.rng()
      } else this.showWalk(i)
      return
    }
    this.idleT[i] -= f.dt
    if (st === 3) {
      // Marking time: the walk frames by the time, not the ground, a moment.
      this.cyc[i] += SCHOOL.millSpeed * f.dt * this.fpu[i]
      if (this.cyc[i] > 4096) this.cyc[i] -= 4096
      this.showWalk(i)
      if (this.idleT[i] > 0) return
      this.millState[i] = 0
      this.show(i, 0)
      this.setFlip(i, 1)
      this.idleT[i] = SCHOOL.millEvery[0] + (SCHOOL.millEvery[1] - SCHOOL.millEvery[0]) * this.rng()
      return
    }
    if (this.idleT[i] > 0) return
    if (st === 4) {
      this.millState[i] = 2
      return
    }
    // Resting at the end of its walkway with its wait over: no further moment — the file walks back (restOver) as soon as
    // every child is at its place. Each kept starting steps and marching while the others were home (revision: a
    // walkway without a link has no `waitT` to stop them: waits at the end of 19 s median, p90 41 s, up to 50 s).
    // Not while a grown-up holds one of its children off its place (millHeld): then the file cannot walk back yet,
    // and the others stopped every moment and stood frozen in view up to 85 s (revision: Ginza 7:30) — they mill on.
    if (this.rest[i] && this.waitT[i] <= 0 && !this.groupHeld(this.grp[i])) return
    this.idleT[i] = SCHOOL.millEvery[0] + (SCHOOL.millEvery[1] - SCHOOL.millEvery[0]) * this.rng()
    // Still too long (SCHOOL.millForce): a step, if there is room for one, whatever the die.
    const force = this.millStill[i] > SCHOOL.millForce
    const d = force ? 0.5 : this.rng()
    if (d < 0.25) {
      // Turned to the nearest friend (a profile, its way).
      let near = -1
      let nd = Infinity
      for (let j = 0; j < this.cap; j++) {
        if (j === i || this.kind[j] < 0 || this.grp[j] !== this.grp[i]) continue
        const e = (this.wx[j] - this.wx[i]) ** 2 + (this.wz[j] - this.wz[i]) ** 2
        if (e < nd) {
          nd = e
          near = j
        }
      }
      if (near < 0) return
      this.showLook(i)
      this.setFlip(i, f.rightX * (this.wx[near] - this.wx[i]) + f.rightZ * (this.wz[near] - this.wz[i]) >= 0 ? 1 : -1)
    } else if (d < 0.72 && (this.waitT[i] > 0 || !this.spots.linkRun || this.spots.linkRun[this.run[i]] < 0) && (force || !(this.lifeOn && this.adultNear(i, STREET_LIFE.sideNear)))) {
      // A step or two, along the stretch or aside, where nobody is (not once the group is ready to go, nor with a
      // grown-up passing: it waits, the child keeps its place).
      const run = this.run[i]
      // (Within the children's stretch: kLo…kHi.)
      const lo = this.lo(i)
      const hi = this.hi(i)
      const home = this.millHome[i]
      const bits = this.asideAt(run, home)
      const reach = (0.4 + (SCHOOL.millReach - 0.4) * this.rng()) / STREET.pitch
      for (let tries = 0; tries < 6; tries++) {
        // (Shorter each try: between two friends a half step is what there is room for.)
        const along = Math.max(0.32 / STREET.pitch, reach * (1 - tries / 6))
        const c = Math.floor(this.rng() * 4)
        let p = home
        let a = 0
        if (c === 0) p = Math.min(hi, home + along)
        else if (c === 1) p = Math.max(lo, home - along)
        else if (c === 2 && bits & ASIDE_OUT) a = Math.min(STREET_LIFE.sideStep, SCHOOL.millReach)
        else if (c === 3 && bits & ASIDE_IN) a = -Math.min(STREET_LIFE.sideStep, SCHOOL.millReach)
        if (Math.abs(p - home) * STREET.pitch < 0.3 && a === 0) continue
        if (a !== 0 && !(this.asideAt(run, p) & (a > 0 ? ASIDE_OUT : ASIDE_IN))) continue
        this.runPoint(run, p)
        if (a !== 0) this.stepAside(run, p, a)
        // (Forced with a grown-up near: never a step toward one. Asked BEFORE millRoom, which moves qx/qz to the friends'
        // places as it asks them: after it this looked at a friend's place, not the step — revision, the test of the
        // forced step found it.)
        if (force && this.lifeOn && this.nearerAdult(i, this.qx, this.qz, STREET_LIFE.sideNear)) continue
        if (!this.millRoom(i, this.qx, this.qz)) continue
        this.millTo[i] = p
        this.millAside[i] = a
        this.millState[i] = 1
        return
      }
    } else if (d < 0.85) {
      this.millState[i] = 3
      this.idleT[i] = SCHOOL.millMarch[0] + (SCHOOL.millMarch[1] - SCHOOL.millMarch[0]) * this.rng()
    } else {
      this.show(i, this.shown[i] === 0 ? 1 : 0)
      this.setFlip(i, 1)
    }
  }

  /** Is a grown-up holding a child of group `g` off its place (millHeld)? */
  private groupHeld(g: number): boolean {
    for (let j = 0; j < this.cap; j++) if (this.millHeld[j] && this.kind[j] >= 0 && this.kid[j] === 1 && this.grp[j] === g) return true
    return false
  }

  /** Nobody (nor a friend's own place, nor where one is stepping to) within SCHOOL.gap·SCHOOL.millRoom of (x, z), but child i itself. */
  private millRoom(i: number, x: number, z: number): boolean {
    const r2 = (SCHOOL.gap * SCHOOL.millRoom) ** 2
    // (A grown-up keeps STREET_LIFE.kidRoom: the child does not step up to one either.)
    const a2 = STREET_LIFE.kidRoom * STREET_LIFE.kidRoom
    for (let j = 0; j < this.cap; j++) {
      if (j === i || this.kind[j] < 0) continue
      if ((this.wx[j] - x) ** 2 + (this.wz[j] - z) ** 2 < (this.kid[j] === 1 ? r2 : a2)) return false
      if (this.kind[j] !== STAND || this.kid[j] !== 1) continue
      this.runPoint(this.run[j], this.millHome[j])
      if ((this.qx - x) ** 2 + (this.qz - z) ** 2 < r2) return false
      if (this.millState[j] === 1 || this.millState[j] === 4) {
        this.runPoint(this.run[j], this.millTo[j])
        if (this.millAside[j] !== 0) this.stepAside(this.run[j], this.millTo[j], this.millAside[j])
        const qx = this.qx
        const qz = this.qz
        if ((qx - x) ** 2 + (qz - z) ** 2 < r2) return false
      }
    }
    return true
  }

  /**
   * A waiting group sets off (SCHOOL.gatherWait, SCHOOL.link*): every child
   * at its place, the wait over, a walkway the plan linked to its stretch
   * that no file walks, with room for the whole file past the spot they step
   * onto and no grown-up at it. They walk out of the stretch's end as a file
   * (their places are SCHOOL.gap apart), across, and on along the walkway.
   */
  private setOff(f: StreetFrame) {
    const s = this.spots
    if (!s.linkRun || !s.linkSpot || !s.linkEnd) return
    for (let i = 0; i < this.cap; i++) {
      if (this.kind[i] !== STAND || this.kid[i] !== 1 || this.waitT[i] > 0) continue
      const id = this.grp[i]
      const run = this.run[i]
      const R = s.linkRun[run]
      if (R < 0) continue
      // Once per group: at its first member, every one of them home and waited.
      let ready = true
      for (let j = 0; j < this.cap && ready; j++) {
        if (this.kind[j] < 0 || this.grp[j] !== id) continue
        if (j < i || this.kind[j] !== STAND || this.millState[j] !== 0 || this.waitT[j] > 0 || this.aside[j] !== 0) ready = false
      }
      if (!ready) continue
      // One file to a walkway (pickRun): another group's, or one on its way there.
      let taken = false
      for (let j = 0; j < this.cap && !taken; j++) if (this.kind[j] >= 0 && this.kid[j] === 1 && this.grp[j] !== id && (this.run[j] === R || this.toRun[j] === R)) taken = true
      if (taken) {
        this.waitMore(id)
        continue
      }
      const F = s.linkSpot[run]
      const E = s.runStart[run] + (s.linkEnd[run] === 1 ? s.runLength[run] - 1 : 0)
      const at = F - s.runStart[R]
      // (The plan left room past F, within R's children's stretch, for the largest group, the last of them still on
      // the step: no check here.)
      const toDir = this.kHi[R] - at >= at - this.kLo[R] ? 1 : -1
      // No grown-up at arm's length of the step across, nor of the spot they step onto. (Another group's children:
      // the plan keeps the step SCHOOL.linkClear from their walkways, and crossHold waits for one that comes near.)
      let clear = true
      const near2 = STREET.personal * STREET.personal
      const way0 = s.linkEnd[run] === 1 ? 1 : -1
      // The rear of the group along its stretch (the end away from E, where they step off).
      let rear = way0 === 1 ? Infinity : -Infinity
      for (let j = 0; j < this.cap; j++) if (this.kind[j] >= 0 && this.grp[j] === id) rear = way0 === 1 ? Math.min(rear, this.pos[j]) : Math.max(rear, this.pos[j])
      for (let j = 0; j < this.cap && clear; j++) {
        if (this.kind[j] < 0 || this.kid[j] === 1) continue
        if (segDist2(this.wx[j], this.wz[j], s.x[E], s.z[E], s.x[F], s.z[F]) < near2) clear = false
        // Nor a grown-up on their own stretch: one walking ahead of them turns at its end, where they step off,
        // and stood there aside 0.8 u from each child crossing. One walking AWAY behind the group's rear never
        // meets them (revision: a walker pacing the stretch held a group there for good, the camera stopped).
        else if (this.kind[j] !== BIKE && (this.kind[j] === STAND && this.spot[j] >= 0 ? s.run[this.spot[j]] : this.run[j]) === run) {
          // Behind the rear, whichever its way, it is no obstacle: one walking after them keeps STREET_LIFE.kidRoom
          // (makeWay), one standing is left behind. Nor is one waiting for them stepped right off their line: they
          // pass it a step away (revision: Kamakura 15:00, a grown-up boxed between two waiting groups turned on
          // one spot for 35 s and neither group could leave).
          const pj = this.kind[j] === STAND && this.spot[j] >= 0 ? this.spot[j] - s.runStart[run] : this.pos[j]
          const behind = (rear - pj) * way0 * STREET.pitch > STREET.personal
          const stepped = this.kind[j] === WALK && this.hold[j] === 1 && Math.abs(this.aside[j]) >= STREET_LIFE.sideStep - 0.05
          if (!behind && !stepped) clear = false
        }
      }
      if (!clear) {
        // Asked again soon: a walker pacing their stretch is behind them only for a moment (a full wait missed it).
        this.waitMore(id, SCHOOL.adultRetry)
        continue
      }
      const way = s.linkEnd[run] === 1 ? 1 : -1
      const slow = this.lifeOn && s.quiet[F] === 1
      const lo = slow ? STREET_QUIET.kidSpeedMin : SCHOOL.speedMin
      const hi = slow ? STREET_QUIET.kidSpeedMax : SCHOOL.speedMax
      const speed = (lo + (hi - lo) * this.rng()) / STREET.pitch
      for (let j = 0; j < this.cap; j++) {
        if (this.kind[j] < 0 || this.grp[j] !== id) continue
        this.kind[j] = WALK
        this.dir[j] = way
        this.speed[j] = speed
        this.toRun[j] = R
        this.toSpot[j] = F
        this.toDir[j] = toDir
        this.crossing[j] = 0
        this.crossP[j] = 0
        this.showWalk(j)
        this.facing(j, f)
      }
    }
  }

  /**
   * A group ready to set off that cannot yet (its walkway taken, someone in
   * the way) waits a while more, alive — its steps and turns again (mill) —
   * and tries again then (revision: Tokyo's start, a group stood 30 s only
   * turning on the spot, its walkway taken).
   */
  private waitMore(id: number, max = SCHOOL.gatherWait[1]) {
    const wait = Math.min(max, SCHOOL.gatherWait[0] + (SCHOOL.gatherWait[1] - SCHOOL.gatherWait[0]) * this.rng())
    for (let j = 0; j < this.cap; j++) if (this.kind[j] >= 0 && this.grp[j] === id) this.waitT[j] = wait
  }

  /**
   * Between its stretch and its walkway a group setting off is on no walkway
   * the grown-ups know of (makeWay): it is the children who wait, all of them
   * at once (the file keeps its gaps), while a grown-up is within arm's
   * length of one crossing or of the next to step off.
   */
  private crossHold(f: StreetFrame) {
    const r2 = STREET.personal * STREET.personal
    const kid2 = SCHOOL.linkClear * SCHOOL.linkClear
    this.crossWait.fill(0)
    for (let i = 0; i < this.cap; i++) {
      if (this.kind[i] !== WALK || this.toRun[i] < 0 || this.crossWait[i]) continue
      const end = this.dir[i] > 0 ? this.hi(i) : this.lo(i)
      if (!this.crossing[i] && Math.abs(end - this.pos[i]) * STREET.pitch > SCHOOL.gap) continue
      let near = false
      for (let j = 0; j < this.cap && !near; j++) {
        if (this.kind[j] < 0 || this.kind[j] === BIKE || this.hold[j] || this.grp[j] === this.grp[i]) continue
        const d2 = (this.wx[j] - this.wx[i]) ** 2 + (this.wz[j] - this.wz[i]) ** 2
        if (this.kid[j] !== 1) {
          if (d2 < r2) near = true
          continue
        }
        // Another group's child (revision: 0.42 u): within SCHOOL.linkClear the group waits — for one setting off
        // too only if that group is the older (it never waits for this one: nobody waits for ever).
        if (d2 < kid2 && (this.toRun[j] < 0 || this.grp[j] < this.grp[i])) near = true
      }
      if (!near) continue
      for (let j = 0; j < this.cap; j++) if (this.kind[j] >= 0 && this.grp[j] === this.grp[i]) this.crossWait[j] = 1
    }
    // A file on its walkway keeps STREET_LIFE.kidRoom from a grown-up as the grown-up keeps it from the file
    // (revision: 1.896 frames of 1.3 M, down to 0.64 u, a file walking up to one waiting at the side, or to one
    // standing by the end it rests at): a step that would come nearer one is not taken, the whole file waits with
    // it (alive: the shader's sway) and, past SCHOOL.adultWait, turns back (turnFile: or, turned less than
    // SCHOOL.turnAgain ago, waits there milling as at an end).
    // (The grown-ups, once: nobody comes or goes here.)
    let adults = 0
    for (let j = 0; j < this.cap; j++) if (this.kind[j] >= 0 && this.kind[j] !== BIKE && this.kid[j] !== 1) this.adultScratch[adults++] = j
    for (let i = 0; i < this.cap; i++) {
      if (this.kind[i] !== WALK || this.kid[i] !== 1 || this.grp[i] < 0 || this.toRun[i] >= 0 || this.crossWait[i]) continue
      const run = this.run[i]
      const p = Math.min(this.hi(i), Math.max(this.lo(i), this.pos[i] + this.dir[i] * this.speed[i] * f.dt))
      this.runPoint(run, p)
      if (this.aside[i] !== 0) this.stepAside(run, p, this.aside[i])
      if (!this.adultCloser(i, this.qx, this.qz, 0, adults)) continue
      for (let j = 0; j < this.cap; j++) if (this.kind[j] >= 0 && this.grp[j] === this.grp[i]) this.crossWait[j] = 2
    }
  }

  /** The files kept waiting for a grown-up (crossWait 2): how long, and past SCHOOL.adultWait a turn back (turnFile). */
  private adultWaits(f: StreetFrame) {
    for (let i = 0; i < this.cap; i++) this.adultWaitT[i] = this.crossWait[i] === 2 && this.kind[i] === WALK ? this.adultWaitT[i] + f.dt : 0
    for (let i = 0; i < this.cap; i++) {
      // (A file going home turns too: boxed between two files a grown-up waiting for them cannot move on — revision,
      // Kamakura 8:00 — and its way home is then the other end, or it waits there milling.)
      if (this.adultWaitT[i] <= SCHOOL.adultWait || this.kid[i] !== 1) continue
      const id = this.grp[i]
      this.turnFile(i, f)
      for (let j = 0; j < this.cap; j++) if (this.grp[j] === id) this.adultWaitT[j] = 0
    }
  }

  /** Would child i at (x, z) be within STREET_LIFE.kidRoom of a grown-up (not of its own file), and nearer it than now? */
  private adultCloser(i: number, x: number, z: number, pad = 0, adults = -1): boolean {
    const r2 = (STREET_LIFE.kidRoom + pad) ** 2
    // One waiting for them stepped off their line is passed a step away: two bodies and a hand, never less
    // (revision: a file turned back 1 u from a grown-up that had stepped aside to let it by, Nara 17:57).
    const by2 = STREET_LIFE.passRoom * STREET_LIFE.passRoom
    // (passRoom < kidRoom, so by2 < r2: at r2 or farther nobody is near enough, stepped aside or not.)
    // (`adults` ≥ 0: the grown-ups are adultScratch[0…adults), crossHold's; else every slot is asked.)
    const n = adults >= 0 ? adults : this.cap
    for (let q = 0; q < n; q++) {
      const j = adults >= 0 ? this.adultScratch[q] : q
      const dx = this.wx[j] - x
      const dz = this.wz[j] - z
      const d2 = dx * dx + dz * dz
      if (d2 >= r2) continue
      if (this.kind[j] < 0 || this.kind[j] === BIKE || this.kid[j] === 1 || (this.grp[j] === this.grp[i] && this.grp[i] >= 0)) continue
      const aside = this.kind[j] === WALK && this.hold[j] === 1 && Math.abs(this.aside[j]) >= STREET_LIFE.sideStep - 0.05
      if (d2 < (aside ? by2 : r2) && d2 < (this.wx[j] - this.wx[i]) ** 2 + (this.wz[j] - this.wz[i]) ** 2 - 1e-6) return true
    }
    return false
  }

  /** Child i of a group that set off: out of its stretch's end, straight across to its walkway's spot, and onto it. */
  private walkToLink(i: number, f: StreetFrame) {
    const s = this.spots
    if (this.crossWait[i]) {
      // Waiting, mid-step, for a grown-up to pass: standing, not a stride held.
      this.show(i, 0)
      return
    }
    const run = this.run[i]
    const len = s.runLength[run]
    const go = this.speed[i] * f.dt
    let moved = 0
    if (!this.crossing[i]) {
      const was = this.pos[i]
      const end = this.dir[i] > 0 ? len - 1 : 0
      let p = was + this.dir[i] * go
      if ((p - end) * this.dir[i] >= 0) {
        this.crossing[i] = 1
        this.crossP[i] = Math.abs(p - end) * STREET.pitch
        p = end
      }
      moved = Math.abs(p - was) * STREET.pitch + (this.crossing[i] ? this.crossP[i] : 0)
      this.pos[i] = p
    } else {
      this.crossP[i] += go * STREET.pitch
      moved = go * STREET.pitch
    }
    this.cyc[i] += moved * this.fpu[i]
    if (this.cyc[i] > 4096) this.cyc[i] -= 4096
    this.showWalk(i)
    if (!this.crossing[i]) {
      this.place(i)
      this.facing(i, f)
      return
    }
    const E = s.runStart[run] + (this.dir[i] > 0 ? len - 1 : 0)
    const F = this.toSpot[i]
    const dx = s.x[F] - s.x[E]
    const dz = s.z[F] - s.z[E]
    const D = Math.hypot(dx, dz) || 1
    if (this.crossP[i] >= D) {
      // On its walkway: a file's child like any other from here.
      const R = this.toRun[i]
      this.run[i] = R
      // (Onto its children's stretch, kLo…kHi: the plan linked a spot within it.)
      this.pos[i] = Math.min(this.kHi[R], Math.max(this.kLo[R], F - s.runStart[R] + (this.toDir[i] * (this.crossP[i] - D)) / STREET.pitch))
      this.dir[i] = this.toDir[i]
      this.toRun[i] = -1
      this.crossing[i] = 0
      this.place(i)
      this.facing(i, f)
      return
    }
    const t = this.crossP[i] / D
    const o = (this.sink.base + i) * 3
    this.sink.offsets[o] = s.x[E] + dx * t
    this.sink.offsets[o + 1] = s.y[E] + (s.y[F] - s.y[E]) * t
    this.sink.offsets[o + 2] = s.z[E] + dz * t
    this.wx[i] = this.sink.offsets[o]
    this.wz[i] = this.sink.offsets[o + 2]
    this.wroteOffset(i)
    const dot = (f.rightX * dx + f.rightZ * dz) / D
    if (Math.abs(dot) > 0.25) this.setFlip(i, dot >= 0 ? 1 : -1)
  }

  private release(i: number) {
    const k = this.kind[i]
    if ((k === STAND || k === BIKE) && this.spot[i] >= 0) this.held[this.spot[i]] = 0
    if (this.kid[i]) this.kidsLive--
    else this.active--
    this.kind[i] = -1
    this.kid[i] = 0
    this.teacher[i] = 0
    this.exc[i] = 0
    this.grp[i] = -1
    // (A slot a child going home left is a grown-up's next: kept, it stood at the end of its walkway on one frame of
    // its stride, 25.8 s in view — revision, Susukino 17:05. Only children are ever sent home.)
    this.home[i] = 0
    this.chat[i] = 0
    this.gait[i] = 0
    this.shown[i] = -1
    this.look[i] = 0
    this.easing[i] = 0
    this.holdT[i] = 0
    this.kidHold[i] = 0
    this.endStop[i] = 0
    this.aside[i] = 0
    this.swerve[i] = 0
    this.hold[i] = 0
    this.millState[i] = 0
    this.millHeld[i] = 0
    this.toRun[i] = -1
    this.crossing[i] = 0
    this.rest[i] = 0
    this.hide(i)
    this.writes.dataDirty = true
  }

  private setFlip(i: number, flip: number) {
    if (this.flip[i] === flip) return
    this.flip[i] = flip
    this.sink.misc[(this.sink.base + i) * 2 + 1] = flip
    this.writes.miscDirty = true
  }

  /** Slot i's first spot on its walkway: a file's (a child's, an outing's teacher's) its children's stretch (kLo). */
  private lo(i: number): number {
    return this.kid[i] === 1 || this.teacher[i] === 1 ? this.kLo[this.run[i]] : 0
  }

  /** Slot i's last spot on its walkway (kHi for a file, else the walkway's last). */
  private hi(i: number): number {
    return this.kid[i] === 1 || this.teacher[i] === 1 ? this.kHi[this.run[i]] : this.spots.runLength[this.run[i]] - 1
  }

  /** A walker's profile faces its way of walking as the camera sees it (hysteresis, like the platform's walkers). */
  private facing(i: number, f: StreetFrame) {
    const s = this.spots
    const start = s.runStart[this.run[i]]
    const len = s.runLength[this.run[i]]
    if (len < 2) return
    const k = Math.min(len - 2, Math.max(0, Math.floor(this.pos[i])))
    const dx = (s.x[start + k + 1] - s.x[start + k]) * this.dir[i]
    const dz = (s.z[start + k + 1] - s.z[start + k]) * this.dir[i]
    // (sqrt, not Math.hypot: asked of every walker every frame, and V8's hypot costs several times more — 4 % of
    // the street's tests. Two spots apart, nothing to overflow.)
    const d = Math.sqrt(dx * dx + dz * dz) || 1
    const dot = (f.rightX * dx + f.rightZ * dz) / d
    if (Math.abs(dot) > 0.25) this.setFlip(i, dot >= 0 ? 1 : -1)
  }

  /** Every walker of group `id` turns round (the end of the walkway): the file reverses, nobody walks through it. */
  private turnGroup(id: number) {
    if (this.settingOff(id)) return
    for (let j = 0; j < this.cap; j++) {
      if (this.kind[j] !== WALK || this.grp[j] !== id) continue
      this.dir[j] = -this.dir[j] as -1 | 1
      this.turnedT[j] = 0
    }
  }

  /** Is some child of group `id` still on its way to the walkway its group set off for (SCHOOL.link*)? */
  private settingOff(id: number): boolean {
    for (let j = 0; j < this.cap; j++) if (this.kind[j] >= 0 && this.grp[j] === id && this.toRun[j] >= 0) return true
    return false
  }

  /**
   * A stander's or a stopped walker's moment (gait slots): the weight shifts
   * from one foot to the other, now and then a turn to one side — at the
   * district's cadence (STREET_LIFE.shift*). A pair talking keeps facing.
   */
  private idle(i: number, f: StreetFrame) {
    this.idleT[i] -= f.dt
    // (Stepping aside on the spot: makeWay shows its steps.)
    if (this.easing[i]) return
    if (this.chat[i]) {
      this.facing(i, f)
      if (this.idleT[i] > 0) return
      this.idleT[i] = this.byUrbanity(STREET_LIFE.shiftRural, STREET_LIFE.shiftUrban)
      // Talking: mostly turned to the partner (3), a glance to the street (0) now and then.
      if (this.look[i] && this.rng() < 0.3) this.show(i, 0)
      else this.showLook(i)
      return
    }
    if (this.idleT[i] > 0) return
    this.idleT[i] = this.byUrbanity(STREET_LIFE.shiftRural, STREET_LIFE.shiftUrban)
    const d = this.rng()
    if (d < 0.22 || d > 0.85) {
      // A look along the street, one way or the other (a turn is a profile: a front figure mirrored would only
      // move its bag to the other hand).
      this.showLook(i)
      this.setFlip(i, this.rng() < 0.5 ? 1 : -1)
    } else {
      // The weight onto the other foot, facing the camera unmirrored.
      this.show(i, this.shown[i] === 0 ? 1 : 0)
      this.setFlip(i, 1)
    }
  }

  /** Is someone already within arm's length of (x, z), or are there enough people round it already? Two people never stand in one place, and a street is not a gathering. */
  private crowded(x: number, z: number): boolean {
    const r2 = STREET.personal * STREET.personal
    // A village's few are spread along its path, not gathered at the one stretch the cab will reach.
    const c2 = this.quietEye ? STREET_QUIET.spreadRadius * STREET_QUIET.spreadRadius : STREET.clusterRadius * STREET.clusterRadius
    const most = this.quietEye ? (this.eyeZone >= 0 && this.zoneSpread[this.eyeZone] > 0 ? this.zoneSpread[this.eyeZone] : STREET_QUIET.spreadMax) : STREET.clusterMax
    let near = 0
    for (let j = 0; j < this.cap; j++) {
      if (this.kind[j] < 0) continue
      const dx = this.wx[j] - x
      const dz = this.wz[j] - z
      const d2 = dx * dx + dz * dz
      if (d2 < r2) return true
      if (d2 < c2 && ++near >= most) return true
    }
    return false
  }

  /**
   * A random free spot in reach of the eye (within `maxDist`), or −1.
   * `wantView`: −1 any, 0 out of view only, 1 in view only. With life
   * (GFX.npcLife) a spot behind a house is mostly passed over in a busy
   * district (STREET_LIFE.frontBias; only in a bucket that has a front to
   * prefer, StreetSpots.bucketFront), nobody arrives far behind the camera
   * (they would leave at once, STREET_LIFE.behindRelease), and `ahead` asks
   * for a spot in front of the camera's plane beyond the sprite cut — out of
   * view, where a cab running forward will meet it.
   */
  private pickSpot(f: StreetFrame, wantView: number, tries: number, maxDist: number = STREET.radius, ahead = false): number {
    const s = this.spots
    if (s.count === 0) return -1
    const centre = Math.floor((((f.eyeT % 1) + 1) % 1) * s.buckets)
    const reach = Math.ceil(maxDist / BUCKET_U) + 1
    const r2 = maxDist * maxDist
    const life = this.lifeOn
    const fx = f.fwdX ?? 0
    const fz = f.fwdZ ?? 0
    const aimed = life && fx * fx + fz * fz > 0.25
    const frontBias = life ? (this.quietEye ? STREET_QUIET.frontBias : STREET_LIFE.frontBias * this.urbanity) : 0
    for (let k = 0; k < tries; k++) {
      // Ahead: the outer part of the reach (the near part is in view), either way along the line; the camera's plane decides.
      const u = this.rng() * 2 - 1
      const off = ahead ? Math.sign(u) * (0.55 + 0.45 * Math.abs(u)) : u
      const b = (((centre + Math.floor(off * reach)) % s.buckets) + s.buckets) % s.buckets
      const n = s.bucketStart[b + 1] - s.bucketStart[b]
      if (n === 0) continue
      const spot = s.bucketSpots[s.bucketStart[b] + Math.floor(this.rng() * n)]
      if (life && s.quiet[spot]) {
        // No bicycle is left on a village's path; and a city's crowd does not spill into the village next to it.
        if (s.run[spot] < 0) continue
        if (!this.quietEye && this.rng() >= STREET_QUIET.spill) continue
      }
      // After dark no bicycle comes out: a parked one in an unlit street read as clutter (the blind look, Dōtonbori).
      if (s.run[spot] < 0 && (f.night ?? 0) > STREET.bikeNight) continue
      const dx = s.x[spot] - f.eye.x
      const dz = s.z[spot] - f.eye.z
      if (dx * dx + dz * dz > r2) continue
      if (aimed) {
        const along = dx * fx + dz * fz
        if (ahead ? along < STREET.lodDistance * 0.5 : along < -STREET_LIFE.behindRelease) continue
      }
      if (frontBias > 0 && !s.front[spot] && s.bucketFront[b] === 1 && this.rng() < frontBias) continue
      const seen = this.inView(f, s.x[spot], s.y[spot], s.z[spot])
      if (wantView === 0 && seen) continue
      if (wantView === 1 && !(f.frustum && this.inFrustumFar(f, spot))) continue
      if (this.crowded(s.x[spot], s.z[spot])) continue
      return spot
    }
    return -1
  }

  /** In the frustum at any distance (for the reseed's preference). */
  private inFrustumFar(f: StreetFrame, spot: number): boolean {
    const s = this.spots
    this.sphere.center.set(s.x[spot], s.y[spot] + 0.9, s.z[spot])
    return f.frustum!.intersectsSphere(this.sphere)
  }

  private reseed(f: StreetFrame, target: number, kids: number) {
    for (let i = 0; i < this.cap; i++) if (this.kind[i] >= 0) this.release(i)
    this.active = 0
    this.kidsLive = 0
    this.writes.reseeded = true
    // A cut at school time (or in an outing's hour) shows the children first, in view and near (a stray file by day
    // out of them, now and then).
    let kidWant = kids
    if (kidWant === 0 && this.kidRows.length > 0 && !schoolNight(f.hour ?? 12) && this.rng() < SCHOOL.strayChance) kidWant = SCHOOL.fileMin
    for (let tries = 0; tries < 24 && this.kidsLive + SCHOOL.fileMin <= kidWant && !(this.excursionNow && this.kidsLive > 0); tries++) this.kidFile(f, 1, tries < 12 ? STREET.seedNearDistance : STREET.radius, false, this.excursionNow)
    const inView = Math.round(target * STREET.seedInView)
    const nearShare = this.lifeOn ? STREET.seedNear + (STREET_LIFE.seedNear - STREET.seedNear) * this.urbanity : STREET.seedNear
    const near = Math.round(inView * nearShare)
    // Slot by slot, `target` of them (the children's slots skipped): each tries six spots.
    let n = 0
    for (let i = 0; i < this.cap && n < target && this.active < target; i++) {
      if (this.kind[i] >= 0) continue
      let placed = false
      for (let attempt = 0; attempt < 6 && !placed; attempt++) {
        // A cut shows the street as a walk would find it: most of the people
        // in view, and of those most within a stone's throw.
        const spot = this.pickSpot(f, n < inView ? 1 : -1, 24, n < near ? STREET.seedNearDistance : STREET.radius)
        if (spot >= 0) placed = this.spawn(i, spot, f, 1)
      }
      if (placed) this.active++
      else this.kind[i] = -1
      n++
    }
  }

  private step(f: StreetFrame, target: number, kids: number) {
    const r2 = STREET.radius * STREET.radius
    const hour = f.hour ?? 12
    // A child leaves as an adult does, out of view, its file as one (fileDepartures): off its hours (going home,
    // the outing over) the file walks off at the end of its walkway nobody sees. Only past the backstop
    // (SCHOOL.leaveBy) does one still out leave in view, and only before a camera standing still: a moving one
    // leaves them behind, out of view, soon enough.
    const kidsLate = schoolLate(hour) && this.eyeStill
    this.turnN = 0
    // (Every other frame: who walks behind whom and whom one meets change over seconds, not a frame — the
    // frame between asks only the one it follows, passByAgain. Half the look, at 60 Hz and at 30.)
    this.scanNow = (this.tick & 1) === 0
    if (this.lifeOn && this.scanNow) this.listWalkers()
    if (this.lifeOn && this.kidRows.length > 0) this.makeWay(f)
    if (this.kidsLive > 0) {
      this.crossHold(f)
      this.adultWaits(f)
    }
    for (let i = 0; i < this.cap; i++) {
      const k = this.kind[i]
      if (k < 0) continue
      // A look sways (frames 3 and 5): nobody holds one frame.
      if (this.look[i]) this.draw(i, STREET_MODE.pose, this.swayFrame(i))
      if (this.kid[i] === 1 && this.turnedT[i] < SCHOOL.turnAgain) this.turnedT[i] += f.dt
      if (k === WALK) {
        if (this.pauseT[i] > 0) {
          // Stopped a moment: the stander's shifts, then on its way again.
          this.pauseT[i] -= f.dt
          this.idle(i, f)
          if (this.pauseT[i] <= 0) {
            this.showWalk(i)
            this.facing(i, f)
          }
        } else if (this.hold[i]) {
          // Waiting at the side for a file of children to pass (makeWay): still, in profile, its way. (Placed
          // here: a group's member is told to wait after makeWay eased its step aside.)
          // (Stepping aside to wait, it walks there: makeWay shows the steps.) Stepped aside it waits standing —
          // the shader's sway, facing the camera —, not in a profile marking time where it stopped (M2 of the
          // review: frames 3 and 5 in turn, the body still, for seconds in view).
          const stood = !this.easing[i] && this.aside[i] !== 0
          if (stood) {
            this.show(i, 0)
            this.setFlip(i, 1)
          } else if (!this.easing[i]) this.showLook(i)
          this.place(i)
          if (!stood) this.facing(i, f)
        } else if (this.toRun[i] >= 0) {
          // A waiting group's child on its way to the walkway they set off for (SCHOOL.link*).
          this.walkToLink(i, f)
        } else if (this.crossWait[i]) {
          // …and one already on it waits with the rest of its group (crossHold): the file keeps its gaps.
          this.show(i, 0)
        } else {
          // Its walkway's ends: a file's, its children's stretch (lo/hi: kLo…kHi), anyone else's, the walkway's.
          const lo = this.lo(i)
          const hi = this.hi(i)
          const was = this.pos[i]
          let p = was + this.dir[i] * this.speed[i] * f.dt
          // With life a grown-up does not walk through one walking its way ahead of it: it follows (followGap).
          this.meetNow = 0
          if (this.lifeOn && this.kid[i] === 0 && this.teacher[i] === 0) {
            if (!this.scanNow) p = this.passByAgain(i, was, p)
            else if (this.hasCompany[i] === 1) p = this.passBy(i, was, p)
            else {
              this.leadOf[i] = -1
              this.meetOf[i] = 0
            }
            // A follower left a tenth of its pace or less behind one all but stopped ahead stands where it is:
            // creeping on, it held frame 4 of its stride 0.8 s, 0.002 u on (Tokyo 8:00, in the game's plan).
            if (p !== was && Math.abs(p - was) < this.speed[i] * f.dt * 0.1) p = was
          }
          // A file going home stops at the end nobody sees as a file stops: each child SCHOOL.gap behind the one
          // ahead of it, never in its place (revision: the end came into view as the cab crept on, and the file
          // stood heaped on one spot, 0.00 / 0.09 u apart, 10 u from the eye for up to 2 s).
          // The first of a school file to reach that end, nobody seeing it there, walks off it: one by one, each where
          // the one before it went, out of view (an outing keeps its teachers with it and goes as one).
          let stopped = false
          this.endStop[i] = 0
          if (this.home[i] && this.grp[i] >= 0) {
            let rank = 0
            for (let j = 0; j < this.cap; j++) if (j !== i && this.kind[j] === WALK && this.grp[j] === this.grp[i] && (this.pos[j] - was) * this.dir[i] > 0) rank++
            const limit = this.endLimit(this.run[i], this.dir[i] > 0 ? hi : lo, this.dir[i], rank)
            if ((p - limit) * this.dir[i] >= 0) {
              p = (was - limit) * this.dir[i] >= 0 ? was : limit
              stopped = true
              this.endStop[i] = 1
              if (rank === 0 && this.exc[i] === 0) {
                this.runPoint(this.run[i], p)
                if (!this.inView(f, this.qx, this.qy, this.qz)) {
                  this.logEvent(this.wx[i], this.sink.offsets[(this.sink.base + i) * 3 + 1], this.wz[i])
                  this.release(i)
                  this.writes.left++
                  continue
                }
              }
            }
          }
          if (p <= lo || p >= hi) {
            // The end of the walkway (a crossing street, a bicycle, a station):
            // turn round and walk back — one frame of the cycle, no jump.
            if (this.home[i]) {
              // A file going home walks off at the end nobody sees (fileDepartures): it does not come back.
              p = Math.min(Math.max(p, lo), hi)
            } else if (this.grp[i] >= 0) {
              // A group turns as one, after the step and by the head's overshoot (turnGroups): every member
              // walks the same frame, so the file keeps its gaps through any number of turns.
              this.queueTurn(this.grp[i], p <= lo ? lo - p : p - hi)
            } else {
              p = Math.min(Math.max(p, lo), hi)
              this.dir[i] = -this.dir[i] as -1 | 1
            }
          }
          this.pos[i] = p
          // (Its swerve, and makeWay's step aside this frame, are ground covered too: sideways while kept behind
          // someone it steps, it does not slide.)
          let sideways = this.asideTick[i] === this.tick ? this.asideMoved[i] : 0
          const swerveWas = this.swerve[i]
          if (this.lifeOn && (this.meetNow !== 0 || swerveWas !== 0) && this.kid[i] === 0 && this.teacher[i] === 0) {
            this.swerveStep(i, f)
            sideways += Math.abs(this.swerve[i] - swerveWas)
          }
          this.place(i)
          this.facing(i, f)
          if (this.gait[i]) {
            // The cycle advances by the ground covered: the feet do not slide, whatever the pace.
            // (Along and sideways are one path: their hypotenuse, not their sum, or a walker passing someone
            // speeds its stride by half — revision of this round: 4 frames in a fifth of a second.)
            const along = (p - was) * STREET.pitch
            this.cyc[i] += (sideways === 0 ? Math.abs(along) : Math.sqrt(along * along + sideways * sideways)) * this.fpu[i]
            if (this.cyc[i] > 4096) this.cyc[i] -= 4096
            // (Stopped at the end, or kept where it was by its walkway's end: standing — the shader's sway — not a
            // stride held. Revision: walkers stood 7–15 s on one frame of their stride at Koyasan and Tokyo.)
            if (stopped || (p === was && sideways === 0)) this.show(i, 0)
            else this.showWalk(i)
            // Now and then a walker stops a moment and walks on (never in a group, a file, or a car park's middle).
            if (this.lifeOn && this.grp[i] < 0 && !this.kid[i]) {
              this.nextPause[i] -= f.dt
              if (this.nextPause[i] <= 0) {
                this.nextPause[i] = this.byUrbanity(STREET_LIFE.pauseEveryRural, STREET_LIFE.pauseEveryUrban)
                // (Not on top of someone: a stop there lasts seconds — stopRoom. It walks on and stops a moment later.)
                // (Nor in the way of one walking up its walkway where nobody could pass it — comingThrough.)
                if (!this.alone(i, this.wx[i], this.wz[i], STREET_LIFE.stopRoom) || this.comingThrough(i)) this.nextPause[i] = 1
                else if (!this.inWalkOnly(i)) {
                  this.pauseT[i] = this.byUrbanity(STREET_LIFE.pauseRural, STREET_LIFE.pauseUrban)
                  this.idleT[i] = 0
                  this.show(i, 0)
                  this.setFlip(i, 1)
                }
              }
            }
          }
        }
      } else if (k === STAND && this.gait[i]) {
        if (this.kid[i] === 1) this.mill(i, f)
        else this.idle(i, f)
      }
      // A file of children (or an outing) leaves as one, when none of it is seen (fileDepartures).
      if (this.kid[i] === 1) continue
      const dx = this.wx[i] - f.eye.x
      const dz = this.wz[i] - f.eye.z
      // A walker stopped in the middle of a marked car park (resolvePhases) is not one more stander: it goes too.
      const far = dx * dx + dz * dz > r2 || (k === STAND && this.spot[i] < 0 && this.chat[i] === 0 && this.inWalkOnly(i))
      // At the person's own feet, as every arrival is tested: at the EYE's height the outside view (up to 34 u up,
      // looking down) counted the figures on screen as out of view, and they left in front of the player.
      const y = this.sink.offsets[(this.sink.base + i) * 3 + 1]
      const surplus = this.active > target
      // With life: far behind the camera's plane is as good as far (the slot is wanted ahead).
      const behind = this.lifeOn && (dx * (f.fwdX ?? 0) + dz * (f.fwdZ ?? 0)) < -STREET_LIFE.behindRelease
      if ((far || surplus || behind) && !this.inView(f, this.wx[i], y, this.wz[i])) {
        this.logEvent(this.wx[i], y, this.wz[i])
        this.release(i)
        this.writes.left++
      }
    }
    if (this.turnN > 0) this.turnGroups(f)
    if (this.kidsLive > 0) this.setOff(f)
    if (this.kidsLive > 0) this.homeRest(f)
    if (this.kidsLive > 0) this.restOver(f)
    if (this.kidsLive > 0) this.fileDepartures(f, kidsLate)
    // Phases: two walkers that came within reach of each other in step get apart.
    this.resolvePhases(f)
    // The children's files first (at school time, or the outing), only where nobody sees them arrive.
    // An outing is one class in the reach: none sets out while any child is still out (a class, or what is left of
    // the morning's files).
    if (kids > 0 && (this.excursionNow ? this.kidsLive === 0 : this.kidsLive + SCHOOL.fileMin <= kids)) this.kidFile(f, 0, STREET.radius, this.lifeOn && this.rng() < 0.6, this.excursionNow)
    // New arrivals, only where nobody sees them appear; with life, mostly ahead of the camera in a busy district.
    let budget = 4
    for (let i = 0; i < this.cap && this.active < target && budget > 0; i++) {
      if (this.kind[i] >= 0) continue
      budget--
      const ahead = this.lifeOn && this.rng() < (this.quietEye ? STREET_QUIET.aheadShare : STREET_LIFE.aheadShare * this.urbanity)
      // A village's path is sparse (most of its buckets hold no spot): it is searched harder for the few it has.
      const tries = this.quietEye ? STREET_QUIET.tries : 12
      let spot = this.pickSpot(f, 0, tries, STREET.radius, ahead)
      if (spot < 0 && ahead) spot = this.pickSpot(f, 0, tries)
      if (spot < 0) continue
      if (this.spawn(i, spot, f)) {
        this.logEvent(this.wx[i], this.sink.offsets[(this.sink.base + i) * 3 + 1], this.wz[i])
        this.active++
        this.writes.appeared++
      } else this.kind[i] = -1
    }
  }

  /**
   * The children leave a file at a time, and only when nobody sees any of it
   * (a teacher never goes ahead of her class): a file is wanted on its way to
   * school in the windows, a class's outing between them; otherwise (going
   * home, the outing over), or past the reach, or far behind the camera, it
   * goes the first frame none of it is in view — and meanwhile it turns,
   * once, for the end of its walkway nobody sees and walks off there (going
   * home it does not walk the same stretch to and fro until 20:00). Past the
   * backstop (SCHOOL.leaveBy) it goes even in view.
   */
  private fileDepartures(f: StreetFrame, late: boolean) {
    const r2 = STREET.radius * STREET.radius
    const fx = f.fwdX ?? 0
    const fz = f.fwdZ ?? 0
    let n = 0
    for (let i = 0; i < this.cap; i++) {
      if (this.kind[i] < 0 || this.kid[i] !== 1) continue
      this.kidScratch[n++] = i
      this.fileSeen[i] = this.inView(f, this.wx[i], this.sink.offsets[(this.sink.base + i) * 3 + 1], this.wz[i]) ? 1 : 0
    }
    for (let q = 0; q < n; q++) {
      const i = this.kidScratch[q]
      if (this.kind[i] < 0) continue
      const id = this.grp[i]
      // Once per file: at its first member in the scratch.
      let first = true
      for (let p = 0; p < q && first; p++) if (this.grp[this.kidScratch[p]] === id && this.kind[this.kidScratch[p]] >= 0) first = false
      if (!first) continue
      let seen = false
      let far = true
      let behind = this.lifeOn
      for (let p = q; p < n; p++) {
        const j = this.kidScratch[p]
        if (this.grp[j] !== id || this.kind[j] < 0) continue
        if (this.fileSeen[j]) seen = true
        const dx = this.wx[j] - f.eye.x
        const dz = this.wz[j] - f.eye.z
        if (dx * dx + dz * dz <= r2) far = false
        if (dx * fx + dz * fz >= -STREET_LIFE.behindRelease) behind = false
      }
      const wanted = this.schoolNow ? this.exc[i] === 0 : this.excursionNow && this.exc[i] === 1
      let going = false
      for (let p = q; p < n && !going; p++) {
        const j = this.kidScratch[p]
        if (this.grp[j] === id && this.kind[j] >= 0 && this.toRun[j] >= 0) going = true
      }
      if (late || ((far || behind || !wanted) && !seen)) {
        for (let p = q; p < n; p++) {
          const j = this.kidScratch[p]
          if (this.grp[j] !== id || this.kind[j] < 0) continue
          this.logEvent(this.wx[j], this.sink.offsets[(this.sink.base + j) * 3 + 1], this.wz[j])
          this.release(j)
          this.writes.left++
        }
        continue
      }
      if (wanted || this.home[i] || going) continue
      // Home: for the end of the walkway nobody sees (or the farther one, if both or neither are seen).
      const run = this.run[i]
      this.runPoint(run, this.lo(i))
      const seenLo = this.inView(f, this.qx, this.qy, this.qz)
      const dLo = (this.qx - f.eye.x) ** 2 + (this.qz - f.eye.z) ** 2
      this.runPoint(run, this.hi(i))
      const seenHi = this.inView(f, this.qx, this.qy, this.qz)
      const dHi = (this.qx - f.eye.x) ** 2 + (this.qz - f.eye.z) ** 2
      // Only an end nobody sees takes the file away; with both seen it walks on (and turns) as before.
      if (seenLo && seenHi) continue
      const want = seenLo !== seenHi ? (seenLo ? 1 : -1) : dHi >= dLo ? 1 : -1
      if (this.dir[i] !== want) {
        if (this.kind[i] === STAND && this.rest[i]) {
          // Resting at an end (restAtEnd): it will walk that way when it sets off again (restOver keeps a way home).
          for (let p = q; p < n; p++) if (this.grp[this.kidScratch[p]] === id && this.kind[this.kidScratch[p]] >= 0) this.dir[this.kidScratch[p]] = want as -1 | 1
        } else if (this.kind[i] === WALK) {
          // Turned less than SCHOOL.turnAgain ago: not now (revision: two half-turns in 1.6 s at 9:15). It walks on to
          // its end, waits there (restAtEnd) and goes home from there.
          let since = Infinity
          for (let p = q; p < n; p++) {
            const j = this.kidScratch[p]
            if (this.grp[j] === id && this.kind[j] === WALK && this.turnedT[j] < since) since = this.turnedT[j]
          }
          if (since < SCHOOL.turnAgain) continue
          this.turnGroup(id)
        }
      }
      for (let p = q; p < n; p++) {
        const j = this.kidScratch[p]
        if (this.grp[j] === id && this.kind[j] >= 0) {
          this.home[j] = 1
          this.facing(j, f)
        }
      }
    }
  }

  /** Group `id`'s head passed an end of its walkway by `by` spots this frame: the group turns after the step. */
  private queueTurn(id: number, by: number) {
    for (let q = 0; q < this.turnN; q++) {
      if (this.turnGrp[q] !== id) continue
      if (by > this.turnBy[q]) this.turnBy[q] = by
      return
    }
    if (this.turnN >= this.turnGrp.length) return
    this.turnGrp[this.turnN] = id
    this.turnBy[this.turnN] = by
    this.turnN++
  }

  /**
   * Every queued group turns round as if at the instant its head reached the
   * end: each member walked the whole frame its old way, so each steps back
   * twice the head's overshoot and walks on the other way — the gaps are kept
   * exactly (revision: turning mid-loop moved the members before the head and
   * not those after, and a file's gap crept from 1.1 to 0.5 u).
   */
  private turnGroups(f: StreetFrame) {
    for (let q = 0; q < this.turnN; q++) {
      const id = this.turnGrp[q]
      const by = this.turnBy[q]
      if (this.settingOff(id)) continue
      // A file that turned round a moment ago waits at this end instead (SCHOOL.turnAgain).
      let since = Infinity
      for (let j = 0; j < this.cap; j++) if (this.kind[j] === WALK && this.grp[j] === id && this.kid[j] === 1 && this.turnedT[j] < since) since = this.turnedT[j]
      if (since < SCHOOL.turnAgain) {
        this.restAtEnd(id, by, SCHOOL.turnAgain - since, f)
        continue
      }
      // Grown-ups walking together, stretched along their walkway (one followed a slower stranger) until less than
      // STREET_LIFE.groupWalk of it is left to walk: turned as one, each turned on its spot at either end, 20 s in
      // view (M3 of the review: Tokyo 8:00, two of a pair 5 spots apart on a walkway of 7). They part: each walks
      // on alone — the one at the end turns there, the other walks on.
      if (this.lifeOn && this.strung(id)) {
        for (let j = 0; j < this.cap; j++) {
          if (this.kind[j] !== WALK || this.grp[j] !== id) continue
          this.grp[j] = -1
          const lo = this.lo(j)
          const hi = this.hi(j)
          if (this.pos[j] > lo && this.pos[j] < hi) continue
          this.pos[j] = Math.min(Math.max(this.pos[j], lo), hi)
          this.dir[j] = -this.dir[j] as -1 | 1
          this.place(j)
          this.facing(j, f)
        }
        continue
      }
      for (let j = 0; j < this.cap; j++) {
        if (this.kind[j] !== WALK || this.grp[j] !== id) continue
        this.pos[j] = Math.min(Math.max(this.pos[j] - this.dir[j] * 2 * by, this.lo(j)), this.hi(j))
        this.dir[j] = -this.dir[j] as -1 | 1
        this.turnedT[j] = 0
        this.place(j)
        this.facing(j, f)
      }
    }
    this.turnN = 0
  }

  /**
   * Is group `id` grown-ups only (no child, no teacher) walking together on one walkway, spread along it so that less
   * than STREET_LIFE.groupWalk spots of it are left to walk (company's own rule at the start)?
   */
  private strung(id: number): boolean {
    let lo = Infinity
    let hi = -Infinity
    let run = -1
    for (let j = 0; j < this.cap; j++) {
      if (this.kind[j] < 0 || this.grp[j] !== id) continue
      if (this.kind[j] !== WALK || this.kid[j] === 1 || this.teacher[j] === 1) return false
      if (run < 0) run = this.run[j]
      else if (this.run[j] !== run) return false
      if (this.pos[j] < lo) lo = this.pos[j]
      if (this.pos[j] > hi) hi = this.pos[j]
    }
    if (run < 0) return false
    return this.spots.runLength[run] - 1 - (hi - lo) < STREET_LIFE.groupWalk
  }

  /**
   * File `id`'s head passed the end of its walkway by `by` spots, less than
   * SCHOOL.turnAgain after it last turned: every child steps back to where
   * the head reached the end (the gaps kept) and waits there `wait` s, as a
   * waiting group does (mill); restOver walks it back.
   */
  private restAtEnd(id: number, by: number, wait: number, f: StreetFrame) {
    for (let j = 0; j < this.cap; j++) {
      if (this.kind[j] !== WALK || this.grp[j] !== id) continue
      this.pos[j] = Math.min(Math.max(this.pos[j] - this.dir[j] * by, this.lo(j)), this.hi(j))
      this.kind[j] = STAND
      this.spot[j] = -1
      this.rest[j] = 1
      this.millHome[j] = this.pos[j]
      this.millState[j] = 0
      this.millHeld[j] = 0
      this.waitT[j] = wait
      this.idleT[j] = this.rng() * SCHOOL.millEvery[1]
      this.place(j)
      this.show(j, 0)
      this.facing(j, f)
    }
  }

  /**
   * A file going home whose every child stopped in line at the end of its walkway (it cannot walk off there:
   * the end is seen) waits there as a group waits, milling (SCHOOL.homeWait), instead of standing on one frame
   * (revision: Takayama 9:33, three children 29–34 s unchanged in view). restOver walks it off once the end is
   * out of view.
   */
  private homeRest(f: StreetFrame) {
    for (let i = 0; i < this.cap; i++) {
      if (this.kind[i] !== WALK || this.kid[i] !== 1 || !this.home[i] || !this.endStop[i]) continue
      const id = this.grp[i]
      let all = true
      for (let j = 0; j < this.cap && all; j++) if (this.kind[j] === WALK && this.grp[j] === id && (j < i || !this.endStop[j])) all = false
      if (!all) continue
      const wait = SCHOOL.homeWait[0] + (SCHOOL.homeWait[1] - SCHOOL.homeWait[0]) * this.rng()
      this.restAtEnd(id, 0, wait, f)
      for (let j = 0; j < this.cap; j++) if (this.grp[j] === id) this.endStop[j] = 0
    }
  }

  /** A file waiting at the end of its walkway (restAtEnd), its wait over and every child at its place, walks back. */
  private restOver(f: StreetFrame) {
    for (let i = 0; i < this.cap; i++) {
      if (this.kind[i] !== STAND || this.rest[i] !== 1 || this.waitT[i] > 0) continue
      const id = this.grp[i]
      let ready = true
      for (let j = 0; j < this.cap && ready; j++) {
        if (this.kind[j] < 0 || this.grp[j] !== id) continue
        if (j < i || this.millState[j] !== 0 || this.waitT[j] > 0 || this.aside[j] !== 0) ready = false
      }
      if (!ready) continue
      // A file going home that rests at the end it could not walk off (homeRest) waits on, milling, while that end
      // is seen; out of view, it walks on and off it.
      if (this.home[i]) {
        this.runPoint(this.run[i], this.dir[i] > 0 ? this.hi(i) : this.lo(i))
        if (this.inView(f, this.qx, this.qy, this.qz)) {
          const wait = SCHOOL.homeWait[0] + (SCHOOL.homeWait[1] - SCHOOL.homeWait[0]) * this.rng()
          for (let j = 0; j < this.cap; j++) if (this.kind[j] >= 0 && this.grp[j] === id) this.waitT[j] = wait
          continue
        }
      }
      for (let j = 0; j < this.cap; j++) {
        if (this.kind[j] < 0 || this.grp[j] !== id) continue
        this.kind[j] = WALK
        this.rest[j] = 0
        // (Going home it walks on to the end nobody sees, fileDepartures; else back the way it came.)
        if (!this.home[j]) this.dir[j] = -this.dir[j] as -1 | 1
        this.turnedT[j] = 0
        this.showWalk(j)
        this.facing(j, f)
      }
    }
  }

  /** The aside bits (StreetSpots.aside) at point `p` of run `run`: both spots it lies between must allow the step. */
  private asideAt(run: number, p: number): number {
    const s = this.spots
    const start = s.runStart[run]
    const len = s.runLength[run]
    const c = Math.min(Math.max(p, 0), len - 1)
    const k0 = Math.floor(c)
    const k1 = Math.min(len - 1, k0 + 1)
    return s.aside[start + k0] & s.aside[start + k1]
  }

  /**
   * With life: an adult near a file of children on its walkway steps aside
   * (STREET_LIFE.sideStep, eased at sideRate — a stander, a stopped walker
   * and a waiting one are placed again here, never more than sideRate·dt a
   * frame) to a side the plan validated for that spot (StreetSpots.aside:
   * no wall, rail, field or board sightline). A walker with a child ahead of
   * it waits there until the file has passed; one that would walk out of its
   * validated side waits too. Where neither side is free the adult stays and
   * the file coming at it turns round: nobody walks through a file.
   */
  private makeWay(f: StreetFrame) {
    const sp = this.spots
    let n = 0
    // (The children waiting together, SCHOOL.gather*, are in the way too: they stand on their walkway.)
    for (let j = 0; j < this.cap; j++) {
      if ((this.kind[j] !== WALK && this.kind[j] !== STAND) || this.kid[j] !== 1) continue
      this.kidScratch[n++] = j
      if (this.kidTurnT[j] > 0) this.kidTurnT[j] -= f.dt
    }
    // (kidCloser reads them from here, through holdOver: nobody becomes or stops being a child in between.)
    this.kidN = n
    this.hold.fill(0)
    let crossers = false
    let landing = false
    for (let q = 0; q < n; q++) {
      if (this.crossing[this.kidScratch[q]]) crossers = true
      if (this.toRun[this.kidScratch[q]] >= 0) landing = true
    }
    const near2 = STREET_LIFE.sideNear * STREET_LIFE.sideNear
    const rate = STREET_LIFE.sideRate * f.dt
    const step = STREET_LIFE.sideStep
    let grouped = false
    for (let i = 0; i < this.cap; i++) {
      const k = this.kind[i]
      if ((k !== WALK && k !== STAND) || this.kid[i] === 1 || !this.gait[i]) continue
      const spot = k === STAND ? this.spot[i] : -1
      const run = k === WALK ? this.run[i] : spot >= 0 ? sp.run[spot] : this.run[i]
      if (run < 0) continue
      // Where i is along its walkway (a stander on its own spot, else its position).
      const pi = spot >= 0 ? spot - sp.runStart[run] : this.pos[i]
      const bits = spot >= 0 ? sp.aside[spot] : this.asideAt(run, pi)
      let near = -1
      let nearD = near2
      let ahead = false
      // A child coming at i from below its position along the walkway, and one from above: i is between two files.
      let fromLo = false
      let fromHi = false
      for (let q = 0; q < n; q++) {
        const j = this.kidScratch[q]
        if (this.run[j] !== run) continue
        const dx = this.wx[j] - this.wx[i]
        const dz = this.wz[j] - this.wz[i]
        const d2 = dx * dx + dz * dz
        if (d2 >= near2) continue
        if (d2 < nearD) {
          nearD = d2
          near = j
        }
        // (A walker waits for a file to pass; children standing it walks past, aside.)
        if (k === WALK && this.kind[j] === WALK && (this.pos[j] - pi) * this.dir[i] > 0) ahead = true
        if (this.kind[j] !== WALK) continue
        if (this.pos[j] < pi && this.dir[j] > 0) fromLo = true
        else if (this.pos[j] > pi && this.dir[j] < 0) fromHi = true
      }
      // One sideways offset near the children: a swerve past someone (swerveStep) becomes its aside the moment a
      // child is in reach, so the step aside, kidCloser and kidRoom see where it really is (revision: a swerve frozen
      // through a wait was added to the step aside — 1.45 u off a 1 u side, and 0.90 u from a child).
      if (this.swerve[i] !== 0 && (near >= 0 || this.childNear(i, STREET_LIFE.sideNear))) {
        this.aside[i] += this.swerve[i]
        this.swerve[i] = 0
      }
      const a = this.aside[i]
      let want = 0
      if (near >= 0) {
        // A side another grown-up already keeps within a body of i (followGap along the walkway) is not free: two
        // stepping aside for one file went to one point (revision: a stander and a walker 0.03 u apart for 8 s at
        // Takayama 8:00, both waiting for the same file). It is the other side, or nowhere (noRoom).
        const free = bits & ~this.sideTaken(i, run, pi, a)
        // The side it already stands on while it holds; else towards the line where it is the street's front, else away.
        const at = spot >= 0 ? spot : sp.runStart[run] + Math.min(sp.runLength[run] - 1, Math.max(0, Math.floor(pi)))
        if (a > 0 && free & ASIDE_OUT) want = step
        else if (a < 0 && free & ASIDE_IN) want = -step
        else if (sp.front[at] && free & ASIDE_IN) want = -step
        else if (free & ASIDE_OUT) want = step
        else if (free & ASIDE_IN) want = -step
        else {
          // Nowhere to step aside (noRoom): the adult gets out of the file's way along the walkway, or the file
          // turns; it holds (or goes) as noRoom says. Whatever aside it had eases back.
          if (this.noRoom(f, i, k, run, pi, near, ahead, fromLo && fromHi)) continue
          ahead = false
        }
        if (ahead) this.hold[i] = 1
      }
      // A walker walking up to the spot a group setting off will step onto waits short of it, sideNear along
      // its walkway (revision: an adult waiting for the crossers stood 0.6 u from where the children landed);
      // one already nearer than arm's length to it (it arrived there) turns and walks away instead.
      if (k === WALK && !this.hold[i] && landing) {
        const st = sp.runStart[run]
        for (let q = 0; q < n && !this.hold[i]; q++) {
          const j = this.kidScratch[q]
          if (this.toRun[j] !== run) continue
          const ahead = (this.toSpot[j] - st - pi) * this.dir[i]
          if (ahead <= 0 || ahead * STREET.pitch >= STREET_LIFE.sideNear) continue
          if (ahead * STREET.pitch >= STREET.personal || this.pauseT[i] > 0) this.hold[i] = 1
          else if (this.grp[i] >= 0) this.turnGroup(this.grp[i])
          else this.dir[i] = -this.dir[i] as -1 | 1
          break
        }
      }
      // A group setting off crosses between walkways (SCHOOL.link*): a walker with one of its children crossing just
      // ahead waits for it to pass (the children do not wait for a waiting grown-up: crossHold).
      if (k === WALK && !this.hold[i] && crossers) {
        const len = sp.runLength[run]
        const kk = Math.min(len - 2, Math.max(0, Math.floor(pi)))
        const st = sp.runStart[run]
        const ux = len > 1 ? (sp.x[st + kk + 1] - sp.x[st + kk]) * this.dir[i] : 0
        const uz = len > 1 ? (sp.z[st + kk + 1] - sp.z[st + kk]) * this.dir[i] : 0
        for (let q = 0; q < n && !this.hold[i]; q++) {
          const j = this.kidScratch[q]
          if (!this.crossing[j]) continue
          const dx = this.wx[j] - this.wx[i]
          const dz = this.wz[j] - this.wz[i]
          if (dx * dx + dz * dz < near2 && dx * ux + dz * uz > 0) this.hold[i] = 1
        }
      }
      // A walker standing aside walks on only where that side still holds.
      // …and not into one kept on that side ahead of it: it waits a body behind (followGap). (Walking on aside, a
      // second walker came to the point where the first stood waiting for the file: 0.01 u for 20 s at Tokyo 8:00.)
      if (k === WALK && this.pauseT[i] <= 0 && !this.hold[i] && a !== 0) {
        const next = this.pos[i] + this.dir[i] * this.speed[i] * f.dt
        if (!(this.asideAt(run, next) & (a > 0 ? ASIDE_OUT : ASIDE_IN)) || this.keptAhead(i, run, next, a)) this.hold[i] = 1
      }
      // Never nearer a child than STREET_LIFE.kidRoom (revision: an adult walked through a group waiting at the end
      // of its walkway, 0.00 u): a step aside that would bring it nearer one is not taken yet, and a walker whose
      // next step would waits (and, past kidHoldMax, turns back: holdOver).
      const na = Math.abs(want - a) <= rate ? want : a + Math.sign(want - a) * rate
      if (na !== a && this.kidCloser(i, run, pi, na, pi, a)) want = a
      this.kidHold[i] = 0
      if (k === WALK && this.pauseT[i] <= 0 && !this.hold[i]) {
        const next = this.pos[i] + this.dir[i] * this.speed[i] * f.dt
        if (this.kidCloser(i, run, next, want === a ? a : na, pi, a)) {
          this.hold[i] = 1
          this.kidHold[i] = 1
        }
      }
      if (this.hold[i] && this.grp[i] >= 0) grouped = true
      const still = k === STAND || this.pauseT[i] > 0 || this.hold[i] === 1
      if (a === want) {
        // There: it stands again, its feet still — the shader's sway, facing the camera. (Waiting on the line, a
        // wait shows its look in the step. Stepped aside and kept there — a stop, a wait — it used to keep the last
        // frame of its steps: a stride held 2.4 s in view at Takayama 13:00, then a profile marking time.)
        if (this.easing[i]) {
          this.easing[i] = 0
          if (still && (!this.hold[i] || a !== 0)) {
            this.show(i, 0)
            this.setFlip(i, 1)
          }
        }
        continue
      }
      this.aside[i] = na
      this.asideMoved[i] = Math.abs(this.aside[i] - a)
      this.asideTick[i] = this.tick
      // A walker on its way is placed by the step; anyone still (a stander, a stop, a wait) is placed again here —
      // and steps there, its walk frames by the ground it covers (revision: adults slid 0.5–0.8 u sideways on one
      // frame at Yokohama and Nara).
      if (k === STAND) {
        if (spot >= 0) this.placeAtSpot(i, spot)
        else this.place(i)
      } else if (this.pauseT[i] > 0 || this.hold[i]) this.place(i)
      if (still) {
        this.cyc[i] += Math.abs(na - a) * this.fpu[i]
        if (this.cyc[i] > 4096) this.cyc[i] -= 4096
        this.easing[i] = 1
        this.showWalk(i)
      }
    }
    // People walking together wait as one — but for one just past the spot a group setting off steps onto: it
    // walks on, or the children would land at its feet (revision: 0.09 u).
    if (grouped) {
      for (let i = 0; i < this.cap; i++) {
        if (!this.hold[i] || this.grp[i] < 0 || this.kid[i] === 1) continue
        for (let j = 0; j < this.cap; j++) {
          if (j === i || this.hold[j] || this.kind[j] !== WALK || this.grp[j] !== this.grp[i]) continue
          if (landing && this.atLanding(j, n)) continue
          this.hold[j] = 1
        }
      }
    }
    this.holdOver(f)
  }

  /**
   * Nobody waits for ever (revision: behind a file stopped at the end of its walkway a grown-up stood 19–28 s on
   * one frame): a walker that has waited STREET_LIFE.kidHoldMax s without a break turns back, its company with it.
   */
  private holdOver(f: StreetFrame) {
    for (let i = 0; i < this.cap; i++) this.holdT[i] = this.kind[i] === WALK && this.hold[i] && this.kid[i] === 0 ? this.holdT[i] + f.dt : 0
    for (let i = 0; i < this.cap; i++) {
      if (this.holdT[i] <= STREET_LIFE.kidHoldMax) continue
      // Boxed (children within reach both ways: turning would hold it again at once): it does not turn on the spot
      // every kidHoldMax s (revision: Kamakura 15:00, 35 s of it). Out of view it goes; in view it keeps waiting,
      // alive (the shader's sway), stepped aside, and the children's group sets off past it (setOff).
      // Stepped aside for a file walking by it is not stuck: it waits the file out facing its way, as a grown-up
      // does, instead of turning on the spot every kidHoldMax s (revision: Fukuoka 7:30, a file of five passing at
      // a child's pace held one 12 s, turned three times).
      if (!this.kidHold[i] && Math.abs(this.aside[i]) >= STREET_LIFE.sideStep - 0.05 && this.fileGoingBy(i)) {
        this.holdT[i] = 0
        continue
      }
      if (this.kidHold[i] && this.boxed(i)) {
        const y = this.sink.offsets[(this.sink.base + i) * 3 + 1]
        if (!this.inView(f, this.wx[i], y, this.wz[i])) {
          this.logEvent(this.wx[i], y, this.wz[i])
          this.release(i)
          this.writes.left++
        } else this.holdT[i] = 0
        continue
      }
      const id = this.grp[i]
      if (id >= 0) {
        this.turnGroup(id)
        for (let j = 0; j < this.cap; j++) if (this.grp[j] === id) this.holdT[j] = 0
      } else {
        this.dir[i] = -this.dir[i] as -1 | 1
        this.holdT[i] = 0
      }
      this.facing(i, f)
    }
  }

  /**
   * The sides (ASIDE_OUT / ASIDE_IN) of walkway `run` at `pi` that another grown-up already keeps, stepped aside
   * within STREET_LIFE.followGap of it along the walkway (makeWay): the one farther out keeps it, the lower slot when
   * level — so of two stepping aside together exactly one does. `a`: i's own aside now.
   */
  private sideTaken(i: number, run: number, pi: number, a: number): number {
    const sp = this.spots
    const gap = STREET_LIFE.followGap / STREET.pitch
    let taken = 0
    for (let j = 0; j < this.cap; j++) {
      const aj = this.aside[j]
      if (aj === 0 || j === i || this.kid[j] === 1) continue
      const k = this.kind[j]
      if (k !== WALK && k !== STAND) continue
      const sj = k === STAND ? this.spot[j] : -1
      const rj = sj >= 0 ? sp.run[sj] : this.run[j]
      if (rj !== run) continue
      const pj = sj >= 0 ? sj - sp.runStart[rj] : this.pos[j]
      if (Math.abs(pj - pi) >= gap) continue
      const mine = aj > 0 ? (a > 0 ? a : 0) : a < 0 ? -a : 0
      const theirs = aj > 0 ? aj : -aj
      if (theirs > mine || (theirs === mine && j < i)) taken |= aj > 0 ? ASIDE_OUT : ASIDE_IN
    }
    return taken
  }

  /**
   * Walking on stepped aside (`a`), would walker i at `next` of `run` come within STREET_LIFE.followGap of a grown-up
   * ahead of it kept on its side — stepped aside there and still (standing, stopped or waiting), or walking its way
   * slower than it? (makeWay: then it waits.)
   */
  private keptAhead(i: number, run: number, next: number, a: number): boolean {
    const sp = this.spots
    const gap = STREET_LIFE.followGap / STREET.pitch
    const d = this.dir[i]
    for (let j = 0; j < this.cap; j++) {
      const aj = this.aside[j]
      if (j === i || aj === 0 || (aj > 0) !== (a > 0) || this.kid[j] === 1) continue
      const k = this.kind[j]
      if (k !== WALK && k !== STAND) continue
      const sj = k === STAND ? this.spot[j] : -1
      const rj = sj >= 0 ? sp.run[sj] : this.run[j]
      if (rj !== run) continue
      const pj = sj >= 0 ? sj - sp.runStart[rj] : this.pos[j]
      const ahead = (pj - this.pos[i]) * d
      if (ahead < 0 || (ahead === 0 && j > i) || (pj - next) * d >= gap) continue
      if (k === WALK && this.pauseT[j] <= 0 && !this.hold[j] && this.dir[j] === d && this.speed[j] >= this.speed[i]) continue
      return true
    }
    return false
  }

  /** Is a child of a file on the move (not resting, not waiting) within STREET_LIFE.sideNear of i (holdOver)? */
  private fileGoingBy(i: number): boolean {
    const r2 = STREET_LIFE.sideNear * STREET_LIFE.sideNear
    for (let j = 0; j < this.cap; j++) {
      if (this.kind[j] !== WALK || this.kid[j] !== 1 || this.rest[j] || this.crossWait[j] || this.speed[j] <= 0) continue
      if ((this.wx[j] - this.wx[i]) ** 2 + (this.wz[j] - this.wz[i]) ** 2 < r2) return true
    }
    return false
  }

  /** Would walker i's step the other way bring it within STREET_LIFE.kidRoom of a child too (holdOver)? */
  private boxed(i: number): boolean {
    const run = this.run[i]
    const back = this.pos[i] - this.dir[i] * Math.max(this.speed[i], 0.5 / STREET.pitch) * 0.25
    return this.kidCloser(i, run, back, this.aside[i], this.pos[i], this.aside[i])
  }

  /**
   * Would adult i, at `p` of walkway `run` and `aside` off it, be within STREET_LIFE.kidRoom of a child (not of
   * its own file: a teacher), and nearer it than where it is now (`p0`, `a0`)? Moving away is always allowed.
   */
  private kidCloser(i: number, run: number, p: number, aside: number, p0: number, a0: number): boolean {
    // The children are makeWay's (kidScratch[0…kidN)): no child in the reach, nothing to come nearer to.
    if (this.kidN === 0) return false
    this.runPoint(run, p)
    if (aside !== 0) this.stepAside(run, p, aside)
    const x = this.qx
    const z = this.qz
    const r2 = STREET_LIFE.kidRoom * STREET_LIFE.kidRoom
    // Where it is now only matters for a child within kidRoom of where it would be: asked only then.
    let x0 = 0
    let z0 = 0
    let now = false
    for (let q = 0; q < this.kidN; q++) {
      const j = this.kidScratch[q]
      const dx = this.wx[j] - x
      const dz = this.wz[j] - z
      const d2 = dx * dx + dz * dz
      if (d2 >= r2) continue
      if (this.kind[j] < 0 || this.kid[j] !== 1 || this.teacher[j] === 1 || this.grp[j] === this.grp[i] && this.grp[i] >= 0) continue
      if (!now) {
        this.runPoint(run, p0)
        if (a0 !== 0) this.stepAside(run, p0, a0)
        x0 = this.qx
        z0 = this.qz
        now = true
      }
      if (d2 < (this.wx[j] - x0) ** 2 + (this.wz[j] - z0) ** 2 - 1e-6) return true
    }
    return false
  }

  /** Is a grown-up (not a teacher in a file) within `r` of child i? */
  /**
   * Where the rank-th of a file stopped at its walkway's end (`end`, walking `dir`) stands: each SCHOOL.endGap from
   * the one ahead in a straight line, not along the walkway (revision: on a bend before Ginza's end, 0.53 u apart).
   */
  private endLimit(run: number, end: number, dir: number, rank: number): number {
    let p = end
    const g2 = SCHOOL.endGap * SCHOOL.endGap
    const step = SCHOOL.endGap / STREET.pitch / 16
    for (let r = 0; r < rank; r++) {
      this.runPoint(run, p)
      const ax = this.qx
      const az = this.qz
      let q = p - dir * (SCHOOL.endGap / STREET.pitch)
      for (let k = 0; k < 16; k++) {
        this.runPoint(run, q)
        if ((this.qx - ax) ** 2 + (this.qz - az) ** 2 >= g2) break
        q -= dir * step
      }
      p = q
    }
    return p
  }

  /** Would child i at (x, z) be nearer than now to a grown-up within r of it? */
  private nearerAdult(i: number, x: number, z: number, r: number): boolean {
    const r2 = r * r
    for (let j = 0; j < this.cap; j++) {
      if (this.kind[j] < 0 || this.kind[j] === BIKE || this.kid[j] === 1) continue
      const now = (this.wx[j] - this.wx[i]) ** 2 + (this.wz[j] - this.wz[i]) ** 2
      if (now < r2 && (this.wx[j] - x) ** 2 + (this.wz[j] - z) ** 2 < now) return true
    }
    return false
  }

  private adultNear(i: number, r: number): boolean {
    const r2 = r * r
    for (let j = 0; j < this.cap; j++) {
      if (this.kind[j] < 0 || this.kind[j] === BIKE || this.kid[j] === 1) continue
      if ((this.wx[j] - this.wx[i]) ** 2 + (this.wz[j] - this.wz[i]) ** 2 < r2) return true
    }
    return false
  }

  /** Is walker j within arm's length, along its walkway, of the spot a group setting off steps onto (kidScratch[0…n))? */
  private atLanding(j: number, n: number): boolean {
    const st = this.spots.runStart[this.run[j]]
    for (let q = 0; q < n; q++) {
      const c = this.kidScratch[q]
      if (this.toRun[c] === this.run[j] && Math.abs(this.toSpot[c] - st - this.pos[j]) * STREET.pitch < STREET.personal) return true
    }
    return false
  }

  /**
   * An adult `i` (kind `k`, at `pi` of walkway `run`) with a file's child
   * `near` within reach and no validated side to step to. Nobody walks
   * through the file and nobody turns every frame:
   *  - a walker the file comes at head-on turns and walks the file's way, a
   *    little quicker than the children (if its walkway leaves it room to);
   *    one the file catches up from behind quickens likewise; one walking up
   *    behind the file waits (`ahead`);
   *  - a stander, or a walker with no room left: out of view it goes; in view
   *    it stays (a walker waits) and the file coming at it turns round, its
   *    head first — once, not again for SCHOOL.turnCool.
   * True when `i` was released.
   */
  private noRoom(f: StreetFrame, i: number, k: number, run: number, pi: number, near: number, ahead: boolean, between: boolean): boolean {
    const kd = this.dir[near]
    const still = this.kind[near] !== WALK
    const coming = !still && (pi - this.pos[near]) * kd > 0
    const quick = this.speed[near] + 0.05 / STREET.pitch
    if (k === WALK && !between) {
      if (still) {
        // Children waiting together in its way: it turns back (the end of its walkway for it).
        if ((this.pos[near] - pi) * this.dir[i] > 0) {
          if (this.grp[i] >= 0) this.turnGroup(this.grp[i])
          else this.dir[i] = -this.dir[i] as -1 | 1
        }
        return false
      }
      if (!coming) {
        if (ahead) this.hold[i] = 1
        return false
      }
      const len = this.spots.runLength[run]
      const room = kd > 0 ? len - 1 - pi : pi
      if (room >= 1) {
        // (A walker stopped a moment walks on.)
        if (this.pauseT[i] > 0) {
          this.pauseT[i] = 0
          this.showWalk(i)
        }
        if (this.dir[i] !== kd) {
          if (this.grp[i] >= 0) this.turnGroup(this.grp[i])
          else this.dir[i] = kd as -1 | 1
        }
        if (this.speed[i] < quick) this.speed[i] = quick
        if (this.grp[i] >= 0) for (let j = 0; j < this.cap; j++) if (this.grp[j] === this.grp[i] && this.kind[j] === WALK && this.speed[j] < quick) this.speed[j] = quick
        return false
      }
    }
    const y = this.sink.offsets[(this.sink.base + i) * 3 + 1]
    if (!this.inView(f, this.wx[i], y, this.wz[i])) {
      this.logEvent(this.wx[i], y, this.wz[i])
      this.release(i)
      this.writes.left++
      return true
    }
    if (k === WALK) this.hold[i] = 1
    if (coming) this.turnFile(near, f)
    // Between two files: the other one turns too.
    if (between) {
      const near2 = STREET_LIFE.sideNear * STREET_LIFE.sideNear
      for (let j = 0; j < this.cap; j++) {
        if (this.kind[j] !== WALK || this.kid[j] !== 1 || this.run[j] !== run || this.grp[j] === this.grp[near]) continue
        const dx = this.wx[j] - this.wx[i]
        const dz = this.wz[j] - this.wz[i]
        if (dx * dx + dz * dz < near2 && (pi - this.pos[j]) * this.dir[j] > 0) this.turnFile(j, f)
      }
    }
    return false
  }

  /** Child j's file turns round (a grown-up it cannot pass), unless it did a moment ago (SCHOOL.turnCool; SCHOOL.turnAgain: then it waits). */
  private turnFile(j: number, f: StreetFrame) {
    if (this.kidTurnT[j] > 0) return
    const id = this.grp[j]
    if (this.settingOff(id)) return
    // Turned less than SCHOOL.turnAgain ago: it waits here instead, as at an end (revision: Takayama, a file
    // shuttled every 5 s between two grown-ups standing 12 u apart on its walkway).
    let since = Infinity
    for (let q = 0; q < this.cap; q++) if (this.kind[q] === WALK && this.grp[q] === id && this.turnedT[q] < since) since = this.turnedT[q]
    if (since < SCHOOL.turnAgain) {
      this.restAtEnd(id, 0, SCHOOL.turnAgain - since, f)
      return
    }
    for (let q = 0; q < this.cap; q++) {
      if (this.kind[q] !== WALK || this.grp[q] !== id) continue
      this.dir[q] = -this.dir[q] as -1 | 1
      this.kidTurnT[q] = SCHOOL.turnCool
      this.turnedT[q] = 0
    }
  }

  /** With life: this frame's people by the spot they are at (spotHead / spotNext), for follow and swerveStep. */
  private listWalkers() {
    // (Only the heads last frame set are cleared: the spots are thousands, the people a hundred.)
    for (let q = 0; q < this.spotUsedN; q++) this.spotHead[this.spotUsed[q]] = -1
    this.spotUsedN = 0
    const kind = this.kind
    const head = this.spotHead
    const next = this.spotNext
    for (let i = 0; i < this.cap; i++) {
      const k = kind[i]
      if (k < 0 || k === BIKE || this.toRun[i] >= 0) continue
      let b = k === STAND ? this.spot[i] : -1
      if (b < 0) {
        const r = this.run[i]
        if (r < 0) continue
        // (pos ≥ 0 on its walkway: truncation is its floor.)
        const top = this.runLengthOf[r] - 1
        const at = this.pos[i] | 0
        b = this.runStartOf[r] + (at > top ? top : at < 0 ? 0 : at)
      }
      if (head[b] < 0) this.spotUsed[this.spotUsedN++] = b
      next[i] = head[b]
      head[b] = i
    }
    // Who has company within a spot of its own (two at its spot, or anyone at the next one either side): only they
    // can follow or pass anybody — the rest, most of the street, skip passBy. (A next spot of the following walkway
    // only makes the look happen for nothing.)
    const last = head.length - 1
    for (let q = 0; q < this.spotUsedN; q++) {
      const b = this.spotUsed[q]
      const h = head[b]
      const company = next[h] >= 0 || (b > 0 && head[b - 1] >= 0) || (b < last && head[b + 1] >= 0) ? 1 : 0
      for (let j = h; j >= 0; j = next[j]) this.hasCompany[j] = company
    }
  }

  /**
   * Grown-up walker i passing somebody on its walkway — one coming the other way, or one still (standing, stopped,
   * waiting) — keeps to its side (STREET_LIFE.swerve, eased at sideRate, to a side the plan validated) while they
   * are within swerveNear along it, and eases back after: two people pass, they do not walk through each other.
   * Not with a child within sideNear (makeWay and kidRoom are the children's rules).
   */
  private swerveStep(i: number, f: StreetFrame) {
    let want = 0
    // (Who it meets, passBy found as it stepped: 0 nobody to pass, 1 one coming the other way, 2 one still.)
    const meet = this.meetNow
    if (meet > 0 && this.aside[i] === 0 && this.pauseT[i] <= 0 && !this.hold[i]) {
      const d = this.dir[i]
      if (meet > 0 && !(this.kidN > 0 && this.childNear(i, STREET_LIFE.sideNear))) {
        // Its own side by its way (the one coming keeps to the other, and where its side is not free it keeps
        // the line: one of the two a body aside is enough). Past one still, either side.
        // (Free here and where it will be when back on the line, easing at sideRate: it never walks into a
        // stretch with its side taken — a wall, a rail, a board's sightline.)
        const back = this.pos[i] + d * this.speed[i] * (STREET_LIFE.swerve / STREET_LIFE.sideRate)
        const bits = this.asideAt(this.run[i], this.pos[i]) & this.asideAt(this.run[i], back)
        const first = d > 0 ? ASIDE_OUT : ASIDE_IN
        if (bits & first) want = d > 0 ? STREET_LIFE.swerve : -STREET_LIFE.swerve
        else if (meet === 2 && bits & (first === ASIDE_OUT ? ASIDE_IN : ASIDE_OUT)) want = d > 0 ? -STREET_LIFE.swerve : STREET_LIFE.swerve
      }
    }
    const a = this.swerve[i]
    if (a === want) return
    // (Eased with what makeWay moved it aside this frame: together never faster than sideRate.)
    const rate = STREET_LIFE.sideRate * f.dt - (this.asideTick[i] === this.tick ? this.asideMoved[i] : 0)
    if (rate <= 0) return
    this.swerve[i] = Math.abs(want - a) <= rate ? want : a + Math.sign(want - a) * rate
  }

  /** A child (kidScratch[0…kidN)) within `r` of slot i? */
  private childNear(i: number, r: number): boolean {
    const r2 = r * r
    for (let q = 0; q < this.kidN; q++) {
      const j = this.kidScratch[q]
      if (this.kind[j] < 0 || this.kid[j] !== 1) continue
      if ((this.wx[j] - this.wx[i]) ** 2 + (this.wz[j] - this.wz[i]) ** 2 < r2) return true
    }
    return false
  }

  /**
   * Grown-up walker i, at `was` on its walkway and stepping to `p`, among the people of the spots around it (one
   * look for both): if one walking its way is ahead of it (on its way, not stopped, waiting or stepped aside), no
   * nearer than STREET_LIFE.followGap behind it (never backwards) — it follows; and whom it meets within
   * swerveNear (meetNow, for swerveStep: one coming the other way, or one still that has not stepped aside — the
   * children are makeWay's). Someone still is passed as published (a moment), aside; one coming the other way
   * crossed, each to its side.
   */
  private passBy(i: number, was: number, p: number): number {
    const d = this.dir[i]
    const gap = STREET_LIFE.followGap / STREET.pitch
    const near = STREET_LIFE.swerveNear / STREET.pitch
    const step = (p - was) * d
    const ai = this.aside[i]
    const gi = this.grp[i]
    // The spots whose people can be within reach: the one at or below it and the two around (a reach under a spot
    // less a frame's step — swerveNear, followGap — and the people listed before they stepped, under a hundredth
    // of a spot ago). Every one listed there is on i's walkway: a stander stands at its spot, `along` that spot
    // less the start.
    const r = this.run[i]
    const st = this.runStartOf[r]
    const top = this.runLengthOf[r] - 1
    const at = was | 0
    const k0 = at > top ? top : at < 0 ? 0 : at
    const lo = st + (k0 > 0 ? k0 - 1 : 0)
    const hi = st + (k0 < top ? k0 + 1 : top)
    // The nearest walking its way ahead of it (the one it follows: the nearest holds it most).
    let lead = -1
    let leadAhead = Infinity
    let meet = 0
    for (let b = lo; b <= hi; b++)
      for (let j = this.spotHead[b]; j >= 0; j = this.spotNext[j]) {
        const k = this.kind[j]
        const sj = k === STAND ? this.spot[j] : -1
        const ahead = ((sj >= 0 ? sj - st : this.pos[j]) - was) * d
        // (Out of reach first — most of the people listed are —, and i itself.)
        if (ahead < -0.15 || ahead > near || j === i || k < 0) continue
        const going = k === WALK && this.pauseT[j] <= 0 && !this.hold[j] && !this.crossWait[j]
        // (Level with it: the lower slot leads, so of two on one point exactly one waits.)
        // (On one line: within half a step aside of it. Two walking behind a file in lockstep, each a hair aside in
        // turn, 0.03 u — makeWay's first step — never followed each other: 0.00 u apart for 19 s at Nagoya 13:00.)
        if (going && ahead >= 0 && ahead < leadAhead && !(ahead === 0 && j > i) && this.dir[j] === d && Math.abs(this.aside[j] - ai) < STREET_LIFE.sideStep * 0.5) {
          lead = j
          leadAhead = ahead
        }
        if (meet === 2 || (gi >= 0 && this.grp[j] === gi) || this.kid[j] === 1 || this.teacher[j] === 1) continue
        if (!going ? this.aside[j] === 0 && this.swerve[j] === 0 : this.dir[j] !== d) meet = going ? 1 : 2
      }
    this.leadOf[i] = lead
    this.meetOf[i] = meet
    this.meetNow = meet
    const room = leadAhead - gap
    return lead < 0 || step <= room ? p : was + d * Math.max(0, room)
  }

  /**
   * The frame between two looks (passBy): walker i follows the one it found ahead of it last frame, if that one
   * still walks its way on its walkway, and meets whom it met.
   */
  private passByAgain(i: number, was: number, p: number): number {
    this.meetNow = this.meetOf[i]
    const j = this.leadOf[i]
    if (j < 0) return p
    const d = this.dir[i]
    if (this.kind[j] !== WALK || this.run[j] !== this.run[i] || this.dir[j] !== d || this.pauseT[j] > 0 || this.hold[j] || this.crossWait[j] || Math.abs(this.aside[j] - this.aside[i]) >= STREET_LIFE.sideStep * 0.5) return p
    const ahead = (this.pos[j] - was) * d
    if (ahead < 0 || (ahead === 0 && j > i)) return p
    const room = ahead - STREET_LIFE.followGap / STREET.pitch
    return (p - was) * d <= room ? p : was + d * Math.max(0, room)
  }

  /**
   * Would walker i, stopping a moment where the plan left no side free to pass it (StreetSpots.aside), be reached
   * before its stop is over by a grown-up walking its walkway at it — from behind, or coming the other way? Then it
   * walks on (step): nobody could pass it but through it (Takayama 13:00 in the game's plan, the cab standing: 13
   * pairs under 0.4 u for 5 s and more, all of them one walked through one stopped, in 300 cases of 68 s, seeds
   * 1401–1700; none with this). The window is the longest stop (pauseRural, pauseUrban) and a body. A pair or a
   * group coming counts like anyone. A child is not counted (kid is 1 for an outing's teachers too): a file coming
   * at one stopped where no side is free is makeWay's — noRoom ends the stop and it walks on ahead of the file,
   * quicker than the children —, so nobody walks through it either way.
   */
  private comingThrough(i: number): boolean {
    const run = this.run[i]
    if (this.asideAt(run, this.pos[i]) !== 0) return false
    // (The longest stop, rural or urban, and a body: whoever is nearer than that walks into it.)
    const longest = Math.max(STREET_LIFE.pauseRural[1], STREET_LIFE.pauseUrban[1])
    const body = STREET_LIFE.followGap / STREET.pitch
    for (let j = 0; j < this.cap; j++) {
      if (j === i || this.kind[j] !== WALK || this.run[j] !== run || this.kid[j] === 1) continue
      // How far i is ahead of j on j's way (spots): behind j, or level, it is not in j's way.
      const ahead = (this.pos[i] - this.pos[j]) * this.dir[j]
      if (ahead > 0 && ahead < this.speed[j] * longest + body) return true
    }
    return false
  }

  /** Nobody but slot i (a bicycle neither) within `r` of (x, z)? */
  private alone(i: number, x: number, z: number, r: number): boolean {
    const r2 = r * r
    for (let j = 0; j < this.cap; j++) {
      if (j === i || this.kind[j] < 0 || this.kind[j] === BIKE) continue
      if ((this.wx[j] - x) ** 2 + (this.wz[j] - z) ** 2 < r2) return false
    }
    return true
  }

  /** Is walkway `run` short (STREET_LIFE.narrowRun) with a spot the plan left no side free at (StreetSpots.aside)? */
  private narrowRun(run: number): boolean {
    const s = this.spots
    if (run < 0 || s.runLength[run] >= STREET_LIFE.narrowRun) return false
    for (let q = 0; q < s.runLength[run]; q++) if (s.aside[s.runStart[run] + q] === 0) return true
    return false
  }

  /** Is walker i between two spots of which one is the middle of a marked car park (STREET.lotEdge)? */
  private inWalkOnly(i: number): boolean {
    const s = this.spots
    const start = s.runStart[this.run[i]]
    const len = s.runLength[this.run[i]]
    const k = Math.min(len - 1, Math.max(0, Math.floor(this.pos[i])))
    return s.walkOnly[start + k] === 1 || s.walkOnly[start + Math.min(len - 1, k + 1)] === 1
  }

  /**
   * Two walkers in step within phaseRadius: the second takes a free phase,
   * or with none free it stops and stands — but in the middle of a marked
   * car park, where nobody stands, it leaves instead when nobody sees it go.
   * With life (GFX.npcLife) every walker's cycle runs at its own pace, so a
   * shared phase is a passing coincidence: a free one is taken if there is
   * one, and nobody stops for it. People walking together (a group, a file
   * of children) are left to their own phases.
   */
  private resolvePhases(f: StreetFrame) {
    const n = this.cap
    const r2 = STREET.phaseRadius * STREET.phaseRadius
    for (let i = 0; i < n; i++) {
      // A walker whose cycle runs by its own ground (gait: life, the children) is not in step with anyone for
      // long: a free phase only made its feet jump 1–3 frames (revision: ≈ 17 searches a frame, 6 jumps a second).
      if (this.kind[i] !== WALK || this.grp[i] >= 0 || this.gait[i]) continue
      for (let j = i + 1; j < n; j++) {
        if (this.kind[j] !== WALK || this.phase[j] !== this.phase[i] || this.grp[j] >= 0 || this.gait[j]) continue
        const dx = this.wx[j] - this.wx[i]
        const dz = this.wz[j] - this.wz[i]
        if (dx * dx + dz * dz >= r2) continue
        const ph = this.freePhase(j, this.wx[j], this.wz[j])
        if (ph >= 0) {
          this.phase[j] = ph
          this.sink.data[(this.sink.base + j) * 3 + 2] = ph / 7
        } else if (this.inWalkOnly(j) && !this.inView(f, this.wx[j], this.sink.offsets[(this.sink.base + j) * 3 + 1], this.wz[j])) {
          // In the middle of a marked car park nobody stands: out of view it leaves instead (an arrival elsewhere
          // takes the slot). In view it may not leave, so it stands as anywhere else, and leaves (step) the first
          // frame nobody sees it: walking on in step instead put thousands of pairs in step in the test drive.
          const y = this.sink.offsets[(this.sink.base + j) * 3 + 1]
          this.logEvent(this.wx[j], y, this.wz[j])
          this.release(j)
          this.writes.left++
          continue
        } else {
          // Nowhere to go in step: this one stops and stands (its idle cycle, not a walk frame).
          this.kind[j] = STAND
          this.spot[j] = -1
          this.sink.data[(this.sink.base + j) * 3 + 1] = STREET_MODE.idle
        }
        this.writes.dataDirty = true
      }
    }
  }
}
