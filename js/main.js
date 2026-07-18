// ============================================================
//  自行车原理 3D 实验室
//  坐标约定：+x 车头方向，+y 向上，+z 骑行者右侧（传动侧）
// ============================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------------- 基本参数 ----------------
const WHEEL_R = 0.34;            // 车轮半径 (m)
const TIRE_R  = 0.016;           // 轮胎截面半径
const RIM_R   = WHEEL_R - TIRE_R;
const AXLE_R  = { x: -0.52, y: WHEEL_R };   // 后轴
const AXLE_F  = { x:  0.62, y: WHEEL_R };   // 前轴
const BB      = { x:  0.00, y: 0.29 };      // 五通(中轴)
const PITCH   = 0.0127;          // 链条节距 12.7mm

// 牙盘 / 飞轮齿数 → 半径 = 齿数*节距/2π
const FRONT_TEETH = [50, 34];                     // [大盘, 小盘]
const REAR_TEETH  = [32, 28, 24, 21, 18, 15, 12]; // 大→小 (内→外)
const toothR = t => t * PITCH / (2 * Math.PI);
const FRONT_R = FRONT_TEETH.map(toothR);
const REAR_R  = REAR_TEETH.map(toothR);
const FRONT_Z = [0.062, 0.052];                        // 牙盘 z
const REAR_Z  = REAR_TEETH.map((_, i) => 0.036 + i * 0.0048); // 飞轮 z（大盘靠内）

// ---------------- 全局状态 ----------------
const state = {
  cadence: 60,          // rpm
  frontGear: 1,         // 索引: 0=大盘
  rearGear: 3,
  brakeF: 0, brakeR: 0, // 0~1
  speed: 0,             // m/s
  crankAngle: 0,
  wheelAngle: 0,
  chainPhase: 0,
  // 平滑过渡中的链条参数
  cur: { rF: FRONT_R[1], zF: FRONT_Z[1], rC: REAR_R[3], zC: REAR_Z[3] },
  labelsOn: true,
};

// ---------------- 渲染器 / 场景 ----------------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
app.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(innerWidth, innerHeight);
labelRenderer.domElement.style.cssText = 'position:fixed;top:0;left:0;pointer-events:none;';
document.body.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x12141b);
scene.fog = new THREE.Fog(0x15171f, 7, 20);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.01, 60);
camera.position.set(1.6, 0.85, 2.4);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxDistance = 8;
controls.minDistance = 0.25;
controls.maxPolarAngle = Math.PI * 0.55;

// ---------------- 灯光 ----------------
scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x30281f, 0.5));
const sun = new THREE.DirectionalLight(0xfff2e0, 2.6);
sun.position.set(2.5, 4, 2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -1.6; sun.shadow.camera.right = 1.6;
sun.shadow.camera.top = 1.6;  sun.shadow.camera.bottom = -0.6;
sun.shadow.bias = -0.0004;
scene.add(sun);
const rim = new THREE.DirectionalLight(0x88aaff, 0.9);
rim.position.set(-3, 2, -2.5);
scene.add(rim);

// ---------------- 材质 ----------------
const M = {
  paint:  new THREE.MeshPhysicalMaterial({ color: 0xc8352a, metalness: 0.75, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12 }),
  paint2: new THREE.MeshPhysicalMaterial({ color: 0x1b1e24, metalness: 0.6, roughness: 0.35, clearcoat: 0.6 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xd8dde4, metalness: 1.0, roughness: 0.18 }),
  alu:    new THREE.MeshStandardMaterial({ color: 0x9aa2ad, metalness: 0.95, roughness: 0.34 }),
  dark:   new THREE.MeshStandardMaterial({ color: 0x22252b, metalness: 0.7, roughness: 0.5 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0.0, roughness: 0.92 }),
  chain:  new THREE.MeshStandardMaterial({ color: 0x63686f, metalness: 1.0, roughness: 0.42 }),
  cogs:   new THREE.MeshStandardMaterial({ color: 0xb7bdc6, metalness: 1.0, roughness: 0.3 }),
  saddle: new THREE.MeshStandardMaterial({ color: 0x201c19, metalness: 0.05, roughness: 0.8 }),
  redAno: new THREE.MeshStandardMaterial({ color: 0xd8362a, metalness: 0.9, roughness: 0.3 }),
  blueAno:new THREE.MeshStandardMaterial({ color: 0x2f6fd0, metalness: 0.9, roughness: 0.3 }),
  pad:    new THREE.MeshStandardMaterial({ color: 0x3a3f46, metalness: 0.2, roughness: 0.85 }),
  cable:  new THREE.MeshStandardMaterial({ color: 0x111214, metalness: 0.3, roughness: 0.55 }),
};

const bike = new THREE.Group();
scene.add(bike);

// ---------------- 小工具 ----------------
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function tube(p1, p2, r, mat, r2) {
  // 两点间圆柱（可两端不同半径）
  const dir = V3(...p2).sub(V3(...p1));
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r2 ?? r, r, len, 24);
  const m = new THREE.Mesh(g, mat);
  m.position.copy(V3(...p1).add(V3(...p2)).multiplyScalar(0.5));
  m.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.normalize());
  m.castShadow = true;
  return m;
}
function box(w, h, d, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true;
  return m;
}
function cyl(r, h, mat, seg = 32) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
  m.rotation.x = Math.PI / 2; // 轴向 z
  m.castShadow = true;
  return m;
}
function makeLabel(text, hot = false) {
  const div = document.createElement('div');
  div.className = 'tag3d' + (hot ? ' hot' : '');
  div.textContent = text;
  return new CSS2DObject(div);
}
const labels = [];
function addLabel(parent, text, x, y, z, hot) {
  const l = makeLabel(text, hot);
  l.position.set(x, y, z);
  parent.add(l);
  labels.push(l);
  return l;
}

