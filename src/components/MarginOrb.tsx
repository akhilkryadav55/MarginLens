import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

interface MarginOrbProps {
  margin: number;
}

export function MarginOrb({ margin }: MarginOrbProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      setAvailable(false);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, mount.clientWidth / mount.clientHeight, 0.1, 100);
    camera.position.set(0, 0, 7.4);
    const rig = new THREE.Group();
    scene.add(rig);

    const ambient = new THREE.AmbientLight(0xe8efe1, 1.2);
    scene.add(ambient);
    const keyLight = new THREE.PointLight(0xc7f36a, 22, 18);
    keyLight.position.set(2.2, 2.4, 3.4);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0xf4f5f1, 14, 16);
    rimLight.position.set(-3, -1.5, -2);
    scene.add(rimLight);

    const coreGeometry = new THREE.IcosahedronGeometry(1.45, 4);
    const coreMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xc7f36a,
      emissive: 0x20300b,
      emissiveIntensity: 0.24,
      roughness: 0.32,
      metalness: 0.42,
      transmission: 0.2,
      thickness: 1.2,
      iridescence: 0.65,
      iridescenceIOR: 1.3,
      clearcoat: 0.8,
      clearcoatRoughness: 0.22,
    });
    const core = new THREE.Mesh(coreGeometry, coreMaterial);
    rig.add(core);

    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.49, 2),
      new THREE.MeshBasicMaterial({ color: 0xd9ff9c, wireframe: true, transparent: true, opacity: 0.35 }),
    );
    rig.add(wire);

    const ringA = new THREE.Mesh(
      new THREE.TorusGeometry(1.95, 0.012, 8, 200),
      new THREE.MeshBasicMaterial({ color: 0xb7f06c, transparent: true, opacity: 0.68 }),
    );
    ringA.rotation.set(0.9, 0.18, 0.26);
    rig.add(ringA);
    const ringB = new THREE.Mesh(
      new THREE.TorusGeometry(2.18, 0.008, 8, 200),
      new THREE.MeshBasicMaterial({ color: 0xf4f5f1, transparent: true, opacity: 0.32 }),
    );
    ringB.rotation.set(1.1, -0.6, 0.3);
    rig.add(ringB);

    const pointsCount = 520;
    const pointPositions = new Float32Array(pointsCount * 3);
    const random = (seed: number) => {
      let value = seed;
      return () => {
        value = (value * 16807) % 2147483647;
        return (value - 1) / 2147483646;
      };
    };
    const randomValue = random(51);
    for (let index = 0; index < pointsCount; index += 1) {
      const radius = 2.45 + randomValue() * 2.2;
      const theta = randomValue() * Math.PI * 2;
      const phi = Math.acos(2 * randomValue() - 1);
      pointPositions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
      pointPositions[index * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      pointPositions[index * 3 + 2] = radius * Math.cos(phi);
    }
    const pointGeometry = new THREE.BufferGeometry();
    pointGeometry.setAttribute("position", new THREE.BufferAttribute(pointPositions, 3));
    const points = new THREE.Points(
      pointGeometry,
      new THREE.PointsMaterial({ color: 0xc7f36a, size: 0.018, transparent: true, opacity: 0.62, sizeAttenuation: true }),
    );
    rig.add(points);

    const nodes: THREE.Mesh[] = [];
    for (let index = 0; index < 13; index += 1) {
      const angle = (index / 13) * Math.PI * 2;
      const node = new THREE.Mesh(
        new THREE.SphereGeometry(index % 3 === 0 ? 0.045 : 0.026, 12, 12),
        new THREE.MeshBasicMaterial({ color: index % 3 === 0 ? 0xc7f36a : 0xf4f5f1 }),
      );
      node.position.set(Math.cos(angle) * 2.55, Math.sin(angle * 1.7) * 1.62, Math.sin(angle) * 1.85);
      rig.add(node);
      nodes.push(node);
    }

    let dragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    const render = () => renderer.render(scene, camera);
    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      mount.setPointerCapture(event.pointerId);
      mount.classList.add("orb-dragging");
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      rig.rotation.y += (event.clientX - lastPointerX) * 0.008;
      rig.rotation.x = THREE.MathUtils.clamp(rig.rotation.x + (event.clientY - lastPointerY) * 0.008, -0.8, 0.8);
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      render();
    };
    const onPointerUp = (event: PointerEvent) => {
      dragging = false;
      mount.classList.remove("orb-dragging");
      if (mount.hasPointerCapture(event.pointerId)) mount.releasePointerCapture(event.pointerId);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const step = 0.12;
      if (event.key === "ArrowLeft") rig.rotation.y -= step;
      else if (event.key === "ArrowRight") rig.rotation.y += step;
      else if (event.key === "ArrowUp") rig.rotation.x = THREE.MathUtils.clamp(rig.rotation.x - step, -0.8, 0.8);
      else if (event.key === "ArrowDown") rig.rotation.x = THREE.MathUtils.clamp(rig.rotation.x + step, -0.8, 0.8);
      else return;
      event.preventDefault();
      render();
    };
    const resize = () => {
      if (!mount.clientWidth || !mount.clientHeight) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      render();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(mount);
    mount.addEventListener("pointerdown", onPointerDown);
    mount.addEventListener("pointermove", onPointerMove);
    mount.addEventListener("pointerup", onPointerUp);
    mount.addEventListener("pointercancel", onPointerUp);
    mount.addEventListener("keydown", onKeyDown);
    mount.style.touchAction = "none";
    render();

    return () => {
      resizeObserver.disconnect();
      mount.removeEventListener("pointerdown", onPointerDown);
      mount.removeEventListener("pointermove", onPointerMove);
      mount.removeEventListener("pointerup", onPointerUp);
      mount.removeEventListener("pointercancel", onPointerUp);
      mount.removeEventListener("keydown", onKeyDown);
      mount.style.touchAction = "";
      rig.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
          object.geometry.dispose();
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
          else object.material.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="orb-stage" aria-label="Interactive three-dimensional margin intelligence visualization. Drag or use arrow keys to rotate.">
      <div className="orb-glow" />
      <div ref={mountRef} className={"orb-canvas" + (available ? "" : " orb-canvas-fallback")} tabIndex={0} role="img" aria-label="3D portfolio margin constellation. Use arrow keys or drag to rotate." />
      {!available && <div className="orb-fallback-core" aria-hidden="true" />}
      <div className="orb-label orb-label-top"><span className="orb-label-dot" /> live unit economics</div>
      <div className="orb-center-readout">
        <span>gross margin</span>
        <strong>{margin.toFixed(1)}<i>%</i></strong>
      </div>
      <div className="orb-label orb-label-bottom">customer × model × feature</div>
      <span className="orb-coordinate orb-coordinate-a">01 / SIGNAL</span>
      <span className="orb-coordinate orb-coordinate-b">30D WINDOW</span>
    </div>
  );
}
