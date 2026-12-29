/* ============ 進階程式化 Low-Poly 3D 模型、外部 GLB 自動替換與 M1 黎明基輔環境 ============ */
const EXTERNAL_JET_MODELS = {
  mig29: {
    url: 'models/mig29.glb', targetLen: 12.6, rotY: Math.PI,
    nozzles: [[-0.64, -0.76, 5.06], [0.62, -0.75, 5.06]],
    flameScaleXZ: 0.72,
    wingtips: [[-4.13, -0.65, 3.06], [4.13, -0.65, 3.06]],
    ctrlHinges: {
      ailL:  [-3.11, -0.58, 2.95],
      ailR:  [ 3.11, -0.60, 2.95],
      stabL: [-1.95, -0.63, 4.90],
      stabR: [ 1.95, -0.63, 4.90],
      rudL:  [-1.30,  0.27, 4.62],
      rudR:  [ 1.30,  0.27, 4.62]
    },
    mountedMissiles: {
      len: 2.75,
      stations: [
        { pos: [-3.05, -0.93, 2.32], rackY: -0.78 },
        { pos: [ 3.05, -0.93, 2.32], rackY: -0.78 },
        { pos: [-2.35, -0.88, 1.92], rackY: -0.73 },
        { pos: [ 2.35, -0.88, 1.92], rackY: -0.73 },
        { pos: [-1.65, -0.84, 1.50], rackY: -0.69 },
        { pos: [ 1.65, -0.84, 1.50], rackY: -0.69 }
      ]
    }
  },
  su27:   {
    url: 'models/su27.glb', targetLen: 14.5, rotY: Math.PI,
    nozzles: [[-0.83, -0.77, 5.95], [0.83, -0.77, 5.95]],
    flameScaleXZ: 0.82,
    wingtips: [[-4.74, -0.43, 3.74], [4.74, -0.43, 3.74]],
    ctrlHinges: {
      ailL:  [-2.40, -0.41, 2.62],
      ailR:  [ 2.40, -0.41, 2.62],
      stabL: [-2.10, -0.67, 4.95],
      stabR: [ 2.10, -0.67, 4.95],
      rudL:  [-1.38,  0.28, 4.30],
      rudR:  [ 1.38,  0.28, 4.30]
    }
  },
  f16: {
    url: 'models/f16.glb', targetLen: 11.8, rotY: Math.PI,
    nozzles: [[0.0, -0.80, 5.60]],
    flameScaleXZ: 0.88,
    wingtips: [[-3.70, -0.80, 2.92], [3.70, -0.80, 2.92]],
    ctrlHinges: {
      ailL:  [-1.82, -0.77, 1.90],
      ailR:  [ 1.82, -0.77, 1.90],
      stabL: [-1.55, -0.91, 4.48],
      stabR: [ 1.55, -0.91, 4.48],
      rudC:  [ 0.00,  0.81, 4.95]
    }
  },
  rafale: {
    url: 'models/rafale.glb', targetLen: 12.6, rotY: Math.PI,
    nozzles: [[-0.42, -0.80, 5.26], [0.42, -0.80, 5.26]],
    flameScaleXZ: 0.62,
    wingtips: [[-4.35, -0.95, 3.70], [4.35, -0.95, 3.70]],
    ctrlHinges: {
      canardL: [-1.05, -0.45, -1.35],
      canardR: [ 1.05, -0.45, -1.35],
      ailL:    [-3.10, -0.96,  3.34],
      ailR:    [ 3.10, -0.96,  3.34],
      stabL:   [-1.62, -0.84,  3.34],
      stabR:   [ 1.62, -0.84,  3.34],
      rudC:    [ 0.00,  0.68,  4.50]
    }
  }
};
const EXTERNAL_ENEMY_MODELS = {
  FTR:   {
    url: 'models/su30.glb', targetLen: 14.0, rotY: Math.PI,
    nozzles: [[-0.82, -0.83, 5.75], [0.82, -0.83, 5.75]],
    flameScaleXZ: 0.8
  },
  ACE:   {
    url: 'models/su35.glb', targetLen: 14.5, rotY: Math.PI,
    nozzles: [[-0.77, -0.92, 6.07], [0.77, -0.92, 6.07]],
    flameScaleXZ: 0.8
  },
  TRANS: { url: 'models/il76.glb', targetLen: 30.0, rotY: 0 }
};
const EXTERNAL_MISSILE_MODEL = { url: 'models/missile.glb', targetLen: 4.2, rotY: 0 };
const _extModelCache = {};
const _extPending = {};
let _gltfLoader = null;