// ============================================================
//  地面（滚动路面，体现车速）
// ============================================================
const groundCanvas = document.createElement('canvas');
groundCanvas.width = 512; groundCanvas.height = 512;
{
  const c = groundCanvas.getContext('2d');
  c.fillStyle = '#191b21'; c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) { // 沥青颗粒
    const g = 40 + Math.random() * 70;
    c.fillStyle = `rgba(${g},${g},${g + 8},${0.25 + Math.random() * 0.3})`;
    c.fillRect(Math.random() * 512, Math.random() * 512, 1.6, 1.6);
  }
}
const groundTex = new THREE.CanvasTexture(groundCanvas);
groundTex.colorSpace = THREE.SRGBColorSpace;
groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
groundTex.repeat.set(10, 10);
groundTex.anisotropy = 8;
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(44, 44),
  new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 })
);
ground.rotation.x = -Math.PI / 2;
ground.rotation.z = -Math.PI / 2;   // 纹理 v 方向对应世界 x，滚动直观
ground.receiveShadow = true;
scene.add(ground);

// 车道虚线（随车速向后滚动）
const dashCanvas = document.createElement('canvas');
dashCanvas.width = 256; dashCanvas.height = 32;
{
  const c = dashCanvas.getContext('2d');
  c.clearRect(0, 0, 256, 32);
  c.fillStyle = 'rgba(215,208,185,0.75)';
  c.fillRect(20, 8, 110, 16);
}
const dashTex = new THREE.CanvasTexture(dashCanvas);
dashTex.colorSpace = THREE.SRGBColorSpace;
dashTex.wrapS = THREE.RepeatWrapping;
dashTex.repeat.set(9, 1);
const laneLines = [];
for (const zOff of [-1.7, 1.7]) {
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 0.14),
    new THREE.MeshBasicMaterial({ map: dashTex, transparent: true, depthWrite: false })
  );
  line.rotation.x = -Math.PI / 2;
  line.position.set(0, 0.002, zOff);
  scene.add(line);
  laneLines.push(line);
}

// 天空渐变穹顶
const skyGeo = new THREE.SphereGeometry(28, 24, 16);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: {},
  vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `varying vec3 vP; void main(){
    float h = clamp(normalize(vP).y * 0.5 + 0.25, 0.0, 1.0);
    vec3 c = mix(vec3(0.10,0.11,0.15), vec3(0.035,0.04,0.06), h);
    gl_FragColor = vec4(c, 1.0);
  }`,
});
scene.add(new THREE.Mesh(skyGeo, skyMat));

// ============================================================
//  车轮
// ============================================================
function buildWheel() {
  const w = new THREE.Group();
  // 轮胎
  const tire = new THREE.Mesh(new THREE.TorusGeometry(RIM_R + TIRE_R * 0.72, TIRE_R, 24, 96), M.rubber);
  tire.castShadow = true;
  w.add(tire);
  // 轮圈（双层）
  const rimMesh = new THREE.Mesh(new THREE.CylinderGeometry(RIM_R, RIM_R, 0.026, 64, 1, true), M.alu);
  rimMesh.rotation.x = Math.PI / 2;
  const rimIn = new THREE.Mesh(new THREE.CylinderGeometry(RIM_R - 0.012, RIM_R - 0.012, 0.022, 64, 1, true), M.alu);
  rimIn.rotation.x = Math.PI / 2;
  w.add(rimMesh, rimIn);
  // 花鼓
  const hub = cyl(0.016, 0.09, M.chrome);
  w.add(hub);
  // 辐条
  const spokeG = new THREE.CylinderGeometry(0.0011, 0.0011, RIM_R - 0.02, 6);
  const spokeM = new THREE.InstancedMesh(spokeG, M.chrome, 28);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const side = i % 2 ? 0.032 : -0.032;
    const hubP = V3(Math.cos(a) * 0.02, Math.sin(a) * 0.02, side);
    const rimP = V3(Math.cos(a + 0.25) * (RIM_R - 0.01), Math.sin(a + 0.25) * (RIM_R - 0.01), 0);
    dummy.position.copy(hubP).add(rimP).multiplyScalar(0.5);
    dummy.quaternion.setFromUnitVectors(V3(0, 1, 0), rimP.clone().sub(hubP).normalize());
    dummy.updateMatrix();
    spokeM.setMatrixAt(i, dummy.matrix);
  }
  w.add(spokeM);
  // 气嘴
  const valve = cyl(0.003, 0.03, M.dark, 12);
  valve.rotation.set(0, 0, 0); valve.rotation.z = 0;
  valve.position.set(0, -(RIM_R - 0.03), 0);
  valve.rotation.x = 0; valve.rotation.z = Math.PI / 2;
  w.add(valve);
  return w;
}

const wheelR = buildWheel(); wheelR.position.set(AXLE_R.x, AXLE_R.y, 0); bike.add(wheelR);
const wheelF = buildWheel(); wheelF.position.set(AXLE_F.x, AXLE_F.y, 0); bike.add(wheelF);

// ============================================================
//  车架
// ============================================================
const seatCluster = { x: -0.13, y: 0.78 };
const headTop = { x: 0.475, y: 0.885 };
const headBot = { x: 0.508, y: 0.755 };
const crown  = { x: 0.528, y: 0.705 };

