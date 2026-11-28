import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
// Icons are inline data trees (icons.data.js) — zero sub-imports at runtime,
// so no ad/privacy blocker can kill the page by blocking an icon module.
import { ICON_TREES } from "./icons.data.js";
const icons = ICON_TREES;
const $ = (id) => document.getElementById(id);
const stage = $("stage");
const embedded = document.documentElement.dataset.embed === "true";
const media = matchMedia("(prefers-reduced-motion: reduce)");
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.1, 100);
camera.position.set(0, 0, 20);
const inverse = new THREE.Matrix4();
const idleAngles = new THREE.Euler();
const studyPose = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.035, -0.15, 0));
const targetPose = studyPose.clone();
const turnAxis = new THREE.Vector3();
const turnDelta = new THREE.Quaternion();
const backPose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const limitedAngles = new THREE.Euler();
const relativePose = new THREE.Quaternion();
const rotationPreference = "ruic:free-rotation";
const reliefLayers = { subject: [], effects: [], text: [] };
const cardSize = new THREE.Vector3(6.3, 9.45, 0);
let renderer,
  root,
  uniforms,
  config,
  shadow,
  stageAspect = 1,
  lastTime = 0,
  elapsed = 0;
let auto = false,
  flipped = false,
  freeRotation = false,
  finish = "pearl",
  zoom = 1;
const settings = [
  ["foil", "uFoil"],
  ["scale", "uScale"],
  ["depth", "uDepth"],
  ["fx-depth", "uFxDepth"],
  ["bg-depth", "uBgDepth"],
];
const vertex = `
varying vec2 vUv;
void main() {
  vUv = vec2(uv.x, 1.0 - uv.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const common = `
precision highp float;
varying vec2 vUv;
uniform float uTime, uFoil, uScale, uDepth, uBgDepth, uFinish, uHasLine, uRelief, uSafeScale, uFxDepth, uHasFx;
uniform vec2 uFit, uSafeOffset;
uniform vec3 uView;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float inside(vec2 p) { return step(0.,p.x)*step(0.,p.y)*step(p.x,1.)*step(p.y,1.); }
vec2 parallax(vec2 uv, float depth) {
  return uv + uView.xy / max(abs(uView.z), .35) * depth * .14;
}
vec3 spectrum(float phase) {
  return .66 + .25 * cos(6.28318 * (phase + vec3(0., .33, .67)));
}
// Only "original" (uFinish ~ 2) disables the foil; pearl/silver/gold all use it.
float strength() { return abs(uFinish - 2.0) < 0.05 ? 0. : uFoil; }
vec3 film(vec2 uv) {
  float phase = uv.x * .85 + uv.y * .55 + uView.x * 1.5 - uView.y * .9;
  if (uFinish > 2.5) {
    // 烫金 (gold foil): warm gold laminate that shifts with the viewing angle.
    float hi = 0.5 + 0.5 * sin(phase * 6.28318);
    float glint = 0.5 + 0.5 * cos((phase + 0.25) * 6.28318);
    vec3 deep = vec3(.72, .50, .20);
    vec3 bright = vec3(1.00, .90, .60);
    return mix(deep, bright, hi * .7 + glint * .3);
  }
  vec3 color = spectrum(phase);
  return mix(color, vec3(dot(color,vec3(.2126,.7152,.0722))), step(.5,uFinish) * .63);
}
float sweep(vec2 uv) {
  return pow(.5+.5*sin((uv.x*.72+uv.y*.45+uView.x*1.2+uView.y*.6)*6.283),10.);
}
`;
const frontFragment =
  common +
  `
