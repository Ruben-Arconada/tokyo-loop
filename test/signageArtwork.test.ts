import test from 'node:test'
import assert from 'node:assert/strict'
import { mulberry32 } from '../src/game/Rng.ts'
import {
  ARTWORK_SEEDS,
  windowGridSeed,
  scuffedPanelSeed,
  makeWindowGridTexture,
  makePlatformTileTexture,
  makeRoofTileTexture,
  makeScuffedPanelTexture,
  makeBallastTexture,
  makeGroundTexture,
  makeTracksideWearTexture,
} from '../src/game/signage.ts'
import { installRecordingDocument } from './support/recordingCanvas.ts'

// ————————————————————————————————————————————————————————————————
// One seed per texture, and the proof that handing them out changed nothing.
//
// signage.ts used to run every maker off a single shared generator, so each
// texture's grain was a function of how many numbers everything built BEFORE
// it had drawn. That made the artwork hostage to build order: nobody could
// retire the facade grids or paint a texture on demand without re-graining the
// ballast, the ground and the cab behind everyone's back — and the world hash,
// which does not look at textures, would have said 8/8 throughout.
//
// The fix gives each texture the state that shared generator was in at the
// moment its maker used to be entered. Two things then need to stay true, and
// neither needs a browser:
//
//   1. THE NUMBERS. Each seed really is that state: a generator started from
//      it deals exactly what the shared one dealt from that point on.
//   2. THE PICTURE. The real makers, run against a canvas that records every
//      call, issue exactly the calls recorded from the old code at 5fd2cbf —
//      in the old build order, and in any other.
//
// (2) is what the old code cannot pass: shuffle the order and every digest
// moves. `__artworkHash()` in dev asks the same question of the real pixels.
//
// The digests were taken by running 5fd2cbf's signage.ts, unmodified but for
// a draw counter, through the very recorder this file uses (portable trig
// included — see test/support/recordingCanvas.ts for why that matters on CI).
//
// LIVING WITH THIS FILE
//   · You repainted a texture on purpose: its digest fails and the message
//     prints the new one. Paste it into `recorded`. Any OTHER texture failing
//     alongside it is the bug this file exists to catch.
//   · You retired a texture: delete its `live` block and its key in
//     ARTWORK_SEEDS, and KEEP its line with the dice. The old sequence did
//     pass through it, and everything after it started where it left off.
//   · You added a texture: give it a fresh literal seed. It has no place in
//     this replay — it was never part of the shared sequence.
// ————————————————————————————————————————————————————————————————

type Dice = (rnd: () => number) => void

/** The seed the whole module shared, and the step mulberry32's counter takes per draw. */
const LEGACY_SHARED_SEED = 0x516ea6
const MULBERRY32_STEP = 0x6d2b79f5

/**
 * mulberry32 keeps ONE 32-bit counter and bumps it by a constant on every
 * call; the output is a hash of the counter. So "the generator after n draws"
 * has a closed form, and that number is itself a seed that carries on from
 * there. This is the whole trick the per-texture seeds rest on.
 */
const sharedStateAfter = (draws: number): number => (LEGACY_SHARED_SEED + Math.imul(draws, MULBERRY32_STEP)) >>> 0

// How many numbers each maker took, as dice with no canvas attached. Most
// took a fixed count; the facade grid is the exception — one roll per window
// and two more if it comes up lit — so where the NEXT maker used to start
// depended on how the windows fell. That is why the replay has to roll them.
const fixed =
  (count: number): Dice =>
  (rnd) => {
    for (let i = 0; i < count; i++) rnd()
  }

const windowGrid =
  (cols: number, rows: number, litChance: number): Dice =>
  (rnd) => {
    for (let i = 0; i < cols * rows; i++) {
      if (rnd() < litChance) {
        rnd()
        rnd()
      }
    }
  }

const SCUFFED_PANEL = fixed(500 * 7)
const GROUND = fixed(260 * 4 + 1600 * 6)

interface LegacyStep {
  /** What the old build painted at this point in the sequence. */
  what: string
  /** The numbers it took from the shared generator. History: never changes. */
  dice: Dice
  /** Present while the texture still exists. */
  live?: {
    seed: number
    /** The call exactly as the game makes it — no seed named, so the maker has to find its own. */
    paint: () => unknown
    /** Digest of each canvas the OLD code painted for this call, recorded at 5fd2cbf. */
    recorded: string[]
  }
}

/**
 * Every random texture in the order Game's constructor reached it at 5fd2cbf:
 * City (six facades, the platform), Scenery (skyline, roofs), TrainConsist
 * (the body), the track bed (ballast, ground, embankment, wear), the cab.
 */
