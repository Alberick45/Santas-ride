// Snow that settles over time: whitened surfaces, kerbside drifts and snowmen.
import * as THREE from 'three';
import { fx } from './fx.js';
import { ROADS } from './config.js';
import { model } from './kit.js';
import { makeRng } from './util.js';

const SECONDS_TO_FULL = 90;
const amount = { value: 0 };

/** Patch a material so upward-facing surfaces whiten in patches as snow settles. */
function addSnow(material, rate) {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.snowAmount = amount;
    shader.vertexShader = 'varying vec3 vSnowPos; varying vec3 vSnowN;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vSnowPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
       vSnowN = normalize(mat3(modelMatrix) * objectNormal);`,
    );
    shader.fragmentShader = `uniform float snowAmount; varying vec3 vSnowPos; varying vec3 vSnowN;
      float snowHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float snowNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(snowHash(i), snowHash(i + vec2(1, 0)), f.x), mix(snowHash(i + vec2(0, 1)), snowHash(i + 1.0), f.x), f.y); }
      ` + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       float patchy = snowNoise(vSnowPos.xz * 0.35) * 0.65 + snowNoise(vSnowPos.xz * 1.7) * 0.35;
       // road level clears slower than roofs and earth
       float settle = snowAmount * ${rate.toFixed(2)};
       float cover = smoothstep(patchy - 0.12, patchy + 0.12, settle * 1.35 - 0.12)
         * smoothstep(0.35, 0.75, abs(vSnowN.y)) * step(0.001, snowAmount);
       diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.87, 0.95), cover * 0.93);`,
    );
  };
  material.customProgramCacheKey = () => `snow-${rate}-${previous.toString().length}`;
}

export function makeSnow(scene, town) {
  // give the town its own copy of the shared material so people and vehicles stay clean
  const townSolid = town.solidMat.clone();
  townSolid.userData.shared = true;
  const patched = new Set();
  town.root.traverse((o) => {
    if (!o.isMesh || !o.material.isMeshStandardMaterial || o.userData.noSnow) return;
    if (o.material === town.solidMat) o.material = townSolid;
    if (o.material === town.windowMat || patched.has(o.material)) return;
    patched.add(o.material);
    addSnow(o.material, o.material === town.roadMat ? 0.7 : 1);
  });

  // drifts piled along the gutters
  const rng = makeRng(31);
  const drifts = model((b) => {
    ROADS.forEach((r, i) => {
      const vertical = r.d > r.w;
      const length = vertical ? r.d : r.w, half = (vertical ? r.w : r.d) / 2;
      for (let a = -length / 2 + 2; a < length / 2; a += 2.6) for (const side of [-1, 1]) {
        const across = side * (half + 0.6 + rng.range(-0.2, 0.3));
        const x = vertical ? r.x + across : r.x + a, z = vertical ? r.z + a : r.z + across;
        if (town.onRoad(x, z, 1.2, i)) continue;
        const long = rng.range(1.1, 1.9);
        b.ball(1, 0xdfe8f5, [x, 0, z], { s: [vertical ? 0.55 : long, rng.range(0.18, 0.42), vertical ? long : 0.55] }, 8);
      }
    });
  }, { cast: false });
  drifts.visible = false;
  scene.add(drifts);

  const snowmen = [[8.5, 14], [-14, -8.5], [-30, 9], [36, 36], [-36, -35], [12, -36]].map(([x, z]) => {
    const g = model((b) => {
      b.ball(0.75, 0xeef4ff, [0, 0.6, 0], undefined, 14);
      b.ball(0.52, 0xeef4ff, [0, 1.6, 0], undefined, 14);
      b.ball(0.34, 0xeef4ff, [0, 2.3, 0], undefined, 12);
      b.cone(0.07, 0.4, 0xf28a1c, [0, 2.3, 0.45], { r: [Math.PI / 2, 0, 0] });
      for (const s of [-1, 1]) {
        b.ball(0.05, 0x111111, [s * 0.12, 2.42, 0.29]);
        b.cyl(0.035, 0.035, 0.9, 0x5a3a22, [s * 0.8, 1.75, 0], { r: [0, 0, -s * 1.0] });
      }
      b.torus(0.33, 0.1, 0x1f8a4c, [0, 2.02, 0], { r: [Math.PI / 2, 0, 0] });
      b.cone(0.3, 0.55, 0xc92a22, [0, 2.8, 0], { r: [0, 0, 0.2] });
      b.ball(0.09, 0xffffff, [-0.06, 3.1, 0]);
    });
    g.position.set(x, 0, z);
    g.rotation.y = Math.atan2(-x, -z);
    g.visible = false;
    scene.add(g);
    return { g, down: false };
  });

  return {
    get amount() { return amount.value; },
    reset() {
      amount.value = 0;
      snowmen.forEach((s) => { s.down = false; });
    },
    /** player may be null in menus. Returns true when a snowman gets flattened. */
    update(dt, falling, player) {
      amount.value = falling ? Math.min(1, amount.value + dt / SECONDS_TO_FULL) : Math.max(0, amount.value - dt / 3);
      const a = amount.value;
      drifts.visible = a > 0.2;
      drifts.scale.y = Math.max(0.01, (a - 0.2) / 0.8);
      let smashed = false;
      for (const s of snowmen) {
        const grown = Math.min(1, (a - 0.35) / 0.4);
        s.g.visible = grown > 0 && !s.down;
        if (!s.g.visible) continue;
        s.g.scale.setScalar(0.3 + grown * 0.7);
        if (player && grown > 0.5 && Math.hypot(player.pos.x - s.g.position.x, player.pos.z - s.g.position.z) < 1.9) {
          s.down = true;
          smashed = true;
          fx.burst({ x: s.g.position.x, y: 1.4, z: s.g.position.z }, 0xdfeaff, 70, 7);
          fx.dust(s.g.position, 14, 0xffffff);
        }
      }
      return smashed;
    },
  };
}