const frame = new THREE.Group();
frame.add(
  tube([BB.x, BB.y, 0], [seatCluster.x, seatCluster.y, 0], 0.016, M.paint),                 // 立管
  tube([seatCluster.x, seatCluster.y, 0], [headTop.x - 0.01, headTop.y - 0.02, 0], 0.015, M.paint), // 上管
  tube([BB.x, BB.y, 0], [headBot.x - 0.015, headBot.y - 0.008, 0], 0.019, M.paint),         // 下管
  tube([headTop.x - 0.008, headTop.y + 0.03, 0], [headBot.x + 0.005, headBot.y - 0.02, 0], 0.021, M.paint), // 头管
  // 后下叉 × 2
  tube([BB.x, BB.y, 0.03], [AXLE_R.x, AXLE_R.y - 0.003, 0.066], 0.009, M.paint),
  tube([BB.x, BB.y, -0.03], [AXLE_R.x, AXLE_R.y - 0.003, -0.066], 0.009, M.paint),
  // 后上叉 × 2
  tube([seatCluster.x, seatCluster.y - 0.02, 0.012], [AXLE_R.x, AXLE_R.y + 0.006, 0.064], 0.008, M.paint),
  tube([seatCluster.x, seatCluster.y - 0.02, -0.012], [AXLE_R.x, AXLE_R.y + 0.006, -0.064], 0.008, M.paint),
);
// 五通壳
const bbShell = cyl(0.024, 0.075, M.paint2); bbShell.position.set(BB.x, BB.y, 0); frame.add(bbShell);
// 轴杆（连接叉端与花鼓）
for (const ax of [AXLE_R, AXLE_F]) {
  const rod = cyl(0.0048, 0.14, M.chrome, 16);
  rod.position.set(ax.x, ax.y, 0);
  frame.add(rod);
}
// 前叉
const fork = new THREE.Group();
fork.add(
  tube([crown.x - 0.006, crown.y + 0.03, 0], [crown.x, crown.y - 0.012, 0], 0.02, M.paint2), // 叉肩
  tube([crown.x, crown.y - 0.005, 0.028], [AXLE_F.x, AXLE_F.y, 0.052], 0.011, M.paint2, 0.008),
  tube([crown.x, crown.y - 0.005, -0.028], [AXLE_F.x, AXLE_F.y, -0.052], 0.011, M.paint2, 0.008),
);
frame.add(fork);
// 座杆 + 座垫
frame.add(tube([seatCluster.x, seatCluster.y, 0], [-0.155, 0.885, 0], 0.012, M.chrome));
const saddle = new THREE.Mesh(new THREE.SphereGeometry(0.09, 32, 20), M.saddle);
saddle.scale.set(1.35, 0.28, 0.55);
saddle.position.set(-0.145, 0.9, 0);
saddle.castShadow = true;
frame.add(saddle);
// 把立 + 车把
frame.add(tube([headTop.x - 0.004, headTop.y + 0.035, 0], [headTop.x + 0.05, headTop.y + 0.06, 0], 0.013, M.dark));
const bar = { x: headTop.x + 0.055, y: headTop.y + 0.065 };
frame.add(tube([bar.x, bar.y, -0.24], [bar.x, bar.y, 0.24], 0.011, M.dark));
// 握把
for (const s of [1, -1]) {
  const grip = cyl(0.015, 0.11, M.rubber, 20);
  grip.position.set(bar.x, bar.y, s * 0.195);
  frame.add(grip);
}
bike.add(frame);

// 刹车把手（会随刹车量转动）
const leverGroups = {};
for (const [key, s] of [['F', 1], ['R', -1]]) {   // 右手=前刹, 左手=后刹
  const g = new THREE.Group();
  g.position.set(bar.x, bar.y, s * 0.15);
  const body = box(0.03, 0.024, 0.03, M.dark); body.position.y = -0.012; g.add(body);
  const lever = new THREE.Group();
  const blade = tube([0, 0, 0], [0.085, -0.035, 0], 0.0045, M.alu);
  lever.add(blade);
  lever.position.set(0.012, -0.02, 0);
  g.add(lever);
  leverGroups[key] = lever;
  frame.add(g);
}
addLabel(frame, '刹把（杠杆省力）', bar.x + 0.05, bar.y + 0.07, 0.15, true);

