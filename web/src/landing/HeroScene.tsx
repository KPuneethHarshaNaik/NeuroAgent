import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { heroWave, sampleWave } from "@/landing/wave";

const SAMPLES = 720;

/** Three motor-cortex traces: C3 cyan, Cz violet, C4 amber. Drawn, not recorded. */
const TRACES = [
  { color: 0x5ee7f5, y: 0.34, phase: 0.4, svg: "#5ee7f5" },
  { color: 0x8b7cff, y: 0, phase: 1.7, svg: "#8b7cff" },
  { color: 0xffb454, y: -0.34, phase: 2.9, svg: "#ffb454" },
] as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * The page's one signature: three glowing traces that lift under the cursor and compress as the
 * hero scrolls away. One frame paints on mount. The loop stops off-screen, in a hidden tab, and
 * entirely when reduced motion is requested — that case, and a missing WebGL context, draw the
 * same waveform once as SVG.
 */
export function HeroScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduced) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setFailed(true);
      return;
    }
    if (!renderer.getContext()) {
      setFailed(true);
      return;
    }

    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 2;

    const lines = TRACES.map((trace) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SAMPLES * 3), 3));
      const material = new THREE.LineBasicMaterial({
        color: trace.color,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geometry, material);
      scene.add(line);
      const glowMaterial = new THREE.LineBasicMaterial({
        color: trace.color,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const glow = new THREE.Line(geometry.clone(), glowMaterial);
      scene.add(glow);
      return { line, glow, base: trace.y, phase: trace.phase };
    });

    const gridGeometry = new THREE.BufferGeometry();
    const grid = new THREE.LineSegments(
      gridGeometry,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, depthWrite: false }),
    );
    scene.add(grid);

    const buildGrid = () => {
      const half = camera.right;
      gridGeometry.setFromPoints([-0.62, -0.28, 0.06, 0.4].flatMap((y) => [new THREE.Vector3(-half, y, 0), new THREE.Vector3(half, y, 0)]));
    };

    let cursorX = 0.2;
    let cursorTargetX = 0.2;
    let gain = 1;
    let gainTarget = 1;
    let scroll = 0;
    let scrollTarget = 0;
    let visible = true;
    let frame = 0;
    let last = 0;
    let time = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const aspect = parent.clientWidth / Math.max(parent.clientHeight, 1);
      camera.left = -aspect;
      camera.right = aspect;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(parent.clientWidth, parent.clientHeight, false);
      buildGrid();
      draw(0);
    };

    const draw = (dt: number) => {
      time += dt;
      cursorX += (cursorTargetX - cursorX) * Math.min(1, dt * 4);
      gain += (gainTarget - gain) * Math.min(1, dt * 3);
      scroll += (scrollTarget - scroll) * Math.min(1, dt * 3);
      const half = camera.right;
      for (const { line, glow, base, phase } of lines) {
        const attribute = line.geometry.getAttribute("position") as THREE.BufferAttribute;
        const array = attribute.array as Float32Array;
        const glowArray = (glow.geometry.getAttribute("position") as THREE.BufferAttribute).array as Float32Array;
        for (let i = 0; i < SAMPLES; i += 1) {
          const u = (i / (SAMPLES - 1)) * 2 - 1;
          const wave = heroWave(u + phase * 0.15 + scroll * 0.16, time + phase, cursorX / half, gain) * 0.22;
          const y = clamp(base + wave - scroll * 0.08, -0.92, 0.92);
          array[i * 3] = u * half;
          array[i * 3 + 1] = y;
          glowArray[i * 3] = u * half;
          glowArray[i * 3 + 1] = y + 0.012;
        }
        attribute.needsUpdate = true;
        (glow.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      }
      renderer.render(scene, camera);
    };

    const tick = (now: number) => {
      if (!visible) return;
      frame = requestAnimationFrame(tick);
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
      last = now;
      draw(dt);
    };
    const start = () => {
      if (!visible || frame) return;
      last = 0;
      frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      cursorTargetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2 * camera.right;
      gainTarget = 1 + Math.min(Math.abs(cursorTargetX) / camera.right, 1) * 0.35;
    };
    const onPointerLeave = () => {
      cursorTargetX = 0.2;
      gainTarget = 1;
    };
    const onScroll = () => {
      const hero = canvas.parentElement?.parentElement;
      scrollTarget = Math.min(window.scrollY / Math.max(hero?.offsetHeight ?? window.innerHeight, 1), 1);
    };
    const onVisibility = () => {
      visible = document.visibilityState === "visible";
      if (visible) start();
      else stop();
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && document.visibilityState === "visible";
        if (visible) start();
        else stop();
      },
      { threshold: 0.05 },
    );
    observer.observe(canvas);

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    onScroll();
    resize();
    start();

    return () => {
      stop();
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
      for (const { line, glow } of lines) {
        line.geometry.dispose();
        glow.geometry.dispose();
        (line.material as THREE.Material).dispose();
        (glow.material as THREE.Material).dispose();
      }
      gridGeometry.dispose();
      renderer.dispose();
    };
  }, [reduced]);

  if (reduced || failed) return <StaticTraces />;

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" data-testid="hero-canvas" />;
}

function StaticTraces() {
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true" data-testid="hero-svg-fallback">
      {[28, 50, 72].map((y) => (
        <line key={y} x1="0" y1={y} x2="1000" y2={y} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
      ))}
      {TRACES.map((trace, index) => {
        const points = sampleWave(280, { t: 0.6 + trace.phase, cursorX: 0.12, gain: 0.55 });
        const path = points
          .map((point, i) => `${i === 0 ? "M" : "L"}${(((point.x + 1) / 2) * 1000).toFixed(1)} ${(50 - index * 22 + 22 - point.y * 10).toFixed(1)}`)
          .join(" ");
        return <path key={trace.svg} d={path} fill="none" stroke={trace.svg} strokeWidth="1.3" vectorEffect="non-scaling-stroke" />;
      })}
    </svg>
  );
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const listener = () => setReduced(query.matches);
    query.addEventListener("change", listener);
    return () => query.removeEventListener("change", listener);
  }, []);
  return reduced;
}
