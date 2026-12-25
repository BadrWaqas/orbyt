import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from "maplibre-gl";

import { request } from "../data/request";

// Daylight on the Earth, seen from orbit.
//
// The map underneath is the Earth at night. This layer lays one picture of the same Earth by day
// over it, lit by a sun that keeps its place on the screen while the globe turns, so the
// continents come out of the night into a bright crescent at the lower right. It also draws the
// thin blue air along the limb. All of it is one picture on one sphere: a single draw call.
//
// It belongs to the view from orbit. Coming down it fades out, and past FADE_TO_ZOOM the layer
// draws nothing at all, so it costs nothing on a flight or close in.

export const DAYLIGHT_LAYER_ID = "daylight";
const DAY_IMAGE = "/img/earth-day.webp";
const FADE_FROM_ZOOM = 2.6;
const FADE_TO_ZOOM = 3.8;
const ARRIVE_MS = 900; // the crescent brightens over this long once its picture has loaded

// Where the sun stands, seen on the screen: to the right, down, and a little behind the Earth.
const SUN = normalise([0.8, -0.45, -0.05]);

const COLUMNS = 72;
const ROWS = 36;

const VERTEX = `#version 300 es
in vec3 a_at;
in vec2 a_uv;
uniform mat4 u_matrix;
out vec3 v_at;
out vec2 v_uv;
void main() {
  v_at = a_at;
  v_uv = a_uv;
  // A hair larger than the map's own sphere, so no dark line of the night Earth shows round it.
  gl_Position = u_matrix * vec4(a_at * 1.003, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_day;
uniform vec3 u_sun;
uniform vec3 u_eye;
uniform float u_daylight;
uniform float u_level;
in vec3 v_at;
in vec2 v_uv;
out vec4 color;
void main() {
  vec3 up = normalize(v_at);
  float facing = dot(up, normalize(u_eye - v_at));
  float sun = dot(up, u_sun);
  float day = smoothstep(-0.10, 0.42, sun) * u_daylight;
  vec3 ground = texture(u_day, v_uv).rgb * (0.55 + 0.75 * max(sun, 0.0));
  // Air: seen edge on it is thick, so it shows along the limb, and brightest where the sun is.
  // The last pixels of the globe turn into that air, so the outline melts into the light behind.
  float edge = 1.0 - clamp(facing, 0.0, 1.0);
  float air = edge * edge * edge;
  float rim = clamp(facing / max(fwidth(facing) * 1.5, 1e-5), 0.0, 1.0);
  float lit = smoothstep(-0.45, 0.65, sun);
  vec3 haze = mix(vec3(0.10, 0.24, 0.46), vec3(0.42, 0.70, 1.0), lit) * air * (0.30 + 0.75 * lit * u_daylight);
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  vec3 light = ground * day + haze * (1.0 - 0.4 * day) + noise / 255.0;
  vec3 brim = mix(vec3(0.05, 0.12, 0.25), vec3(0.55, 0.78, 1.0), smoothstep(-0.2, 0.7, sun) * u_daylight);
  color = vec4(mix(brim, max(light, 0.0), rim), mix(1.0, day, rim)) * u_level;
}`;

type Vec3 = [number, number, number];

function normalise([x, y, z]: Vec3): Vec3 {
  const n = Math.hypot(x, y, z);
  return [x / n, y / n, z / n];
}

/** The globe as MapLibre places it: a sphere of radius 1, longitude 0 toward z, north toward y. */
function sphere(): { points: Float32Array; triangles: Uint16Array } {
  const points = new Float32Array((COLUMNS + 1) * (ROWS + 1) * 5);
  const triangles = new Uint16Array(COLUMNS * ROWS * 6);
  let p = 0;
  let t = 0;
  for (let row = 0; row <= ROWS; row++) {
    const lat = Math.PI * (0.5 - row / ROWS);
    for (let column = 0; column <= COLUMNS; column++) {
      const lng = Math.PI * ((2 * column) / COLUMNS - 1);
      points.set(
        [Math.sin(lng) * Math.cos(lat), Math.sin(lat), Math.cos(lng) * Math.cos(lat), column / COLUMNS, row / ROWS],
        p,
      );
      p += 5;
      if (row < ROWS && column < COLUMNS) {
        const a = row * (COLUMNS + 1) + column;
        const b = a + COLUMNS + 1;
        triangles.set([a, b, a + 1, a + 1, b, b + 1], t);
        t += 6;
      }
    }
  }
  return { points, triangles };
}

