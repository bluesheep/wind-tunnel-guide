// A small STL viewer: drag to turn, arrow keys to turn, + and - to zoom. WebGL, no libraries.
const VERT = `attribute vec3 p, n; uniform mat4 m; uniform mat3 r; varying vec3 v;
void main() { v = r * n; gl_Position = m * vec4(p, 1.0); }`;
const FRAG = `precision mediump float; varying vec3 v;
void main() {
  vec3 n = normalize(v);
  float key = max(dot(n, normalize(vec3(-0.45, 0.7, 0.75))), 0.0);
  float fill = max(dot(n, normalize(vec3(0.8, -0.2, 0.4))), 0.0);
  gl_FragColor = vec4(vec3(0.84, 0.88, 0.90) * (0.34 + 0.62 * key + 0.16 * fill), 1.0);
}`;

function parse(buf) {
  const d = new DataView(buf), n = d.getUint32(80, true);
  if (84 + 50 * n !== buf.byteLength) throw new Error("not a binary STL");
  const pos = new Float32Array(n * 9), nor = new Float32Array(n * 9);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) {
    const v = [];
    for (let j = 0; j < 9; j++) {
      const c = d.getFloat32(84 + 50 * i + 12 + 4 * j, true);
      v.push(c);
      pos[i * 9 + j] = c;
      lo[j % 3] = Math.min(lo[j % 3], c);
      hi[j % 3] = Math.max(hi[j % 3], c);
    }
    const a = [v[3] - v[0], v[4] - v[1], v[5] - v[2]], b = [v[6] - v[0], v[7] - v[1], v[8] - v[2]];
    const x = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const l = Math.hypot(...x) || 1;
    for (let j = 0; j < 9; j++) nor[i * 9 + j] = x[j % 3] / l;
  }
  return { pos, nor, n: n * 3, mid: lo.map((c, k) => (c + hi[k]) / 2), size: Math.hypot(...hi.map((c, k) => c - lo[k])) };
}

export async function view(box, url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const s = parse(await res.arrayBuffer());
  const canvas = document.createElement("canvas");
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  const name = box.querySelector("img").alt;
  canvas.setAttribute("aria-label", `${name}. Drag or use the arrow keys to turn it, plus and minus to zoom.`);
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true });
  if (!gl) throw new Error("no WebGL");

  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  gl.useProgram(prog);
  for (const [attr, data] of [["p", s.pos], ["n", s.nor]]) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(prog, attr);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0);
  }
  gl.enable(gl.DEPTH_TEST);
  const uM = gl.getUniformLocation(prog, "m"), uR = gl.getUniformLocation(prog, "r");
  let turn = -0.55, tip = -1.05, zoom = 1;

  function draw() {
    const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const [cz, sz, cx, sx] = [Math.cos(turn), Math.sin(turn), Math.cos(tip), Math.sin(tip)];
    // rows: turn about Z, then tip about X (Z is up in the STL)
    const R = [[cz, -sz, 0], [cx * sz, cx * cz, -sx], [sx * sz, sx * cz, cx]];
    const k = 1.85 * zoom / s.size, t = R.map((r) => -(r[0] * s.mid[0] + r[1] * s.mid[1] + r[2] * s.mid[2]) * k);
    gl.uniformMatrix3fv(uR, false, [0, 1, 2].flatMap((c) => R.map((r) => r[c])));
    gl.uniformMatrix4fv(uM, false, [
      R[0][0] * k, R[1][0] * k * w / h, -R[2][0] * k * 0.5, 0,
      R[0][1] * k, R[1][1] * k * w / h, -R[2][1] * k * 0.5, 0,
      R[0][2] * k, R[1][2] * k * w / h, -R[2][2] * k * 0.5, 0,
      t[0], t[1] * w / h, -t[2] * 0.5, 1]);
    gl.drawArrays(gl.TRIANGLES, 0, s.n);
  }

  let held = null;
  canvas.addEventListener("pointerdown", (e) => { held = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (!held) return;
    turn += (e.clientX - held[0]) * 0.011;
    tip += (e.clientY - held[1]) * 0.011;
    held = [e.clientX, e.clientY];
    draw();
  });
  for (const t of ["pointerup", "pointercancel"]) canvas.addEventListener(t, () => { held = null; });
  canvas.addEventListener("keydown", (e) => {
    const k = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key];
    if (k) { turn += k[0]; tip += k[1]; }
    else if (e.key === "+" || e.key === "=") zoom = Math.min(4, zoom * 1.2);
    else if (e.key === "-") zoom = Math.max(0.5, zoom / 1.2);
    else return;
    e.preventDefault();
    draw();
  });
  box.querySelector("img").replaceWith(canvas);
  new ResizeObserver(draw).observe(canvas);
  draw();
  canvas.focus({ preventScroll: true });
}