// ============================================================
//  传动系统：曲柄 / 牙盘 / 飞轮 / 后拨 / 链条
// ============================================================
// --- 牙盘盘片（带简单齿形） ---
function makeSprocket(r, teeth, thick, mat) {
  const shape = new THREE.Shape();
  const N = teeth;
  const tooth = Math.min(0.0032, 0.0008 + r * 0.04);
  for (let i = 0; i <= N * 2; i++) {
    const a = (i / (N * 2)) * Math.PI * 2;
    const rr = i % 2 ? r + tooth : r - 0.001;
    if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, Math.max(r * 0.35, 0.02), 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -thick / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

// 曲柄组（随踏频转动）
const crank = new THREE.Group();
crank.position.set(BB.x, BB.y, 0);
const ring1 = makeSprocket(FRONT_R[0], FRONT_TEETH[0], 0.0035, M.cogs); ring1.position.z = FRONT_Z[0];
const ring2 = makeSprocket(FRONT_R[1], FRONT_TEETH[1], 0.0035, M.cogs); ring2.position.z = FRONT_Z[1];
// 五爪
for (let i = 0; i < 5; i++) {
  const a = (i / 5) * Math.PI * 2;
  const arm = tube([0, 0, FRONT_Z[0]], [Math.cos(a) * FRONT_R[0] * 0.82, Math.sin(a) * FRONT_R[0] * 0.82, FRONT_Z[0]], 0.006, M.dark);
  crank.add(arm);
}
crank.add(ring1, ring2);
// 曲柄臂 + 脚踏
const pedals = [];
for (const [s, phase] of [[1, 0], [-1, Math.PI]]) {
  const armG = new THREE.Group();
  armG.rotation.z = phase;
  const arm = tube([0, 0, s * 0.075], [0.0, -0.17, s * 0.085], 0.011, M.paint2);
  armG.add(arm);
  const pedal = box(0.09, 0.018, 0.06, M.rubber);
  pedal.position.set(0, -0.17, s * 0.115);
  armG.add(pedal);
  pedals.push({ group: armG, pedal, phase });
  crank.add(armG);
}
bike.add(crank);
addLabel(bike, '牙盘（前齿盘）', BB.x + 0.1, BB.y - 0.12, 0.07, false);

// --- 飞轮组（随后轮转动 = 模拟棘轮滑行） ---
const cassette = new THREE.Group();
cassette.position.set(AXLE_R.x, AXLE_R.y, 0);
REAR_TEETH.forEach((t, i) => {
  const c = makeSprocket(REAR_R[i], t, 0.0022, M.cogs);
  c.position.z = REAR_Z[i];
  cassette.add(c);
  const spacer = cyl(0.015, 0.002, M.dark, 24);
  spacer.position.z = REAR_Z[i] + 0.0024;
  cassette.add(spacer);
});
bike.add(cassette);
addLabel(bike, '飞轮（后齿轮组）', AXLE_R.x - 0.15, AXLE_R.y + 0.1, 0.06, false);

// --- 后拨（变速器） ---
const derailleur = new THREE.Group();
bike.add(derailleur);
const derBody = box(0.02, 0.05, 0.014, M.paint2);          // 平行四边形本体（简化）
const derHanger = tube([AXLE_R.x - 0.005, AXLE_R.y - 0.01, 0], [AXLE_R.x + 0.01, AXLE_R.y - 0.045, 0], 0.006, M.dark);
derHanger.position.z = 0; // 挂耳随导轮 z 移动 → 放进 derailleur 组
derailleur.add(derHanger, derBody);

const cage = new THREE.Group();            // 摆臂（含两个导轮）
const guidePulley = makeSprocket(0.014, 11, 0.004, M.redAno);
const tensionPulley = makeSprocket(0.014, 11, 0.004, M.redAno);
const cagePlateA = box(0.016, 0.1, 0.003, M.paint2);
const cagePlateB = box(0.016, 0.1, 0.003, M.paint2);
derailleur.add(cage);
cage.add(guidePulley, tensionPulley, cagePlateA, cagePlateB);
const derLabel = addLabel(derailleur, '后拨：导轮横移拨链', 0.06, -0.14, 0.06, true);

// --- 前拨（简化：一个导链框，随前挡位横移） ---
const frontMech = new THREE.Group();
const fmA = box(0.09, 0.03, 0.0025, M.alu);
const fmB = box(0.09, 0.03, 0.0025, M.alu);
fmA.position.set(0.03, 0, 0.012); fmB.position.set(0.03, 0, -0.012);
const fmClamp = tube([0.03, 0.008, 0], [-0.055, 0.02, -FRONT_Z[0] + 0.01], 0.005, M.dark);
frontMech.add(fmA, fmB, fmClamp);
frontMech.position.set(BB.x + 0.02, BB.y + FRONT_R[0] + 0.02, FRONT_Z[0]);
bike.add(frontMech);

// ============================================================
//  链条 —— 皮带绕轮切线算法
//  圆序（沿链条运动方向）：牙盘(顺) → 张力轮(顺) → 导向轮(逆) → 飞轮(顺)
// ============================================================
function beltPath(circles) {
  // circles: [{x, y, r, s(+1逆时针/-1顺时针), z}]
  // 返回采样点数组 [{x,y,z}]，闭合
  const n = circles.length;
  const tangents = [];
  for (let i = 0; i < n; i++) {
    const A = circles[i], B = circles[(i + 1) % n];
    const dx = B.x - A.x, dy = B.y - A.y;
    const D2 = dx * dx + dy * dy, D = Math.sqrt(D2);
    const rA = A.s * A.r, rB = B.s * B.r;
    const dr = rB - rA;
    const root = Math.sqrt(Math.max(D2 - dr * dr, 1e-9));
    // 单位法向 n = (dr*d + root*d⊥)/D²，d⊥=(-dy,dx)
    const nx = (dr * dx - root * dy) / D2;
    const ny = (dr * dy + root * dx) / D2;
    tangents.push({
      ax: A.x - rA * nx, ay: A.y - rA * ny,
      bx: B.x - rB * nx, by: B.y - rB * ny,
    });
  }
  const pts = [];
  for (let i = 0; i < n; i++) {
    const C = circles[i];
    const tIn = tangents[(i - 1 + n) % n]; // 进入本圆的切点 (b 端)
    const tOut = tangents[i];              // 离开本圆的切点 (a 端)
    let a0 = Math.atan2(tIn.by - C.y, tIn.bx - C.x);
    let a1 = Math.atan2(tOut.ay - C.y, tOut.ax - C.x);
    if (C.s > 0) { while (a1 < a0) a1 += Math.PI * 2; }      // 逆时针递增
    else { while (a1 > a0) a1 -= Math.PI * 2; }              // 顺时针递减
    const steps = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.12));
    for (let k = 0; k <= steps; k++) {
      const a = a0 + (a1 - a0) * (k / steps);
      pts.push({ x: C.x + Math.cos(a) * C.r, y: C.y + Math.sin(a) * C.r, z: C.z });
    }
    // 直线段（离开本圆 → 下一圆），z 线性过渡
    const Nz = circles[(i + 1) % n].z;
    const segLen = Math.hypot(tangents[i].bx - tangents[i].ax, tangents[i].by - tangents[i].ay);
    const segSteps = Math.max(2, Math.ceil(segLen / 0.02));
    for (let k = 1; k < segSteps; k++) {
      const t = k / segSteps;
      pts.push({
        x: tOut.ax + (tOut.bx - tOut.ax) * t,
        y: tOut.ay + (tOut.by - tOut.ay) * t,
        z: C.z + (Nz - C.z) * t,
      });
    }
  }
  return pts;
}

// 均匀重采样为等距点（配合链节动画）
function resamplePath(pts, spacing) {
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1], b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  const total = cum[pts.length];
  const out = [];
  const N = Math.round(total / spacing);
  let seg = 0;
  for (let i = 0; i < N; i++) {
    const d = (i / N) * total;
    while (cum[seg + 1] < d) seg++;
    const a = pts[seg], b = pts[(seg + 1) % pts.length];
    const t = (d - cum[seg]) / (cum[seg + 1] - cum[seg]);
    out.push({
      x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
    });
  }
  return { points: out, total };
}