uniform sampler2D tSubject, tBackground, tText, tLine, tEffects;
void main() {
  vec2 uv = vUv;
  vec2 su = ((parallax(uv,uDepth)-.5)*uScale/uFit+.5)*uSafeScale+uSafeOffset;
  vec2 bu = parallax(uv,uBgDepth);
  vec4 subject = texture2D(tSubject,clamp(su,0.,1.));
  subject.a *= inside(su)*(1.-uRelief);
  vec3 bg = texture2D(tBackground,clamp(bu,0.,1.)).rgb;
  vec3 col = mix(bg,subject.rgb,subject.a);
  if (uFinish > 2.5) col = col * vec3(1.02, .95, .78) + vec3(.05, .012, 0.0);
  // Effects layer floats between the subject and the text: above the character,
  // below the typography, with its own mid-depth parallax.
  vec2 eu = parallax(uv,uFxDepth);
  vec4 fx = texture2D(tEffects,clamp(eu,0.,1.));
  col = mix(col,fx.rgb,fx.a*(1.-uRelief)*uHasFx);
  vec3 foil = film(uv);
  float amount = strength();
  float luminance = dot(col,vec3(.2126,.7152,.0722));
  float band = sweep(uv);
  // Laminate changes with the card-local viewing direction; black print stays readable.
  float goldBoost = uFinish > 2.5 ? 1.7 : 1.0;
  col *= 1. - amount * .21 * (1.-foil) * (.2 + band*.8);
  col += foil * amount * band * goldBoost * (.09 + .16*(1.-luminance));
  float edge = 1.-smoothstep(.015,.06,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
  col = mix(col,foil*.75+.21,edge*amount*(uFinish > 2.5 ? .42 : .3));
  vec2 cell = floor(uv*vec2(480.,720.));
  float flake = step(.994,hash(cell))*pow(.5+.5*sin(hash(cell+8.)*30.+uView.x*20.+uTime*.6),10.);
  col += foil*flake*amount*.13;
  float line = (1.-smoothstep(.06,.25,texture2D(tLine,clamp(su,0.,1.)).r))*uHasLine;
  col += line*inside(su)*subject.a*band*amount*.055;
  vec4 text = texture2D(tText,uv);
  col = mix(col,text.rgb,text.a*(1.-uRelief));
  gl_FragColor = vec4(pow(clamp(col,0.,1.),vec3(2.2)),1.);
  #include <colorspace_fragment>
}
`;
const edgeFragment =
  common +
  `
void main() {
  vec3 col = mix(vec3(.66,.69,.67),film(vUv)*.6+.35,strength()*.7);
  gl_FragColor=vec4(pow(col,vec3(2.2)),1.);
  #include <colorspace_fragment>
}
`;
const backFragment =
  common +
  `
uniform sampler2D tBack;
void main() {
  vec2 uv=vec2(1.-vUv.x,vUv.y);
  vec4 art=texture2D(tBack,uv);
  vec3 col=vec3(.956,.961,.946);
  col*=1.-strength()*.12*(1.-film(vUv));
  col+=film(vUv)*sweep(vUv)*strength()*.055;
  col=mix(col,art.rgb,art.a);
  col+=film(vUv)*sweep(vUv)*strength()*.055*art.a;
  gl_FragColor=vec4(pow(clamp(col,0.,1.),vec3(2.2)),1.);
  #include <colorspace_fragment>
}
`;

const subjectFragment = common + `
uniform sampler2D tSubject;
void main() {
  vec4 art=texture2D(tSubject,vUv);
  if(art.a<.06)discard;
  vec2 px=1./vec2(1024.,1630.);
  float inner=min(min(texture2D(tSubject,vUv+vec2(px.x*2.,0.)).a,texture2D(tSubject,vUv-vec2(px.x*2.,0.)).a),min(texture2D(tSubject,vUv+vec2(0.,px.y*2.)).a,texture2D(tSubject,vUv-vec2(0.,px.y*2.)).a));
  vec3 col=art.rgb;
  col+=film(vUv)*sweep(vUv)*strength()*.10;
  col=mix(col,vec3(.86,.72,.40),(1.-inner)*.22);
  gl_FragColor=vec4(pow(clamp(col,0.,1.),vec3(2.2)),art.a);
  #include <colorspace_fragment>
}
`;
const effectsFragment = common + `
uniform sampler2D tEffects;
void main() {
  vec4 art=texture2D(tEffects,vUv);
  // The relief effects layer is a pre-cut RGBA asset: use its real alpha so
  // thorn/spark deco keeps its silhouette instead of a color-channel matte.
  float alpha=art.a;
  if(alpha<.015)discard;
  vec3 col=art.rgb;
  col+=film(vUv)*sweep(vUv)*strength()*.08;
  gl_FragColor=vec4(pow(clamp(col,0.,1.),vec3(2.2)),alpha);
  #include <colorspace_fragment>
}
`;
const textFragment = common + `
uniform sampler2D tText;
void main(){vec4 art=texture2D(tText,vUv);if(art.a<.02)discard;gl_FragColor=vec4(pow(art.rgb,vec3(2.2)),art.a);
  #include <colorspace_fragment>
}
`;

function canvasTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}
function setCardShape(aspect) {
  document.body.dataset.cardShape = aspect >= 1 ? "landscape" : "portrait";
  document.body.style.setProperty("--card-aspect", aspect);
}
function makeBack(aspect) {
  const canvas = document.createElement("canvas");
  canvas.height = 1100;
  canvas.width = Math.round(canvas.height * aspect);
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  const unit = Math.min(width, height);
  const inset = unit * .063;
  ctx.strokeStyle = "#9d9586";
  ctx.lineWidth = 2;
  ctx.strokeRect(inset, inset, width - 2 * inset, height - 2 * inset);
  ctx.strokeRect(inset + 10, inset + 10, width - 2 * inset - 20, height - 2 * inset - 20);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#3d3931";
  ctx.font = `600 ${Math.round(unit * .14)}px "Songti SC", SimSun, Georgia, serif`;
  ctx.fillText(config.title, width / 2, height * .48, width * .78);
  ctx.font = `${Math.round(unit * .032)}px sans-serif`;
  ctx.fillText(config.subtitle || config.collection || "", width / 2, height * .63, width * .78);
  ctx.fillText(config.edition || "", width / 2, height * .8, width * .78);
  return canvas;
}
function addShadow() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 128);
  grad.addColorStop(0, "rgba(29,35,25,0.13)");
  grad.addColorStop(0.4, "rgba(29,35,25,0.055)");
  grad.addColorStop(1, "rgba(29,35,25,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(cardSize.x * 1.28, cardSize.y * 1.4),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(c),
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.position.set(0.28, -0.48, -0.5);
  scene.add(shadow);
}
// Render a lucide node tree (["svg", attrs, [children]]) into an svg element.
function renderIconNode(node) {
  const [tag, attrs = {}, children = []] = node;
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  for (const child of children) el.appendChild(renderIconNode(child));
  return el;
}
function refreshIcons() {
  const overrides = { "stroke-width": 1.5 };
  // icons.data.js is keyed in PascalCase (Play, RotateCcw, SlidersHorizontal …) while
  // the markup uses lucide's hyphenated names (play, rotate-ccw, sliders-horizontal).
  // Looking the raw attribute up never matched, so no icon ever rendered.
  const pascal = (name) =>
    name.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("");
  document.querySelectorAll("[data-lucide]").forEach((el) => {
    const name = el.getAttribute("data-lucide");
    const tree = icons[name] || icons[pascal(name)];
    if (!tree) return;
    const [tag, defaults = {}, children = []] = tree;
    const svg = renderIconNode([tag, { ...defaults, ...overrides }, children]);
    el.replaceChildren(svg);
  });
}
function notice(message, type = "info") {
  window.Toast.show({ title: message, type, id: "card-notice", position: "top-center" });
}
async function init() {
  refreshIcons();
  const response = await fetch("./card-config.json");
  if (!response.ok) throw Error("作品配置未找到");
  config = await response.json();
  document.title = `${config.title} · 流光卡馆`;
  for (const [id, key] of [
    ["card-title", "title"],
    ["subtitle", "subtitle"],
    ["description", "description"],
    ["edition", "edition"],
    ["about-description", "description"],
    ["about-edition", "edition"],
  ])
    $(id).textContent = config[key] || "";
  $("about-title").textContent = [config.subtitle, config.title]
    .filter(Boolean)
    .join(" / ");
  await document.fonts.load("500 42px Atelier");
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
  } catch (error) {
    // First retry with the most permissive context attributes — some setups
    // reject "high-performance" but accept the default.
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "default",
        failIfMajorPerformanceCaveat: false,
      });
    } catch (retryError) {
      // No WebGL at all (browser hardware acceleration off): switch to the
      // CSS-3D card — still layered 3D, just without the shader engine.
      fallback3D(retryError);
      return;
    }
  }
  renderer.setClearColor(embedded ? "#1b1a17" : config.appearance?.background || "#fafafa", 1);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  stage.append(renderer.domElement);
  renderer.domElement.setAttribute("aria-hidden", "true");
  const textureLoader = new THREE.TextureLoader();
  const textures = await Promise.all(
    ["subject", "background", "text"].map((name) =>
      textureLoader.loadAsync(config.assets[name]),
    ),
  );
  const line = config.assets.lineart
    ? await textureLoader.loadAsync(config.assets.lineart)
    : new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  line.needsUpdate = true;
  // Optional effects overlay (sparks/thorn deco): drawn between subject and text.
  // A transparent 1x1 fallback keeps the front shader valid without it.
  const hasFx = !!config.assets.effects;
  const effects = hasFx
    ? await textureLoader.loadAsync(config.assets.effects)
    : new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  effects.colorSpace = THREE.NoColorSpace;
  if (!hasFx) effects.needsUpdate = true;
  [...textures, line, effects].forEach((t) => {
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  });
  const p = config.parameters || {};
  const imageAspect = textures[0].image.width / textures[0].image.height;
  const fit =
    config.artworkFit ||
    (config.sourceMode === "reference"
      ? [
          Math.min(0.87, (0.87 * imageAspect) / (2 / 3)),
          Math.min(0.87, (0.87 * (2 / 3)) / imageAspect),
        ]
      : [1, 1]);
  uniforms = {
    tSubject: { value: textures[0] },
    tBackground: { value: textures[1] },
    tText: { value: textures[2] },
    tLine: { value: line },
    tEffects: { value: effects },
    tBack: { value: null },
    uTime: { value: 0 },
    uView: { value: new THREE.Vector3(0, 0, 1) },
    uFit: { value: new THREE.Vector2(...fit) },
    uFoil: { value: p.foil ?? 0.52 },
    uScale: { value: p.subjectScale ?? 1 },
    uDepth: { value: p.subjectDepth ?? 0.32 },
    uBgDepth: { value: p.backgroundDepth ?? -0.18 },
    uSafeScale: { value: config.safeArea?.scale ?? 1 },
    // The shader's V axis is flipped relative to Blender's UV space, so the
    // vertical safe-area offset needs a compensating transform (x is identical).
    uSafeOffset: {
      value: new THREE.Vector2(
        config.safeArea?.offset?.[0] ?? 0,
        1 - (config.safeArea?.scale ?? 1) - (config.safeArea?.offset?.[1] ?? 0),
      ),
    },
    uFxDepth: { value: p.effectsDepth ?? 0.14 },
    uHasFx: { value: hasFx ? 1 : 0 },
    uFinish: { value: 0 },
    uHasLine: { value: config.assets.lineart ? 1 : 0 },
    uRelief: { value: config.sourceMode === "relief" ? 1 : 0 },
  };
  const material = (fragment) =>
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
      side: THREE.FrontSide,
    });
  const materials = {
    web_front: material(frontFragment),
    web_back: material(backFragment),
    web_edge: material(edgeFragment),
    web_gold: new THREE.MeshBasicMaterial({ color: "#c9a24a" }),
  };
  for (const [role,fragment] of [["web_subject",subjectFragment],["web_effects",effectsFragment],["web_text",textFragment]]) {
    materials[role] = material(fragment);
    materials[role].transparent = true;
    materials[role].depthWrite = role !== "web_effects";
  }
  const gltf = await new GLTFLoader().loadAsync(config.assets.model);
  root = new THREE.Group();
  root.add(gltf.scene);
  scene.add(root);
  root.updateMatrixWorld(true);
  const faceBounds = new THREE.Box3();
  gltf.scene.traverse((ob) => {
    if (!ob.isMesh) return;
    const role = ob.material?.name;
    if (role === "web_text" && config.sourceMode !== "relief") {
      ob.visible = false;
      return;
    }
    if (role === "web_front") faceBounds.union(new THREE.Box3().setFromObject(ob));
    ob.material = materials[role] || materials.web_edge;
    if (role === "web_subject") reliefLayers.subject.push(ob);
    if (role === "web_effects") reliefLayers.effects.push(ob);
    if (role === "web_text") reliefLayers.text.push(ob);
  });
  if (faceBounds.isEmpty()) throw Error("卡片模型缺少正面材质");
  faceBounds.getSize(cardSize);
  const faceAspect = cardSize.x / cardSize.y;
  setCardShape(faceAspect);
  const back = config.assets.back ? await textureLoader.loadAsync(config.assets.back) : canvasTexture(makeBack(faceAspect));
  back.colorSpace = THREE.NoColorSpace;
  uniforms.tBack.value = back;
  for (const meshes of Object.values(reliefLayers)) for (const mesh of meshes) {
    faceBounds.union(new THREE.Box3().setFromObject(mesh));
    root.attach(mesh);
    mesh.userData.basePosition=mesh.position.clone();
    mesh.userData.baseScale=mesh.scale.clone();
  }
  faceBounds.getSize(cardSize);
  if (config.sourceMode === "relief" && !reliefLayers.subject.length) throw Error("缺少独立人物层，请重新生成模型");
  addShadow();
  if (!embedded) {
    const panel = $('parameter-panel');
    const settingsHome = panel.parentElement;
    const responsiveSettings = () => {
      if (matchMedia('(max-width:960px)').matches) document.querySelector('main').append(panel);
      else settingsHome.append(panel);
    };
    responsiveSettings();
    window.addEventListener('resize', responsiveSettings);
  }
  root.quaternion.copy(targetPose);
  root.updateMatrixWorld(true);
  resize();
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  const shaderErrors = (renderer.info.programs || []).filter(
    (p) => p.diagnostics && !p.diagnostics.runnable,
  );
  if (shaderErrors.length) {
    renderer.dispose();
    renderer.domElement.remove();
    fallback3D(new Error("当前设备无法显示卡面材质"));
    return;
  }
  $("loading").remove();
  setupControls();
  setupRotation(root.quaternion, reset);
  document
    .querySelectorAll("button[disabled],input[disabled]")
    .forEach((el) => (el.disabled = false));
  if (embedded) $("fx-depth").disabled = !config.assets.effects;
  new ResizeObserver(resize).observe(stage);
  window.__holo = {
    ready: true,
    config,
    renderer,
    root,
    uniforms,
    camera,
    reset,
    flip,
    modelSource: config.assets.model,
    layers: reliefLayers,
    getState: () => ({ auto, flipped, finish, zoom }),
  };
  setFinish(config.appearance?.finish || "pearl");
  setAuto(!media.matches);
  renderer.setAnimationLoop(animate);
}
// Layered 3D card built with CSS 3D transforms — used only when WebGL is
// unavailable (browser hardware acceleration off). It keeps the real depth
// stack: layers float at their configured offsets, the card tilts with the
// pointer, sways when idle, flips to a gold back, and the foil sheen follows
// the cursor. If WebGL comes back, the full shader engine takes over instead.
function fallback3D(error) {
  console.warn("[holo-card] WebGL unavailable, using CSS-3D fallback:", error);
  const roleZ = { background: -48, effects: -25, subject: -8, lineart: 24, text: 28 };
  const wrap = document.createElement("div");
  wrap.className = "fallback3d";
  const flipper = document.createElement("div");
  flipper.className = "flipper3d";
  const card = document.createElement("div");
  card.className = "card3d";
  card.id = "card3d";
  const front = document.createElement("div");
  front.className = "face3d front3d";
  const layers = new Map();
  for (const name of ["background", "effects", "subject", "lineart", "text"]) {
    if (!config?.assets?.[name]) continue;
    const layer = document.createElement("div");
    layer.className = "layer3d";
    const img = document.createElement("img");
    img.src = config.assets[name];
    img.alt = config.title || "卡片";
    img.loading = "eager";
    layer.append(img);
    front.append(layer);
    // White-background line art must not cover the subject: multiply drops the
    // white base and keeps only the dark contour strokes on top of the artwork.
    if (name === "lineart") layer.style.mixBlendMode = "multiply";
    layers.set(name, { el: layer, z: roleZ[name] });
  }
  const foil = document.createElement("div");
  foil.className = "foil3d";
  front.append(foil);
  const back = document.createElement("div");
  back.className = "face3d back3d";
  const background = layers.get("background").el.firstElementChild;
  const fitFallback = () => {
    const aspect = background.naturalWidth / background.naturalHeight || 2 / 3;
    setCardShape(aspect);
    back.style.backgroundImage = `url("${config.assets.back || makeBack(aspect).toDataURL()}")`;
  };
  if (background.complete) fitFallback();
  else background.addEventListener("load", fitFallback, { once: true });
  card.append(front, back);
  flipper.append(card);
  wrap.append(flipper);
  stage.append(wrap);
  $("loading").remove();

  const orientation = studyPose.clone();
  const cssOrientation = new THREE.Quaternion();
  const cssRotation = new THREE.Matrix4();
  let lastFrame = performance.now();
  let scale = 1, depthScale = 1, bgScale = 1, fxScale = 1;
  const applyLayers = () => {
    for (const [name, { el, z }] of layers) {
      const s = name === "background" ? bgScale : name === "effects" ? fxScale : 1;
      el.style.transform = `translateZ(${(z * depthScale * s).toFixed(2)}px)`;
    }
  };
  applyLayers();
  setupRotation(orientation, () => {
    targetPose.copy(studyPose);
    updateFace(studyPose);
  });
  setAuto(!media.matches);
  stage.addEventListener("pointermove", (e) => {
    const bounds = stage.getBoundingClientRect();
    front.style.setProperty("--mx", `${THREE.MathUtils.clamp((e.clientX - bounds.left) / bounds.width, 0, 1) * 100}%`);
    front.style.setProperty("--my", `${THREE.MathUtils.clamp((e.clientY - bounds.top) / bounds.height, 0, 1) * 100}%`);
  });
  const frame = (now) => {
    advancePose(orientation, Math.min((now - lastFrame) / 1000, 0.06));
    lastFrame = now;
    // CSS's Y axis points down. Reflect the rotation into its coordinate system.
    cssOrientation.set(-orientation.x, orientation.y, -orientation.z, orientation.w);
    cssRotation.makeRotationFromQuaternion(cssOrientation);
    flipper.style.transform = `matrix3d(${cssRotation.elements.join(",")}) scale(${scale})`;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  const fallbackFinish = (value) => {
    front.classList.remove("finish-gold", "finish-silver", "finish-pearl", "finish-original");
    front.classList.add("finish-" + value);
    document
      .querySelectorAll("[data-finish]")
      .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.finish === value)));
    $("finish-name").textContent =
      { pearl: "珠光", silver: "银箔", gold: "烫金", original: "原画" }[value];
    $("foil").disabled = value === "original";
  };
  $("info").disabled = false;
  $("info").onclick = () => $("about").showModal();
  $("front").disabled = false;
  $("back").disabled = false;
  const depthToggleFallback = $("depth-toggle");
  if (depthToggleFallback) depthToggleFallback.onclick = () => toggleSettings();
  // The hide/show control cluster that used to sit under the card is gone: it rendered
  // as four unlabelled, icon-less circles there. Flipping stays available through the
  // 正面/背面 buttons and dragging already stops the idle sway, so only the panel's
  // permanent visibility matters here.
  const bindRange = (id, output, fn, decimals = 2) => {
    const input = $(id);
    input.disabled = false;
    input.addEventListener("input", () => {
      const v = Number(input.value);
      paintRange(input);
      $(output).textContent = id === "foil" ? `${Math.round(v * 100)}%` : v.toFixed(decimals);
      fn(v);
    });
  };
  bindRange("scale", "scale-value", (v) => { scale = v; });
  bindRange("depth", "depth-value", (v) => {
    depthScale = Math.max(0.1, 1 + v * 4);
    applyLayers();
  });
  bindRange("bg-depth", "bg-depth-value", (v) => {
    bgScale = Math.max(0.1, 1 + v * 4);
    applyLayers();
  });
  bindRange("fx-depth", "fx-depth-value", (v) => {
    fxScale = Math.max(0.1, 1 + v * 4);
    applyLayers();
  });
  document.querySelectorAll("[data-finish]").forEach((b) => {
    b.disabled = false;
    b.onclick = () => fallbackFinish(b.dataset.finish);
  });
  bindRange("foil", "foil-value", (v) => {
    front.style.setProperty("--foil-amount", v);
  }, 0);
  $("foil-value").textContent = Math.round(Number($("foil").value) * 100) + "%";
  front.style.setProperty("--foil-amount", $("foil").value);
  // Seed scale from config; depth sliders start neutral (the layered base
  // offsets above already encode the default depth profile).
  if (config.parameters?.subjectScale) {
    scale = config.parameters.subjectScale;
    $("scale").value = config.parameters.subjectScale;
  }
  stage.closest('main').querySelectorAll('input[type="range"]').forEach(paintRange);
  if (embedded) $("fx-depth").disabled = !config.assets.effects;
  applyLayers();
  fallbackFinish(config.appearance?.finish || "gold");
  notice("浏览器未开启 WebGL，已切换到轻量 3D 模式。", "warning");
  window.__holo = { ready: false, error: String(error), fallback3d: true };
}
function resize() {
  if (!renderer) return;
  const width = stage.clientWidth,
    height = stage.clientHeight;
  if (!width || !height) return;
  stageAspect = width / height;
  frameCard(stageAspect, zoom, embedded ? .53 : .56, embedded ? .55 : .625);
  renderer.setSize(width, height, false);
}
function frameCard(aspect, magnification, horizontalMargin, verticalMargin) {
  const { x, y, z } = cardSize;
  const matrix = root.matrix.elements;
  // Fit the rotated card inside the frame, including when its long edge points up.
  const projectedWidth = Math.abs(matrix[0]) * x + Math.abs(matrix[4]) * y + Math.abs(matrix[8]) * z;
  const projectedHeight = Math.abs(matrix[1]) * x + Math.abs(matrix[5]) * y + Math.abs(matrix[9]) * z;
  const halfHeight = Math.max(
    Math.max(y * verticalMargin, x * horizontalMargin / aspect) / magnification,
    projectedHeight * .51,
    projectedWidth * .51 / aspect,
  );
  const halfWidth = halfHeight * aspect;
  if (camera.top === halfHeight && camera.right === halfWidth) return;
  camera.left = -halfWidth;
  camera.right = halfWidth;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.updateProjectionMatrix();
}
function setAuto(value) {
  auto = value;
  if (auto) updateFace(studyPose);
  const button = $("auto");
  if (!button) return;
  button.setAttribute("aria-pressed", String(auto));
  button.setAttribute("aria-label", auto ? "暂停旋转" : "自动旋转");
  button.title = auto ? "暂停旋转" : "自动旋转";
  button.replaceChildren();
  const icon = document.createElement("i");
  icon.setAttribute("data-lucide", auto ? "pause" : "play");
  button.append(icon);
  refreshIcons();
}
function setFinish(value) {
  finish = value;
  uniforms.uFinish.value = { pearl: 0, silver: 1, original: 2, gold: 3 }[value] ?? 3;
  document
    .querySelectorAll("[data-finish]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.finish === value)),
    );
  $("finish-name").textContent = {
    pearl: "珠光",
    silver: "银箔",
    gold: "烫金",
    original: "原画",
  }[value];
  $("foil").disabled = value === "original";
}
function faceLabels() {
  $("front").setAttribute("aria-pressed", String(!flipped));
  $("back").setAttribute("aria-pressed", String(flipped));
  $("view-label").textContent = flipped ? "02 / BACK" : "01 / FRONT";
}
function updateFace(pose) {
  // The Z component of the rotated outward normal indicates which face is visible.
  const facing = 1 - 2 * (pose.x * pose.x + pose.y * pose.y);
  if (Math.abs(facing) < 1e-4 || flipped === (facing < 0)) return;
  flipped = facing < 0;
  faceLabels();
}
function flip(value = !flipped) {
  setAuto(false);
  if (value) targetPose.copy(backPose);
  else targetPose.identity();
  updateFace(targetPose);
}
function turnCard(x, y) {
  if (!freeRotation) {
    relativePose.copy(targetPose);
    if (flipped) relativePose.multiply(backPose);
    limitedAngles.setFromQuaternion(relativePose);
    limitedAngles.x = THREE.MathUtils.clamp(limitedAngles.x + y, -0.36, 0.36);
    limitedAngles.y = THREE.MathUtils.clamp(limitedAngles.y + x, -0.65, 0.65);
    limitedAngles.z = 0;
    targetPose.setFromEuler(limitedAngles);
    if (flipped) targetPose.multiply(backPose);
    return;
  }
  const angle = Math.hypot(x, y);
  if (angle === 0) return;
  turnAxis.set(y / angle, x / angle, 0);
  targetPose.premultiply(turnDelta.setFromAxisAngle(turnAxis, angle)).normalize();
  updateFace(targetPose);
}
function advancePose(orientation, dt) {
  if (!media.matches || auto) elapsed += dt;
  if (auto) {
    idleAngles.set(Math.sin(elapsed * 0.53) * 0.055 - 0.018, Math.sin(elapsed * 0.42) * 0.23 - 0.055, 0);
    targetPose.setFromEuler(idleAngles);
  }
  orientation.slerp(targetPose, media.matches ? 1 : 1 - Math.exp(-dt * 8));
}
const arrowTurns = new Map([
  ["ArrowLeft", [-0.08, 0]], ["ArrowRight", [0.08, 0]],
  ["ArrowUp", [0, -0.06]], ["ArrowDown", [0, 0.06]],
]);
function setupRotation(orientation, resetView) {
  const toggle = $("free-rotation");
  const syncRotationMode = () => {
    toggle.setAttribute("aria-checked", String(freeRotation));
    stage.classList.toggle("free-rotation", freeRotation);
  };
  try {
    freeRotation = sessionStorage.getItem(rotationPreference) === "on";
  } catch {
    // The current preview can still use the switch when storage is blocked.
  }
  syncRotationMode();
  toggle.disabled = false;
  toggle.onclick = () => {
    freeRotation = !freeRotation;
    syncRotationMode();
    if (!freeRotation) flip(flipped);
    try {
      if (freeRotation) sessionStorage.setItem(rotationPreference, "on");
      else sessionStorage.removeItem(rotationPreference);
    } catch {
      // Keep the current preview's in-memory preference.
    }
  };
  let pointerId = null;
  let lastX = 0, lastY = 0;
  stage.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointerId !== null) return;
    pointerId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    setAuto(false);
    if (freeRotation) {
      targetPose.copy(orientation);
      updateFace(targetPose);
    }
    stage.setPointerCapture(pointerId);
    stage.classList.add("dragging");
    stage.focus({ preventScroll: true });
  });
  stage.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointerId) return;
    const verticalSpeed = freeRotation ? 0.006 : 0.004;
    turnCard((event.clientX - lastX) * 0.006, (event.clientY - lastY) * verticalSpeed);
    if (freeRotation) orientation.copy(targetPose);
    lastX = event.clientX;
    lastY = event.clientY;
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    stage.addEventListener(type, (event) => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      stage.classList.remove("dragging");
    });
  }
  stage.addEventListener("keydown", (event) => {
    const arrow = arrowTurns.get(event.key);
    const key = event.key.toLowerCase();
    if (!arrow && ![" ", "f", "r"].includes(key)) return;
    event.preventDefault();
    if (arrow) {
      setAuto(false);
      turnCard(...arrow);
    } else if (key === " ") {
      setAuto(!auto);
    } else if (key === "f") {
      flip();
    } else {
      setAuto(false);
      resetView();
    }
  });
  $("front").onclick = () => flip(false);
  $("back").onclick = () => flip(true);
  media.addEventListener("change", () => {
    if (media.matches) setAuto(false);
  });
}
// Layered relief stack: clearly separated depths so the card reads as a
// lightbox diorama — subject / effects / text each float on their own plane
// (offsets in card-space units, card half-height ≈ 5.45).
const RELIEF_STEP = 0.22;
function layoutRelief() {
  const z = Number($("depth").value);
  const invScale = 1 / Number($("scale").value);
  const place = (meshes, dz) => {
    for (const mesh of meshes) {
      mesh.position.z = z + dz;
      mesh.scale.copy(mesh.userData.baseScale).multiplyScalar(invScale);
    }
  };
  place(reliefLayers.subject, 0);
  place(reliefLayers.effects, RELIEF_STEP);
  place(reliefLayers.text, RELIEF_STEP * 2);
}
function paintRange(input) {
  const percent = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min));
  input.style.setProperty("--range-progress", `${percent * 100}%`);
}
function updateInput(id, name) {
  const input = $(id);
  paintRange(input);
  uniforms[name].value = Number(input.value);
  if (config.sourceMode === "relief") layoutRelief();
  $(id + "-value").value =
    id === "foil"
      ? Math.round(input.value * 100) + "%"
      : Number(input.value).toFixed(2);
}
function reset() {
  targetPose.copy(studyPose);
  zoom = 1;
  setAuto(false);
  updateFace(studyPose);
  const p = config.parameters || {};
  const defaults = {
    foil: p.foil ?? 0.52,
    scale: p.subjectScale ?? 1,
    depth: p.subjectDepth ?? 0.32,
    "fx-depth": p.effectsDepth ?? 0.14,
    "bg-depth": p.backgroundDepth ?? -0.18,
  };
  settings.forEach(([id, name]) => {
    $(id).value = defaults[id];
    updateInput(id, name);
  });
  setFinish(config.appearance?.finish || "pearl");
  resize();
}
function toggleSettings(show = $("parameter-panel").hidden) {
  const panel = $("parameter-panel");
  panel.hidden = !show;
  const button = $("depth-toggle");
  if (button) button.setAttribute("aria-expanded", String(show));
}
function setupControls() {
  if (config.sourceMode === "relief") {
    // Layered card relief: subject base plane 0..0.9, effects/text above it.
    $("depth").min="0.0";$("depth").max="0.9";
    $("scale").min="0.92";$("scale").max="1.3";
  }
  settings.forEach(([id, name]) => {
    $(id).value = uniforms[name].value;
    updateInput(id, name);
    $(id).addEventListener("input", () => updateInput(id, name));
  });
  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoom = THREE.MathUtils.clamp(zoom - e.deltaY * 0.001, 0.82, 1.05);
      resize();
    },
    { passive: false },
  );
  const depthToggle = $("depth-toggle");
  if (depthToggle) depthToggle.onclick = () => toggleSettings();
  document
    .querySelectorAll("[data-finish]")
    .forEach((b) => (b.onclick = () => setFinish(b.dataset.finish)));
  // The depth panel is permanent: no toggle button, and no dismissal on an outside
  // click or Escape any more — the controls are meant to stay in view.
  $("info").onclick = () => $("about").showModal();
  $("close-about").onclick = () => $("about").close();
  $("about").onclick = (e) => {
    if (e.target === $("about")) {
      const r = $("about").getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        $("about").close();
    }
  };
  $("save").onclick = saveCard;
  renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    renderer.setAnimationLoop(null);
    notice("图形显示已暂停，请刷新页面恢复。", "warning");
  });
}
function saveCard() {
  try {
    const originalSize = new THREE.Vector2();
    renderer.getSize(originalSize);
    const originalRatio = renderer.getPixelRatio();
    const originalBackground = renderer.getClearColor(new THREE.Color());
    const bounds = {
      left: camera.left,
      right: camera.right,
      top: camera.top,
      bottom: camera.bottom,
    };
    renderer.setPixelRatio(1);
    const [width, height] = cardSize.x >= cardSize.y ? [1800, 1125] : [1400, 1800];
    renderer.setSize(width, height, false);
    frameCard(width / height, 1, .56, .625);
    try {
      if (embedded) renderer.setClearColor(config.appearance?.background || "#fafafa");
      renderer.render(scene, camera);
      const link = document.createElement("a");
      link.download =
        (config.title || "art-card") +
        "-" +
        (uniforms.uView.value.z < 0 ? "back" : "front") +
        ".png";
      link.href = renderer.domElement.toDataURL("image/png");
      link.click();
      notice("卡片图片已保存", "success");
    } finally {
      renderer.setClearColor(originalBackground);
      Object.assign(camera, bounds);
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(originalRatio);
      renderer.setSize(originalSize.x, originalSize.y, false);
      renderer.render(scene, camera);
    }
  } catch (error) {
    console.error(error);
    notice("图片未能保存，请重试。", "error");
  }
}
function animate(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.06) || 0;
  lastTime = now;
  if (document.hidden) return;
  advancePose(root.quaternion, dt);
  root.updateMatrixWorld(true);
  frameCard(stageAspect, zoom, embedded ? .53 : .56, embedded ? .55 : .625);
  uniforms.uView.value
    .copy(camera.position)
    .applyMatrix4(inverse.copy(root.matrixWorld).invert())
    .normalize();
  uniforms.uTime.value = media.matches && !auto ? 0 : elapsed;
  shadow.scale.x = 1 - Math.abs(uniforms.uView.value.x) * 0.14;
  renderer.render(scene, camera);
}
const fail = (message) => {
  const loading = $("loading");
  if (loading && window.__holo && window.__holo.ready) return;
  loading?.classList.add("error");
  loading?.setAttribute("role", "alert");
  loading?.replaceChildren();
  const msg = document.createElement("span");
  msg.textContent = message;
  const retry = document.createElement("button");
  retry.textContent = "重新加载";
  retry.onclick = () => location.reload();
  loading?.append(msg, retry);
  window.__holo = { ready: false, error: message };
};
const LOAD_TIMEOUT_MS = 12000;
if (embedded) {
  const main = document.querySelector('main');
  main.append($('parameter-panel'));
  $("parameter-panel").hidden = false;
  document.querySelector('.artwork-bar').append(document.querySelector('.header-actions'));
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== window.parent) return;
    const { type, height, fit } = event.data ?? {};
    if (type === 'ruic:viewport' && Number.isFinite(height) && height > 0 && height <= 8000) {
      document.documentElement.style.setProperty('--host-height', `${height}px`);
      document.documentElement.toggleAttribute('data-fit-viewer', fit === true);
    }
  });
  new ResizeObserver(() => {
    window.parent.postMessage({ type: 'ruic:viewer-height', height: main.getBoundingClientRect().height }, location.origin);
  }).observe(main);
}
let settled = false;
Promise.race([
  init().then(() => {
    settled = true;
  }),
  new Promise((_, reject) =>
    setTimeout(
      () => reject(new Error("卡片加载超时，请检查网络或刷新重试")),
      LOAD_TIMEOUT_MS,
    ),
  ),
]).catch((error) => {
  if (settled) return;
  console.error(error);
  fail("作品暂时无法加载。\n" + error.message);
});
