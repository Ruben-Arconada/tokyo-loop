import type { GfxFlags } from './gfxFlags.ts'

// Built once, in output space. The same curve must follow the haze on the
// terrain and the horizon blend on the dome, or distant hills get a rim.
// The c(1-c) envelope pins black and white. For neutral mid-grey the three
// channel curves shift by about +8, +2, -3 display levels respectively.
export function filmFragment(mode: GfxFlags['film']): string {
  if (mode === 'off') return ''
  // Interleaved gradient noise (Jimenez), fixed to the screen. One value
  // for all three channels, at most ±1.5 levels at middle grey.
  const grain = mode === 'grain' ? /* glsl */ `
    float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    grade += grain * 0.047;` : ''
  return /* glsl */ `
  {
    vec3 c = clamp(gl_FragColor.rgb, 0.0, 1.0);
    float y = dot(c, vec3(0.24, 0.68, 0.08));
    vec3 grade = c * vec3(0.50, 0.22, 0.46) + y * vec3(-0.06, 0.08, -0.32) - vec3(0.10, 0.12, 0.11);${grain}
    gl_FragColor.rgb = c + c * (1.0 - c) * grade;
  }`
}

// Three includes fog_fragment after output conversion even on fog-free
// materials, e.g. Fuji. Skip glass, additive lights, the unlit desk and
// linear RoomEnvironment renders (including after GL context restore).
export function installFilmLook(chunks: { fog_fragment: string }, fragment: string): void {
  if (!fragment || chunks.fog_fragment.includes(fragment)) return
  chunks.fog_fragment += /* glsl */ `
#if defined(OPAQUE) && (defined(USE_FOG) || defined(TONE_MAPPING))
${fragment}
#endif
`
}
