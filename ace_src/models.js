/* ============ 進階程式化 Low-Poly 3D 模型與 M1 黎明基輔環境 ============ */
function buildPlayerJet(acId) {
  const g = new THREE.Group();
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
  g.add(nose);

  const fuse = new THREE.Mesh(new THREE.BoxGeometry(isSu ? 2.6 : isF16 ? 1.9 : 2.2, 1.35, len * 0.72), mat);
  fuse.position.z = 0.6;
  g.add(fuse);

  // 氣泡座艙
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.82, 10, 8), canopyMat);
  canopy.scale.set(0.95, 0.75, 2.7);
  canopy.position.set(0, 0.85, -len * 0.2);
  g.add(canopy);

  // 進氣道
  if (isF16) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.7, 3.8), darkMat);
    intake.position.set(0, -0.78, -0.8); g.add(intake);
  } else {
    [-1.15, 1.15].forEach(x => {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 4.2), darkMat);
      intake.position.set(x, -0.55, -0.3); g.add(intake);
    });
  }

  // 主翼與垂尾 (各機種獨特剪影)
  let tipX = 5.8, tipZ = 2.6;
  if (isRaf) {
    // 陣風: 前置鴨翼 + 三角主翼
    const canardL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.4), blMat);
    canardL.position.set(-2.0, 0.2, -2.5); canardL.rotation.y = 0.35; g.add(canardL);
    const canardR = canardL.clone(); canardR.position.x = 2.0; canardR.rotation.y = -0.35; g.add(canardR);
    const dShape = new THREE.Shape();
    dShape.moveTo(0, -3.2); dShape.lineTo(5.8, 3.0); dShape.lineTo(1.1, 3.6); dShape.lineTo(0, 3.6);
    const dGeo = new THREE.ExtrudeGeometry(dShape, { depth: 0.22, bevelEnabled: false });
    dGeo.rotateX(Math.PI / 2);
    const wR = new THREE.Mesh(dGeo, mat); wR.position.y = 0.1; g.add(wR);
    const wL = wR.clone(); wL.scale.x = -1; g.add(wL);
    tipX = 5.8; tipZ = 3.0;
  } else {
    const span = isSu ? 13.8 : isF16 ? 10.2 : 11.4;
    const sweep = isSu ? 0.36 : 0.28;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(span, 0.24, isSu ? 3.8 : 3.2), mat);
    wing.position.set(0, -0.05, 1.2); g.add(wing);
    // 前緣烏克蘭藍黃條紋
    [-span * 0.36, span * 0.36].forEach(x => {
      const st = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.28, 0.7), x < 0 ? blMat : accMat);
      st.position.set(x, -0.04, 1.8); g.add(st);
    });
    // 平尾
    const stab = new THREE.Mesh(new THREE.BoxGeometry(span * 0.56, 0.18, 1.9), mat);
    stab.position.set(0, -0.05, len * 0.35); g.add(stab);
    tipX = span * 0.5; tipZ = 1.8 + sweep * 2;
  }

  // 垂直尾翼
  if (isF16 || isRaf) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, isF16 ? 2.9 : 3.2, 2.7), accMat);
    fin.position.set(0, 1.65, len * 0.33); fin.rotation.x = 0.22; g.add(fin);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.7, 2.1), blMat);
    tip.position.set(0, 2.7, len * 0.36); g.add(tip);
  } else {
    [-1.4, 1.4].forEach((x, idx) => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.22, isSu ? 3.1 : 2.6, 2.3), idx === 0 ? blMat : accMat);
      fin.position.set(x, 1.4, len * 0.33); fin.rotation.z = x < 0 ? 0.22 : -0.22; g.add(fin);
    });
  }

  // 引擎噴口與尾焰
  const flames = [];
  const nozzles = isF16 ? [0] : [-0.72, 0.72];
  nozzles.forEach(x => {
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.48, 1.3, 8), darkMat);
    noz.rotation.x = Math.PI / 2; noz.position.set(x, 0, len * 0.42); g.add(noz);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.52, 10), new THREE.MeshBasicMaterial({ color: 0x62d9ff, side: THREE.DoubleSide }));
    ring.position.set(x, 0, len * 0.42 + 0.68); g.add(ring);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.46, 3.6, 8), new THREE.MeshBasicMaterial({ color: 0xffa033, transparent: true, opacity: 0.9 }));
    fl.rotation.x = Math.PI / 2; fl.position.set(x, 0, len * 0.42 + 2.3); g.add(fl);
    flames.push(fl);
  });

  // 音爆雲錐 (Vapor Cone)
  const vaporCone = new THREE.Mesh(
    new THREE.ConeGeometry(8.5, 13, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xeef8ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  );
  vaporCone.rotation.x = -Math.PI / 2; vaporCone.position.set(0, 0, 1.2);
  g.add(vaporCone);

  return { group: g, flames, vaporCone, leftTip: new THREE.Vector3(-tipX, 0, tipZ), rightTip: new THREE.Vector3(tipX, 0, tipZ) };
}

function buildEnemyMesh(type) {
  const g = new THREE.Group();
  if (type === 'TRANS') {
    // Il-76 四發重型運輸機
    const m1 = new THREE.MeshLambertMaterial({ color: 0x5c6662 });
    const m2 = new THREE.MeshLambertMaterial({ color: 0x454e4b });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.1, 24, 8), m1);
    body.rotation.x = Math.PI / 2; g.add(body);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(27, 0.6, 5.2), m2);
    wing.position.set(0, 1.7, -1.5); g.add(wing);
    [-9.5, -5.2, 5.2, 9.5].forEach(x => {
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.6, 3.2, 6), m2);
      eng.rotation.x = Math.PI / 2; eng.position.set(x, 0.9, -2.5); g.add(eng);
    });
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.7, 6.8, 4.2), new THREE.MeshLambertMaterial({ color: 0xaa3838 }));
    tail.position.set(0, 4.2, 10); g.add(tail);
    const hstab = new THREE.Mesh(new THREE.BoxGeometry(10, 0.5, 2.5), m2);
    hstab.position.set(0, 7.2, 10.5); g.add(hstab);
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
    const isAce = type === 'ACE';
    const col = isAce ? 0x6e1414 : 0xa63b3b;
    const acc = isAce ? 0xffd54a : 0xff5a5a;
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, metalness: 0.4 });
    const body = new THREE.Mesh(new THREE.ConeGeometry(1.4, 13, 6), mat);
    body.rotation.x = -Math.PI / 2; g.add(body);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.35, 3.6), mat);
    wing.position.set(0, 0, 1.3); g.add(wing);
    [-1.4, 1.4].forEach(x => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.7, 2.1), new THREE.MeshLambertMaterial({ color: acc }));
      f.position.set(x, 1.3, 4.4); f.rotation.z = x < 0 ? 0.24 : -0.24; g.add(f);
    });
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.6, 3.2, 6), new THREE.MeshBasicMaterial({ color: isAce ? 0xffd54a : 0xff6a33 }));
    fl.rotation.x = Math.PI / 2; fl.position.set(0, 0, 7.6); g.add(fl);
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
