"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { MotionValue } from "motion/react";
import { FRAG, VERT } from "./plate-shader";

export interface PlateHandle {
  setCross: (v: boolean) => void;
}

interface Props {
  src: string;
  duskSrc?: string;
  dusk: boolean;
  duskProgress?: MotionValue<number>;
  loupe?: boolean;
  loupeMode?: "structure" | "climate";
  floodLevel?: number;
  heatIntensity?: number;
  loupeRadius?: number;
  holdMs?: number;
  parallax?: boolean;
  onCross?: (crossed: boolean) => void;
  className?: string;
  alt: string;
  priority?: boolean;
  children?: React.ReactNode;
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });

function makeTexture(gl: WebGL2RenderingContext, img: HTMLImageElement) {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
  return s;
}

export const PlateGL = forwardRef<PlateHandle, Props>(function PlateGL(
  { src, duskSrc, dusk, duskProgress, loupe = false, loupeMode = "structure", floodLevel = 0.25, heatIntensity = 0.35, loupeRadius = 78, holdMs = 680, parallax = true, onCross, className = "", alt, priority, children },
  ref,
) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const state = useRef({
    mouse: { x: -999, y: -999, vx: 0, vy: 0, tx: -999, ty: -999 },
    client: { x: -999, y: -999, hovered: false, fine: true },
    loupe: 0,
    loupeV: 0,
    loupeT: 0,
    cross: 0,
    crossV: 0,
    crossT: 0,
    hold: 0,
    holding: false,
    holdStart: 0,
    par: { x: 0, y: 0, tx: 0, ty: 0 },
    from: 0,
    to: 0,
    sweep: 1.4,
    sweeping: false,
    sweepStart: 0,
    duskTarget: 0,
    continuousMode: !!duskProgress,
    scrollDuskTarget: duskProgress ? duskProgress.get() : 0,
    scrollDuskCurrent: duskProgress ? duskProgress.get() : 0,
    visible: true,
    mode: loupeMode === "climate" ? 1 : 0,
    flood: floodLevel,
    heat: heatIntensity,
    onCross,
  });
  state.current.onCross = onCross;
  state.current.continuousMode = !!duskProgress;
  state.current.mode = loupeMode === "climate" ? 1 : 0;
  state.current.flood = floodLevel;
  state.current.heat = heatIntensity;

  useEffect(() => {
    if (!duskProgress) return;
    state.current.scrollDuskTarget = duskProgress.get();
    state.current.scrollDuskCurrent = duskProgress.get();
    const unsub = duskProgress.on("change", (v) => {
      state.current.scrollDuskTarget = Math.max(0, Math.min(1, v));
    });
    return unsub;
  }, [duskProgress]);

  useImperativeHandle(ref, () => ({
    setCross: (v: boolean) => {
      state.current.crossT = v ? 1 : 0;
      state.current.onCross?.(v);
    },
  }));

  useEffect(() => {
    const s = state.current;
    const target = dusk ? 1 : 0;
    if (target === s.duskTarget) return;
    s.from = s.duskTarget;
    s.to = target;
    s.duskTarget = target;
    s.sweeping = true;
    s.sweepStart = performance.now();
  }, [dusk]);

  useEffect(() => {
    setReady(false);
    setFailed(false);
    const cv = canvas.current;
    const host = wrap.current;
    if (!cv || !host) return;
    const gl = cv.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: false, powerPreference: "high-performance" });
    if (!gl) {
      setFailed(true);
      return;
    }
    let disposed = false;
    let raf = 0;
    let prog: WebGLProgram | null = null;
    const textures: WebGLTexture[] = [];
    const uniforms: Record<string, WebGLUniformLocation | null> = {};
    let imgW = 1,
      imgH = 1;
    let dpr = 1;
    let painted = false;
    let last = performance.now();
    const t0 = last;

    const renderFrame = (now: number) => {
      if (disposed || !prog || cv.width < 2 || cv.height < 2) return;
      const s = state.current;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      if ((s.client.hovered || s.holding) && s.client.x > -900) {
        const r = host.getBoundingClientRect();
        const over = s.client.x >= r.left && s.client.x <= r.right && s.client.y >= r.top && s.client.y <= r.bottom;
        if (over || s.holding) {
          const logicalW = cv.width / dpr;
          const logicalH = cv.height / dpr;
          const nx = (s.client.x - r.left) / Math.max(1, r.width);
          const ny = (s.client.y - r.top) / Math.max(1, r.height);
          s.mouse.tx = nx * logicalW;
          s.mouse.ty = ny * logicalH;
          if (parallax) {
            s.par.tx = (nx - 0.5) * 0.012;
            s.par.ty = -(ny - 0.5) * 0.012;
          }
          if (loupe && (s.client.fine || s.holding)) s.loupeT = loupeRadius;
        } else {
          s.client.hovered = false;
          s.loupeT = 0;
          s.par.tx = 0;
          s.par.ty = 0;
        }
      }

      const m = s.mouse;
      if (m.x < -900) {
        m.x = m.tx;
        m.y = m.ty;
      } else {
        const follow = 1 - Math.exp(-32 * dt);
        m.x += (m.tx - m.x) * follow;
        m.y += (m.ty - m.y) * follow;
      }
      s.loupeV += (150 * (s.loupeT - s.loupe) - 20 * s.loupeV) * dt;
      s.loupe = Math.max(0, s.loupe + s.loupeV * dt);
      s.crossV += (60 * (s.crossT - s.cross) - 14 * s.crossV) * dt;
      s.cross = Math.min(1.08, Math.max(0, s.cross + s.crossV * dt));
      s.par.x += (s.par.tx - s.par.x) * Math.min(1, dt * 3);
      s.par.y += (s.par.ty - s.par.y) * Math.min(1, dt * 3);
      if (s.holding) {
        s.hold = Math.min(1, (now - s.holdStart) / holdMs);
        if (s.hold >= 1) {
          s.holding = false;
          s.hold = 0;
          s.crossT = s.crossT > 0.5 ? 0 : 1;
          s.onCross?.(s.crossT > 0.5);
        }
      } else s.hold = Math.max(0, s.hold - dt * 3);
      if (s.continuousMode) {
        s.scrollDuskCurrent += (s.scrollDuskTarget - s.scrollDuskCurrent) * Math.min(1, dt * 11);
        gl.uniform1f(uniforms.uFrom, s.scrollDuskCurrent);
        gl.uniform1f(uniforms.uTo, s.scrollDuskCurrent);
        gl.uniform1f(uniforms.uSweep, -0.5);
      } else {
        if (s.sweeping) {
          const p = Math.min(1, (now - s.sweepStart) / 1400);
          const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
          s.sweep = 1.3 - e * 1.6;
          if (p >= 1) {
            s.sweeping = false;
            s.from = s.to;
            s.sweep = -0.4;
          }
        }
        gl.uniform1f(uniforms.uFrom, s.from);
        gl.uniform1f(uniforms.uTo, s.to);
        gl.uniform1f(uniforms.uSweep, s.sweep);
      }
      gl.uniform2f(uniforms.uRes, cv.width, cv.height);
      gl.uniform2f(uniforms.uImg, imgW, imgH);
      gl.uniform2f(uniforms.uMouse, m.x, m.y);
      gl.uniform1f(uniforms.uLoupe, s.loupe);
      gl.uniform1f(uniforms.uCross, Math.min(1, s.cross));
      gl.uniform1f(uniforms.uHold, s.hold);
      gl.uniform1f(uniforms.uTime, (now - t0) / 1000);
      gl.uniform2f(uniforms.uPar, s.par.x, s.par.y);
      gl.uniform1f(uniforms.uDpr, dpr);
      gl.uniform1f(uniforms.uMode, s.mode);
      gl.uniform1f(uniforms.uFlood, s.flood);
      gl.uniform1f(uniforms.uHeat, s.heat);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!painted) {
        painted = true;
        setReady(true);
      }
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const r = host.getBoundingClientRect();
      const baseW = host.offsetWidth || r.width;
      const baseH = host.offsetHeight || r.height;
      const nw = Math.round(baseW * dpr);
      const nh = Math.round(baseH * dpr);
      if (nw < 2 || nh < 2) return;
      if (cv.width !== nw || cv.height !== nh) {
        cv.width = nw;
        cv.height = nh;
        gl.viewport(0, 0, cv.width, cv.height);
        if (prog) renderFrame(performance.now());
      }
    };

    const loop = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(loop);
      const s = state.current;
      if (!s.visible && painted) return;
      if (!prog) return;
      if (cv.width < 2 || cv.height < 2) resize();
      const idle =
        painted &&
        !s.client.hovered &&
        !s.holding &&
        !s.sweeping &&
        s.mode < 0.5 &&
        s.loupe < 0.15 &&
        Math.abs(s.loupeV) < 0.15 &&
        Math.abs(s.cross - s.crossT) < 0.002 &&
        Math.abs(s.crossV) < 0.01 &&
        s.hold < 0.002 &&
        Math.abs(s.par.x) < 0.0004 &&
        Math.abs(s.par.y) < 0.0004 &&
        (!s.continuousMode || Math.abs(s.scrollDuskCurrent - s.scrollDuskTarget) < 0.0015);
      if (idle) {
        last = now;
        return;
      }
      renderFrame(now);
    };

    (async () => {
      try {
        const [img, imgD] = await Promise.all([loadImage(src), duskSrc ? loadImage(duskSrc) : Promise.resolve(null)]);
        if (disposed || !img.naturalWidth || !img.naturalHeight) return;
        imgW = img.naturalWidth;
        imgH = img.naturalHeight;
        prog = gl.createProgram()!;
        gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
        gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "link");
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, "aPos");
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        for (const n of ["uTex", "uTexDusk", "uHasDusk", "uRes", "uImg", "uMouse", "uLoupe", "uCross", "uHold", "uFrom", "uTo", "uSweep", "uTime", "uPar", "uDpr", "uMode", "uFlood", "uHeat"])
          uniforms[n] = gl.getUniformLocation(prog, n);
        gl.activeTexture(gl.TEXTURE0);
        textures.push(makeTexture(gl, img));
        gl.uniform1i(uniforms.uTex, 0);
        gl.activeTexture(gl.TEXTURE1);
        textures.push(makeTexture(gl, imgD ?? img));
        gl.uniform1i(uniforms.uTexDusk, 1);
        gl.uniform1f(uniforms.uHasDusk, imgD ? 1 : 0);
        resize();
        renderFrame(performance.now());
        raf = requestAnimationFrame(loop);
      } catch (e) {
        console.warn("PlateGL fallback:", e);
        setFailed(true);
      }
    })();

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    const io = new IntersectionObserver(([e]) => (state.current.visible = e.isIntersecting), { rootMargin: "350px 0px", threshold: 0 });
    io.observe(host);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      textures.forEach((t) => gl.deleteTexture(t));
      if (prog) gl.deleteProgram(prog);
    };
  }, [src, duskSrc, holdMs]);

  useEffect(() => {
    const host = wrap.current!;
    const s = state.current;
    const fine = window.matchMedia("(pointer: fine)").matches;
    s.client.fine = fine;
    const syncPointer = (e: PointerEvent) => {
      s.client.x = e.clientX;
      s.client.y = e.clientY;
    };
    const move = (e: PointerEvent) => {
      syncPointer(e);
      s.client.hovered = true;
      if (loupe && (fine || s.holding)) s.loupeT = loupeRadius;
    };
    const enter = (e: PointerEvent) => {
      syncPointer(e);
      s.client.hovered = true;
      if (loupe && fine) s.loupeT = loupeRadius;
    };
    const leave = () => {
      s.client.hovered = false;
      s.loupeT = 0;
      s.holding = false;
      s.par.tx = 0;
      s.par.ty = 0;
    };
    const down = (e: PointerEvent) => {
      if (!loupe) return;
      if ((e.target as HTMLElement).closest("[data-plate-ignore]")) return;
      syncPointer(e);
      s.client.hovered = true;
      s.loupeT = loupeRadius;
      s.holding = true;
      s.holdStart = performance.now();
    };
    const up = () => {
      s.holding = false;
      if (!fine && s.crossT < 0.5) s.loupeT = 0;
    };
    window.addEventListener("pointermove", syncPointer, { passive: true });
    host.addEventListener("pointerenter", enter);
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    host.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", syncPointer);
      host.removeEventListener("pointerenter", enter);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
      host.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
    };
  }, [loupe, loupeRadius, parallax]);

  return (
    <div ref={wrap} className={`relative overflow-hidden ${loupe ? "cursor-crosshair" : ""} ${className}`} style={{ touchAction: loupe ? "pan-y" : undefined }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        fetchPriority={priority ? "high" : "auto"}
        className="absolute inset-0 h-full w-full object-cover"
        style={{ transform: "scale(1.036)", filter: dusk && failed ? "brightness(.55) saturate(.8) hue-rotate(-8deg)" : undefined }}
        draggable={false}
      />
      {!failed && (
        <canvas
          ref={canvas}
          aria-hidden
          className="absolute inset-0 h-full w-full"
          style={{ opacity: ready ? 1 : 0, transition: "opacity .9s cubic-bezier(.19,1,.22,1)" }}
        />
      )}
      {children}
    </div>
  );
});