/** The sun and the camera in the globe's own axes, for where the camera is now. */
function sight(map: MapLibreMap): { sun: Vec3; eye: Vec3 } {
  const { lng, lat } = map.getCenter();
  const [l, f] = [(lng * Math.PI) / 180, (lat * Math.PI) / 180];
  const bearing = (map.getBearing() * Math.PI) / 180;
  const pitch = (map.getPitch() * Math.PI) / 180;
  const out: Vec3 = [Math.sin(l) * Math.cos(f), Math.sin(f), Math.cos(l) * Math.cos(f)];
  const east: Vec3 = [Math.cos(l), 0, -Math.sin(l)];
  const north: Vec3 = [-Math.sin(l) * Math.sin(f), Math.cos(f), -Math.cos(l) * Math.sin(f)];
  const mix = (a: number, b: number, c: number): Vec3 => [0, 1, 2].map((i) => a * east[i] + b * north[i] + c * out[i]) as Vec3;
  const [sin, cos] = [Math.sin(bearing), Math.cos(bearing)];
  // The camera's distance from the ground at the centre, in Earth radii. MapLibre scales its
  // globe up away from the equator so the map scale at the centre matches the flat map's.
  const cameraPx = map.getContainer().clientHeight / 2 / Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360);
  const radiusPx = (512 * 2 ** map.getZoom()) / (2 * Math.PI * Math.cos(f));
  const away = cameraPx / radiusPx;
  return {
    sun: mix(SUN[0] * cos + SUN[1] * sin, -SUN[0] * sin + SUN[1] * cos, SUN[2]),
    eye: mix(-away * Math.sin(pitch) * sin, -away * Math.sin(pitch) * cos, 1 + away * Math.cos(pitch)),
  };
}

export interface Daylight {
  layer: CustomLayerInterface;
  /** Fade the day side to `level`, 0 (night all over) to 1. The air along the limb stays. */
  setLevel(level: number, ms: number): void;
}

export function makeDaylight(startLevel: number): Daylight {
  let map: MapLibreMap | null = null;
  let program: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let texture: WebGLTexture | null = null;
  let buffers: WebGLBuffer[] = [];
  let uniforms: Record<string, WebGLUniformLocation | null> = {};
  let count = 0;
  let arrived = 0; // when the picture was ready to draw
  let gone = false;

  let from = startLevel;
  let to = startLevel;
  let changed = 0;
  let changeMs = 0;
  const ease = (t: number) => t * t * (3 - 2 * t);
  const share = (since: number, ms: number) => (ms <= 0 ? 1 : ease(Math.min(1, (performance.now() - since) / ms)));
  const level = () => from + (to - from) * share(changed, changeMs);

  const build = (gl: WebGL2RenderingContext, picture: ImageBitmap) => {
    const made = gl.createProgram();
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(kind);
      if (!shader) return;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS)) {
      gl.deleteProgram(made); // the night Earth stands on its own
      return;
    }
    const { points, triangles } = sphere();
    count = triangles.length;
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    buffers = [gl.createBuffer(), gl.createBuffer()];
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(made, "a_at");
    const uv = gl.getAttribLocation(made, "a_uv");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(uv);
    gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, 20, 12);
    gl.bindVertexArray(null);

    texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    for (const name of ["u_matrix", "u_day", "u_sun", "u_eye", "u_daylight", "u_level"]) {
      uniforms[name] = gl.getUniformLocation(made, name);
    }
    program = made;
    arrived = performance.now();
  };

  let picture: ImageBitmap | null = null;

  const layer: CustomLayerInterface = {
    id: DAYLIGHT_LAYER_ID,
    type: "custom",
    renderingMode: "2d",
    onAdd(owner) {
      map = owner;
      gone = false;
      program = null; // added again after a lost context, the old one went with it
      void request(DAY_IMAGE)
        .then((response) => {
          if (!response.ok) throw new Error(`${DAY_IMAGE} answered ${response.status}`);
          return response.blob();
        })
        .then((blob) => createImageBitmap(blob))
        .then((bitmap) => {
          if (gone) return;
          picture = bitmap;
          owner.triggerRepaint();
        })
        .catch(() => {}); // no day side, the night Earth stands on its own
    },
    render(context, args: CustomRenderMethodInput) {
      if (!map) return;
      const zoom = map.getZoom();
      const near = Math.min(1, Math.max(0, (FADE_TO_ZOOM - zoom) / (FADE_TO_ZOOM - FADE_FROM_ZOOM)));
      if (near <= 0) return;
      const gl = context as WebGL2RenderingContext;
      if (picture) {
        if ("createVertexArray" in gl) build(gl, picture);
        picture.close();
        picture = null;
      }
      if (!program) return;

      const { sun, eye } = sight(map);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(uniforms.u_day, 0);
      gl.uniformMatrix4fv(uniforms.u_matrix, false, args.defaultProjectionData.mainMatrix as Float32Array);
      gl.uniform3fv(uniforms.u_sun, sun);
      gl.uniform3fv(uniforms.u_eye, eye);
      gl.uniform1f(uniforms.u_daylight, level());
      gl.uniform1f(uniforms.u_level, near * share(arrived, ARRIVE_MS));
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.STENCIL_TEST);
      gl.enable(gl.CULL_FACE); // the far side of the Earth stays hidden
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(null);
      const now = performance.now();
      if (now - arrived < ARRIVE_MS || now - changed < changeMs) map.triggerRepaint();
    },
    onRemove(_map, context) {
      gone = true;
      const gl = context as WebGL2RenderingContext;
      if (program) {
        gl.deleteProgram(program);
        gl.deleteTexture(texture);
        gl.deleteVertexArray(vao);
        for (const buffer of buffers) gl.deleteBuffer(buffer);
      }
      program = null;
      picture?.close();
      picture = null;
      uniforms = {};
      map = null;
    },
  };

  return {
    layer,
    setLevel(next, ms) {
      from = level();
      to = next;
      changed = performance.now();
      changeMs = ms;
      map?.triggerRepaint();
    },
  };
}
