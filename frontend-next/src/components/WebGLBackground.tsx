"use client";

/**
 * @file WebGLBackground.tsx
 * @description Full-viewport fragment-shader backdrop; FBM flow field, three orbital glows, mouse-reactive halo.
 */

import { useEffect, useRef } from "react";

const VERT_SHADER = /* glsl */ `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAG_SHADER = /* glsl */ `
  precision highp float;

  uniform vec2  u_resolution;
  uniform float u_time;
  uniform vec2  u_mouse;

  /*** hash + noise ***/
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 6; i++) {
      v += a * noise(p);
      p = rot * p * 2.0;
      a *= 0.5;
    }
    return v;
  }

  /*** soft radial glow ***/
  float glow(vec2 uv, vec2 center, float r) {
    float d = length(uv - center);
    return smoothstep(r, 0.0, d);
  }

  void main() {
    vec2 res = u_resolution;
    vec2 uv = gl_FragCoord.xy / res;
    vec2 p = uv * 2.0 - 1.0;
    p.x *= res.x / res.y;

    float t = u_time * 0.15;

    /*** domain-warped flow field ***/
    vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t * 0.6));
    vec2 r = vec2(fbm(p + 4.0 * q + vec2(1.7, 9.2)), fbm(p + 4.0 * q + vec2(8.3, 2.8)));
    float f = fbm(p + 4.0 * r);

    /*** light warm palette ***/
    vec3 base  = vec3(0.961, 0.953, 0.933);      /* #f5f3ee paper */
    vec3 mint  = vec3(0.168, 0.365, 0.294);      /* #2b5d4b */
    vec3 sky   = vec3(0.627, 0.745, 0.780);      /* soft blue */
    vec3 peach = vec3(0.925, 0.812, 0.663);      /* soft peach */

    /*** slow orbital glow positions ***/
    float T = u_time * 0.1;
    vec2 orb1 = vec2(cos(T)        * 0.55, sin(T * 1.1) * 0.35);
    vec2 orb2 = vec2(cos(T + 2.1)  * 0.70, sin(T + 1.3) * 0.45);
    vec2 orb3 = vec2(cos(T + 4.3)  * 0.45, sin(T + 3.1) * 0.55);

    float g1 = glow(p, orb1, 1.2);
    float g2 = glow(p, orb2, 1.4);
    float g3 = glow(p, orb3, 1.0);

    /*** mouse halo ***/
    vec2 m = u_mouse * 2.0 - 1.0;
    m.x *= res.x / res.y;
    float mh = glow(p, m, 0.6);

    /* compose: subtract tinted color toward base to keep paper feel */
    vec3 color = base;
    color -= (base - mint)  * g1 * 0.06 * (0.8 + f * 0.3);
    color -= (base - sky)   * g2 * 0.055 * (0.8 + f * 0.3);
    color -= (base - peach) * g3 * 0.04;
    color -= (base - mint)  * mh * 0.035;

    /*** subtle grain ***/
    float grain = (hash(gl_FragCoord.xy + fract(u_time * 60.0)) - 0.5) * 0.015;
    color += vec3(grain);

    /*** very soft outer vignette ***/
    float vig = smoothstep(1.8, 0.4, length(p));
    color *= mix(0.94, 1.0, vig);

    gl_FragColor = vec4(color, 1.0);
  }
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn("[webgl] shader compile:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function WebGLBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<number>(0);
  const mouseRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
    if (!gl) return;

    const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER);
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER);
    if (!vert || !frag) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn("[webgl] link:", gl.getProgramInfoLog(program));
      return;
    }

    const positionLoc = gl.getAttribLocation(program, "a_position");
    const resolutionLoc = gl.getUniformLocation(program, "u_resolution");
    const timeLoc = gl.getUniformLocation(program, "u_time");
    const mouseLoc = gl.getUniformLocation(program, "u_mouse");

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    function resize() {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.floor(canvas.clientWidth * dpr);
      canvas.height = Math.floor(canvas.clientHeight * dpr);
    }
    resize();
    window.addEventListener("resize", resize);

    function onMove(e: MouseEvent) {
      mouseRef.current.x = e.clientX / window.innerWidth;
      mouseRef.current.y = 1 - e.clientY / window.innerHeight;
    }
    window.addEventListener("mousemove", onMove, { passive: true });

    const startTime = performance.now();

    function render() {
      if (!gl || !canvas) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);

      gl.enableVertexAttribArray(positionLoc);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0);

      gl.uniform2f(resolutionLoc, canvas.width, canvas.height);
      gl.uniform1f(timeLoc, (performance.now() - startTime) / 1000);
      gl.uniform2f(mouseLoc, mouseRef.current.x, mouseRef.current.y);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      frameRef.current = requestAnimationFrame(render);
    }
    render();

    return () => {
      cancelAnimationFrame(frameRef.current);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMove);
      gl.deleteProgram(program);
      gl.deleteShader(vert);
      gl.deleteShader(frag);
      gl.deleteBuffer(buffer);
    };
  }, []);

  return <canvas ref={canvasRef} className="webgl-bg" />;
}