function getGltfLoader() {
  if (_gltfLoader) return _gltfLoader;
  if (typeof GLTFLoader === 'undefined') return null;
  const loader = new GLTFLoader();
  if (typeof DRACOLoader !== 'undefined') {
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://unpkg.com/three@0.160.0/examples/jsm/libs/draco/gltf/');
    loader.setDRACOLoader(draco);
  }
  _gltfLoader = loader;
  return loader;
}

function loadExternalGlb(key, url, onReady) {
  if (_extModelCache[key] === null) return;
  if (_extModelCache[key]) { onReady(_extModelCache[key]); return; }
  if (_extPending[key]) { _extPending[key].push(onReady); return; }
  const loader = getGltfLoader();
  if (!loader) return;
  _extPending[key] = [onReady];
  loader.load(
    url,
    gltf => {
      const q = _extPending[key] || [];
      delete _extPending[key];
      if (!gltf || !gltf.scene) { _extModelCache[key] = null; return; }
      _extModelCache[key] = gltf.scene;
      q.forEach(fn => fn(gltf.scene));
    },
    undefined,
    () => {
      _extModelCache[key] = null;
      delete _extPending[key];
    }
  );
}

function normalizeAndAttachModel(rawScene, spec, hostGroup, procGroup, jetObj) {
  if (!spec || !rawScene) return;
  const model = rawScene.clone(true);
  model.traverse(obj => {
    if (!obj.isMesh) return;
    obj.frustumCulled = false;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach(m => {
      if (!m) return;
      if (typeof m.metalness === 'number' && m.metalness > 0.45) m.metalness = 0.45;
      if (typeof m.roughness === 'number' && m.roughness < 0.28) m.roughness = 0.28;
    });
  });

  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  model.position.sub(center);

  const pivot = new THREE.Group();
  pivot.add(model);
  pivot.rotation.y = spec.rotY;
  const s = spec.targetLen / Math.max(size.x, size.z, 0.001);
  pivot.scale.setScalar(s);

  if (pivot.updateMatrixWorld) pivot.updateMatrixWorld(true);

  // 識別獨立命名掛彈 (PYLON_0..N，亦支援 PYLON_2A/2B 多零件分組)，記錄相對於 hostGroup 的精確中心座標
  const pylonMap = new Map();
  pivot.traverse(obj => {
    const nm = obj.name || '';
    const m = /^PYLON_(\d+)[A-Z]?$/.exec(nm);
    if (!m) return;
    const idx = Number(m[1]);
    if (!pylonMap.has(idx)) pylonMap.set(idx, new Map());
    const sub = pylonMap.get(idx);
    if (!sub.has(nm) || obj.isMesh) sub.set(nm, obj);
  });
  const pylons = Array.from(pylonMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([idx, sub]) => {
      const parts = Array.from(sub.values());
      const pBox = new THREE.Box3();
      if (pBox.expandByObject) {
        parts.forEach(part => pBox.expandByObject(part));
      } else {
        pBox.setFromObject(parts[0]);
      }
      const localPos = new THREE.Vector3();
      pBox.getCenter(localPos);
      const mesh = parts.length === 1 ? parts[0] : {
        get visible() { return parts[0].visible; },
        set visible(v) { parts.forEach(m => { m.visible = v; }); }
      };
      return { idx, mesh, parts, localPos, reloadTimer: 0 };
    });

  if (jetObj) {
    jetObj.pylons = pylons;
    if (spec.wingtips) {
      jetObj.leftTip.set(spec.wingtips[0][0], spec.wingtips[0][1], spec.wingtips[0][2]);
      jetObj.rightTip.set(spec.wingtips[1][0], spec.wingtips[1][1], spec.wingtips[1][2]);
    } else {
      const halfSpan = Math.min(size.x, size.z) * s * 0.48;
      const tipZ = spec.targetLen * 0.16;
      jetObj.leftTip.set(-halfSpan, 0, tipZ);
      jetObj.rightTip.set(halfSpan, 0, tipZ);
    }
    if (spec.nozzles && jetObj.flames) {
      const fxz = spec.flameScaleXZ || 1;
      spec.nozzles.forEach((nz, i) => {
        const fl = jetObj.flames[i];
        if (!fl) return;
        fl.position.set(nz[0], nz[1], nz[2]);
        fl.scale.x = fxz; fl.scale.z = fxz;
      });
    }
  } else if (spec.nozzles && hostGroup.userData) {
    const oldFlames = hostGroup.userData.flames || [];
    const fxz = spec.flameScaleXZ || 0.8;
    if (hostGroup.userData.isAlly && oldFlames.length >= 2) {
      // 保留友軍青藍色雙尾焰，僅對齊至真實雙噴口
      spec.nozzles.forEach((nz, i) => {
        const fl = oldFlames[i];
        if (!fl) return;
        fl.position.set(nz[0], nz[1], nz[2]);
        fl.scale.x = fxz; fl.scale.z = fxz;
      });
    } else {
      oldFlames.forEach(f => { f.visible = false; });
      const isAce = !!hostGroup.userData.isAce;
      const twin = spec.nozzles.map(nz => {
        const flGeo = new THREE.ConeGeometry(0.46, 3.0, 6);
        if (flGeo.translate) flGeo.translate(0, 1.5, 0);
        const fl = new THREE.Mesh(flGeo, new THREE.MeshBasicMaterial({ color: isAce ? 0xffd54a : 0xff6a33, transparent: true, opacity: 0.9 }));
        fl.rotation.x = Math.PI / 2;
        fl.position.set(nz[0], nz[1], nz[2]);
        fl.scale.x = fxz; fl.scale.z = fxz;
        hostGroup.add(fl);
        return fl;
      });
      hostGroup.userData.flames = twin;
    }
  }

  hostGroup.userData = hostGroup.userData || {};
  hostGroup.userData.pylons = pylons;

  procGroup.visible = false;
  hostGroup.add(pivot);

  // 將 6 片獨立舵面 (CTRL_*) 改掛到真實物理鉸鏈軸心 Group（attach 保留精確世界姿態）
  if (jetObj && spec.ctrlHinges) {
    if (hostGroup.updateMatrixWorld) hostGroup.updateMatrixWorld(true);
    const ctrlNameMap = {
      CTRL_CANARD_L: 'canardL', CTRL_CANARD_R: 'canardR',
      CTRL_AIL_L: 'ailL', CTRL_AIL_R: 'ailR',
      CTRL_STAB_L: 'stabL', CTRL_STAB_R: 'stabR',
      CTRL_RUD_L: 'rudL', CTRL_RUD_R: 'rudR', CTRL_RUD_C: 'rudC'
    };
    const ctrlMap = new Map();
    pivot.traverse(obj => {
      const key = ctrlNameMap[obj.name || ''];
      if (!key) return;
      if (!ctrlMap.has(key) || obj.isMesh) ctrlMap.set(key, obj);
    });
    jetObj.ctrlSurfaces = jetObj.ctrlSurfaces || {};
    ctrlMap.forEach((obj, key) => {
      const hp = spec.ctrlHinges[key];
      if (!hp) return;
      const hinge = new THREE.Group();
      hinge.position.set(hp[0], hp[1], hp[2]);
      hostGroup.add(hinge);
      if (hinge.updateMatrixWorld) hinge.updateMatrixWorld(true);
      if (hinge.attach) hinge.attach(obj);
      else hinge.add(obj);
      jetObj.ctrlSurfaces[key] = hinge;
    });
  }

  if (pylons.length === 0 && spec.mountedMissiles) {
    attachMountedMissiles(spec, hostGroup, jetObj);
  }
}

