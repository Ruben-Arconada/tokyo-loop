import { InstancedBufferAttribute, type BoxGeometry, type InstancedMesh, type MeshStandardMaterial } from 'three'
import { APPROACH_BOARD_UNITS } from './approachCard.ts'
import { SLEEPER_PITCH } from './trackBed.ts'
import { SLEEPER_LOD } from './trackArcs.ts'

// The cab meets the 100 m plate when the orbit centre is 127.5 m back.
// Include the far end of the ±26 m guide and 44 m for the rear lens (36 m
// orbit, up to 39.2 m in the tunnel, plus height and grade). Tracking lead
// only moves the lens forward. Keep the distant LOD and regular boards fixed.
export const GUIDE_FULL = Math.ceil(APPROACH_BOARD_UNITS + 26 + 44)
export const GUIDE_END = 210
const GUIDE_FOCAL = Math.ceil(GUIDE_END * SLEEPER_LOD.showPx / SLEEPER_PITCH)
const ATTRIBUTE = 'aStopGuide'

// One shared zero for every ordinary arc and both passing sections. The
// divisor covers the whole loop, including runs longer than a main-line arc.
// Only a marked arc gets its own byte per sleeper. Three binds these attributes
// on the geometry, unlike instanceColor which belongs to each mesh.
export function prepareStopGuides(timber: BoxGeometry, count: number) {
  timber.setAttribute(ATTRIBUTE, new InstancedBufferAttribute(new Uint8Array(1), 1, false, count))
  return (arc: InstancedMesh, slot: number) => {
    if (arc.geometry === timber) {
      // Preserve the box type, parameters and groups for the two world hashes.
      // Share all vertex/index buffers, only the immutable guide stream differs.
      const geo = timber.clone()
      geo.setIndex(timber.index)
      geo.attributes = { ...timber.attributes }
      geo.setAttribute(ATTRIBUTE, new InstancedBufferAttribute(new Uint8Array(arc.count), 1))
      arc.geometry = geo
    }
    arc.geometry.getAttribute(ATTRIBUTE).setX(slot, 1)
  }
}

export function filteredArcFocal(focal: number, hasGuide: boolean) {
  return Math.max(hasGuide ? GUIDE_FOCAL : 175, focal * .5)
}

// The visible spacing of the ladder is the projection onto the bed, not
// the face-on pitch. The up column follows each grade, including the second
// track. Both sets of instance matrices are in world space, with unit Y.
export function filterSleepers(mat: MeshStandardMaterial) {
  const pitchFocal = { value: 0 }
  mat.onBeforeCompile = shader => {
    shader.uniforms.uPitchFocal = pitchFocal
    shader.vertexShader = 'uniform float uPitchFocal;\nattribute float aStopGuide;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 eye = cameraPosition - instanceMatrix[3].xyz;
  float d2 = max(1.0, dot(eye, eye));
  float px = uPitchFocal * abs(dot(eye, instanceMatrix[1].xyz)) / d2;
  float keep = smoothstep(1.35, 3.8, px);
  keep = max(keep, aStopGuide * (1.0 - smoothstep(${GUIDE_FULL ** 2}.0, ${GUIDE_END ** 2}.0, d2)));
  // Collapse the cross section into the matching mipmapped footprint.
  // No transparency, stochastic discard, extra texture or second draw.
  transformed.yz *= keep;
#endif`)
  }
  mat.customProgramCacheKey = () => 'sleeper-footprint-v3'
  return (focal: number) => { pitchFocal.value = SLEEPER_PITCH * focal }
}
