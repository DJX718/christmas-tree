(() => {
  "use strict";

  const ui = {
    scene: document.querySelector("#scene"),
    loading: document.querySelector("#loading"),
    cameraButton: document.querySelector("#cameraButton"),
    cameraButtonText: document.querySelector("#cameraButtonText"),
    cameraStatus: document.querySelector("#cameraStatus"),
    statusText: document.querySelector("#statusText"),
    cameraPreview: document.querySelector("#cameraPreview"),
    cameraVideo: document.querySelector("#cameraVideo"),
    handCanvas: document.querySelector("#handCanvas"),
    gestureName: document.querySelector("#gestureName"),
    cameraFps: document.querySelector("#cameraFps"),
    handCursor: document.querySelector("#handCursor"),
    photoInput: document.querySelector("#photoInput"),
    modeButton: document.querySelector("#modeButton"),
    modeButtonText: document.querySelector("#modeButtonText"),
    resetButton: document.querySelector("#resetButton"),
    photoViewer: document.querySelector("#photoViewer"),
    viewerBackdrop: document.querySelector("#viewerBackdrop"),
    viewerImage: document.querySelector("#viewerImage"),
    viewerCaption: document.querySelector("#viewerCaption"),
    closeViewer: document.querySelector("#closeViewer"),
    zoomValue: document.querySelector("#zoomValue"),
    zoomFill: document.querySelector("#zoomFill"),
    toast: document.querySelector("#toast")
  };

  const state = {
    sceneReady: false,
    cameraActive: false,
    cameraBusy: false,
    stream: null,
    hands: null,
    detecting: false,
    handVisible: false,
    gestureControlsScene: false,
    pinchDown: false,
    fistStartedAt: 0,
    fistTriggered: false,
    lastFistCloseAt: 0,
    openPalmStartedAt: 0,
    lastOpenPalmAt: 0,
    smoothedCursor: { x: 0.5, y: 0.5 },
    smoothedPalmX: 0.5,
    gestureZoom: 1,
    viewerZoom: 1,
    targetViewerZoom: 1,
    selectedPhoto: null,
    hoveredPhoto: null,
    treeRotation: 0.18,
    targetTreeRotation: 0.18,
    autoRotate: true,
    nebulaMode: false,
    morph: 0,
    targetMorph: 0,
    dragging: false,
    dragStartX: 0,
    dragStartRotation: 0,
    photos: [],
    photoSprites: [],
    toastTimer: 0,
    frameTimes: [],
    pointer: { x: 0.5, y: 0.5 }
  };

  const remotePhotos = [
    "photos/01.jpg",
    "photos/02.jpg",
    "photos/03.jpg",
    "photos/04.jpg",
    "photos/05.jpg",
    "photos/06.jpg"
  ];

  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]
  ];

  let renderer;
  let scene;
  let camera;
  let treeGroup;
  let photoGroup;
  let raycaster;
  let clock;
  let snow;
  let treeParticleMaterial;
  let galaxyField;
  let starMesh;
  let starGlow;
  let ornamentGroup;
  let photoOrbitObjects = [];
  let glowLights = [];

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function lerp(start, end, amount) {
    return start + (end - start) * amount;
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
  }

  function getDefaultCameraZ() {
    const aspect = window.innerWidth / window.innerHeight;
    if (aspect < 0.7) return 18.2;
    if (aspect < 1) return 15.2;
    return 13.2;
  }

  function showToast(message) {
    window.clearTimeout(state.toastTimer);
    ui.toast.textContent = message;
    ui.toast.classList.add("show");
    state.toastTimer = window.setTimeout(() => ui.toast.classList.remove("show"), 2600);
  }

  function setStatus(message, type = "idle") {
    ui.statusText.textContent = message;
    ui.cameraStatus.dataset.state = type;
  }

  function setNebulaMode(enabled, source = "control") {
    if (state.nebulaMode === enabled) return;
    state.nebulaMode = enabled;
    state.targetMorph = enabled ? 1 : 0;
    ui.modeButtonText.textContent = enabled ? "凝聚成树" : "星云散开";
    ui.modeButton.setAttribute("aria-pressed", String(enabled));
    if (source === "gesture") {
      showToast(enabled
        ? "检测到张开手掌，照片已进入星环"
        : "检测到握拳，星尘正在凝聚成树");
    } else {
      showToast(enabled ? "星尘正在散入银河" : "星尘正在凝聚成树");
    }
  }

  function createFestiveImage(index) {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 980;
    const ctx = canvas.getContext("2d");
    const palettes = [
      ["#102f27", "#d7b56d", "#b73e47"],
      ["#183140", "#e6d7be", "#b94f4f"],
      ["#3e1f28", "#f2d88d", "#245e4b"],
      ["#172b25", "#c65353", "#e6c575"],
      ["#243947", "#f0e7d4", "#b44750"],
      ["#44252b", "#e2bd69", "#245744"]
    ];
    const [background, light, accent] = palettes[index % palettes.length];

    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
    sky.addColorStop(0, background);
    sky.addColorStop(1, "#07110e");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const seed = (index + 3) * 7919;
    for (let i = 0; i < 130; i += 1) {
      const x = (Math.sin(seed * (i + 1)) * 0.5 + 0.5) * canvas.width;
      const y = (Math.sin((seed + 17) * (i + 4)) * 0.5 + 0.5) * canvas.height * 0.72;
      const radius = 1 + ((i * 7) % 5);
      ctx.globalAlpha = 0.28 + ((i % 6) * 0.08);
      ctx.fillStyle = i % 4 === 0 ? light : "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (index % 3 === 0) {
      drawCabinScene(ctx, light, accent);
    } else if (index % 3 === 1) {
      drawGiftScene(ctx, light, accent);
    } else {
      drawWreathScene(ctx, light, accent);
    }

    ctx.fillStyle = "rgba(245, 238, 220, 0.93)";
    ctx.font = "500 28px Georgia";
    ctx.textAlign = "center";
    ctx.fillText(["WINTER NIGHT", "JOYFUL MOMENTS", "HOME FOR CHRISTMAS"][index % 3], 400, 910);
    return canvas.toDataURL("image/jpeg", 0.9);
  }

  function drawCabinScene(ctx, light, accent) {
    ctx.fillStyle = "#f5efe2";
    ctx.beginPath();
    ctx.moveTo(0, 735);
    ctx.quadraticCurveTo(250, 650, 800, 720);
    ctx.lineTo(800, 980);
    ctx.lineTo(0, 980);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.fillRect(230, 520, 350, 260);
    ctx.fillStyle = "#5c2729";
    ctx.beginPath();
    ctx.moveTo(175, 535);
    ctx.lineTo(405, 350);
    ctx.lineTo(635, 535);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = light;
    ctx.fillRect(295, 585, 82, 88);
    ctx.fillRect(440, 585, 82, 88);
    ctx.fillStyle = "#6b3b2d";
    ctx.fillRect(375, 650, 72, 130);
    ctx.fillStyle = "rgba(255, 225, 143, 0.22)";
    ctx.beginPath();
    ctx.arc(336, 630, 90, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGiftScene(ctx, light, accent) {
    ctx.fillStyle = "rgba(247, 239, 220, 0.88)";
    ctx.beginPath();
    ctx.ellipse(400, 780, 340, 95, 0, 0, Math.PI * 2);
    ctx.fill();
    const gifts = [
      [145, 530, 245, 250, accent, light],
      [355, 430, 290, 350, light, accent],
      [535, 575, 175, 205, "#2c7259", light]
    ];
    gifts.forEach(([x, y, w, h, fill, ribbon]) => {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = ribbon;
      ctx.fillRect(x + w * 0.42, y, w * 0.16, h);
      ctx.fillRect(x, y + h * 0.18, w, h * 0.12);
    });
  }

  function drawWreathScene(ctx, light, accent) {
    ctx.save();
    ctx.translate(400, 575);
    for (let i = 0; i < 42; i += 1) {
      const angle = (i / 42) * Math.PI * 2;
      ctx.save();
      ctx.rotate(angle);
      ctx.translate(0, -210);
      ctx.rotate(-0.55);
      ctx.fillStyle = i % 3 === 0 ? "#30775d" : "#164f3d";
      ctx.beginPath();
      ctx.ellipse(0, 0, 25, 80, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2;
      ctx.fillStyle = i % 2 ? accent : light;
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * 210, Math.sin(angle) * 210, 15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = accent;
    ctx.fillRect(365, 735, 70, 150);
    ctx.beginPath();
    ctx.moveTo(400, 790);
    ctx.lineTo(285, 855);
    ctx.lineTo(355, 720);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(400, 790);
    ctx.lineTo(515, 855);
    ctx.lineTo(445, 720);
    ctx.closePath();
    ctx.fill();
  }

  function loadImage(src, crossOrigin = false) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      if (crossOrigin) image.crossOrigin = "anonymous";
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = src;
    });
  }

  function drawImageCover(ctx, image, x, y, width, height) {
    const sourceRatio = image.naturalWidth / image.naturalHeight;
    const targetRatio = width / height;
    let sourceWidth = image.naturalWidth;
    let sourceHeight = image.naturalHeight;
    let sourceX = 0;
    let sourceY = 0;
    if (sourceRatio > targetRatio) {
      sourceWidth = image.naturalHeight * targetRatio;
      sourceX = (image.naturalWidth - sourceWidth) / 2;
    } else {
      sourceHeight = image.naturalWidth / targetRatio;
      sourceY = (image.naturalHeight - sourceHeight) / 2;
    }
    ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
  }

  function createFrameTexture(image) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 620;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 512, 620);
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 24;
    ctx.fillStyle = "#d5a94e";
    ctx.fillRect(22, 22, 468, 576);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff6df";
    ctx.fillRect(36, 36, 440, 548);
    drawImageCover(ctx, image, 50, 50, 412, 498);
    ctx.fillStyle = "#efe2c3";
    ctx.fillRect(50, 548, 412, 22);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return texture;
  }

  async function hydrateRemotePhoto(photo) {
    try {
      const image = await loadImage(photo.remoteSrc, true);
      photo.displaySrc = photo.remoteSrc;
      photo.image = image;
      if (photo.sprite) {
        const oldMap = photo.sprite.material.map;
        photo.sprite.material.map = createFrameTexture(image);
        photo.sprite.material.needsUpdate = true;
        oldMap.dispose();
      }
    } catch (error) {
      // The generated local postcard remains available when a remote image cannot load.
    }
  }

  async function createInitialPhotos() {
    const photos = remotePhotos.map((remoteSrc, index) => {
      const fallbackSrc = createFestiveImage(index);
      return {
        id: `default-${index}`,
        name: `圣诞回忆 ${String(index + 1).padStart(2, "0")}`,
        fallbackSrc,
        displaySrc: fallbackSrc,
        remoteSrc,
        image: null,
        sprite: null
      };
    });

    await Promise.all(photos.map(async (photo) => {
      photo.image = await loadImage(photo.fallbackSrc);
    }));
    state.photos = photos;
    photos.forEach((photo) => hydrateRemotePhoto(photo));
  }

  function createStarGeometry(outerRadius, innerRadius, depth) {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i += 1) {
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.035,
      bevelThickness: 0.035
    });
  }

  function createParticleTree() {
    const particleTotal = window.innerWidth < 760 ? 9000 : 18000;
    const positions = new Float32Array(particleTotal * 3);
    const galaxyPositions = new Float32Array(particleTotal * 3);
    const colors = new Float32Array(particleTotal * 3);
    const sizes = new Float32Array(particleTotal);
    const phases = new Float32Array(particleTotal);
    const greenPalette = [0x1c5a3d, 0x32865a, 0x55b47b, 0x9dd2a9, 0xe5e7c6];
    const random = (() => {
      let seed = 0x5f3759df;
      return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
      };
    })();

    for (let index = 0; index < particleTotal; index += 1) {
      const vertical = Math.pow(random(), 0.92);
      const shellRadius = 2.6 * (1 - vertical) + 0.08;
      const onOuterNeedles = random() > 0.34;
      const radialFactor = onOuterNeedles ? 0.78 + random() * 0.26 : Math.sqrt(random()) * 0.82;
      const radius = shellRadius * radialFactor;
      const angle = random() * Math.PI * 2 + vertical * 5.8;
      const branchRipple = 1 + Math.sin(angle * 6 + vertical * 22) * 0.055;

      positions[index * 3] = Math.cos(angle) * radius * branchRipple;
      positions[index * 3 + 1] = -2.45 + vertical * 5.85 + (random() - 0.5) * 0.08;
      positions[index * 3 + 2] = Math.sin(angle) * radius * branchRipple;

      const galaxyRadius = 2.2 + Math.pow(random(), 0.58) * 8.5;
      const arm = index % 5;
      const galaxyAngle = galaxyRadius * 1.18 + arm * (Math.PI * 2 / 5) + (random() - 0.5) * 0.62;
      galaxyPositions[index * 3] = Math.cos(galaxyAngle) * galaxyRadius;
      galaxyPositions[index * 3 + 1] = -2.15 + (random() - 0.5) * (0.25 + galaxyRadius * 0.07);
      galaxyPositions[index * 3 + 2] = Math.sin(galaxyAngle) * galaxyRadius;

      const colorRoll = random();
      const isGoldenSpark = colorRoll < 0.075;
      const isWarmWhite = colorRoll >= 0.075 && colorRoll < 0.13;
      const color = new THREE.Color(
        isGoldenSpark ? 0xf4c96d : isWarmWhite ? 0xfff1cf : greenPalette[Math.floor(random() * greenPalette.length)]
      );
      const brightness = 0.84 + random() * 0.38;
      colors[index * 3] = color.r * brightness;
      colors[index * 3 + 1] = color.g * brightness;
      colors[index * 3 + 2] = color.b * brightness;
      sizes[index] = isGoldenSpark || isWarmWhite ? 0.13 + random() * 0.16 : 0.055 + random() * 0.11;
      phases[index] = random() * Math.PI * 2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aGalaxyPosition", new THREE.BufferAttribute(galaxyPositions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geometry.computeBoundingSphere();

    treeParticleMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 }
      },
      vertexShader: `
        attribute vec3 aGalaxyPosition;
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uMorph;
        varying vec3 vColor;
        varying float vGlow;

        void main() {
          float easedMorph = uMorph * uMorph * (3.0 - 2.0 * uMorph);
          vec3 animated = mix(position, aGalaxyPosition, easedMorph);
          animated.x += sin(uTime * 0.7 + aPhase) * 0.018;
          animated.y += sin(uTime * 0.95 + aPhase * 1.7) * 0.024;
          animated.z += cos(uTime * 0.62 + aPhase) * 0.018;
          vec4 viewPosition = modelViewMatrix * vec4(animated, 1.0);
          float twinkle = 0.74 + 0.38 * sin(uTime * 2.1 + aPhase * 3.0);
          gl_PointSize = max(1.2, aSize * twinkle * (410.0 / -viewPosition.z));
          gl_Position = projectionMatrix * viewPosition;
          vColor = color;
          vGlow = twinkle;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vGlow;

        void main() {
          float distanceToCenter = distance(gl_PointCoord, vec2(0.5));
          float softDisc = 1.0 - smoothstep(0.16, 0.5, distanceToCenter);
          float brightCore = 1.0 - smoothstep(0.0, 0.16, distanceToCenter);
          float alpha = softDisc * (0.52 + vGlow * 0.34);
          vec3 finalColor = vColor * (0.9 + brightCore * 1.2);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(finalColor, alpha);
        }
      `,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true
    });

    const particleTree = new THREE.Points(geometry, treeParticleMaterial);
    particleTree.name = "particle-tree";
    particleTree.frustumCulled = false;
    treeGroup.add(particleTree);
  }

  function createGlowTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(255,255,235,1)");
    gradient.addColorStop(0.12, "rgba(255,226,143,0.95)");
    gradient.addColorStop(0.38, "rgba(230,177,76,0.32)");
    gradient.addColorStop(1, "rgba(220,154,45,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  function addGalaxyField() {
    const count = window.innerWidth < 760 ? 8000 : 24000;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [0xefd078, 0x8fd5a7, 0xffdfb2, 0xd58d7d];
    for (let i = 0; i < count; i += 1) {
      const radius = 2.7 + Math.pow(Math.random(), 0.52) * 11;
      const arm = i % 6;
      const angle = radius * 1.08 + arm * Math.PI / 3 + (Math.random() - 0.5) * 0.72;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = -2.75 + (Math.random() - 0.5) * (0.22 + radius * 0.06);
      positions[i * 3 + 2] = Math.sin(angle) * radius;
      const color = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]);
      const fade = 0.45 + Math.random() * 0.85;
      colors[i * 3] = color.r * fade;
      colors[i * 3 + 1] = color.g * fade;
      colors[i * 3 + 2] = color.b * fade;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: window.innerWidth < 760 ? 0.032 : 0.045,
      map: createGlowTexture(),
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      sizeAttenuation: true
    });
    galaxyField = new THREE.Points(geometry, material);
    galaxyField.rotation.x = -0.08;
    scene.add(galaxyField);
  }

  function initThreeScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x010302);
    scene.fog = new THREE.FogExp2(0x010302, 0.022);

    camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0.65, getDefaultCameraZ());
    camera.lookAt(0, 0.35, 0);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    ui.scene.appendChild(renderer.domElement);

    raycaster = new THREE.Raycaster();
    clock = new THREE.Clock();

    const ambient = new THREE.HemisphereLight(0xfff2cb, 0x06110b, 1.35);
    scene.add(ambient);
    const key = new THREE.DirectionalLight(0xffedc4, 2.8);
    key.position.set(4, 7, 5);
    scene.add(key);
    const redRim = new THREE.PointLight(0xbd3f49, 32, 16, 2);
    redRim.position.set(-5, 0, 2);
    scene.add(redRim);
    const greenRim = new THREE.PointLight(0x4fa87c, 26, 14, 2);
    greenRim.position.set(4, -1, 1);
    scene.add(greenRim);

    treeGroup = new THREE.Group();
    treeGroup.rotation.y = state.treeRotation;
    scene.add(treeGroup);

    createParticleTree();

    const starMaterial = new THREE.MeshStandardMaterial({
      color: 0xf2c55f,
      emissive: 0xd88e1f,
      emissiveIntensity: 2.2,
      roughness: 0.28,
      metalness: 0.55,
      transparent: true
    });
    starMesh = new THREE.Mesh(createStarGeometry(0.58, 0.25, 0.12), starMaterial);
    starMesh.position.set(0, 3.83, 0);
    starMesh.rotation.y = 0.15;
    starMesh.geometry.center();
    treeGroup.add(starMesh);

    starGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0xffd76c,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    starGlow.position.copy(starMesh.position);
    starGlow.position.z = -0.08;
    starGlow.scale.set(2.7, 2.7, 1);
    treeGroup.add(starGlow);
    const starLight = new THREE.PointLight(0xffd878, 58, 11, 1.7);
    starLight.position.copy(starMesh.position);
    treeGroup.add(starLight);

    addGarlandsAndOrnaments();
    createPhotoSprites();
    addSnow();
    addGalaxyField();
    bindSceneControls();
    window.addEventListener("resize", onResize);
    state.sceneReady = true;
    animate();
  }

  function addGarlandsAndOrnaments() {
    ornamentGroup = new THREE.Group();
    treeGroup.add(ornamentGroup);
    const colors = [0xe4b75d, 0xffefd0, 0xd77968, 0x71c79a];
    const ornamentGeometry = new THREE.SphereGeometry(0.075, 10, 8);
    for (let i = 0; i < 78; i += 1) {
      const t = i / 77;
      const y = -2.15 + t * 5.5;
      const radius = lerp(2.38, 0.25, t) * (0.82 + Math.random() * 0.18);
      const angle = t * Math.PI * 17 + i * 0.38;
      const color = colors[i % colors.length];
      const material = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: i % 4 === 0 ? 2.2 : 1.05,
        roughness: 0.18,
        metalness: 0.25,
        transparent: true
      });
      const ornament = new THREE.Mesh(ornamentGeometry, material);
      ornament.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      const scale = 0.55 + (i % 5) * 0.13;
      ornament.scale.setScalar(scale);
      ornamentGroup.add(ornament);
      if (i % 8 === 0) glowLights.push(ornament);
    }

    const garlandCount = window.innerWidth < 760 ? 900 : 1800;
    const garlandPositions = new Float32Array(garlandCount * 3);
    const garlandColors = new Float32Array(garlandCount * 3);
    for (let i = 0; i < garlandCount; i += 1) {
      const t = i / (garlandCount - 1);
      const y = -2.18 + t * 5.58;
      const radius = lerp(2.62, 0.16, t) + (Math.random() - 0.5) * 0.09;
      const angle = t * Math.PI * 12.6 + (Math.random() - 0.5) * 0.055;
      garlandPositions[i * 3] = Math.cos(angle) * radius;
      garlandPositions[i * 3 + 1] = y + (Math.random() - 0.5) * 0.055;
      garlandPositions[i * 3 + 2] = Math.sin(angle) * radius;
      const brightness = 0.88 + Math.random() * 0.45;
      garlandColors[i * 3] = brightness;
      garlandColors[i * 3 + 1] = brightness * 0.88;
      garlandColors[i * 3 + 2] = brightness * 0.58;
    }
    const garlandGeometry = new THREE.BufferGeometry();
    garlandGeometry.setAttribute("position", new THREE.BufferAttribute(garlandPositions, 3));
    garlandGeometry.setAttribute("color", new THREE.BufferAttribute(garlandColors, 3));
    const garland = new THREE.Points(garlandGeometry, new THREE.PointsMaterial({
      size: 0.17,
      map: createGlowTexture(),
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      sizeAttenuation: true
    }));
    ornamentGroup.add(garland);
    const garlandTrace = new THREE.Line(
      garlandGeometry.clone(),
      new THREE.LineBasicMaterial({
        color: 0xffdfa0,
        transparent: true,
        opacity: 0.34,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    ornamentGroup.add(garlandTrace);
  }

  function createPhotoSprites() {
    if (photoGroup) {
      treeGroup.remove(photoGroup);
      photoGroup.traverse((object) => {
        if (object.material) {
          object.material.map?.dispose();
          object.material.dispose();
        }
      });
    }
    photoGroup = new THREE.Group();
    treeGroup.add(photoGroup);
    state.photoSprites = [];
    photoOrbitObjects = [];

    const count = state.photos.length;
    const ringRadius = window.innerWidth < 760 ? 3.15 : 4.55;
    const ringDepth = window.innerWidth < 760 ? 1.15 : 1.75;
    const ringY = -0.78;
    state.photos.forEach((photo, index) => {
      const texture = createFrameTexture(photo.image);
      const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(material);
      const t = count <= 1 ? 0.5 : index / (count - 1);
      const y = -1.65 + t * 4.6;
      const radius = lerp(2.67, 0.92, t);
      const angle = index * 2.38 + 0.58;
      const treePosition = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      const ringAngle = (index / Math.max(1, count)) * Math.PI * 2 + Math.PI * 0.12;
      const ringPosition = new THREE.Vector3(
        Math.cos(ringAngle) * ringRadius,
        ringY + Math.sin(ringAngle * 2) * 0.22,
        Math.sin(ringAngle) * ringDepth
      );
      sprite.position.copy(treePosition);
      sprite.scale.set(0.88, 1.07, 1);
      sprite.userData.photo = photo;
      sprite.userData.baseScale = new THREE.Vector3(0.88, 1.07, 1);
      sprite.userData.treePosition = treePosition;
      sprite.userData.ringPosition = ringPosition;
      sprite.renderOrder = 8;
      photo.sprite = sprite;
      photoGroup.add(sprite);
      state.photoSprites.push(sprite);
    });

    const orbitParticleCount = window.innerWidth < 760 ? 420 : 900;
    const orbitPositions = new Float32Array(orbitParticleCount * 3);
    for (let i = 0; i < orbitParticleCount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const jitter = (Math.random() - 0.5) * 0.18;
      orbitPositions[i * 3] = Math.cos(angle) * (ringRadius + jitter);
      orbitPositions[i * 3 + 1] = ringY + Math.sin(angle * 2) * 0.22 + (Math.random() - 0.5) * 0.08;
      orbitPositions[i * 3 + 2] = Math.sin(angle) * (ringDepth + jitter * 0.35);
    }
    const orbitGeometry = new THREE.BufferGeometry();
    orbitGeometry.setAttribute("position", new THREE.BufferAttribute(orbitPositions, 3));
    const orbitPoints = new THREE.Points(orbitGeometry, new THREE.PointsMaterial({
      color: 0xffd987,
      size: 0.11,
      map: createGlowTexture(),
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true
    }));
    orbitPoints.renderOrder = 6;
    photoGroup.add(orbitPoints);
    photoOrbitObjects.push(orbitPoints);

    const orbitLinePositions = [];
    for (let i = 0; i <= 240; i += 1) {
      const angle = (i / 240) * Math.PI * 2;
      orbitLinePositions.push(new THREE.Vector3(
        Math.cos(angle) * ringRadius,
        ringY + Math.sin(angle * 2) * 0.22,
        Math.sin(angle) * ringDepth
      ));
    }
    const orbitLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(orbitLinePositions),
      new THREE.LineBasicMaterial({
        color: 0xf6c96b,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    orbitLine.renderOrder = 7;
    photoGroup.add(orbitLine);
    photoOrbitObjects.push(orbitLine);
  }

  function addGround() {
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(12, 72),
      new THREE.MeshStandardMaterial({ color: 0x102019, roughness: 1, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -3.58;
    scene.add(ground);

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(2.5, 5.4, 64),
      new THREE.MeshBasicMaterial({ color: 0x1d4a38, transparent: true, opacity: 0.18, side: THREE.DoubleSide })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -3.55;
    scene.add(halo);
  }

  function addSnow() {
    const count = window.innerWidth < 760 ? 1300 : 3200;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [0xffe2a0, 0xdff3df, 0x7ab78d, 0xffffff];
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 25;
      positions[i * 3 + 1] = Math.random() * 16 - 5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 20;
      const color = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]);
      const brightness = 0.35 + Math.random() * 0.9;
      colors[i * 3] = color.r * brightness;
      colors[i * 3 + 1] = color.g * brightness;
      colors[i * 3 + 2] = color.b * brightness;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.055,
      map: createGlowTexture(),
      transparent: true,
      opacity: 0.82,
      sizeAttenuation: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true
    });
    snow = new THREE.Points(geometry, material);
    scene.add(snow);
  }

  function updateSnow(delta) {
    snow.rotation.y += delta * 0.008;
    snow.rotation.x = Math.sin(performance.now() * 0.00006) * 0.018;
    if (galaxyField) galaxyField.rotation.y -= delta * 0.012;
  }

  function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;
    if (state.autoRotate && !state.dragging && !state.gestureControlsScene && !state.nebulaMode) {
      state.targetTreeRotation += delta * 0.055;
    }
    state.treeRotation = lerp(state.treeRotation, state.targetTreeRotation, 0.065);
    state.morph = lerp(state.morph, state.targetMorph, 0.038);
    treeGroup.rotation.y = state.treeRotation;
    treeGroup.position.y = Math.sin(performance.now() * 0.00045) * 0.035;
    if (treeParticleMaterial) {
      treeParticleMaterial.uniforms.uTime.value = elapsed;
      treeParticleMaterial.uniforms.uMorph.value = state.morph;
    }
    const treeDetailOpacity = 1 - clamp(state.morph * 1.55, 0, 1);
    if (ornamentGroup) {
      ornamentGroup.visible = treeDetailOpacity > 0.015;
      ornamentGroup.traverse((object) => {
        if (object.material) object.material.opacity = treeDetailOpacity;
      });
    }
    if (photoGroup) {
      photoGroup.visible = true;
      const orbitProgress = state.morph * state.morph * (3 - 2 * state.morph);
      state.photoSprites.forEach((sprite) => {
        sprite.position.lerpVectors(sprite.userData.treePosition, sprite.userData.ringPosition, orbitProgress);
        sprite.material.opacity = 0.92 + Math.sin(elapsed * 1.5 + sprite.position.x) * 0.08;
      });
      photoOrbitObjects.forEach((object, index) => {
        object.material.opacity = orbitProgress * (index === 0 ? 0.82 : 0.42);
      });
    }
    if (starMesh) {
      starMesh.material.opacity = treeDetailOpacity;
      starMesh.rotation.z = Math.sin(elapsed * 0.8) * 0.025;
    }
    if (starGlow) {
      starGlow.material.opacity = treeDetailOpacity * (0.72 + Math.sin(elapsed * 2.4) * 0.16);
      const glowScale = 2.5 + Math.sin(elapsed * 1.7) * 0.2;
      starGlow.scale.set(glowScale, glowScale, 1);
    }
    updateSnow(delta);

    glowLights.forEach((light, index) => {
      const pulse = 0.62 + Math.sin(performance.now() * 0.0022 + index) * 0.28;
      light.material.emissiveIntensity = pulse;
    });

    if (state.handVisible && !state.selectedPhoto) {
      updateHandHover();
    } else if (!state.dragging) {
      setHoveredPhoto(null);
    }

    state.viewerZoom = lerp(state.viewerZoom, state.targetViewerZoom, 0.14);
    if (state.selectedPhoto) renderViewerZoom();
    renderer.render(scene, camera);
  }

  function setHoveredPhoto(sprite) {
    if (state.hoveredPhoto === sprite) return;
    if (state.hoveredPhoto) {
      state.hoveredPhoto.scale.copy(state.hoveredPhoto.userData.baseScale);
      state.hoveredPhoto.material.color.setHex(0xffffff);
    }
    state.hoveredPhoto = sprite;
    if (sprite) {
      sprite.scale.copy(sprite.userData.baseScale).multiplyScalar(1.18);
      sprite.material.color.setHex(0xffe2a0);
    }
  }

  function hitTestPhoto(normalizedX, normalizedY) {
    if (!raycaster || !state.sceneReady) return null;
    raycaster.setFromCamera(new THREE.Vector2(normalizedX * 2 - 1, 1 - normalizedY * 2), camera);
    const hits = raycaster.intersectObjects(state.photoSprites, false);
    return hits[0]?.object || null;
  }

  function updateHandHover() {
    setHoveredPhoto(hitTestPhoto(state.smoothedCursor.x, state.smoothedCursor.y));
  }

  function findNearestPhoto(normalizedX, normalizedY, maxDistance = 0.15) {
    let nearest = null;
    let nearestDistance = maxDistance;
    const worldPosition = new THREE.Vector3();
    const projected = new THREE.Vector3();
    treeGroup.updateMatrixWorld(true);
    state.photoSprites.forEach((sprite) => {
      sprite.getWorldPosition(worldPosition);
      projected.copy(worldPosition).project(camera);
      const screenX = (projected.x + 1) / 2;
      const screenY = (1 - projected.y) / 2;
      const screenDistance = Math.hypot(screenX - normalizedX, screenY - normalizedY);
      if (screenDistance < nearestDistance) {
        nearestDistance = screenDistance;
        nearest = sprite;
      }
    });
    return nearest;
  }

  function bindSceneControls() {
    const canvas = renderer.domElement;
    canvas.addEventListener("pointerdown", (event) => {
      state.dragging = true;
      state.dragStartX = event.clientX;
      state.dragStartRotation = state.targetTreeRotation;
      state.pointer.x = event.clientX / window.innerWidth;
      state.pointer.y = event.clientY / window.innerHeight;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", (event) => {
      state.pointer.x = event.clientX / window.innerWidth;
      state.pointer.y = event.clientY / window.innerHeight;
      if (state.dragging) {
        state.targetTreeRotation = state.dragStartRotation + (event.clientX - state.dragStartX) * 0.008;
      } else {
        setHoveredPhoto(hitTestPhoto(state.pointer.x, state.pointer.y));
      }
    });
    canvas.addEventListener("pointerup", (event) => {
      const moved = Math.abs(event.clientX - state.dragStartX);
      state.dragging = false;
      if (moved < 8) {
        const hit = hitTestPhoto(event.clientX / window.innerWidth, event.clientY / window.innerHeight);
        if (hit) openPhoto(hit.userData.photo);
      }
    });
    canvas.addEventListener("pointercancel", () => {
      state.dragging = false;
    });
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      camera.position.z = clamp(camera.position.z + event.deltaY * 0.004, 7.1, 11.2);
    }, { passive: false });
  }

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.position.z = getDefaultCameraZ();
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }

  function openPhoto(photo) {
    if (!photo) return;
    state.selectedPhoto = photo;
    state.viewerZoom = 1;
    state.targetViewerZoom = 1;
    ui.viewerImage.src = photo.displaySrc;
    ui.viewerImage.onerror = () => {
      ui.viewerImage.onerror = null;
      ui.viewerImage.src = photo.fallbackSrc || photo.displaySrc;
    };
    ui.viewerCaption.textContent = photo.name;
    ui.photoViewer.classList.add("open");
    ui.photoViewer.setAttribute("aria-hidden", "false");
    renderViewerZoom();
  }

  function closePhoto() {
    if (!state.selectedPhoto) return;
    state.selectedPhoto = null;
    state.fistStartedAt = 0;
    ui.photoViewer.classList.remove("open");
    ui.photoViewer.setAttribute("aria-hidden", "true");
  }

  function renderViewerZoom() {
    const percentage = Math.round(state.viewerZoom * 100);
    ui.viewerImage.style.transform = `scale(${state.viewerZoom.toFixed(3)})`;
    ui.zoomValue.textContent = `${percentage}%`;
    ui.zoomFill.style.width = `${clamp(((state.viewerZoom - 0.8) / 2.2) * 100, 0, 100)}%`;
  }

  async function handlePhotoUpload(event) {
    const files = [...event.target.files].filter((file) => file.type.startsWith("image/"));
    if (!files.length) return;
    const additions = [];
    for (const [index, file] of files.slice(0, 12).entries()) {
      const displaySrc = URL.createObjectURL(file);
      try {
        const image = await loadImage(displaySrc);
        additions.push({
          id: `upload-${Date.now()}-${index}`,
          name: file.name.replace(/\.[^.]+$/, ""),
          fallbackSrc: displaySrc,
          displaySrc,
          image,
          objectUrl: displaySrc,
          sprite: null
        });
      } catch (error) {
        URL.revokeObjectURL(displaySrc);
      }
    }
    if (additions.length) {
      state.photos.push(...additions);
      createPhotoSprites();
      showToast(`已添加 ${additions.length} 张照片`);
    }
    event.target.value = "";
  }

  async function startCamera() {
    if (state.cameraBusy) return;
    if (state.cameraActive) {
      stopCamera();
      return;
    }
    state.cameraBusy = true;
    ui.cameraButton.disabled = true;
    setStatus("正在连接摄像头", "idle");

    try {
      if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
        throw new Error("摄像头需要 HTTPS 或 localhost 环境");
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("当前浏览器不支持摄像头访问");
      }
      if (typeof window.Hands !== "function") {
        throw new Error("手势识别组件加载失败，请检查网络后重试");
      }

      if (!state.hands) {
        state.hands = new window.Hands({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });
        state.hands.setOptions({
          maxNumHands: 1,
          modelComplexity: 1,
          minDetectionConfidence: 0.65,
          minTrackingConfidence: 0.62,
          selfieMode: false
        });
        state.hands.onResults(handleHandResults);
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 960 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 }
        },
        audio: false
      });
      state.stream = stream;
      ui.cameraVideo.srcObject = stream;
      await ui.cameraVideo.play();
      state.cameraActive = true;
      ui.cameraPreview.hidden = false;
      ui.cameraButtonText.textContent = "关闭摄像头";
      setStatus("正在识别手势", "active");
      requestDetectionFrame();
    } catch (error) {
      setStatus(error.message || "摄像头启动失败", "error");
      showToast(error.message || "无法启动摄像头");
      stopCamera(false);
    } finally {
      state.cameraBusy = false;
      ui.cameraButton.disabled = false;
    }
  }

  function stopCamera(resetStatus = true) {
    state.cameraActive = false;
    state.detecting = false;
    state.handVisible = false;
    state.gestureControlsScene = false;
    state.pinchDown = false;
    state.fistStartedAt = 0;
    state.fistTriggered = false;
    state.openPalmStartedAt = 0;
    state.stream?.getTracks().forEach((track) => track.stop());
    state.stream = null;
    ui.cameraVideo.srcObject = null;
    ui.cameraPreview.hidden = true;
    ui.handCursor.classList.remove("visible", "pinching");
    ui.cameraButtonText.textContent = "启动摄像头";
    if (resetStatus) setStatus("摄像头未启动", "idle");
  }

  async function requestDetectionFrame() {
    if (!state.cameraActive || state.detecting) return;
    state.detecting = true;
    try {
      await state.hands.send({ image: ui.cameraVideo });
    } catch (error) {
      setStatus("手势识别暂时中断", "error");
    } finally {
      state.detecting = false;
      if (state.cameraActive) {
        if ("requestVideoFrameCallback" in ui.cameraVideo) {
          ui.cameraVideo.requestVideoFrameCallback(() => requestDetectionFrame());
        } else {
          requestAnimationFrame(requestDetectionFrame);
        }
      }
    }
  }

  function handleHandResults(results) {
    updateCameraFps();
    drawHandPreview(results.multiHandLandmarks?.[0]);
    const landmarks = results.multiHandLandmarks?.[0];
    if (!landmarks) {
      state.handVisible = false;
      state.gestureControlsScene = false;
      state.fistStartedAt = 0;
      state.fistTriggered = false;
      state.openPalmStartedAt = 0;
      ui.handCursor.classList.remove("visible", "pinching");
      ui.gestureName.textContent = "未检测到手部";
      setStatus("等待手部进入画面", "active");
      return;
    }

    state.handVisible = true;
    setStatus("手势识别中", "active");
    const indexTip = landmarks[8];
    const thumbTip = landmarks[4];
    const palmX = 1 - ((landmarks[0].x + landmarks[5].x + landmarks[17].x) / 3);
    const cursorX = 1 - indexTip.x;
    const cursorY = indexTip.y;
    state.smoothedCursor.x = lerp(state.smoothedCursor.x, cursorX, 0.32);
    state.smoothedCursor.y = lerp(state.smoothedCursor.y, cursorY, 0.32);
    state.smoothedPalmX = lerp(state.smoothedPalmX, palmX, 0.16);

    ui.handCursor.style.transform = `translate3d(${state.smoothedCursor.x * window.innerWidth}px, ${state.smoothedCursor.y * window.innerHeight}px, 0) scale(1)`;
    ui.handCursor.classList.add("visible");

    const pinchDistance = distance(indexTip, thumbTip);
    const isPinching = pinchDistance < 0.055;
    const isFist = detectFist(landmarks);
    const isOpenPalm = detectOpenPalm(landmarks);
    state.gestureControlsScene = isOpenPalm
      || isPinching
      || Boolean(state.selectedPhoto)
      || (isFist && state.nebulaMode);
    ui.handCursor.classList.toggle("pinching", isPinching);

    if (state.selectedPhoto) {
      const normalizedZoom = clamp((pinchDistance - 0.025) / 0.185, 0, 1);
      state.gestureZoom = lerp(state.gestureZoom, 0.8 + normalizedZoom * 2.2, 0.24);
      state.targetViewerZoom = state.gestureZoom;
      ui.gestureName.textContent = isFist ? "握拳关闭" : "照片缩放";
    } else {
      const now = performance.now();
      if (isOpenPalm) {
        state.targetTreeRotation = (state.smoothedPalmX - 0.5) * Math.PI * 1.45;
      }
      if (isOpenPalm && !state.nebulaMode) {
        if (!state.openPalmStartedAt) state.openPalmStartedAt = now;
        if (now - state.openPalmStartedAt > 280 && now - state.lastOpenPalmAt > 1200) {
          state.lastOpenPalmAt = now;
          setNebulaMode(true, "gesture");
        }
      } else {
        state.openPalmStartedAt = 0;
      }
      ui.gestureName.textContent = isFist && state.nebulaMode
        ? "握拳 · 凝聚成树"
        : isOpenPalm
          ? (state.nebulaMode ? "张开手掌 · 移动浏览" : "张开手掌 · 星云散开")
          : isPinching ? "捏合放大照片" : "等待张开手掌";
      const pinchTarget = state.hoveredPhoto || (isPinching
        ? findNearestPhoto(state.smoothedCursor.x, state.smoothedCursor.y)
        : null);
      if (isPinching && !state.pinchDown && pinchTarget) {
        setHoveredPhoto(pinchTarget);
        openPhoto(pinchTarget.userData.photo);
        state.gestureZoom = 0.8;
      }
    }
    handleFistGesture(isFist && (Boolean(state.selectedPhoto) || state.nebulaMode));
    state.pinchDown = isPinching;
  }

  function detectOpenPalm(landmarks) {
    const wrist = landmarks[0];
    const palm = {
      x: (landmarks[0].x + landmarks[5].x + landmarks[9].x + landmarks[13].x + landmarks[17].x) / 5,
      y: (landmarks[0].y + landmarks[5].y + landmarks[9].y + landmarks[13].y + landmarks[17].y) / 5,
      z: (landmarks[0].z + landmarks[5].z + landmarks[9].z + landmarks[13].z + landmarks[17].z) / 5
    };
    const palmWidth = Math.max(0.001, distance(landmarks[5], landmarks[17]));
    const extendedPairs = [[8, 6], [12, 10], [16, 14], [20, 18]];
    const extendedFingers = extendedPairs.filter(([tip, joint]) => (
      distance(landmarks[tip], wrist) > distance(landmarks[joint], wrist) * 1.13
      && distance(landmarks[tip], palm) > palmWidth * 1.18
    )).length;
    const thumbExtended = distance(landmarks[4], palm) > palmWidth * 0.78;
    return extendedFingers === 4 && thumbExtended;
  }

  function detectFist(landmarks) {
    const palm = {
      x: (landmarks[0].x + landmarks[5].x + landmarks[9].x + landmarks[13].x + landmarks[17].x) / 5,
      y: (landmarks[0].y + landmarks[5].y + landmarks[9].y + landmarks[13].y + landmarks[17].y) / 5,
      z: (landmarks[0].z + landmarks[5].z + landmarks[9].z + landmarks[13].z + landmarks[17].z) / 5
    };
    const palmWidth = distance(landmarks[5], landmarks[17]);
    const foldedFingers = [8, 12, 16, 20].filter((tip) => distance(landmarks[tip], palm) < palmWidth * 1.22).length;
    return foldedFingers >= 4;
  }

  function handleFistGesture(isFist) {
    const now = performance.now();
    if (!isFist) {
      state.fistStartedAt = 0;
      state.fistTriggered = false;
      return;
    }
    if (state.fistTriggered) return;
    if (!state.fistStartedAt) state.fistStartedAt = now;
    if (now - state.fistStartedAt > 620 && now - state.lastFistCloseAt > 1200) {
      state.lastFistCloseAt = now;
      state.fistTriggered = true;
      if (state.selectedPhoto) {
        closePhoto();
      } else if (state.nebulaMode) {
        setNebulaMode(false, "gesture");
      }
    }
  }

  function drawHandPreview(landmarks) {
    const canvas = ui.handCanvas;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width * window.devicePixelRatio));
    const height = Math.max(1, Math.round(rect.height * window.devicePixelRatio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);
    if (!landmarks) return;
    ctx.strokeStyle = "rgba(233, 189, 104, 0.86)";
    ctx.lineWidth = Math.max(1.5, width * 0.006);
    ctx.lineCap = "round";
    HAND_CONNECTIONS.forEach(([start, end]) => {
      ctx.beginPath();
      ctx.moveTo((1 - landmarks[start].x) * width, landmarks[start].y * height);
      ctx.lineTo((1 - landmarks[end].x) * width, landmarks[end].y * height);
      ctx.stroke();
    });
    ctx.fillStyle = "#f5ead1";
    landmarks.forEach((point, index) => {
      ctx.beginPath();
      ctx.arc((1 - point.x) * width, point.y * height, index === 8 || index === 4 ? width * 0.015 : width * 0.009, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function updateCameraFps() {
    const now = performance.now();
    state.frameTimes.push(now);
    while (state.frameTimes.length && state.frameTimes[0] < now - 1000) state.frameTimes.shift();
    ui.cameraFps.textContent = `${state.frameTimes.length} fps`;
  }

  function bindUiEvents() {
    ui.cameraButton.addEventListener("click", startCamera);
    ui.photoInput.addEventListener("change", handlePhotoUpload);
    ui.modeButton.addEventListener("click", () => {
      setNebulaMode(!state.nebulaMode);
    });
    ui.resetButton.addEventListener("click", () => {
      state.targetTreeRotation = 0.18;
      camera.position.z = getDefaultCameraZ();
    });
    ui.closeViewer.addEventListener("click", closePhoto);
    ui.viewerBackdrop.addEventListener("click", closePhoto);
    ui.photoViewer.addEventListener("wheel", (event) => {
      event.preventDefault();
      state.targetViewerZoom = clamp(state.targetViewerZoom - event.deltaY * 0.0015, 0.8, 3);
    }, { passive: false });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closePhoto();
      if (!state.selectedPhoto) return;
      if (event.key === "+" || event.key === "=") state.targetViewerZoom = clamp(state.targetViewerZoom + 0.15, 0.8, 3);
      if (event.key === "-") state.targetViewerZoom = clamp(state.targetViewerZoom - 0.15, 0.8, 3);
    });
    window.addEventListener("beforeunload", () => stopCamera());
  }

  async function boot() {
    bindUiEvents();
    try {
      if (typeof window.THREE === "undefined") {
        throw new Error("3D 组件加载失败，请检查网络连接后刷新页面");
      }
      await createInitialPhotos();
      initThreeScene();
      window.setTimeout(() => ui.loading.classList.add("hidden"), 350);
    } catch (error) {
      ui.loading.innerHTML = `<span class="loading-star">!</span><span>${error.message}</span>`;
      setStatus("页面加载失败", "error");
    }
  }

  boot();
})();