// 链条实例化网格：滚子 + 链板
const MAX_LINKS = 220;
const rollerMesh = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(0.0042, 0.0042, 0.0075, 10).rotateX(Math.PI / 2), M.chain, MAX_LINKS);
const plateMesh = new THREE.InstancedMesh(
  new THREE.BoxGeometry(0.013, 0.0075, 0.0022), M.chain, MAX_LINKS);
const plateMesh2 = new THREE.InstancedMesh(
  new THREE.BoxGeometry(0.013, 0.0075, 0.0022), M.chain, MAX_LINKS);
rollerMesh.castShadow = plateMesh.castShadow = plateMesh2.castShadow = true;
bike.add(rollerMesh, plateMesh, plateMesh2);
addLabel(bike, '链条', -0.22, BB.y + 0.11, 0.05, false);

let chainData = null; // {points, total}

function derailleurGeom(rC, zC) {
  // 导向轮 / 张力轮位置（随所选飞轮变化）
  const guide = { x: AXLE_R.x + 0.012, y: AXLE_R.y - rC - 0.038 };
  const slack = (state.cur.rF + rC - 0.10) * 16;          // 齿越大 → 摆臂越向前收
  const phi = -1.95 + slack;                              // 摆臂角(弧度, 约 -112°±)
  const tension = { x: guide.x + Math.cos(phi) * 0.082, y: guide.y + Math.sin(phi) * 0.082 };
  return { guide, tension, phi };
}

function rebuildChain() {
  const { rF, zF, rC, zC } = state.cur;
  const { guide, tension } = derailleurGeom(rC, zC);
  const circles = [
    { x: BB.x, y: BB.y, r: rF, s: -1, z: zF },              // 牙盘 顺时针
    { x: tension.x, y: tension.y, r: 0.015, s: -1, z: zC }, // 张力轮 顺时针
    { x: guide.x, y: guide.y, r: 0.015, s: 1, z: zC },      // 导向轮 逆时针
    { x: AXLE_R.x, y: AXLE_R.y, r: rC, s: -1, z: zC },      // 飞轮 顺时针
  ];
  chainData = resamplePath(beltPath(circles), PITCH);
}

const dummy = new THREE.Object3D();
function updateChainMeshes() {
  if (!chainData) return;
  const pts = chainData.points;
  const N = pts.length;
  const shift = Math.floor((state.chainPhase / chainData.total) * N) % N;
  for (let i = 0; i < MAX_LINKS; i++) {
    if (i >= N) { dummy.position.set(0, -10, 0); dummy.updateMatrix();
      rollerMesh.setMatrixAt(i, dummy.matrix); plateMesh.setMatrixAt(i, dummy.matrix); plateMesh2.setMatrixAt(i, dummy.matrix); continue; }
    const p = pts[(i + shift) % N];
    const q = pts[(i + shift + 1) % N];
    // 滚子
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    rollerMesh.setMatrixAt(i, dummy.matrix);
    // 链板（每节两侧各一片，构成实心链条外观）
    const ang = Math.atan2(q.y - p.y, q.x - p.x);
    dummy.rotation.set(0, 0, ang);
    dummy.position.set((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2 + 0.0042);
    dummy.updateMatrix();
    plateMesh.setMatrixAt(i, dummy.matrix);
    dummy.position.z -= 0.0084;
    dummy.updateMatrix();
    plateMesh2.setMatrixAt(i, dummy.matrix);
  }
  rollerMesh.instanceMatrix.needsUpdate = true;
  plateMesh.instanceMatrix.needsUpdate = true;
  plateMesh2.instanceMatrix.needsUpdate = true;
}

function updateDerailleurMeshes() {
  const { rC, zC } = state.cur;
  const { guide, tension, phi } = derailleurGeom(rC, zC);
  derailleur.position.z = zC - REAR_Z[3];   // 整体横移（相对建模基准）
  guidePulley.position.set(guide.x, guide.y, zC - (zC - REAR_Z[3]));
  // cage 子对象使用本地坐标（derailleur 已带 z 偏移）
  guidePulley.position.set(guide.x, guide.y, REAR_Z[3]);
  tensionPulley.position.set(tension.x, tension.y, REAR_Z[3]);
  derBody.position.set(AXLE_R.x + 0.012, AXLE_R.y - 0.055, REAR_Z[3]);
  // 摆臂连接板
  const mid = { x: (guide.x + tension.x) / 2, y: (guide.y + tension.y) / 2 };
  const ang = Math.atan2(tension.y - guide.y, tension.x - guide.x);
  for (const [plate, dz] of [[cagePlateA, 0.009], [cagePlateB, -0.009]]) {
    plate.position.set(mid.x, mid.y, REAR_Z[3] + dz);
    plate.rotation.z = ang + Math.PI / 2;
  }
  derLabel.position.set(guide.x + 0.05, guide.y - 0.06, REAR_Z[3] + 0.03);
  // 前拨横移
  frontMech.position.z = state.cur.zF;
}

// ============================================================
//  前刹（圈刹，双臂夹器）
// ============================================================
const frontBrake = new THREE.Group();
bike.add(frontBrake);
const fbPivot = { x: 0.535, y: 0.718 };  // 安装螺栓（前叉肩上方）
frontBrake.position.set(fbPivot.x, fbPivot.y, 0);
const fbArms = [];
for (const s of [1, -1]) {
  const armG = new THREE.Group();
  // C 形夹臂：跨过轮胎伸到轮圈两侧（银色臂 + 红色刹车皮座 + 深色刹车皮）
  const a1 = tube([0.002, 0.006, s * 0.010], [0.010, -0.040, s * 0.036], 0.0078, M.alu);
  const a2 = tube([0.010, -0.040, s * 0.036], [0.009, -0.068, s * 0.027], 0.0066, M.alu);
  const shoe = box(0.010, 0.030, 0.007, M.redAno);
  shoe.position.set(0.009, -0.0705, s * 0.0245);
  const pad = box(0.015, 0.036, 0.010, M.pad);
  pad.position.set(0.0085, -0.0715, s * 0.019);
  armG.add(a1, a2, shoe, pad);
  frontBrake.add(armG);
  fbArms.push({ g: armG, s, pad });
}
const fbBridge = cyl(0.0095, 0.034, M.dark); fbBridge.position.set(0, 0.006, 0); frontBrake.add(fbBridge);
// 叉肩横梁（连接两侧叉腿）
const crownBridge = box(0.024, 0.02, 0.075, M.paint2);
crownBridge.position.set(crown.x, crown.y + 0.004, 0);
frame.add(crownBridge);
addLabel(frontBrake, '圈刹夹器：夹住轮圈', 0.09, 0.05, 0.04, true);

// ============================================================
//  后刹（碟刹：碟盘 + 卡钳）
// ============================================================
// 碟盘（canvas 贴图打散热孔）
const rotorCanvas = document.createElement('canvas');
rotorCanvas.width = rotorCanvas.height = 256;
{
  const c = rotorCanvas.getContext('2d');
  c.clearRect(0, 0, 256, 256);
  c.fillStyle = '#cfd4da';
  c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.fill();
  c.globalCompositeOperation = 'destination-out';
  c.beginPath(); c.arc(128, 128, 55, 0, Math.PI * 2); c.fill();  // 中心镂空
  for (let ring = 0; ring < 2; ring++) {
    const rr = 88 + ring * 24;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + ring * 0.15;
      c.beginPath(); c.arc(128 + Math.cos(a) * rr, 128 + Math.sin(a) * rr, 6, 0, Math.PI * 2); c.fill();
    }
  }
  c.globalCompositeOperation = 'source-over';
}
const rotorTex = new THREE.CanvasTexture(rotorCanvas);
rotorTex.colorSpace = THREE.SRGBColorSpace;
const rotorMat = new THREE.MeshStandardMaterial({
  map: rotorTex, alphaMap: rotorTex, transparent: true, alphaTest: 0.4,
  metalness: 0.95, roughness: 0.35, side: THREE.DoubleSide,
  emissive: 0xff2200, emissiveIntensity: 0,
});
const ROTOR_R = 0.08;
const rotor = new THREE.Mesh(new THREE.PlaneGeometry(ROTOR_R * 2, ROTOR_R * 2), rotorMat);
rotor.position.set(AXLE_R.x, AXLE_R.y, -0.042);
bike.add(rotor);
// 碟盘固定爪
const rotorHub = cyl(0.028, 0.008, M.dark); rotorHub.position.copy(rotor.position); bike.add(rotorHub);