function attachMountedMissiles(spec, hostGroup, jetObj) {
  const cfg = spec && spec.mountedMissiles;
  if (!cfg || !cfg.stations || !cfg.stations.length) return;
  const rackGeo = new THREE.BoxGeometry(0.10, 0.22, 1.35);
  const rackMat = new THREE.MeshStandardMaterial({ color: 0x3b4856, roughness: 0.55, metalness: 0.4 });
  cfg.stations.forEach((st, idx) => {
    const rack = new THREE.Mesh(rackGeo, rackMat);
    rack.name = 'RACK_' + idx;
    rack.position.set(st.pos[0], st.rackY, st.pos[2]);
    hostGroup.add(rack);
  });

  loadExternalGlb('weapon:missile', EXTERNAL_MISSILE_MODEL.url, raw => {
    const tpl = raw.clone(true);
    tpl.traverse(obj => {
      if (!obj.isMesh) return;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach(m => {
        if (!m) return;
        if (typeof m.metalness === 'number' && m.metalness > 0.45) m.metalness = 0.45;
        if (typeof m.roughness === 'number' && m.roughness < 0.28) m.roughness = 0.28;
      });
    });
    const box = new THREE.Box3().setFromObject(tpl);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    tpl.position.sub(center);
    const s = cfg.len / Math.max(size.x, size.y, size.z, 0.001);

    const mountedPylons = cfg.stations.map((st, idx) => {
      const mClone = idx === 0 ? tpl : tpl.clone(true);
      const mPivot = new THREE.Group();
      mPivot.name = 'PYLON_' + idx;
      mPivot.add(mClone);
      mPivot.rotation.y = Math.PI;
      mPivot.scale.setScalar(s);
      mPivot.position.set(st.pos[0], st.pos[1], st.pos[2]);
      hostGroup.add(mPivot);
      return {
        idx,
        mesh: mPivot,
        parts: [mPivot],
        localPos: new THREE.Vector3(st.pos[0], st.pos[1], st.pos[2]),
        reloadTimer: 0
      };
    });
    hostGroup.userData = hostGroup.userData || {};
    hostGroup.userData.pylons = mountedPylons;
    if (jetObj) jetObj.pylons = mountedPylons;
  });
}

