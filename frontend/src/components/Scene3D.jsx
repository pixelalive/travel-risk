// Three.js scene: a dotted globe turned toward Pakistan, glowing arcs between our 5 cities
// with "trips" moving along them, and a shell of drifting air-quality particles.
// Plain three.js (no React wrapper library). Loaded lazily, so pages without it don't download it.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { PLACES } from "../lib/format";

const PALETTES = {
  light: { dots: 0x475569, dotsOpacity: 0.38, core: 0xe0e7ff, arc: 0x4f46e5, trip: 0x0e7490, city: 0x059669, air: [0x10b981, 0x22d3ee, 0xf59e0b] },
  dark: { dots: 0x94a3b8, dotsOpacity: 0.5, core: 0x1e1b4b, arc: 0x22d3ee, trip: 0xffffff, city: 0x34d399, air: [0x34d399, 0x22d3ee, 0xfbbf24] },
};

// Convert latitude/longitude to a point on a sphere of radius r.
function latLonToVec(lat, lon, r = 1) {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  );
}

// Evenly spread n points over a sphere (Fibonacci lattice), O(n).
function fibonacciSphere(n, r) {
  const pos = new Float32Array(n * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const rad = Math.sqrt(1 - y * y);
    const t = golden * i;
    pos.set([Math.cos(t) * rad * r, y * r, Math.sin(t) * rad * r], i * 3);
  }
  return pos;
}