// 卡钳（骑在碟盘上，装在左后下叉）
const caliper = new THREE.Group();
caliper.position.set(AXLE_R.x - 0.055, AXLE_R.y + 0.048, -0.042);
caliper.rotation.z = Math.atan2(0.048, -0.055) + Math.PI / 2;  // 长边沿碟盘切向
const calBody = box(0.052, 0.03, 0.032, M.redAno);
caliper.add(calBody);
const padL = box(0.04, 0.02, 0.0035, M.pad);
const padR = box(0.04, 0.02, 0.0035, M.pad);
padL.position.z = -0.006; padR.position.z = 0.006;
caliper.add(padL, padR);
bike.add(caliper);
addLabel(caliper, '碟刹卡钳：液压推来令片', 0.0, 0.07, -0.03, true);
addLabel(bike, '碟盘（刹车盘）', AXLE_R.x + 0.12, AXLE_R.y - 0.02, -0.06, false);

// ============================================================
//  刹车线 / 油管
// ============================================================
function cableTube(points, r = 0.0022) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => V3(...p)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, r, 6), M.cable);
  m.castShadow = true;
  return m;
}
// 前刹线：右刹把 → 头管前 → 夹器
bike.add(cableTube([
  [bar.x + 0.02, bar.y - 0.01, 0.14],
  [bar.x + 0.1, bar.y - 0.08, 0.08],
  [headTop.x + 0.07, headTop.y - 0.04, 0.02],
  [fbPivot.x + 0.012, fbPivot.y + 0.05, 0.004],
  [fbPivot.x, fbPivot.y + 0.01, 0],
]));
// 后刹油管：左刹把 → 沿下管 → 后下叉 → 卡钳
bike.add(cableTube([
  [bar.x + 0.02, bar.y - 0.01, -0.14],
  [bar.x + 0.06, bar.y - 0.1, -0.06],
  [headBot.x - 0.02, headBot.y - 0.02, -0.026],
  [BB.x + 0.16, BB.y + 0.1, -0.028],
  [BB.x, BB.y + 0.02, -0.032],
  [AXLE_R.x + 0.25, AXLE_R.y - 0.005, -0.045],
  [AXLE_R.x - 0.05, AXLE_R.y + 0.06, -0.045],
]));
// 变速线：沿下管到后拨
bike.add(cableTube([
  [bar.x - 0.01, bar.y - 0.02, 0.1],
  [headBot.x - 0.02, headBot.y, 0.028],
  [BB.x + 0.18, BB.y + 0.12, 0.03],
  [BB.x + 0.02, BB.y - 0.015, 0.035],
  [AXLE_R.x + 0.28, AXLE_R.y - 0.03, 0.045],
  [AXLE_R.x + 0.02, AXLE_R.y - 0.05, REAR_Z[3]],
], 0.0016));

// ============================================================
//  UI 绑定
// ============================================================
const $ = id => document.getElementById(id);

// tabs
document.querySelectorAll('#tabs button').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('#tabs button').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-page').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $('tab-' + btn.dataset.tab).classList.add('active');
  };
});

// 踏频
$('cadence').oninput = e => {
  state.cadence = +e.target.value;
  $('cadence-out').textContent = state.cadence + ' rpm';
};