function normalizeAndAttachJet(acId, rawScene, hostGroup, procGroup, jetObj) {
  normalizeAndAttachModel(rawScene, EXTERNAL_JET_MODELS[acId], hostGroup, procGroup, jetObj);
}

function tryAttachExternalJet(acId, hostGroup, procGroup, jetObj) {
  const spec = EXTERNAL_JET_MODELS[acId];
  if (!spec) return;
  loadExternalGlb('jet:' + acId, spec.url, raw => normalizeAndAttachModel(raw, spec, hostGroup, procGroup, jetObj));
}

function preloadMissileModel() {
  loadExternalGlb('weapon:missile', EXTERNAL_MISSILE_MODEL.url, () => {});
}

function attachExternalMissile(hostGroup, procBody, scale = 1) {
  loadExternalGlb('weapon:missile', EXTERNAL_MISSILE_MODEL.url, raw => {
    const model = raw.clone(true);
    model.traverse(obj => {
      if (!obj.isMesh) return;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach(m => {
        if (!m) return;
        if (typeof m.metalness === 'number' && m.metalness > 0.45) m.metalness = 0.45;
        if (typeof m.roughness === 'number' && m.roughness < 0.28) m.roughness = 0.28;
      });
    });
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    model.position.sub(center);
    const pivot = new THREE.Group();
    pivot.add(model);
    pivot.rotation.y = EXTERNAL_MISSILE_MODEL.rotY;
    const s = (EXTERNAL_MISSILE_MODEL.targetLen * scale) / Math.max(size.x, size.y, size.z, 0.001);
    pivot.scale.setScalar(s);
    procBody.visible = false;
    hostGroup.add(pivot);
  });
}