const LEGACY_BUILD_ORDER: LegacyStep[] = [
  {
    what: 'windowsBusiness',
    dice: windowGrid(12, 20, 0.42),
    live: {
      seed: ARTWORK_SEEDS.windowsBusiness,
      paint: () => makeWindowGridTexture(12, 20, { glass: '#6d7c92', facade: '#9aa4b2', litChance: 0.42, litColors: ['#eef3ff', '#dce8ff', '#fff6da'] }),
      recorded: ['256x256:6912944c0608910c', '256x256:62908efa87812ca0'],
    },
  },
  {
    what: 'windowsDowntown',
    dice: windowGrid(9, 15, 0.5),
    live: {
      seed: ARTWORK_SEEDS.windowsDowntown,
      paint: () => makeWindowGridTexture(9, 15, { glass: '#707684', facade: '#a09aa8', litChance: 0.5, litColors: ['#fff6da', '#ffe9b0', '#ffd2f0', '#c8f4ff'] }),
      recorded: ['256x256:e631a662748b06ed', '256x256:3e667e7534080e25'],
    },
  },
  {
    what: 'windowsShitamachi',
    dice: windowGrid(6, 10, 0.55),
    live: {
      seed: ARTWORK_SEEDS.windowsShitamachi,
      paint: () => makeWindowGridTexture(6, 10, { glass: '#7a6f60', facade: '#a89c8c', litChance: 0.55, litColors: ['#ffdf9e', '#ffe9b0', '#fff6da'] }),
      recorded: ['256x256:98d9dd9f2f10a8f1', '256x256:1c6a3fbd1d781954'],
    },
  },
  {
    what: 'windowsGreen',
    dice: windowGrid(6, 9, 0.4),
    live: {
      seed: ARTWORK_SEEDS.windowsGreen,
      paint: () => makeWindowGridTexture(6, 9, { glass: '#6f7c6c', facade: '#9aa694', litChance: 0.4, litColors: ['#ffe9b0', '#fff6da'] }),
      recorded: ['256x256:b266acf0f31c85b2', '256x256:0c3e71fecf8df462'],
    },
  },
  {
    what: 'windowsYouth',
    dice: windowGrid(8, 13, 0.52),
    live: {
      seed: ARTWORK_SEEDS.windowsYouth,
      paint: () => makeWindowGridTexture(8, 13, { glass: '#7a7090', facade: '#a49cb4', litChance: 0.52, litColors: ['#fff6da', '#ffb8e2', '#a5e8ff', '#ffe9b0'] }),
      recorded: ['256x256:c9a871fbf58deb8a', '256x256:511831dbd9d36480'],
    },
  },
  {
    what: 'windowsBay',
    dice: windowGrid(11, 18, 0.4),
    live: {
      seed: ARTWORK_SEEDS.windowsBay,
      paint: () => makeWindowGridTexture(11, 18, { glass: '#6c7e8e', facade: '#98a8b6', litChance: 0.4, litColors: ['#e2f0ff', '#fff6da', '#d0e6ff'] }),
      recorded: ['256x256:298120ce1983ad56', '256x256:7c7ee2b8edabf821'],
    },
  },
  {
    what: 'platformTile',
    dice: fixed(8 * 8),
    live: { seed: ARTWORK_SEEDS.platformTile, paint: () => makePlatformTileTexture(), recorded: ['256x256:bd13194a0d85a8bc'] },
  },
  {
    what: 'windowsSkyline',
    dice: windowGrid(10, 16, 0.45),
    live: {
      seed: ARTWORK_SEEDS.windowsSkyline,
      paint: () => makeWindowGridTexture(10, 16, { glass: '#4a5361', facade: '#565d68', litChance: 0.45 }),
      recorded: ['256x256:3b11ded7644ebced', '256x256:11e9e69542c3908e'],
    },
  },
  {
    what: 'roofTile',
    dice: fixed(9 * 13),
    live: { seed: ARTWORK_SEEDS.roofTile, paint: () => makeRoofTileTexture(), recorded: ['256x256:17c377624b32c6f2'] },
  },
  {
    what: 'trainBodyPanel',
    dice: SCUFFED_PANEL,
    live: { seed: ARTWORK_SEEDS.trainBodyPanel, paint: () => makeScuffedPanelTexture('#8fc31f'), recorded: ['256x256:6a58a1adb4212ac5'] },
  },
  {
    what: 'ballast',
    dice: fixed(2200 * 5),
    live: { seed: ARTWORK_SEEDS.ballast, paint: () => makeBallastTexture(), recorded: ['256x256:fea408ee031c2135', '256x256:a7d2609e33a548b2'] },
  },
  {
    what: 'groundPlane',
    dice: GROUND,
    live: { seed: ARTWORK_SEEDS.groundPlane, paint: () => makeGroundTexture(), recorded: ['1024x1024:2fe4d64a9b46c5d6'] },
  },
  {
    what: 'groundEmbankment',
    dice: GROUND,
    live: { seed: ARTWORK_SEEDS.groundEmbankment, paint: () => makeGroundTexture('embankment'), recorded: ['1024x1024:9385f46584a9e95b'] },
  },
  {
    what: 'tracksideWear',
    dice: fixed(240 * 4),
    live: { seed: ARTWORK_SEEDS.tracksideWear, paint: () => makeTracksideWearTexture(), recorded: ['256x256:49c34ecf7eea1476'] },
  },
  {
    what: 'cabWallPanel',
    dice: SCUFFED_PANEL,
    live: { seed: ARTWORK_SEEDS.cabWallPanel, paint: () => makeScuffedPanelTexture('#3d4440'), recorded: ['256x256:6a6e74a616e210e2'] },
  },
  {
    what: 'cabDarkPanel',
    dice: SCUFFED_PANEL,
    live: { seed: ARTWORK_SEEDS.cabDarkPanel, paint: () => makeScuffedPanelTexture('#272c28'), recorded: ['256x256:edbcd3887a31bdc2'] },
  },
]