// 刹车
$('brakeF').oninput = e => { state.brakeF = e.target.value / 100; $('brakeF-out').textContent = e.target.value + '%'; };
$('brakeR').oninput = e => { state.brakeR = e.target.value / 100; $('brakeR-out').textContent = e.target.value + '%'; };

// 挡位按钮
function buildGearButtons() {
  const fg = $('front-gears');
  FRONT_TEETH.forEach((t, i) => {
    const b = document.createElement('button');
    b.textContent = (i === 0 ? '大盘 ' : '小盘 ') + t + 'T';
    b.onclick = () => { state.frontGear = i; refreshGearUI(); };
    fg.appendChild(b);
  });
  const rg = $('rear-gears');
  REAR_TEETH.forEach((t, i) => {
    const b = document.createElement('button');
    b.textContent = (i + 1) + '挡·' + t + 'T';
    b.onclick = () => { state.rearGear = i; refreshGearUI(); };
    rg.appendChild(b);
  });
  // 齿比表
  const tbl = $('ratio-table');
  let html = '<tr><td style="color:#9aa1b0">牙盘＼飞轮</td>' +
    REAR_TEETH.map(t => `<td>${t}T</td>`).join('') + '</tr>';
  FRONT_TEETH.forEach((ft) => {
    html += `<tr><td>${ft}T</td>` + REAR_TEETH.map(rt => `<td>${(ft / rt).toFixed(2)}</td>`).join('') + '</tr>';
  });
  tbl.innerHTML = html;
  // svg 飞轮示意
  const svgCogs = $('svg-cogs');
  let s = '';
  REAR_TEETH.forEach((t, i) => {
    const h = 58 - i * 6;
    s += `<rect x="${46 + i * 28}" y="${75 - h}" width="8" height="${h}" rx="3" fill="#4da3ff" opacity="${0.35 + i * 0.08}"/>`;
  });
  svgCogs.innerHTML = s;
}
function refreshGearUI() {
  document.querySelectorAll('#front-gears button').forEach((b, i) => b.classList.toggle('sel', i === state.frontGear));
  document.querySelectorAll('#rear-gears button').forEach((b, i) => b.classList.toggle('sel', i === state.rearGear));
  const ft = FRONT_TEETH[state.frontGear], rt = REAR_TEETH[state.rearGear];
  const ratio = ft / rt;
  const dist = ratio * 2 * Math.PI * WHEEL_R;
  $('gear-formula').innerHTML =
    `传动比 = 牙盘 ${ft}T ÷ 飞轮 ${rt}T = <b style="color:#4da3ff">${ratio.toFixed(2)}</b><br>` +
    `蹬一圈 → 后轮转 ${ratio.toFixed(2)} 圈 → 前进 <b style="color:#4da3ff">${dist.toFixed(2)} m</b>`;
  // svg 导轮位置
  const g = $('svg-guide');
  if (g) g.setAttribute('x', 41 + state.rearGear * 28);
}
buildGearButtons();
refreshGearUI();

// 视角
const VIEWS = {
  all:        { pos: [1.7, 0.85, 2.5], tgt: [0.05, 0.5, 0] },
  frontBrake: { pos: [1.25, 0.95, 0.7], tgt: [0.57, 0.63, 0] },
  discBrake:  { pos: [-1.02, 0.6, -0.68], tgt: [-0.5, 0.37, -0.04] },
  drivetrain: { pos: [-0.3, 0.34, 0.85], tgt: [-0.28, 0.3, 0.04] },
};
let camTween = null;
document.querySelectorAll('#views button').forEach(btn => {
  btn.onclick = () => {
    if (btn.dataset.view === 'labels') {
      state.labelsOn = !state.labelsOn;
      labels.forEach(l => l.element.style.display = state.labelsOn ? '' : 'none');
      return;
    }
    document.querySelectorAll('#views button').forEach(b => b.classList.remove('sel'));
    btn.classList.add('sel');
    const v = VIEWS[btn.dataset.view];
    camTween = {
      t: 0,
      p0: camera.position.clone(), p1: V3(...v.pos),
      t0: controls.target.clone(), t1: V3(...v.tgt),
    };
  };
});

// ============================================================
//  物理模拟 & 动画
// ============================================================
const clock = new THREE.Clock();
let uiTimer = 0;

function simulate(dt) {
  const ft = FRONT_TEETH[state.frontGear], rt = REAR_TEETH[state.rearGear];
  const ratio = ft / rt;
  const targetSpeed = (state.cadence / 60) * ratio * 2 * Math.PI * WHEEL_R;
  const braking = state.brakeF > 0.02 || state.brakeR > 0.02;

  // 制动减速度（超过接触阈值 0.15 后线性增强）
  const eff = v => Math.max(0, (v - 0.15) / 0.85);
  const decel = eff(state.brakeF) * 6.5 + eff(state.brakeR) * 5.5;

  if (!braking && targetSpeed > state.speed) {
    state.speed = Math.min(targetSpeed, state.speed + 1.6 * dt);      // 加速
  } else if (!braking && targetSpeed < state.speed) {
    state.speed = Math.max(targetSpeed, state.speed - 0.35 * dt);     // 滑行阻力
  }
  if (braking) state.speed = Math.max(0, state.speed - decel * dt);

  // 踩踏：刹车时假设停止踩踏（飞轮棘轮滑行）
  const pedaling = !braking && state.cadence > 0;
  const crankOmega = pedaling ? state.cadence / 60 * Math.PI * 2 : 0;
  state.crankAngle -= crankOmega * dt;                 // 顺时针（骑行方向）
  const wheelOmega = state.speed / WHEEL_R;
  state.wheelAngle -= wheelOmega * dt;
  state.chainPhase = (state.chainPhase + crankOmega * state.cur.rF * dt) % 1e6;

  return { ratio, decel: braking ? decel : 0, pedaling, braking };
}