function buildPlayerJet(acId) {
  const g = new THREE.Group();
  const procGroup = new THREE.Group();
  g.add(procGroup);
  const isSu = acId === 'su27', isF16 = acId === 'f16', isRaf = acId === 'rafale';
  const bodyCol = isSu ? 0x497dc9 : isF16 ? 0x738fa8 : isRaf ? 0x7e94b0 : 0x3b72c4;
  const darkCol = 0x263242;
  const uaBlue = 0x2f72e0, uaYel = 0xffd54a;
  const mat = new THREE.MeshStandardMaterial({ color: bodyCol, roughness: 0.45, metalness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: darkCol, roughness: 0.6, metalness: 0.5 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: isF16 ? 0x62d9ff : 0x20354d, roughness: 0.15, metalness: 0.85, emissive: 0x0a1c2e, emissiveIntensity: 0.35 });
  const accMat = new THREE.MeshLambertMaterial({ color: uaYel });
  const blMat = new THREE.MeshLambertMaterial({ color: uaBlue });

  // 機頭與機身
  const len = isSu ? 14.5 : isF16 ? 11.8 : 12.6;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(isSu ? 1.15 : 1.05, 5.2, 8), mat);
  nose.rotation.x = -Math.PI / 2; nose.position.z = -len * 0.5 + 1.0;
  procGroup.add(nose);

  const fuse = new THREE.Mesh(new THREE.BoxGeometry(isSu ? 2.6 : isF16 ? 1.9 : 2.2, 1.35, len * 0.72), mat);
  fuse.position.z = 0.6;
  procGroup.add(fuse);

  // 氣泡座艙
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.82, 10, 8), canopyMat);
  canopy.scale.set(0.95, 0.75, 2.7);
  canopy.position.set(0, 0.85, -len * 0.2);
  procGroup.add(canopy);

  // 進氣道
  if (isF16) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.7, 3.8), darkMat);
    intake.position.set(0, -0.78, -0.8); procGroup.add(intake);
  } else {
    [-1.15, 1.15].forEach(x => {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 4.2), darkMat);
      intake.position.set(x, -0.55, -0.3); procGroup.add(intake);
    });
  }

  // 主翼與垂尾 (各機種獨特剪影)
  let tipX = 5.8, tipZ = 2.6;
  if (isRaf) {
    // 陣風: 前置鴨翼 + 三角主翼
    const canardL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.4), blMat);
    canardL.position.set(-2.0, 0.2, -2.5); canardL.rotation.y = 0.35; procGroup.add(canardL);
    const canardR = canardL.clone(); canardR.position.x = 2.0; canardR.rotation.y = -0.35; procGroup.add(canardR);
    const dShape = new THREE.Shape();
    dShape.moveTo(0, -3.2); dShape.lineTo(5.8, 3.0); dShape.lineTo(1.1, 3.6); dShape.lineTo(0, 3.6);
    const dGeo = new THREE.ExtrudeGeometry(dShape, { depth: 0.22, bevelEnabled: false });
    dGeo.rotateX(Math.PI / 2);
    const wR = new THREE.Mesh(dGeo, mat); wR.position.y = 0.1; procGroup.add(wR);
    const wL = wR.clone(); wL.scale.x = -1; procGroup.add(wL);
    tipX = 5.8; tipZ = 3.0;
  } else {
    const span = isSu ? 13.8 : isF16 ? 10.2 : 11.4;
    const sweep = isSu ? 0.36 : 0.28;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(span, 0.24, isSu ? 3.8 : 3.2), mat);
    wing.position.set(0, -0.05, 1.2); procGroup.add(wing);
    // 前緣烏克蘭藍黃條紋
    [-span * 0.36, span * 0.36].forEach(x => {
      const st = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.28, 0.7), x < 0 ? blMat : accMat);
      st.position.set(x, -0.04, 1.8); procGroup.add(st);
    });
    // 平尾
    const stab = new THREE.Mesh(new THREE.BoxGeometry(span * 0.56, 0.18, 1.9), mat);
    stab.position.set(0, -0.05, len * 0.35); procGroup.add(stab);
    tipX = span * 0.5; tipZ = 1.8 + sweep * 2;
  }

  // 垂直尾翼
  if (isF16 || isRaf) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, isF16 ? 2.9 : 3.2, 2.7), accMat);
    fin.position.set(0, 1.65, len * 0.33); fin.rotation.x = 0.22; procGroup.add(fin);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.7, 2.1), blMat);
    tip.position.set(0, 2.7, len * 0.36); procGroup.add(tip);
  } else {
    [-1.4, 1.4].forEach((x, idx) => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.22, isSu ? 3.1 : 2.6, 2.3), idx === 0 ? blMat : accMat);
      fin.position.set(x, 1.4, len * 0.33); fin.rotation.z = x < 0 ? 0.22 : -0.22; procGroup.add(fin);
    });
  }

  // 引擎噴口與尾焰 (尾焰與音爆雲錐保留於 host group，外部 GLB 共用)
  const flames = [];
  const nozzles = isF16 ? [0] : [-0.72, 0.72];
  nozzles.forEach(x => {
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.48, 1.3, 8), darkMat);
    noz.rotation.x = Math.PI / 2; noz.position.set(x, 0, len * 0.42); procGroup.add(noz);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.52, 10), new THREE.MeshBasicMaterial({ color: 0x62d9ff, side: THREE.DoubleSide }));
    ring.position.set(x, 0, len * 0.42 + 0.68); procGroup.add(ring);
    const flGeo = new THREE.ConeGeometry(0.46, 3.6, 8);
    if (flGeo.translate) flGeo.translate(0, 1.8, 0);
    const fl = new THREE.Mesh(flGeo, new THREE.MeshBasicMaterial({ color: 0xffa033, transparent: true, opacity: 0.9 }));
    fl.rotation.x = Math.PI / 2; fl.position.set(x, 0, len * 0.42 + 0.65); g.add(fl);
    flames.push(fl);
  });

  // 音爆雲錐 (Vapor Cone)
  const vaporCone = new THREE.Mesh(
    new THREE.ConeGeometry(8.5, 13, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xeef8ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  );
  vaporCone.rotation.x = -Math.PI / 2; vaporCone.position.set(0, 0, 1.2);
  g.add(vaporCone);

  const jetObj = { group: g, flames, vaporCone, leftTip: new THREE.Vector3(-tipX, 0, tipZ), rightTip: new THREE.Vector3(tipX, 0, tipZ), pylons: [], ctrlSurfaces: {} };
  tryAttachExternalJet(acId, g, procGroup, jetObj);
  return jetObj;
}

