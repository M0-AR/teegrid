"use client";

import { ContactShadows, Float, RoundedBox, useCursor } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { CourseMarker } from "./course-map";

const fairway = Array.from({ length: 15 }).map((_, index) => {
  const x = -2.8 + index * 0.41;
  const z = Math.sin(index * 0.48) * 0.78;
  return { x, z, index };
});

const trees = [
  [-3.6, 0.3, -1.8],
  [-3.1, 0.3, -2.2],
  [-2.4, 0.3, -2.4],
  [-1.4, 0.3, -2.5],
  [-0.4, 0.3, -2.4],
  [0.6, 0.3, -2.2],
  [1.7, 0.3, -2.3],
  [2.7, 0.3, -1.8],
  [3.5, 0.3, -0.9],
  [3.6, 0.3, 1.1],
  [3.0, 0.3, 1.9],
  [2.2, 0.3, 2.3],
  [1.2, 0.3, 2.5],
  [0.2, 0.3, 2.4],
  [-0.9, 0.3, 2.5],
  [-2.0, 0.3, 2.2],
  [-3.0, 0.3, 1.6],
  [-3.6, 0.3, 0.4],
] as const;

const treeTones = ["#1c5a43", "#25694d", "#174b39", "#2d7354"] as const;

function Tree({ position }: { position: readonly [number, number, number] }) {
  const seed = Math.abs(Math.round(position[0] * 10) + Math.round(position[2] * 10));
  const tone = treeTones[seed % treeTones.length];

  return (
    <group position={position}>
      <mesh position={[0, 0.18, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.06, 0.36, 5]} />
        <meshStandardMaterial color="#6f5136" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.58, 0]} castShadow>
        <coneGeometry args={[0.27, 0.72, 6]} />
        <meshStandardMaterial color={tone} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.86, 0]} castShadow>
        <coneGeometry args={[0.19, 0.5, 6]} />
        <meshStandardMaterial color={tone} roughness={0.8} />
      </mesh>
    </group>
  );
}

function Flag() {
  const flag = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!flag.current) return;
    flag.current.rotation.y = Math.sin(clock.elapsedTime * 1.4) * 0.08;
  });

  return (
    <group position={[2.95, 0.36, -0.35]}>
      <mesh position={[0, 0.72, 0]} castShadow>
        <cylinderGeometry args={[0.018, 0.018, 1.4, 6]} />
        <meshStandardMaterial color="#f0e6ce" roughness={0.6} />
      </mesh>
      <group ref={flag} position={[0, 1.2, 0]}>
        <mesh position={[0.22, 0, 0]} castShadow>
          <planeGeometry args={[0.44, 0.26]} />
          <meshStandardMaterial color="#c8a24a" side={THREE.DoubleSide} roughness={0.6} />
        </mesh>
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
        <circleGeometry args={[0.075, 20]} />
        <meshStandardMaterial color="#0a2c22" />
      </mesh>
    </group>
  );
}

function Marker({
  marker,
  index,
  total,
  selected,
  onSelect,
}: {
  marker: CourseMarker;
  index: number;
  total: number;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);

  const position = useMemo<[number, number, number]>(() => {
    const t = total <= 1 ? 0.5 : index / (total - 1);
    const x = -2.55 + t * 4.6;
    const z = Math.sin(t * Math.PI * 2.35) * 0.72 + (index % 2 === 0 ? 0.22 : -0.22);
    return [x, 0.44, z];
  }, [index, total]);

  useFrame(({ clock }) => {
    if (!group.current) return;
    const bob = Math.sin(clock.elapsedTime * 2 + index) * 0.035;
    group.current.position.y = position[1] + bob;
    const target = selected || hovered ? 1.22 : 1;
    group.current.scale.lerp(new THREE.Vector3(target, target, target), 0.12);
    group.current.rotation.y += 0.006;
  });

  const color =
    marker.status === "checked_in" ? "#8fd0a8" : selected ? "#e5cc86" : "#f2e7cf";

  return (
    <group
      ref={group}
      position={position}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(marker.id);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      <mesh castShadow>
        <sphereGeometry args={[0.14, 16, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={selected ? "#c8a24a" : "#000000"}
          emissiveIntensity={selected ? 0.65 : 0}
          roughness={0.35}
        />
      </mesh>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.2, 0.24, 28]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={selected ? 0.95 : 0.45}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0.26, 0]}>
        <cylinderGeometry args={[0.008, 0.008, 0.38, 5]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} />
      </mesh>
    </group>
  );
}

function Ball() {
  const ball = useRef<THREE.Mesh>(null);
  const curve = useMemo(
    () =>
      new THREE.CatmullRomCurve3(
        fairway.slice(0, 13).map(
          (point) => new THREE.Vector3(point.x, 0.35, point.z),
        ),
      ),
    [],
  );

  useFrame(({ clock }) => {
    if (!ball.current) return;
    const t = (clock.elapsedTime * 0.035) % 1;
    const point = curve.getPoint(t);
    ball.current.position.set(point.x, 0.34 + Math.sin(t * Math.PI) * 0.06, point.z);
  });

  return (
    <mesh ref={ball} castShadow>
      <sphereGeometry args={[0.065, 12, 12]} />
      <meshStandardMaterial color="#fffdf6" roughness={0.4} />
    </mesh>
  );
}