function updateVisuals(dt, sim) {
  // 车轮 / 飞轮 / 碟盘
  wheelR.rotation.z = state.wheelAngle;
  wheelF.rotation.z = state.wheelAngle;
  cassette.rotation.z = sim.pedaling
    ? state.crankAngle * (state.cur.rF / state.cur.rC)   // 驱动时随链条
    : state.wheelAngle;                                   // 滑行时随车轮（棘轮）
  rotor.rotation.z = state.wheelAngle;
  crank.rotation.z = state.crankAngle;
  pedals.forEach(p => { p.pedal.rotation.z = -state.crankAngle - p.phase; }); // 脚踏保持水平

  // 换挡平滑过渡
  const k = 1 - Math.pow(0.002, dt);
  state.cur.rF += (FRONT_R[state.frontGear] - state.cur.rF) * k;
  state.cur.zF += (FRONT_Z[state.frontGear] - state.cur.zF) * k;
  state.cur.rC += (REAR_R[state.rearGear] - state.cur.rC) * k;
  state.cur.zC += (REAR_Z[state.rearGear] - state.cur.zC) * k;
  rebuildChain();
  updateChainMeshes();
  updateDerailleurMeshes();

  // 前刹夹臂：张开角 → 0
  const gapF = 1 - Math.min(state.brakeF / 0.15, 1);
  fbArms.forEach(({ g, s }) => { g.rotation.x = -s * 0.034 * gapF; });
  leverGroups.F.rotation.y = -state.brakeF * 0.45;
  leverGroups.R.rotation.y = state.brakeR * 0.45;

  // 碟刹来令片
  const gapR = 1 - Math.min(state.brakeR / 0.15, 1);
  padL.position.z = -0.004 - 0.004 * gapR;
  padR.position.z = 0.004 + 0.004 * gapR;

  // 碟盘发热（刹车功率 → 发红）
  const heatPower = sim.decel * state.speed * 90; // 假设总质量 90kg
  const glow = Math.min(state.brakeR * state.speed * 0.12, 1);
  rotorMat.emissiveIntensity += (glow - rotorMat.emissiveIntensity) * (1 - Math.pow(0.01, dt));

  // 地面滚动
  groundTex.offset.y -= (state.speed * dt) / 4.4; // 4.4m = 平面44m/repeat10
  dashTex.offset.x -= (state.speed * dt) / (44 / 9);

  // 相机过渡
  if (camTween) {
    camTween.t += dt * 1.8;
    const e = 1 - Math.pow(1 - Math.min(camTween.t, 1), 3);
    camera.position.lerpVectors(camTween.p0, camTween.p1, e);
    controls.target.lerpVectors(camTween.t0, camTween.t1, e);
    if (camTween.t >= 1) camTween = null;
  }
  return heatPower;
}

function updateHUD(sim, heatPower) {
  $('g-speed').innerHTML = (state.speed * 3.6).toFixed(1) + '<small>km/h</small>';
  $('g-cad').innerHTML = (sim.pedaling ? state.cadence : 0) + '<small>rpm</small>';
  $('g-ratio').innerHTML = sim.ratio.toFixed(2) + '<small></small>';
  const bp = Math.round(Math.max(state.brakeF, state.brakeR) * 100);
  $('g-brake').innerHTML = bp + '<small>%</small>';
  $('g-brake-card').classList.toggle('warn', bp > 5);

  $('ride-formula').innerHTML =
    `${state.cadence} rpm × ${sim.ratio.toFixed(2)}(传动比) × ${(2 * Math.PI * WHEEL_R).toFixed(2)} m(轮周) ` +
    `= <b style="color:#4da3ff">${(state.cadence / 60 * sim.ratio * 2 * Math.PI * WHEEL_R * 3.6).toFixed(1)} km/h</b>` +
    (sim.braking ? '<br><span style="color:#ff5a3c">刹车中：停止踩踏，飞轮棘轮空转（可听作「哒哒声」）</span>' : '');

  // 刹车页
  const gapFmm = (2 * (1 - Math.min(state.brakeF / 0.15, 1))).toFixed(1);
  const gapRmm = (0.6 * (1 - Math.min(state.brakeR / 0.15, 1))).toFixed(1);
  $('padF').textContent = state.brakeF > 0.15 ? `已夹紧 · 摩擦力 ${(state.brakeF * 100).toFixed(0)}%` : `间隙 ${gapFmm} mm`;
  $('padR').textContent = state.brakeR > 0.15 ? `已夹紧 · 摩擦力 ${(state.brakeR * 100).toFixed(0)}%` : `间隙 ${gapRmm} mm`;
  $('decel').textContent = sim.decel.toFixed(1) + ' m/s²';
  $('heat').textContent = Math.round(heatPower) + ' W';
  const sF = $('brakeF-stage'), sR = $('brakeR-stage');
  sF.textContent = state.brakeF < 0.02 ? '前刹松开' : state.brakeF < 0.15 ? '前刹靠近轮圈…' : '前刹夹紧!';
  sF.classList.toggle('on', state.brakeF >= 0.15);
  sR.textContent = state.brakeR < 0.02 ? '后刹松开' : state.brakeR < 0.15 ? '来令片靠近碟盘…' : '后刹夹紧!';
  sR.classList.toggle('on', state.brakeR >= 0.15);
}

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  const sim = simulate(dt);
  const heatPower = updateVisuals(dt, sim);
  uiTimer += dt;
  if (uiTimer > 0.12) { uiTimer = 0; updateHUD(sim, heatPower); }
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  labelRenderer.setSize(innerWidth, innerHeight);
});

rebuildChain();
updateDerailleurMeshes();
loop();
// 调试出口（供自动化验证）
window.__bike = { scene, camera, renderer, controls, state, simulate, updateVisuals, labelRenderer };
document.getElementById('loading').style.opacity = '0';
setTimeout(() => document.getElementById('loading').remove(), 600);