function buildEnemyMesh(type) {
  const g = new THREE.Group();
  if (type === 'TRANS') {
    const procGroup = new THREE.Group();
    g.add(procGroup);
    // Il-76 四發重型運輸機
    const m1 = new THREE.MeshLambertMaterial({ color: 0x5c6662 });
    const m2 = new THREE.MeshLambertMaterial({ color: 0x454e4b });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.1, 24, 8), m1);
    body.rotation.x = Math.PI / 2; procGroup.add(body);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(27, 0.6, 5.2), m2);
    wing.position.set(0, 1.7, -1.5); procGroup.add(wing);
    [-9.5, -5.2, 5.2, 9.5].forEach(x => {
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.6, 3.2, 6), m2);
      eng.rotation.x = Math.PI / 2; eng.position.set(x, 0.9, -2.5); procGroup.add(eng);
    });
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.7, 6.8, 4.2), new THREE.MeshLambertMaterial({ color: 0xaa3838 }));
    tail.position.set(0, 4.2, 10); procGroup.add(tail);
    const hstab = new THREE.Mesh(new THREE.BoxGeometry(10, 0.5, 2.5), m2);
    hstab.position.set(0, 7.2, 10.5); procGroup.add(hstab);
    const spec = EXTERNAL_ENEMY_MODELS.TRANS;
    if (spec) loadExternalGlb('enemy:TRANS', spec.url, raw => normalizeAndAttachModel(raw, spec, g, procGroup, null));
  } else if (type === 'TRUCK') {
    // 補給車隊卡車
    const cab = new THREE.Mesh(new THREE.BoxGeometry(4.5, 4.5, 5), new THREE.MeshLambertMaterial({ color: 0x4f5b47 }));
    cab.position.set(0, 2.5, -4); g.add(cab);
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(4.8, 5.2, 10.5), new THREE.MeshLambertMaterial({ color: 0x6b705a }));
    cargo.position.set(0, 3, 4); g.add(cargo);
  } else if (type === 'TANK') {
    // T-72/T-90 裝甲坦克
    const hull = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.0, 12.0), new THREE.MeshLambertMaterial({ color: 0x434d3d }));
    hull.position.y = 1.6; g.add(hull);
    const tur = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.3, 2.0, 7), new THREE.MeshLambertMaterial({ color: 0x525e49 }));
    tur.position.y = 3.6; g.add(tur);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 8.5, 6), new THREE.MeshLambertMaterial({ color: 0x2c3328 }));
    bar.rotation.x = Math.PI / 2; bar.position.set(0, 3.8, -5.5); g.add(bar);
  } else {
    // Su-30 / Su-35 ACE
    const procGroup = new THREE.Group();
    g.add(procGroup);
    const isAce = type === 'ACE';
    const col = isAce ? 0x6e1414 : 0xa63b3b;
    const acc = isAce ? 0xffd54a : 0xff5a5a;
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, metalness: 0.4 });
    const body = new THREE.Mesh(new THREE.ConeGeometry(1.4, 13, 6), mat);
    body.rotation.x = -Math.PI / 2; procGroup.add(body);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.35, 3.6), mat);
    wing.position.set(0, 0, 1.3); procGroup.add(wing);
    [-1.4, 1.4].forEach(x => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.7, 2.1), new THREE.MeshLambertMaterial({ color: acc }));
      f.position.set(x, 1.3, 4.4); f.rotation.z = x < 0 ? 0.24 : -0.24; procGroup.add(f);
    });
    const flGeo = new THREE.ConeGeometry(0.6, 3.2, 6);
    if (flGeo.translate) flGeo.translate(0, 1.6, 0);
    const fl = new THREE.Mesh(flGeo, new THREE.MeshBasicMaterial({ color: isAce ? 0xffd54a : 0xff6a33 }));
    fl.rotation.x = Math.PI / 2; fl.position.set(0, 0, 6.0); g.add(fl);
    g.userData.flames = [fl];
    g.userData.isAce = isAce;
    const spec = EXTERNAL_ENEMY_MODELS[type];
    if (spec) loadExternalGlb('enemy:' + type, spec.url, raw => normalizeAndAttachModel(raw, spec, g, procGroup, null));
  }
  return g;
}