function Island({
  markers,
  selectedId,
  onSelect,
}: {
  markers: CourseMarker[];
  selectedId?: string;
  onSelect?: (id: string) => void;
}) {
  const group = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (group.current) {
      group.current.rotation.y += delta * 0.025;
    }
  });

  return (
    <Float speed={1.1} rotationIntensity={0.05} floatIntensity={0.34}>
      <group ref={group} position={[0, -0.2, 0]}>
        <mesh position={[0, -0.55, 0]} receiveShadow castShadow>
          <cylinderGeometry args={[4.4, 4.2, 0.72, 8]} />
          <meshStandardMaterial color="#0a3026" roughness={0.95} />
        </mesh>
        <mesh position={[0, -0.2, 0]} receiveShadow castShadow>
          <cylinderGeometry args={[4.15, 4.3, 0.3, 8]} />
          <meshStandardMaterial color="#194c3a" roughness={0.92} />
        </mesh>
        <mesh position={[0, -0.02, 0]} receiveShadow>
          <cylinderGeometry args={[4.05, 4.12, 0.12, 8]} />
          <meshStandardMaterial color="#2d6b50" roughness={0.9} />
        </mesh>

        <mesh position={[-2.4, 0.06, 1.55]} rotation={[-Math.PI / 2, 0, 0.3]} receiveShadow>
          <circleGeometry args={[0.72, 20]} />
          <meshStandardMaterial color="#205f5c" roughness={0.25} metalness={0.1} />
        </mesh>

        {fairway.map((point) => (
          <RoundedBox
            key={point.index}
            args={[0.62, 0.12, point.index % 2 === 0 ? 1.02 : 0.94]}
            radius={0.16}
            smoothness={3}
            position={[point.x, 0.08, point.z]}
            receiveShadow
          >
            <meshStandardMaterial
              color={point.index % 2 === 0 ? "#6fa264" : "#7fb072"}
              roughness={0.9}
            />
          </RoundedBox>
        ))}

        <mesh position={[2.95, 0.12, -0.35]} receiveShadow>
          <cylinderGeometry args={[0.62, 0.68, 0.1, 22]} />
          <meshStandardMaterial color="#8fc47f" roughness={0.85} />
        </mesh>
        <Flag />

        {[
          [-2.55, 0.09, -0.55, 0.24],
          [3.3, 0.09, 0.55, 0.3],
          [2.2, 0.09, 1.05, 0.2],
        ].map(([x, y, z, size], index) => (
          <mesh key={index} position={[x, y, z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[size, 18]} />
            <meshStandardMaterial color="#d8c49a" roughness={1} />
          </mesh>
        ))}

        <group position={[-3.1, 0.18, -2.35]}>
          <RoundedBox args={[0.85, 0.42, 0.55]} radius={0.08} position={[0, 0.21, 0]} castShadow>
            <meshStandardMaterial color="#d8cbb0" roughness={0.8} />
          </RoundedBox>
          <RoundedBox args={[0.98, 0.12, 0.66]} radius={0.05} position={[0, 0.46, 0]} castShadow>
            <meshStandardMaterial color="#7a4b34" roughness={0.8} />
          </RoundedBox>
        </group>

        <mesh position={[-2.2, 0.2, 2.1]} rotation={[0, 0.5, 0]} castShadow>
          <boxGeometry args={[0.62, 0.28, 0.34]} />
          <meshStandardMaterial color="#e8ddc6" roughness={0.7} />
        </mesh>

        {trees.map((position, index) => (
          <Tree key={index} position={position} />
        ))}

        {markers.slice(0, 10).map((marker, index) => (
          <Marker
            key={marker.id}
            marker={marker}
            index={index}
            total={Math.min(markers.length, 10)}
            selected={marker.id === selectedId}
            onSelect={onSelect ?? (() => undefined)}
          />
        ))}

        <Ball />
      </group>
    </Float>
  );
}

export function CourseScene({
  markers = [],
  selectedId,
  onSelect,
  interactive = true,
  active = true,
}: {
  markers?: CourseMarker[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  interactive?: boolean;
  active?: boolean;
}) {
  return (
    <Canvas
      shadows
      frameloop={active ? "always" : "never"}
      dpr={[1, 1.75]}
      camera={{ position: [6.4, 7.2, 6.4], fov: 30 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.12;
      }}
      style={{ width: "100%", height: "100%", pointerEvents: interactive ? "auto" : "none" }}
    >
      <ambientLight intensity={0.78} />
      <hemisphereLight args={["#d9eddc", "#12372b", 0.6]} />
      <directionalLight
        castShadow
        position={[4, 8, 5]}
        intensity={2.1}
        color="#fff1cf"
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
      />
      <pointLight position={[-5, 3, -4]} intensity={18} color="#c8a24a" distance={10} />
      <Island markers={markers} selectedId={selectedId} onSelect={onSelect} />
      <ContactShadows
        position={[0, -1.05, 0]}
        opacity={0.38}
        scale={13}
        blur={2.6}
        far={4.5}
        color="#051c17"
      />
    </Canvas>
  );
}