export default function Scene3D({ variant = "hero" }) {
  const hostRef = useRef(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      return undefined; // No WebGL: the CSS gradient behind the scene is shown instead.
    }
    const small = window.innerWidth < 700;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 2));
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const baseZ = variant === "auth" ? 3.2 : 2.75;
    camera.position.set(0, 0, baseZ);

    // Outer group tilts toward Pakistan's latitude; inner group turns toward its longitude.
    const tilt = new THREE.Group();
    const globe = new THREE.Group();
    tilt.add(globe);
    scene.add(tilt);
    // Face a point south-west of Pakistan, so Pakistan sits up and to the right and its
    // arcs are seen from the side instead of pointing straight at the camera.
    const center = latLonToVec(16, 40);
    const baseYaw = Math.atan2(-center.x, center.z);
    globe.rotation.y = baseYaw;
    tilt.rotation.x = THREE.MathUtils.degToRad(16);

    // Disposable resources, cleaned up when the page changes.
    const geometries = [];
    const materials = [];
    const track = (g, m) => { geometries.push(g); materials.push(m); return [g, m]; };

    // 1. Solid core so dots on the far side are hidden.
    const [coreGeo, coreMat] = track(
      new THREE.SphereGeometry(0.985, 48, 48),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9 }),
    );
    globe.add(new THREE.Mesh(coreGeo, coreMat));

    // 2. Dotted surface.
    const [dotGeo, dotMat] = track(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: small ? 0.016 : 0.013, transparent: true }));
    dotGeo.setAttribute("position", new THREE.BufferAttribute(fibonacciSphere(small ? 1400 : 2600, 1), 3));
    globe.add(new THREE.Points(dotGeo, dotMat));

    // 3. City markers.
    const [cityGeo, cityMat] = track(new THREE.SphereGeometry(0.011, 16, 16), new THREE.MeshBasicMaterial());
    const [haloGeo, haloMat] = track(new THREE.RingGeometry(0.014, 0.019, 32), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide }));
    const halos = [];
    const cityVecs = PLACES.map((p) => latLonToVec(p.lat, p.lon, 1.002));
    cityVecs.forEach((v) => {
      const dot = new THREE.Mesh(cityGeo, cityMat);
      dot.position.copy(v);
      globe.add(dot);
      const halo = new THREE.Mesh(haloGeo, haloMat.clone());
      materials.push(halo.material);
      halo.position.copy(v);
      halo.lookAt(v.clone().multiplyScalar(2));
      globe.add(halo);
      halos.push(halo);
    });

    // 4. Arcs between cities, each with a moving "trip" dot.
    const pairs = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 3], [2, 4], [4, 1]];
    const arcMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.85 });
    materials.push(arcMat);
    const [tripGeo, tripMat] = track(new THREE.SphereGeometry(0.008, 12, 12), new THREE.MeshBasicMaterial());
    const trips = pairs.map(([a, b], i) => {
      const va = cityVecs[a];
      const vb = cityVecs[b];
      const lift = 1.02 + va.distanceTo(vb) * 0.75;
      const mid = va.clone().add(vb).normalize().multiplyScalar(lift);
      const curve = new THREE.QuadraticBezierCurve3(va, mid, vb);
      const g = new THREE.BufferGeometry().setFromPoints(curve.getPoints(48));
      geometries.push(g);
      globe.add(new THREE.Line(g, arcMat));
      const dot = new THREE.Mesh(tripGeo, tripMat);
      globe.add(dot);
      return { curve, dot, speed: 0.12 + (i % 3) * 0.05, offset: i / pairs.length };
    });

    // 5. Air particles: a slowly drifting shell coloured like the AQI scale.
    const airCount = small ? 260 : 600;
    const airPos = new Float32Array(airCount * 3);
    const airCol = new Float32Array(airCount * 3);
    for (let i = 0; i < airCount; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(1.15 + Math.random() * 0.7);
      airPos.set([v.x, v.y, v.z], i * 3);
    }
    const [airGeo, airMat] = track(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({ size: small ? 0.03 : 0.024, vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false }),
    );
    airGeo.setAttribute("position", new THREE.BufferAttribute(airPos, 3));
    airGeo.setAttribute("color", new THREE.BufferAttribute(airCol, 3));
    const air = new THREE.Points(airGeo, airMat);
    scene.add(air);

    // With reduced motion we draw single frames on demand instead of animating.
    let renderNow = null;

    // Colours follow the light/dark theme (watch the data-theme attribute on <html>).
    const applyTheme = () => {
      const p = PALETTES[document.documentElement.dataset.theme === "dark" ? "dark" : "light"];
      dotMat.color.setHex(p.dots);
      dotMat.opacity = p.dotsOpacity;
      coreMat.color.setHex(p.core);
      arcMat.color.setHex(p.arc);
      tripMat.color.setHex(p.trip);
      cityMat.color.setHex(p.city);
      halos.forEach((h) => h.material.color.setHex(p.city));
      const c = new THREE.Color();
      for (let i = 0; i < airCount; i++) {
        c.setHex(p.air[i % p.air.length]);
        airCol.set([c.r, c.g, c.b], i * 3);
      }
      airGeo.attributes.color.needsUpdate = true;
      renderNow?.();
    };
    applyTheme();
    const themeObserver = new MutationObserver(applyTheme);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    // Responsive: resize the canvas whenever its box changes size.
    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // On tall, narrow boxes (phones) move the camera back so the globe still fits.
      camera.position.z = baseZ * Math.max(1.06, 1.1 / camera.aspect);
      camera.updateProjectionMatrix();
      renderNow?.();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    // Pointer parallax: the camera leans toward the mouse.
    const pointer = { x: 0, y: 0 };
    const onPointer = (e) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    // Only animate while visible on screen and the tab is open.
    let visible = true;
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    io.observe(host);

    const clock = new THREE.Clock();
    let frame = 0;
    const render = () => {
      const t = clock.getElapsedTime();
      globe.rotation.y = baseYaw + Math.sin(t * 0.12) * 0.3;
      air.rotation.y = t * 0.03;
      air.rotation.x = Math.sin(t * 0.05) * 0.2;
      trips.forEach((tr) => tr.dot.position.copy(tr.curve.getPoint((t * tr.speed + tr.offset) % 1)));
      halos.forEach((h, i) => {
        const s = 1 + ((t * 0.6 + i * 0.2) % 1) * 1.2;
        h.scale.setScalar(s);
        h.material.opacity = 1 - (s - 1) / 1.2;
      });
      camera.position.x += (pointer.x * 0.35 - camera.position.x) * 0.04;
      camera.position.y += (-pointer.y * 0.25 - camera.position.y) * 0.04;
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    };
    const loop = () => {
      frame = requestAnimationFrame(loop);
      if (visible && !document.hidden) render();
    };
    if (reduceMotion) {
      renderNow = render;
      render();
    } else loop();

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointer);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      io.disconnect();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [variant]);

  return <div ref={hostRef} className="scene-canvas" />;
}