function buildAllyMesh(type) {
  const g = new THREE.Group();
  if (type === 'SAM') {
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x304866, roughness: 0.65, metalness: 0.35 });
    const stripeMat = new THREE.MeshLambertMaterial({ color: 0x2a78ff });
    const tubeMat = new THREE.MeshStandardMaterial({ color: 0xdceeff, roughness: 0.4, metalness: 0.25 });
    const dishMat = new THREE.MeshStandardMaterial({ color: 0x52c4ff, roughness: 0.35, metalness: 0.45 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(14, 3.5, 14), baseMat);
    base.position.y = 1.75; g.add(base);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.9, 14.4), stripeMat);
    stripe.position.y = 2.0; g.add(stripe);

    [-2.4, 2.4].forEach(x => {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 9, 6), tubeMat);
      tube.rotation.x = -Math.PI / 4;
      tube.position.set(x, 6.2, -1.2);
      g.add(tube);
    });

    const radarGroup = new THREE.Group();
    radarGroup.position.set(0, 5.2, 3.8);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 3.6, 6), baseMat);
    radarGroup.add(mast);
    const dish = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.4, 0.6), dishMat);
    dish.position.set(0, 2.2, 0); dish.rotation.x = -0.25;
    radarGroup.add(dish);
    g.add(radarGroup);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x4fd2ff })
    );
    beacon.position.set(0, 9.2, 3.8);
    g.add(beacon);

    g.userData.radar = radarGroup;
    g.userData.beacon = beacon;
  } else {
    // WINGMAN: 藍白 / 歐盟塗裝 MiG-29 僚機（機頭朝 -Z，可與玩家共用 models/mig29.glb）
    const procGroup = new THREE.Group();
    g.add(procGroup);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xdceeff, roughness: 0.4, metalness: 0.3 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x2a78ff, roughness: 0.45, metalness: 0.3 });
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xffd54a });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1b3a5c, roughness: 0.15, metalness: 0.85, emissive: 0x0a2240, emissiveIntensity: 0.35 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x26384d, roughness: 0.6, metalness: 0.5 });

    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.05, 5.2, 8), bodyMat);
    nose.rotation.x = -Math.PI / 2; nose.position.z = -5.3; procGroup.add(nose);

    const fuse = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.35, 9.0), bodyMat);
    fuse.position.z = 0.6; procGroup.add(fuse);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.82, 10, 8), canopyMat);
    canopy.scale.set(0.95, 0.75, 2.6); canopy.position.set(0, 0.85, -2.5); procGroup.add(canopy);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.24, 3.2), blueMat);
    wing.position.set(0, -0.05, 1.2); procGroup.add(wing);

    [-4.9, 4.9].forEach(x => {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.28, 1.1), goldMat);
      tip.position.set(x, -0.04, 1.6); procGroup.add(tip);
    });

    const stab = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.18, 1.8), bodyMat);
    stab.position.set(0, -0.05, 4.4); procGroup.add(stab);

    [-1.4, 1.4].forEach(x => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.65, 2.2), goldMat);
      fin.position.set(x, 1.4, 4.2); fin.rotation.z = x < 0 ? 0.22 : -0.22; procGroup.add(fin);
    });

    const flames = [];
    [-0.72, 0.72].forEach(x => {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.45, 1.2, 8), darkMat);
      noz.rotation.x = Math.PI / 2; noz.position.set(x, 0, 5.2); procGroup.add(noz);
      const flGeo = new THREE.ConeGeometry(0.44, 3.4, 8);
      if (flGeo.translate) flGeo.translate(0, 1.7, 0);
      const fl = new THREE.Mesh(flGeo, new THREE.MeshBasicMaterial({ color: 0x4fd2ff, transparent: true, opacity: 0.9 }));
      fl.rotation.x = Math.PI / 2; fl.position.set(x, 0, 5.8); g.add(fl);
      flames.push(fl);
    });
    g.userData.flames = flames;
    g.userData.isAlly = true;
    const spec = EXTERNAL_JET_MODELS.mig29;
    if (spec) loadExternalGlb('jet:mig29', spec.url, raw => normalizeAndAttachModel(raw, spec, g, procGroup, null));
  }
  return g;
}

