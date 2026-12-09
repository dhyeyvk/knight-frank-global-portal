"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import landTopo from "world-atlas/land-110m.json";

export interface GlobeMarker {
  id: string;
  lat: number;
  lng: number;
  weight: number;
  label: string;
  sub?: string;
  dim?: boolean;
}

interface Props {
  markers: GlobeMarker[];
  focus?: { lat: number; lng: number; zoom?: number } | null;
  arcs?: boolean;
  theme?: "light" | "dark";
  activeId?: string | null;
  onSelect?: (id: string) => void;
  onHover?: (id: string | null) => void;
  className?: string;
  autoRotate?: boolean;
  offsetX?: number;
}

const LONDON = { lat: 51.5072, lng: -0.1276 };
const DEG = Math.PI / 180;

export function latLngToVec3(lat: number, lng: number, r = 1) {
  const phi = (90 - lat) * DEG;
  const theta = (lng + 180) * DEG;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

const rotFor = (lat: number, lng: number) => ({ x: lat * DEG, y: -lng * DEG - Math.PI / 2 });

let landMaskCache: ImageData | null = null;
function landMask(): ImageData {
  if (landMaskCache) return landMaskCache;
  const W = 1440,
    H = 720;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const topo = landTopo as unknown as Topology<{ land: GeometryCollection }>;
  const geo = feature(topo, topo.objects.land) as unknown as GeoJSON.FeatureCollection | GeoJSON.Feature;
  const features = "features" in geo ? geo.features : [geo];
  ctx.fillStyle = "#000";
  for (const f of features) {
    const g = f.geometry;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    for (const poly of polys) {
      const unwrappedRings = poly.map((ring) => {
        let shift = 0;
        const pts: [number, number][] = [];
        for (let i = 0; i < ring.length; i++) {
          const [lng, lat] = ring[i];
          if (i > 0) {
            const d = lng - ring[i - 1][0];
            if (d > 180) shift -= 360;
            else if (d < -180) shift += 360;
          }
          pts.push([lng + shift, lat]);
        }
        return pts;
      });
      const outer = unwrappedRings[0];
      if (!outer || outer.length < 3) continue;
      const isPolar = Math.abs(outer[outer.length - 1][0] - outer[0][0]) > 180;
      const minLng = Math.min(...outer.map((p) => p[0]));
      const maxLng = Math.max(...outer.map((p) => p[0]));
      const offsets = isPolar ? [0] : [-360, 0, 360, 720];

      for (const off of offsets) {
        if (!isPolar && (maxLng + off < -180 || minLng + off > 180)) continue;
        ctx.beginPath();
        for (const pts of unwrappedRings) {
          pts.forEach(([lng, lat], i) => {
            const x = ((lng + off + 180) / 360) * W;
            const y = ((90 - lat) / 180) * H;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          if (isPolar) {
            const last = pts[pts.length - 1];
            const first = pts[0];
            const poleY = last[1] < 0 ? H : 0;
            ctx.lineTo(((last[0] + off + 180) / 360) * W, poleY);
            ctx.lineTo(((first[0] + off + 180) / 360) * W, poleY);
          }
          ctx.closePath();
        }
        ctx.fill("evenodd");
      }
    }
  }
  landMaskCache = ctx.getImageData(0, 0, W, H);
  return landMaskCache;
}

function isLand(mask: ImageData, lat: number, lng: number) {
  const x = Math.min(mask.width - 1, Math.max(0, Math.floor(((lng + 180) / 360) * mask.width)));
  const y = Math.min(mask.height - 1, Math.max(0, Math.floor(((90 - lat) / 180) * mask.height)));
  return mask.data[(y * mask.width + x) * 4 + 3] > 100;
}

const PALETTE = {
  light: {
    sphere: new THREE.Color("#ECE6DA"),
    dot: new THREE.Color("#7d7768"),
    rim: new THREE.Color("#ffffff"),
    halo: new THREE.Color("#c8102e"),
    arc: new THREE.Color("#D0103A"),
    beacon: new THREE.Color("#D0103A"),
    orbit: new THREE.Color("#878072"),
  },
  dark: {
    sphere: new THREE.Color("#13181E"),
    dot: new THREE.Color("#c2b8a6"),
    rim: new THREE.Color("#4d6278"),
    halo: new THREE.Color("#D0103A"),
    arc: new THREE.Color("#F03052"),
    beacon: new THREE.Color("#F22449"),
    orbit: new THREE.Color("#c2b8a6"),
  },
};

export default function Globe({ markers, focus = null, arcs = true, theme = "light", activeId = null, onSelect, onHover, className = "", autoRotate = true, offsetX = 0 }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; m: GlobeMarker } | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const api = useRef<{
    setMarkers: (m: GlobeMarker[]) => void;
    setFocus: (f: Props["focus"]) => void;
    setActive: (id: string | null) => void;
    setOffset: (x: number) => void;
  } | null>(null);
  const cb = useRef({ onSelect, onHover });
  cb.current = { onSelect, onHover };

  useEffect(() => {
    const el = host.current!;
    const pal = PALETTE[theme];
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0, 5.2);
    const globe = new THREE.Group();
    scene.add(globe);

    const sphereMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: pal.sphere }, uRim: { value: pal.rim }, uHalo: { value: pal.halo } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform vec3 uRim; uniform vec3 uHalo; varying vec3 vN; varying vec3 vV; void main(){ float ndv = max(dot(vN, vV), 0.0); float f = pow(1.0 - ndv, 2.8); float edge = pow(1.0 - ndv, 5.2); vec3 c = mix(uColor, uRim, f*0.78); c = mix(c, uHalo, edge*0.26); gl_FragColor = vec4(c, 1.0); }`,
    });
    globe.add(new THREE.Mesh(new THREE.SphereGeometry(0.995, 96, 96), sphereMat));

    const atmoMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uRim: { value: pal.rim }, uHalo: { value: pal.halo }, uAlpha: { value: theme === "dark" ? 0.42 : 0.14 } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uRim; uniform vec3 uHalo; uniform float uAlpha; varying vec3 vN; varying vec3 vV; void main(){ float glow = pow(max(0.0, 0.72 - dot(vN, vV)), 3.2); vec3 col = mix(uRim, uHalo, 0.28); gl_FragColor = vec4(col, glow * uAlpha); }`,
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.13, 64, 64), atmoMat));

    const orbitGroup = new THREE.Group();
    scene.add(orbitGroup);
    const orbitMat1 = new THREE.LineBasicMaterial({ color: pal.orbit, transparent: true, opacity: theme === "dark" ? 0.14 : 0.16 });
    const orbitMat2 = new THREE.LineBasicMaterial({ color: pal.arc, transparent: true, opacity: theme === "dark" ? 0.16 : 0.14 });
    const makeRing = (radius: number, segs = 128) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
      }
      return new THREE.BufferGeometry().setFromPoints(pts);
    };
    const ring1 = new THREE.Line(makeRing(1.14), orbitMat1);
    ring1.rotation.set(0.32, 0, 0.18);
    const ring2 = new THREE.Line(makeRing(1.23), orbitMat2);
    ring2.rotation.set(-0.46, 0.5, -0.22);
    orbitGroup.add(ring1, ring2);

    const mask = landMask();
    const N = 32000;
    const pos: number[] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i;
      const x = Math.cos(th) * r,
        z = Math.sin(th) * r;
      const lat = Math.asin(y) / DEG;
      const lng = ((Math.atan2(z, -x) / DEG + 360) % 360) - 180;
      if (isLand(mask, lat, lng)) pos.push(x * 1.002, y * 1.002, z * 1.002);
    }
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const dotMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColor: { value: pal.dot }, uSize: { value: 2.4 * renderer.getPixelRatio() } },
      vertexShader: `uniform float uSize; varying float vFace; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vec3 n = normalize(normalMatrix*normalize(position)); vFace = dot(n, normalize(-mv.xyz)); gl_PointSize = uSize; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; varying float vFace; void main(){ vec2 c = gl_PointCoord-0.5; if(dot(c,c)>0.25) discard; float a = smoothstep(-0.05, 0.45, vFace); gl_FragColor = vec4(uColor, a*0.92); }`,
    });
    globe.add(new THREE.Points(dotGeo, dotMat));

    const gratMat = new THREE.LineBasicMaterial({ color: pal.dot, transparent: true, opacity: theme === "dark" ? 0.13 : 0.16 });
    for (const lat of [0, 23.44, -23.44, 51.5]) {
      const pts: THREE.Vector3[] = [];
      for (let lng = -180; lng <= 180; lng += 2) pts.push(latLngToVec3(lat, lng, 1.003));
      globe.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gratMat));
    }
    const merMat = new THREE.LineBasicMaterial({ color: pal.dot, transparent: true, opacity: theme === "dark" ? 0.07 : 0.09 });
    for (let lng = -180; lng < 180; lng += 45) {
      const pts: THREE.Vector3[] = [];
      for (let lat = -88; lat <= 88; lat += 4) pts.push(latLngToVec3(lat, lng, 1.003));
      globe.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), merMat));
    }

    const markerGroup = new THREE.Group();
    globe.add(markerGroup);
    const beaconMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColor: { value: pal.beacon }, uTime: { value: 0 }, uPr: { value: renderer.getPixelRatio() } },
      vertexShader: `attribute float aSize; attribute float aActive; attribute float aDim; uniform float uPr; varying float vFace; varying float vActive; varying float vDim; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vec3 n = normalize(normalMatrix*normalize(position)); vFace = dot(n, normalize(-mv.xyz)); vActive = aActive; vDim = aDim; gl_PointSize = (aSize + aActive*10.0) * uPr * 2.6; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uTime; varying float vFace; varying float vActive; varying float vDim; void main(){ vec2 c = gl_PointCoord-0.5; float d = length(c)*2.0; float core = 1.0 - smoothstep(0.30, 0.38, d); float ph = fract(uTime*0.45 + vActive*0.3); float ring = (1.0 - smoothstep(0.0, 0.06, abs(d - (0.38 + ph*0.6)))) * (1.0 - ph); float a = max(core, ring*0.9) * smoothstep(-0.02, 0.3, vFace) * (1.0 - vDim*0.75); if (a < 0.01) discard; gl_FragColor = vec4(uColor, a); }`,
    });
    let beaconPts: THREE.Points | null = null;
    const arcMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: theme === "dark" ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uColor: { value: pal.arc }, uTime: { value: 0 } },
      vertexShader: `attribute float aT; attribute float aSeed; varying float vT; varying float vSeed; varying float vFace; void main(){ vT = aT; vSeed = aSeed; vec4 mv = modelViewMatrix*vec4(position,1.); vec3 n = normalize(normalMatrix*normalize(position)); vFace = dot(n, normalize(-mv.xyz)); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uTime; varying float vT; varying float vSeed; varying float vFace; void main(){ float head = fract(uTime*0.24 + vSeed); float trail = smoothstep(head-0.36, head, vT) * step(vT, head); float spark = smoothstep(head-0.05, head, vT) * step(vT, head); float base = 0.2; vec3 col = mix(uColor, vec3(1.0, 0.86, 0.88), spark * 0.7); float a = (base + trail*0.82 + spark*0.35) * smoothstep(-0.22, 0.25, vFace); gl_FragColor = vec4(col, a); }`,
    });
    let markerData: GlobeMarker[] = [];
    let markerVecs: THREE.Vector3[] = [];
    let active: string | null = null;

    const buildMarkers = (ms: GlobeMarker[]) => {
      markerData = ms;
      markerGroup.children.slice().forEach((ch) => {
        markerGroup.remove(ch);
        (ch as THREE.Mesh).geometry?.dispose();
      });
      markerVecs = ms.map((m) => latLngToVec3(m.lat, m.lng, 1.006));
      const g = new THREE.BufferGeometry().setFromPoints(markerVecs);
      g.setAttribute("aSize", new THREE.Float32BufferAttribute(ms.map((m) => 5 + m.weight * 9), 1));
      g.setAttribute("aActive", new THREE.Float32BufferAttribute(ms.map((m) => (m.id === active ? 1 : 0)), 1));
      g.setAttribute("aDim", new THREE.Float32BufferAttribute(ms.map((m) => (m.dim ? 1 : 0)), 1));
      beaconPts = new THREE.Points(g, beaconMat);
      markerGroup.add(beaconPts);
      if (arcs) {
        const from = latLngToVec3(LONDON.lat, LONDON.lng, 1);
        ms.filter((m) => !m.dim).forEach((m, idx) => {
          const to = latLngToVec3(m.lat, m.lng, 1);
          const ang = from.angleTo(to);
          if (ang < 0.02) return;
          const steps = 72;
          const pts: number[] = [];
          const ts: number[] = [];
          const seeds: number[] = [];
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const v = new THREE.Vector3().copy(from).applyAxisAngle(new THREE.Vector3().crossVectors(from, to).normalize(), ang * t);
            const lift = 1 + Math.sin(Math.PI * t) * Math.min(0.32, ang * 0.2);
            v.multiplyScalar(lift);
            pts.push(v.x, v.y, v.z);
            ts.push(t);
            seeds.push((idx * 0.137) % 1);
          }
          const ag = new THREE.BufferGeometry();
          ag.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
          ag.setAttribute("aT", new THREE.Float32BufferAttribute(ts, 1));
          ag.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
          markerGroup.add(new THREE.Line(ag, arcMat));
        });
        const hq = new THREE.BufferGeometry().setFromPoints([latLngToVec3(LONDON.lat, LONDON.lng, 1.006)]);
        hq.setAttribute("aSize", new THREE.Float32BufferAttribute([7], 1));
        hq.setAttribute("aActive", new THREE.Float32BufferAttribute([0], 1));
        hq.setAttribute("aDim", new THREE.Float32BufferAttribute([0], 1));
        markerGroup.add(new THREE.Points(hq, beaconMat));
      }
    };

    const setActive = (id: string | null) => {
      active = id;
      if (!beaconPts) return;
      const attr = beaconPts.geometry.getAttribute("aActive") as THREE.BufferAttribute;
      markerData.forEach((m, i) => attr.setX(i, m.id === id ? 1 : 0));
      attr.needsUpdate = true;
    };

    const start = rotFor(focus?.lat ?? 30, focus?.lng ?? 20);
    const rot = { x: start.x, y: start.y, vx: 0, vy: 0, tx: start.x, ty: start.y };
    let dist = 4.6,
      zoomT = focus?.zoom ?? 1;
    let hasFocus = !!focus;
    let offX = offsetX,
      offXT = offsetX;
    const setFocus = (f: Props["focus"]) => {
      hasFocus = !!f;
      if (!f) {
        zoomT = 1;
        return;
      }
      const r = rotFor(f.lat, f.lng);
      let dy = r.y - rot.ty;
      dy = ((dy + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      rot.ty += dy;
      rot.tx = Math.max(-1.1, Math.min(1.1, r.x));
      zoomT = f.zoom ?? 1;
    };
    api.current = { setMarkers: buildMarkers, setFocus, setActive, setOffset: (x) => (offXT = x) };
    buildMarkers(markers);
    setActive(activeId);

    let dragging = false,
      moved = 0,
      lastX = 0,
      lastY = 0,
      lastInteract = 0;
    const pointer = { x: -1, y: -1 };
    const dom = renderer.domElement;
    dom.style.touchAction = "pan-y";
    const onDown = (e: PointerEvent) => {
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      dom.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      const r = dom.getBoundingClientRect();
      pointer.x = e.clientX - r.left;
      pointer.y = e.clientY - r.top;
      if (!dragging) return;
      const dx = e.clientX - lastX,
        dy = e.clientY - lastY;
      moved += Math.abs(dx) + Math.abs(dy);
      lastX = e.clientX;
      lastY = e.clientY;
      rot.ty += dx * 0.0055;
      rot.tx = Math.max(-1.1, Math.min(1.1, rot.tx + dy * 0.0045));
      lastInteract = performance.now();
    };
    const onUp = (e: PointerEvent) => {
      dragging = false;
      if (moved < 6 && hover) cb.current.onSelect?.(hover.id);
      try {
        dom.releasePointerCapture(e.pointerId);
      } catch {}
    };
    const onLeave = () => {
      pointer.x = -1;
      pointer.y = -1;
    };
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("pointerleave", onLeave);

    let hover: GlobeMarker | null = null;
    let w = 1,
      h = 1;
    const resize = () => {
      const r = el.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    dist = (4.65 / Math.max(0.55, Math.min(1, (w / Math.max(1, h)) * 0.95))) / zoomT;
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);

    let raf = 0;
    let last = performance.now();
    const tmp = new THREE.Vector3();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (autoRotate && !hasFocus && !dragging && now - lastInteract > 2500) rot.ty += dt * 0.06;
      const k = 26,
        c = 10;
      rot.vx += (k * (rot.tx - rot.x) - c * rot.vx) * dt;
      rot.vy += (k * (rot.ty - rot.y) - c * rot.vy) * dt;
      rot.x += rot.vx * dt;
      rot.y += rot.vy * dt;
      globe.rotation.set(rot.x, rot.y, 0);
      ring1.rotation.y += dt * 0.08;
      ring2.rotation.y -= dt * 0.055;
      const aspectFit = Math.min(1, (w / Math.max(1, h)) * 0.95);
      const distT = (4.65 / Math.max(0.55, aspectFit)) / zoomT;
      dist += (distT - dist) * Math.min(1, dt * 3.8);
      offX += (offXT - offX) * Math.min(1, dt * 3.2);
      camera.position.set(0, 0, dist);
      camera.setViewOffset(w, h, -offX * w, 0, w, h);
      beaconMat.uniforms.uTime.value = now / 1000;
      arcMat.uniforms.uTime.value = now / 1000;

      let best: GlobeMarker | null = null;
      let bestD = 16;
      let bx = 0,
        by = 0;
      if (pointer.x >= 0 && !dragging) {
        globe.updateMatrixWorld();
        markerVecs.forEach((v, i) => {
          tmp.copy(v).applyMatrix4(globe.matrixWorld);
          const facing = tmp.clone().normalize().dot(camera.position.clone().sub(tmp).normalize());
          if (facing < 0.1) return;
          tmp.project(camera);
          const sx = (tmp.x * 0.5 + 0.5) * w,
            sy = (-tmp.y * 0.5 + 0.5) * h;
          const d = Math.hypot(sx - pointer.x, sy - pointer.y);
          if (d < bestD) {
            bestD = d;
            best = markerData[i];
            bx = sx;
            by = sy;
          }
        });
      }
      if (best !== hover) {
        hover = best;
        dom.style.cursor = hover ? "pointer" : "grab";
        cb.current.onHover?.(hover ? (hover as GlobeMarker).id : null);
        setTip(hover ? { x: bx, y: by, m: hover } : null);
      } else if (hover) setTip({ x: bx, y: by, m: hover });
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointerleave", onLeave);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose?.());
        else mat?.dispose?.();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      dom.remove();
      api.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, arcs, autoRotate]);

  useEffect(() => {
    api.current?.setMarkers(markers);
  }, [markers]);
  useEffect(() => {
    api.current?.setFocus(focus);
  }, [focus?.lat, focus?.lng, focus?.zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    api.current?.setActive(activeId);
  }, [activeId]);
  useEffect(() => {
    api.current?.setOffset(offsetX);
  }, [offsetX]);

  if (webglFailed) {
    return (
      <div className={`relative grid h-full w-full place-items-center ${className}`}>
        <svg viewBox="0 0 360 180" className="h-full max-h-[420px] w-full max-w-[680px] p-4" role="img" aria-label="Global portfolio map">
          <rect x="0" y="0" width="360" height="180" rx="12" fill="none" stroke={theme === "dark" ? "rgba(252,250,246,0.12)" : "rgba(30,37,41,0.14)"} strokeWidth="0.6" />
          {[-60, -30, 0, 30, 60].map((lat) => (
            <line key={lat} x1="0" y1={90 - lat} x2="360" y2={90 - lat} stroke={theme === "dark" ? "rgba(252,250,246,0.07)" : "rgba(30,37,41,0.08)"} strokeWidth="0.5" />
          ))}
          {[-120, -60, 0, 60, 120].map((lng) => (
            <line key={lng} x1={lng + 180} y1="0" x2={lng + 180} y2="180" stroke={theme === "dark" ? "rgba(252,250,246,0.07)" : "rgba(30,37,41,0.08)"} strokeWidth="0.5" />
          ))}
          {markers.map((m) => (
            <circle
              key={m.id}
              cx={m.lng + 180}
              cy={90 - m.lat}
              r={m.dim ? 1.8 : 2.5 + m.weight * 2}
              fill="#C8102E"
              opacity={m.dim ? 0.28 : 0.92}
              className="cursor-pointer"
              onClick={() => onSelect?.(m.id)}
            >
              <title>{`${m.label}${m.sub ? ` | ${m.sub}` : ""}`}</title>
            </circle>
          ))}
        </svg>
      </div>
    );
  }

  return (
    <div ref={host} className={`h-full w-full ${className.includes("absolute") ? "" : "relative"} ${className}`}>
      {tip && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap"
          style={{ left: tip.x, top: tip.y - 18, transform: "translate(-50%, -100%)" }}
        >
          <div className={`shadow-ambient rounded-2xl border px-3.5 py-2.5 ${theme === "dark" ? "border-stone/40 bg-limewash text-charcoal" : "border-limewash/15 bg-obsidian text-limewash"}`}>
            <div className="serif text-[14.5px] leading-tight">{tip.m.label}</div>
            {tip.m.sub && <div className="mt-1 text-[11px] opacity-70">{tip.m.sub}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