/** The numbers the old sequence had dealt once the cab's last panel was done. */
const LEGACY_TOTAL_DRAWS = 45740

const canvases = installRecordingDocument()

/** Runs one maker and hands back the canvases it asked for — one, or two for a map with a companion. */
function painted(make: () => unknown) {
  const first = canvases.length
  make()
  return canvases.splice(first)
}

const digests = (make: () => unknown): string[] => painted(make).map((canvas) => canvas.digest())

function assertPaintsAsRecorded(steps: LegacyStep[], when: string) {
  let checked = 0
  for (const { what, live } of steps) {
    if (!live) continue
    const got = digests(live.paint)
    assert.deepEqual(
      got,
      live.recorded,
      `${what} (${when}) no longer issues the canvas calls recorded at 5fd2cbf — it painted ${JSON.stringify(got)}. ` +
        `If you repainted THIS texture on purpose, those are its new digests: put them in LEGACY_BUILD_ORDER. ` +
        `If you did not touch it, a maker is drawing from somebody else's sequence again.`,
    )
    checked++
  }
  assert.ok(checked > 0, 'nothing live left to check')
}

// ————— 1. The numbers —————

test('each seed is the state the shared generator was in when its maker used to start', () => {
  const shared = mulberry32(LEGACY_SHARED_SEED)
  let dealt = 0
  for (const { what, dice, live } of LEGACY_BUILD_ORDER) {
    const fromShared: number[] = []
    dice(() => {
      const v = shared()
      fromShared.push(v)
      return v
    })
    assert.ok(fromShared.length > 0, `${what} drew nothing — the replay is not exercising it`)

    if (live) {
      // Wrong by a single draw anywhere upstream and this is a different number.
      assert.equal(live.seed, sharedStateAfter(dealt), `${what}: the shared sequence had dealt ${dealt} numbers when this maker was entered`)
      // And not only as arithmetic: over the maker's whole appetite, a
      // generator started from that seed deals what the shared one dealt.
      const own = mulberry32(live.seed)
      const fromOwn: number[] = []
      dice(() => {
        const v = own()
        fromOwn.push(v)
        return v
      })
      assert.deepEqual(fromOwn, fromShared, `${what}: its own generator must resume the shared sequence`)
    }
    dealt += fromShared.length
  }
  // If this moves, the replay has drifted from the build it claims to
  // describe — a step was dropped instead of having its `live` block removed.
  assert.equal(dealt, LEGACY_TOTAL_DRAWS)
})

test('no two textures share a seed', () => {
  const seeds = Object.values(ARTWORK_SEEDS)
  assert.equal(new Set(seeds).size, seeds.length)
})

// ————— 2. The picture —————

test('in the old build order, every maker issues the canvas calls recorded at 5fd2cbf', () => {
  assertPaintsAsRecorded(LEGACY_BUILD_ORDER, 'old build order')
})