function buildM1Environment(scene) {
  // 黎明漸層天空
  scene.background = new THREE.Color(0x132542);
  scene.fog = new THREE.FogExp2(0x283a58, 0.00028);

  const skyGeo = new THREE.SphereGeometry(5200, 20, 12);
  const pos = skyGeo.attributes.position;
  const cols = [];
  const cTop = new THREE.Color(0x0b1730), cMid = new THREE.Color(0x213d66), cHor = new THREE.Color(0xd9804c);
  for (let i = 0; i < pos.count; i++) {
    const t = clamp(pos.getY(i) / 3600, 0, 1);
    const c = t < 0.25 ? cHor.clone().lerp(cMid, t / 0.25) : cMid.clone().lerp(cTop, (t - 0.25) / 0.75);
    cols.push(c.r, c.g, c.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  scene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));

  // 黎明太陽
  const sun = new THREE.Mesh(new THREE.SphereGeometry(140, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffd89b, fog: false }));
  sun.position.set(1600, 520, -3900); scene.add(sun);

  scene.add(new THREE.AmbientLight(0x88a9d6, 0.8));
  scene.add(new THREE.HemisphereLight(0x6d99cc, 0x263829, 0.5));
  const dir = new THREE.DirectionalLight(0xffdfb0, 1.3);
  dir.position.set(900, 650, -900); scene.add(dir);

  // 地面 + 第聶伯河(反光) + 北邊公路 (64km 車隊用)
  const gnd = new THREE.Mesh(new THREE.PlaneGeometry(11000, 11000), new THREE.MeshLambertMaterial({ color: 0x1b2d24 }));
  gnd.rotation.x = -Math.PI / 2; scene.add(gnd);

  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 11000),
    new THREE.MeshStandardMaterial({ color: 0x1f4f7f, roughness: 0.22, metalness: 0.65 })
  );
  river.rotation.x = -Math.PI / 2; river.position.set(220, 0.6, 0); scene.add(river);

  const road = new THREE.Mesh(new THREE.PlaneGeometry(34, 4800), new THREE.MeshLambertMaterial({ color: 0x2d323b }));
  road.rotation.x = -Math.PI / 2; road.position.set(-420, 0.5, -1000); scene.add(road);

  // 基輔城市建築與暖黃窗燈
  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  const bMat = new THREE.MeshStandardMaterial({ color: 0x2d3b4e, roughness: 0.7 });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffd578 });
  for (let i = 0; i < 150; i++) {
    const w = 18 + Math.random() * 28, h = 16 + Math.random() * 68;
    let x = (Math.random() - 0.5) * 1900;
    if (Math.abs(x - 220) < 160) x += x > 220 ? 180 : -180;
    if (Math.abs(x + 420) < 60) x -= 90;
    const z = (Math.random() - 0.5) * 1800;
    const b = new THREE.Mesh(bGeo, bMat);
    b.scale.set(w, h, w); b.position.set(x, h / 2, z); scene.add(b);
    if (Math.random() < 0.35) {
      const l = new THREE.Mesh(bGeo, winMat);
      l.scale.set(w * 0.45, 3, w + 0.6); l.position.set(x, h * (0.4 + Math.random() * 0.45), z); scene.add(l);
    }
  }

  // 多層次雲朵
  const cGeo = new THREE.BoxGeometry(150, 18, 95);
  const cMat = new THREE.MeshLambertMaterial({ color: 0xf0e4dc, transparent: true, opacity: 0.42 });
  for (let i = 0; i < 55; i++) {
    const grp = new THREE.Group();
    const n = 2 + Math.floor(Math.random() * 2);
    for (let j = 0; j < n; j++) {
      const c = new THREE.Mesh(cGeo, cMat);
      c.scale.set(0.7 + Math.random() * 0.7, 0.8 + Math.random() * 0.6, 0.7 + Math.random() * 0.7);
      c.position.set((j - 0.5) * 90, Math.random() * 14, (Math.random() - 0.5) * 40);
      grp.add(c);
    }
    grp.position.set((Math.random() - 0.5) * 4800, 480 + Math.random() * 420, (Math.random() - 0.5) * 4800);
    scene.add(grp);
  }
}