test('…and in any other order: a texture no longer depends on what was built before it', () => {
  // Backwards, then odd positions before even ones. With the shared generator
  // every one of these came out different — which is the bug.
  assertPaintsAsRecorded([...LEGACY_BUILD_ORDER].reverse(), 'built backwards')
  const odd = LEGACY_BUILD_ORDER.filter((_, i) => i % 2 === 1)
  const even = LEGACY_BUILD_ORDER.filter((_, i) => i % 2 === 0)
  assertPaintsAsRecorded([...odd, ...even], 'built interleaved')
})

test('painting a texture again gives the same texture, and the two grounds stay different', () => {
  // On demand means "possibly more than once": the second time must be the
  // first one again, not the next slice of somebody's sequence.
  assert.deepEqual(digests(() => makeTracksideWearTexture()), digests(() => makeTracksideWearTexture()))
  assert.deepEqual(digests(() => makeGroundTexture()), digests(() => makeGroundTexture('plane')))
  // The plane and the embankment lie side by side; their own grain is what
  // stops the seam reading as one stamp used twice.
  assert.notDeepEqual(digests(() => makeGroundTexture('plane')), digests(() => makeGroundTexture('embankment')))
})

// ————— 3. How a repeated maker finds its seed —————

test('the shapes and colours the game uses today resolve to their registered seeds', () => {
  assert.equal(windowGridSeed(12, 20), ARTWORK_SEEDS.windowsBusiness)
  assert.equal(windowGridSeed(9, 15), ARTWORK_SEEDS.windowsDowntown)
  assert.equal(windowGridSeed(6, 10), ARTWORK_SEEDS.windowsShitamachi)
  assert.equal(windowGridSeed(6, 9), ARTWORK_SEEDS.windowsGreen)
  assert.equal(windowGridSeed(8, 13), ARTWORK_SEEDS.windowsYouth)
  assert.equal(windowGridSeed(11, 18), ARTWORK_SEEDS.windowsBay)
  assert.equal(windowGridSeed(10, 16), ARTWORK_SEEDS.windowsSkyline)
  assert.equal(scuffedPanelSeed('#8fc31f'), ARTWORK_SEEDS.trainBodyPanel)
  assert.equal(scuffedPanelSeed('#3d4440'), ARTWORK_SEEDS.cabWallPanel)
  assert.equal(scuffedPanelSeed('#272c28'), ARTWORK_SEEDS.cabDarkPanel)
  // A hex colour is the same colour in either case.
  assert.equal(scuffedPanelSeed('#8FC31F'), ARTWORK_SEEDS.trainBodyPanel)
})

test('an unregistered shape or colour still gets a fixed seed of its own', () => {
  const registered = new Set<number>(Object.values(ARTWORK_SEEDS))
  const grid = windowGridSeed(7, 11)
  assert.equal(grid, windowGridSeed(7, 11), 'the same shape must always paint the same windows')
  assert.notEqual(grid, windowGridSeed(11, 7))
  assert.ok(!registered.has(grid))
  const panel = scuffedPanelSeed('#123456')
  assert.equal(panel, scuffedPanelSeed('#123456'))
  assert.notEqual(panel, scuffedPanelSeed('#123457'))
  assert.ok(!registered.has(panel))
  // The two makers hash under different prefixes: a key one of them could
  // produce must not hand the other the same grain.
  assert.notEqual(windowGridSeed(7, 11), scuffedPanelSeed('7x11'))
})

test('a caller can name the seed, and it wins over the lookup', () => {
  // Re-tinting a panel changes the key it is looked up by. Passing the old
  // seed is how its scratches survive the new paint: everything after the
  // base fill (two lines: the colour, the rectangle) must be untouched.
  const [wall] = painted(() => makeScuffedPanelTexture('#3d4440'))
  const [retinted] = painted(() => makeScuffedPanelTexture('#4a5148', ARTWORK_SEEDS.cabWallPanel))
  const [looked] = painted(() => makeScuffedPanelTexture('#4a5148'))
  assert.notEqual(retinted.lines[0], wall.lines[0])
  assert.deepEqual(retinted.lines.slice(2), wall.lines.slice(2))
  assert.notDeepEqual(looked.lines.slice(2), wall.lines.slice(2))

  // Same for a facade: the seed decides which windows are lit, so the same
  // grid under two seeds is two different evenings.
  const lit = (seed?: number) => painted(() => makeWindowGridTexture(12, 20, { litChance: 0.42, seed }))[1].lines
  assert.deepEqual(lit(ARTWORK_SEEDS.windowsBusiness), lit())
  assert.notDeepEqual(lit(ARTWORK_SEEDS.windowsBay), lit())
})
