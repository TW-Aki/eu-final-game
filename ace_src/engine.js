/* ============ 核心引擎: 機庫整備、雙飛控、手動鎖定、多武器、M1 戰場 ============ */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 預留戰役狀態物件 (未來擴充隱藏結局用)
const campaignState = {
  roEViolated: false,
  memeScore: 0,
  euUnity: 70,
  ranks: {},
  m1Cleared: false,
  showcaseAll: false
};
try {
  const sv = JSON.parse(localStorage.getItem('ace_eu_save') || '{}');
  if (sv.m1Cleared) campaignState.m1Cleared = true;
} catch (e) {}

// 機庫選擇狀態
let selAc = 'mig29';
let selParts = [];
let diffKey = 'normal';
let flightMode = 'standard'; // 'standard' | 'expert'

// 裝置偵測
function detectMobileDevice() {
  if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') return navigator.userAgentData.mobile;
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return true;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  return !!(coarse && !fine);
}
const detectedMobile = detectMobileDevice();
let mobileMode = detectedMobile;

/* ============ 屬性與傷害計算 (可供單元測試驗證) ============ */
function computeEffectiveStats(acId, partIds) {
  const ac = AIRCRAFT[acId];
  const s = {
    maxSpd: ac.maxSpd, cruiseSpd: ac.cruiseSpd, accel: ac.accel,
    cornerMin: ac.cornerMin, cornerMax: ac.cornerMax,
    turn: ac.turn, roll: ac.roll, dragMult: ac.dragMult,
    hp: ac.hp, stdAmmo: ac.stdAmmo,
    lockRangeMult: 1, coneBonus: 0, mslTurnMult: 1,
    cdMult: 1, flareCdMult: 1, scoreMult: 1, enemyFlareMult: 1, memeBonus: 0,
    bars: Object.assign({}, ac.bars), gain: { spd: 0, acc: 0, mob: 0, arm: 0, aa: 0, ag: 0 }
  };
  (partIds || []).forEach(pid => {
    const pt = PARTS.find(p => p.id === pid);
    if (!pt) return;
    const fx = pt.fx;
    if (fx.hpMult) s.hp = Math.round(s.hp * fx.hpMult);
    if (fx.lockRangeMult) s.lockRangeMult *= fx.lockRangeMult;
    if (fx.coneBonus) s.coneBonus += fx.coneBonus;
    if (fx.mslTurnMult) s.mslTurnMult *= fx.mslTurnMult;
    if (fx.cdMult) s.cdMult *= fx.cdMult;
    if (fx.accelMult) s.accel *= fx.accelMult;
    if (fx.dragMult) s.dragMult *= fx.dragMult;
    if (fx.flareCdMult) s.flareCdMult *= fx.flareCdMult;
    if (fx.scoreMult) s.scoreMult *= fx.scoreMult;
    if (fx.turnMult) { s.turn *= fx.turnMult; s.roll *= fx.turnMult; }
    if (fx.enemyFlareMult) s.enemyFlareMult *= fx.enemyFlareMult;
    if (fx.meme) s.memeBonus += fx.meme;
    Object.keys(pt.bars || {}).forEach(k => { s.gain[k] = (s.gain[k] || 0) + pt.bars[k]; });
  });
  return s;
}

function isTargetLegal(weap, en) {
  if (!weap || !en || weap.unguided) return false;
  if (weap.domain === 'ALL') return true;
  if (weap.domain === 'AIR') return en.domain === 'AIR';
  if (weap.domain === 'GND') return en.domain === 'GND';
  return true;
}

function computeDamage(weap, en) {
  let dmg = weap.dmg;
  if (weap.id === 'msl' && en.heavy) dmg *= weap.heavyMult || 0.5;
  return dmg;
}

/* ============ 機庫 2D 介面渲染 ============ */
function isUnlocked(ac) {
  return ac.unlockMission === 0 || campaignState.showcaseAll || (ac.unlockMission === 1 && campaignState.m1Cleared);
}
function toggleShowcase() {
  campaignState.showcaseAll = !campaignState.showcaseAll;
  $('btnShowcase').textContent = campaignState.showcaseAll ? '✔ 全戰機展示模式：開啟' : '🔓 展示全解鎖（測試全部 4 戰機）';
  $('btnShowcase').classList.toggle('sel', campaignState.showcaseAll);
  if (!isUnlocked(AIRCRAFT[selAc])) selAc = 'mig29';
  renderHangar();
}
function pickAircraft(id) {
  if (!isUnlocked(AIRCRAFT[id])) return;
  selAc = id; AudioSys.init(); AudioSys.playSwitch(); renderHangar();
}
function togglePart(id) {
  const idx = selParts.indexOf(id);
  if (idx >= 0) selParts.splice(idx, 1);
  else if (selParts.length < 3) selParts.push(id);
  AudioSys.init(); AudioSys.playSwitch(); renderHangar();
}
function pickDiff(k) { diffKey = k; renderHangar(); }
function pickFlightMode(m) { flightMode = m; renderHangar(); }
function toggleCtrlMode() {
  mobileMode = !mobileMode;
  applyCtrlMode();
  renderHangar();
}
function applyCtrlMode() {
  $('mobileCtrl').style.display = (mobileMode && running) ? 'block' : 'none';
  $('ctrlHint').style.display = mobileMode ? 'none' : 'block';
  $('aimDot').style.display = (!mobileMode && running && flightMode === 'standard') ? 'block' : 'none';
  $('c').style.cursor = (!mobileMode && running) ? 'none' : 'default';
  $('btnMode').textContent = mobileMode ? '模式:觸控' : '模式:桌機';
}

function renderHangar() {
  // 戰機卡片
  $('acGrid').innerHTML = AIRCRAFT_ORDER.map(id => {
    const a = AIRCRAFT[id], ok = isUnlocked(a), sel = selAc === id;
    return `<button class="acCard${sel ? ' sel' : ''}${ok ? '' : ' locked'}" onclick="pickAircraft('${id}')" ${ok ? '' : 'disabled'}>
      <div class="acSvg">${a.svg}</div>
      <div class="acName">${ok ? '' : '🔒 '}${a.name}</div>
      <div class="sm">${a.tag}</div>
    </button>`;
  }).join('');

  // 屬性條 (Ace Combat 7 風: 基準 + 綠色增益)
  const st = computeEffectiveStats(selAc, selParts);
  const barDef = [['spd', '極速'], ['acc', '加速'], ['mob', '機動'], ['arm', '裝甲'], ['aa', '對空'], ['ag', '對地']];
  $('statBars').innerHTML = barDef.map(([k, lbl]) => {
    const base = Math.min(100, st.bars[k]);
    const gain = Math.min(100 - base, st.gain[k] || 0);
    return `<div class="srow"><span>${lbl}</span><div class="sbar"><i class="b" style="width:${base}%"></i><i class="g" style="left:${base}%;width:${gain}%"></i></div><b>${base + gain}</b></div>`;
  }).join('') + `<div class="sm" style="margin-top:4px">極速 <b>${Math.round(st.maxSpd * 10)} km/h</b> · HP <b>${st.hp}</b> · 標準彈 <b>${st.stdAmmo}</b></div>`;

  // 專屬 SP 總覽
  const ac = AIRCRAFT[selAc];
  const spList = ac.sps.map(id => `<span class="spBadge"><b>${WEAPONS[id].short}</b> ${WEAPONS[id].name} (×${WEAPONS[id].ammo})</span>`).join('');
  const extraSlot = ac.id === 'rafale' ? `<span class="spBadge dim">第 3 掛點：待定預留</span>` : '';
  $('spSummary').innerHTML = `<div class="sm" style="margin-bottom:4px">專屬 SP（${ac.spNote}，飛行中按 <b>Q</b> 循環切換）：</div>${spList}${extraSlot}`;

  // 零件 (最多 3 格)
  $('partCount').textContent = `${selParts.length} / 3`;
  $('partGrid').innerHTML = PARTS.map(p => {
    const on = selParts.includes(p.id);
    const dis = !on && selParts.length >= 3;
    return `<button class="partBtn${on ? ' sel' : ''}" onclick="togglePart('${p.id}')" ${dis ? 'disabled' : ''}><b>${on ? '✔ ' : ''}${p.name}</b><br><span class="sm">${p.desc}</span></button>`;
  }).join('');

  // 難度 / 飛控模式 / 裝置
  document.querySelectorAll('.diffBtn').forEach(b => b.classList.toggle('sel', b.dataset.k === diffKey));
  $('diffHint').textContent = `目前難度：${DIFFS[diffKey].n}`;
  document.querySelectorAll('.fmBtn').forEach(b => b.classList.toggle('sel', b.dataset.m === flightMode));
  $('fmHint').textContent = flightMode === 'standard' ? '標準模式：戰雷滑鼠引導（防翻轉上限 ±65°，新手友善）' : '專家模式：全自由 3D 四元數飛控（360° 垂直迴環＋A/D 手動滾轉）';
  $('deviceInfo').innerHTML = `🔍 自動偵測主機：<b>${detectedMobile ? '移動端裝置' : '桌機裝置'}</b> → <b>${mobileMode ? '觸控搖桿介面' : '桌機滑鼠鍵盤'}</b> <button class="btn smBtn" onclick="toggleCtrlMode()">手動切換</button>`;
}

/* ============ 遊戲主狀態 ============ */
let scene, camera, renderer, jetModel;
let enemies = [], bullets = [], eBullets = [], missiles = [], eMissiles = [], flares = [], parts = [];
let running = false, paused = false, aceSpawned = false, lastT = 0, elapsed = 0;
let score = 0, kills = 0, memeScore = 0, hitTimer = 0, radioTimer = 0, radioIdx = 0;
let activeStats = null, weaponSlots = [], curWepIdx = 0;
let primaryTgt = null, multiLocks = [], multiTimer = 0;
let tabDownT = 0, tabHeld = false, lastTabSwitchT = -99, focusKey = false, convoyCommented = false;
let inputsBound = false;

const P = {
  pos: new THREE.Vector3(0, 220, 1250),
  yaw: 0, pitch: 0, roll: 0,
  quat: null,
  speed: 112, hp: 100, maxHp: 100,
  gunCd: 0, flareCd: 0, flareActive: 0,
  sonicFx: 0, trailCd: 0, stallWarn: false, highG: false
};
const IN = { aimYaw: 0, aimPitch: 0, mx: 0, my: 0, gun: false, up: false, down: false, rollL: false, rollR: false, boost: false, brake: false, jx: 0, jy: 0 };

function showRadio(spk, txt, isEu = false) {
  $('rSpk').textContent = spk; $('rSpk').className = 'spk' + (isEu ? ' eu' : '');
  $('rTxt').textContent = txt; $('radio').style.display = 'flex';
  radioTimer = 5.5;
}
function showHit(txt, col, dur) {
  const el = $('hitMsg'); el.textContent = txt; el.style.color = col; el.style.display = 'block';
  hitTimer = dur;
}

/* ============ 方向與武器計算 ============ */
function forwardFromEuler(yaw, pitch) {
  return new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).normalize();
}
function getFwd() {
  if (flightMode === 'expert' && P.quat) return new THREE.Vector3(0, 0, -1).applyQuaternion(P.quat).normalize();
  return forwardFromEuler(P.yaw, P.pitch);
}
function getAimDir() {
  if (!mobileMode && flightMode === 'standard') return forwardFromEuler(IN.aimYaw, IN.aimPitch);
  return getFwd();
}
function getCurSlot() { return weaponSlots[curWepIdx]; }
function getCurWeap() { return WEAPONS[getCurSlot().id]; }

function initWeaponSlots() {
  const ac = AIRCRAFT[selAc];
  weaponSlots = [{ id: 'msl', ammo: activeStats.stdAmmo, max: activeStats.stdAmmo, rail: 2, railMax: 2, cd: 0, cdMax: WEAPONS.msl.cd * activeStats.cdMult }];
  ac.sps.forEach(spId => {
    const w = WEAPONS[spId];
    weaponSlots.push({ id: spId, ammo: w.ammo, max: w.ammo, rail: 1, railMax: 1, cd: 0, cdMax: w.cd * activeStats.cdMult });
  });
  curWepIdx = 0;
}

function getCornerFactor(spd, s) {
  if (spd >= s.cornerMin && spd <= s.cornerMax) return 1.18;
  if (spd > s.cornerMax) return Math.max(0.62, 1.18 - (spd - s.cornerMax) * 0.0045);
  return Math.max(0.55, 0.55 + 0.63 * (spd / Math.max(1, s.cornerMin)));
}

/* ============ 目標選取與鎖定 (Tab 優先準星附近 / 連按輪切 / 瞬間鎖定 / 多目標不重複) ============ */
function sortByCrosshair(list, weap) {
  const aim = getAimDir();
  const score = en => {
    const diff = en.mesh.position.clone().sub(P.pos);
    const dist = diff.length();
    const dot = dist > 0.001 ? aim.dot(diff.normalize()) : 1;
    return (1 - dot) + dist * 0.00003;
  };
  return list.slice().sort((a, b) => {
    if (weap && !weap.unguided) {
      const la = isTargetLegal(weap, a) ? 1 : 0;
      const lb = isTargetLegal(weap, b) ? 1 : 0;
      if (la !== lb) return lb - la;
    }
    return score(a) - score(b);
  });
}
function selectNextTarget(onlyLegal) {
  const w = getCurWeap();
  let pool = enemies.filter(e => !onlyLegal || isTargetLegal(w, e));
  if (!pool.length) pool = enemies.slice();
  if (!pool.length) { primaryTgt = null; return; }
  pool = sortByCrosshair(pool, w);
  if (elapsed - lastTabSwitchT > 0.6) {
    primaryTgt = pool[0] !== primaryTgt ? pool[0] : (pool[1] || pool[0]);
  } else {
    const i = pool.indexOf(primaryTgt);
    primaryTgt = pool[(i + 1) % pool.length];
  }
  lastTabSwitchT = elapsed;
  multiLocks = []; multiTimer = 0;
  AudioSys.playSwitch();
}
function ensureValidTarget(forSwitch) {
  const w = getCurWeap();
  if (primaryTgt && enemies.includes(primaryTgt) && (!forSwitch || isTargetLegal(w, primaryTgt) || w.unguided)) return;
  const legal = enemies.filter(e => isTargetLegal(w, e));
  const pool = legal.length ? legal : enemies;
  if (!pool.length) { primaryTgt = null; return; }
  primaryTgt = sortByCrosshair(pool, w)[0];
}
function cycleWeapon() {
  curWepIdx = (curWepIdx + 1) % weaponSlots.length;
  multiLocks = []; multiTimer = 0;
  ensureValidTarget(true); // Q 切武防呆: 自動跳至最近合法目標
  AudioSys.playSwitch();
}
function inLockEnvelope(en, w) {
  if (!en || !enemies.includes(en) || w.unguided || !isTargetLegal(w, en)) return false;
  const diff = en.mesh.position.clone().sub(P.pos);
  const d = diff.length();
  const maxR = Math.min(w.range * activeStats.lockRangeMult, en.stealthRange || 99999);
  if (d > maxR) return false;
  const cone = Math.max(0.55, w.cone - activeStats.coneBonus);
  return getFwd().dot(diff.normalize()) >= cone;
}
function updateLocking(dt) {
  ensureValidTarget(false);
  const w = getCurWeap();
  if (w.unguided) { multiLocks = []; return; }
  const pLocked = primaryTgt && inLockEnvelope(primaryTgt, w);
  if (w.multi > 1) {
    // 清除不再合法的多重鎖定
    multiLocks = multiLocks.filter(en => inLockEnvelope(en, w));
    if (pLocked && !multiLocks.includes(primaryTgt)) {
      multiLocks.unshift(primaryTgt);
      AudioSys.playMultiLockBeep(multiLocks.length);
      multiTimer = 0.15;
    }
    if (multiLocks.length < w.multi) {
      multiTimer -= dt;
      if (multiTimer <= 0) {
        const cand = enemies.find(en => !multiLocks.includes(en) && inLockEnvelope(en, w));
        if (cand) {
          multiLocks.push(cand);
          AudioSys.playMultiLockBeep(multiLocks.length);
          multiTimer = 0.15;
        }
      }
    }
    AudioSys.updateSeeker(!!primaryTgt, multiLocks.length > 0, dt);
  } else {
    multiLocks = pLocked ? [primaryTgt] : [];
    AudioSys.updateSeeker(!!primaryTgt, pLocked, dt);
  }
}

/* ============ 武器發射 ============ */
function createMissileMesh(bodyCol, flameCol, scale = 1) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * scale, 0.22 * scale, 3.8 * scale, 6), new THREE.MeshBasicMaterial({ color: bodyCol }));
  body.rotation.x = Math.PI / 2;
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.36 * scale, 2.3 * scale, 6), new THREE.MeshBasicMaterial({ color: flameCol }));
  flame.rotation.x = Math.PI / 2; flame.position.z = 2.8 * scale;
  g.add(body); g.add(flame);
  return { g, flame };
}
function spawnPuff(pos, col, rad, life, op = 0.55) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 5, 5), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op }));
  m.position.copy(pos); scene.add(m);
  parts.push({ mesh: m, life, max: life, scale: rad });
}
function fireGun() {
  if (P.gunCd > 0) return;
  P.gunCd = 0.085;
  const fwd = getFwd();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 4.9), new THREE.MeshBasicMaterial({ color: 0xffe45c }));
  m.position.copy(P.pos).addScaledVector(fwd, 7);
  m.lookAt(m.position.clone().add(fwd));
  scene.add(m);
  bullets.push({ mesh: m, vel: fwd.multiplyScalar(640), life: 1.8 });
  AudioSys.playCannon();
}
function fireActiveWeapon() {
  const sl = getCurSlot(), w = WEAPONS[sl.id];
  if (sl.ammo <= 0) { showHit('弾藥耗盡', '#ff6b6b', 0.5); return; }
  if (w.unguided) {
    if (sl.cd > 0) return;
    sl.ammo--; sl.cd = sl.cdMax;
    const fwd = getFwd();
    for (let i = 0; i < w.salvo; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 3.8), new THREE.MeshBasicMaterial({ color: w.color }));
      const spread = new THREE.Vector3((Math.random() - 0.5) * 0.055, (Math.random() - 0.5) * 0.055, (Math.random() - 0.5) * 0.055);
      const dir = fwd.clone().add(spread).normalize();
      m.position.copy(P.pos).addScaledVector(fwd, 6.5).add(new THREE.Vector3((i - 2.5) * 0.9, -0.5, 0));
      m.lookAt(m.position.clone().add(dir));
      scene.add(m);
      missiles.push({ mesh: m, flame: null, dir, spd: P.speed + 190, target: null, weap: w, age: 0, burn: 1.0, life: 4.5, smokeCd: 0, unguided: true });
    }
    AudioSys.playRocket();
    return;
  }
  if (sl.rail <= 0) return;
  const targets = multiLocks.length ? multiLocks.slice(0, Math.min(w.multi, sl.ammo)) : [null];
  const fwd = getFwd();
  targets.forEach((tgt, idx) => {
    if (sl.ammo <= 0) return;
    sl.ammo--;
    if (w.id === 'msl') { sl.rail--; if (sl.cd <= 0) sl.cd = sl.cdMax; }
    else if (idx === 0) { sl.rail = 0; sl.cd = sl.cdMax; }
    const { g, flame } = createMissileMesh(w.color, 0xff9d2e, w.id === 'scalp' || w.id === 'neptune' ? 1.3 : 1);
    g.position.copy(P.pos).addScaledVector(fwd, 6.8).add(new THREE.Vector3((idx - (targets.length - 1) / 2) * 0.7, 0, 0));
    g.lookAt(g.position.clone().add(fwd));
    scene.add(g);
    missiles.push({ mesh: g, flame, dir: fwd.clone(), spd: P.speed, target: tgt, weap: w, age: 0, burn: w.burn, life: 10.5, smokeCd: 0 });
  });
  multiLocks = [];
  AudioSys.playMissile();
}
function deployFlare() {
  if (P.flareCd > 0) return;
  P.flareCd = 5.5 * activeStats.flareCdMult;
  P.flareActive = 2.6;
  const fwd = getFwd();
  for (let i = 0; i < 8; i++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.7, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff08a }));
    f.position.copy(P.pos).addScaledVector(fwd, -6); scene.add(f);
    flares.push({ mesh: f, vel: new THREE.Vector3((Math.random() - 0.5) * 40, -14 - Math.random() * 20, (Math.random() - 0.5) * 40), life: 2.0 });
  }
  AudioSys.playFlare();
}

/* ============ M1 波次生成 (空軍主線 + 地面 64km 補給車隊與坦克) ============ */
function spawnWave() {
  const df = DIFFS[diffKey];
  const flrStock = Math.round(df.flares * activeStats.enemyFlareMult);
  // 主線紅框 TGT: 4× Il-76 運輸機 + 6× Su-30 護航機
  for (let i = 0; i < 4; i++) {
    const m = buildEnemyMesh('TRANS');
    m.position.set(-480 + i * 320, 240 + Math.random() * 70, -1250 - i * 260);
    scene.add(m);
    enemies.push({ type: 'TRANS', domain: 'AIR', isTgt: true, heavy: false, name: 'Il-76 運輸機', mesh: m, hp: 110, maxHp: 110, speed: 58, baseSpeed: 58, yaw: 0, fireCd: 99, gunCd: 99, flareCd: 99, flaresLeft: 0, evadeTimer: 0, evadeDir: 1, bfmType: 0, bfmTimer: 0, bfmCd: 0, bfmDir: 1, score: 350 });
  }
  for (let i = 0; i < 6; i++) {
    const m = buildEnemyMesh('FTR');
    m.position.set((Math.random() - 0.5) * 1800, 210 + Math.random() * 210, -850 - Math.random() * 1200);
    scene.add(m);
    enemies.push({ type: 'FTR', domain: 'AIR', isTgt: true, heavy: false, name: 'Su-30 護航機', mesh: m, hp: 40, maxHp: 40, speed: 92, baseSpeed: 92, yaw: Math.random() * Math.PI * 2, fireCd: 4 + Math.random() * 6, gunCd: 2, flareCd: 0, flaresLeft: flrStock, evadeTimer: 0, evadeDir: 1, bfmType: 0, bfmTimer: 0, bfmCd: 0, bfmDir: 1, score: 180 });
  }
  // 次要綠框地面目標: 6× 64km 補給車隊卡車 + 4× T-72/T-90 裝甲坦克
  for (let i = 0; i < 6; i++) {
    const m = buildEnemyMesh('TRUCK');
    m.position.set(-420, 0, -450 - i * 190);
    scene.add(m);
    enemies.push({ type: 'TRUCK', domain: 'GND', isTgt: false, heavy: false, name: '補給車隊', mesh: m, hp: 40, maxHp: 40, speed: 0, baseSpeed: 0, yaw: 0, fireCd: 99, gunCd: 99, flareCd: 99, flaresLeft: 0, score: 120 });
  }
  for (let i = 0; i < 4; i++) {
    const m = buildEnemyMesh('TANK');
    m.position.set(-340 + i * 140, 0, -1050 - (i % 2) * 140);
    scene.add(m);
    enemies.push({ type: 'TANK', domain: 'GND', isTgt: false, heavy: true, name: 'T-72/90 坦克', mesh: m, hp: 65, maxHp: 65, speed: 0, baseSpeed: 0, yaw: 0, fireCd: 99, gunCd: 99, flareCd: 99, flaresLeft: 0, score: 220 });
  }
}
function spawnAce() {
  aceSpawned = true;
  const df = DIFFS[diffKey];
  const flrStock = Math.max(1, Math.round((df.flares + 2) * activeStats.enemyFlareMult));
  const m = buildEnemyMesh('ACE');
  m.position.set(P.pos.x + (Math.random() - 0.5) * 900, 340, P.pos.z - 1250);
  scene.add(m);
  const hp = diffKey === 'hard' ? 215 : 200; // 4 發標準彈
  enemies.push({ type: 'ACE', domain: 'AIR', isTgt: true, heavy: false, name: '★ Su-35 莫斯科幽靈', mesh: m, hp, maxHp: hp, speed: 126, baseSpeed: 126, yaw: 0, fireCd: 3, gunCd: 1.5, flareCd: 0, flaresLeft: flrStock, evadeTimer: 0, evadeDir: 1, bfmType: 0, bfmTimer: 0, bfmCd: 0, bfmDir: 1, score: 900 });
  showRadio('⚠ 敵方王牌頻道', '「基輔幽靈？這片天空只有一個幽靈！」（王牌登場）', false);
  AudioSys.beep(440, 0.22, 'sawtooth', 0.1);
}

/* ============ 輸入綁定與滑鼠鎖定 ============ */
function lockPointer() {
  if (!mobileMode && running && !paused && $('c').requestPointerLock) {
    try { $('c').requestPointerLock(); } catch (e) {}
  }
}
function setPaused(p) {
  if (!running) return;
  paused = p;
  $('pauseOverlay').style.display = p ? 'flex' : 'none';
  $('btnPause').textContent = p ? '▶ 繼續 (P)' : '⏸ 暫停 (P)';
  if (p) {
    IN.gun = false; IN.up = false; IN.down = false; IN.rollL = false; IN.rollR = false; focusKey = false;
    AudioSys.setEngine(0, false);
    if (document.pointerLockElement) try { document.exitPointerLock(); } catch (e) {}
  } else {
    lastT = performance.now();
    lockPointer();
  }
}
function togglePause() { setPaused(!paused); }
function toggleMute() {
  const m = AudioSys.toggleMute();
  $('btnMute').textContent = m ? '🔇 音效:關' : '🔊 音效:開';
}

function bindInputs() {
  if (inputsBound) return;
  inputsBound = true;
  window.addEventListener('mousemove', e => {
    if (mobileMode || !running || paused) return;
    if (flightMode === 'expert') {
      if (document.pointerLockElement === $('c')) {
        IN.mx = clamp(e.movementX * 0.035, -1, 1);
        IN.my = clamp(e.movementY * 0.035, -1, 1);
      }
      return;
    }
    if (document.pointerLockElement === $('c')) {
      IN.aimYaw -= e.movementX * 0.0028;
      IN.aimPitch = clamp(IN.aimPitch - e.movementY * 0.0024, -1.13, 1.13);
    } else {
      IN.aimYaw = P.yaw - ((e.clientX / window.innerWidth) * 2 - 1) * 0.7;
      IN.aimPitch = clamp(-((e.clientY / window.innerHeight) * 2 - 1) * 0.6, -1.13, 1.13);
    }
  });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== $('c') && running && !paused && !mobileMode) setPaused(true);
  });
  window.addEventListener('mousedown', e => {
    if (mobileMode || !running || paused) return;
    AudioSys.init();
    if (document.pointerLockElement !== $('c')) lockPointer();
    if (e.button === 0) IN.gun = true;
    if (e.button === 2) fireActiveWeapon();
  });
  window.addEventListener('mouseup', e => { if (e.button === 0) IN.gun = false; });
  window.addEventListener('contextmenu', e => { if (running) e.preventDefault(); });
  window.addEventListener('keydown', e => {
    if (!running) return;
    AudioSys.init();
    if (e.code === 'KeyP') { e.preventDefault(); togglePause(); return; }
    if (paused) return;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') IN.up = true;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') IN.down = true;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') IN.rollL = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') IN.rollR = true;
    if (e.code === 'KeyQ') cycleWeapon();
    if (e.code === 'KeyC') focusKey = true;
    if (e.code === 'Space') { e.preventDefault(); fireActiveWeapon(); }
    if (e.code === 'KeyF' || e.code === 'ShiftLeft') deployFlare();
    if (e.code === 'Tab') {
      e.preventDefault();
      if (!tabHeld) { tabHeld = true; tabDownT = performance.now(); }
    }
  });
  window.addEventListener('keyup', e => {
    if (e.code === 'KeyW' || e.code === 'ArrowUp') IN.up = false;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') IN.down = false;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') IN.rollL = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') IN.rollR = false;
    if (e.code === 'KeyC') focusKey = false;
    if (e.code === 'Tab') {
      e.preventDefault();
      if (tabHeld && performance.now() - tabDownT < 240) selectNextTarget(false);
      tabHeld = false;
    }
  });

  // 移動端控制
  const jb = $('joyBase'), js = $('joyStick');
  let jTid = null;
  const moveJoy = t => {
    const r = jb.getBoundingClientRect();
    const dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
    const max = 44, dist = Math.hypot(dx, dy), ang = Math.atan2(dy, dx), d = Math.min(dist, max);
    js.style.transform = `translate(${Math.cos(ang) * d}px,${Math.sin(ang) * d}px)`;
    IN.jx = (Math.cos(ang) * d) / max; IN.jy = (Math.sin(ang) * d) / max;
  };
  jb.addEventListener('touchstart', e => { e.preventDefault(); AudioSys.init(); jTid = e.changedTouches[0].identifier; moveJoy(e.changedTouches[0]); });
  jb.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === jTid) moveJoy(t); });
  const endJoy = e => { for (const t of e.changedTouches) if (t.identifier === jTid) { jTid = null; IN.jx = 0; IN.jy = 0; js.style.transform = ''; } };
  jb.addEventListener('touchend', endJoy); jb.addEventListener('touchcancel', endJoy);

  const bindBtn = (id, onDown, onUp) => {
    const el = $(id);
    el.addEventListener('touchstart', e => { e.preventDefault(); AudioSys.init(); el.classList.add('on'); onDown(); });
    el.addEventListener('touchend', e => { e.preventDefault(); el.classList.remove('on'); if (onUp) onUp(); });
    el.addEventListener('touchcancel', () => { el.classList.remove('on'); if (onUp) onUp(); });
  };
  bindBtn('mbGun', () => IN.gun = true, () => IN.gun = false);
  bindBtn('mbMsl', () => fireActiveWeapon());
  bindBtn('mbSw', () => cycleWeapon());
  bindBtn('mbFlare', () => deployFlare());
  bindBtn('mbFocus', () => focusKey = true, () => focusKey = false);
  bindBtn('mbTgt', () => selectNextTarget(false));
  bindBtn('mbBoost', () => IN.boost = true, () => IN.boost = false);
  bindBtn('mbBrake', () => IN.brake = true, () => IN.brake = false);
}

/* ============ 啟動 3D 與主迴圈 ============ */
function init3D() {
  renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 1, 7000);
  buildM1Environment(scene);
  jetModel = buildPlayerJet(selAc);
  scene.add(jetModel.group);
  window.addEventListener('resize', () => {
    if (!renderer) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function launchMission() {
  AudioSys.init();
  activeStats = computeEffectiveStats(selAc, selParts);
  P.pos.set(0, 220, 1250); P.yaw = 0; P.pitch = 0; P.roll = 0;
  P.quat = new THREE.Quaternion();
  P.speed = activeStats.cruiseSpd; P.hp = activeStats.hp; P.maxHp = activeStats.hp;
  P.gunCd = 0; P.flareCd = 0; P.flareActive = 0; P.sonicFx = 0;
  IN.aimYaw = 0; IN.aimPitch = 0; IN.mx = 0; IN.my = 0;
  score = 0; kills = 0; memeScore = activeStats.memeBonus; elapsed = 0;
  radioIdx = 0; radioTimer = 0; hitTimer = 0; aceSpawned = false; convoyCommented = false;
  enemies = []; bullets = []; eBullets = []; missiles = []; eMissiles = []; flares = []; parts = [];
  initWeaponSlots();
  $('menu').style.display = 'none'; $('end').style.display = 'none';
  $('hud').style.display = 'block'; $('topBtns').style.display = 'flex';
  running = true; paused = false;
  applyCtrlMode();
  init3D();
  bindInputs();
  spawnWave();
  ensureValidTarget(false);
  AudioSys.startBGM();
  lockPointer();
  lastT = performance.now();
  requestAnimationFrame(loop);
}

function loop(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (!paused) update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

function update(dt) {
  elapsed += dt;
  if (radioIdx < M1_RADIO.length && elapsed >= M1_RADIO[radioIdx].t) {
    const r = M1_RADIO[radioIdx++];
    showRadio(r.spk, r.txt, r.eu);
    if (!r.eu) memeScore++;
  }
  if (radioTimer > 0) { radioTimer -= dt; if (radioTimer <= 0) $('radio').style.display = 'none'; }

  // 飛控更新 (標準模式 vs 專家 360° 四元數模式)
  const prevSpd = P.speed;
  const cf = getCornerFactor(P.speed, activeStats);
  const braking = IN.down || IN.brake;
  let turnMag = 0, rollMag = 0, pitchSin = 0;

  if (flightMode === 'expert') {
    const q = P.quat;
    const pCmd = mobileMode ? IN.jy : IN.my;
    const rCmd = (mobileMode ? -IN.jx : -IN.mx) + (IN.rollL ? 1 : 0) + (IN.rollR ? -1 : 0);
    P.highG = braking && (Math.abs(pCmd) > 0.1 || Math.abs(rCmd) > 0.1);
    const hg = P.highG ? 1.42 : 1.0;
    const qP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -pCmd * activeStats.turn * cf * hg * dt);
    const qR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rCmd * activeStats.roll * dt);
    q.multiply(qR).multiply(qP).normalize();
    const fwdE = getFwd();
    pitchSin = fwdE.y;
    turnMag = Math.abs(pCmd) * activeStats.turn * hg;
    rollMag = Math.abs(rCmd) * activeStats.roll;
    if (IN.mx) IN.mx *= 0.85; if (IN.my) IN.my *= 0.85;
    const eul = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    P.yaw = eul.y; P.pitch = eul.x; P.roll = eul.z;
    // 防墜地拉起
    if (P.pos.y < 38 && fwdE.y < 0) {
      P.pos.y = 38;
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.2 * dt)).normalize();
    }
    jetModel.group.quaternion.copy(q);
  } else {
    const prevYaw = P.yaw, prevPitch = P.pitch, prevRoll = P.roll;
    if (mobileMode) {
      P.highG = braking && (Math.abs(IN.jx) > 0.1 || Math.abs(IN.jy) > 0.1);
      const hg = P.highG ? 1.42 : 1.0;
      P.yaw -= IN.jx * activeStats.turn * cf * hg * dt;
      P.pitch = clamp(P.pitch - IN.jy * activeStats.turn * 0.78 * cf * hg * dt, -1.13, 1.13);
      P.roll += (-IN.jx * 0.95 - P.roll) * Math.min(1, dt * 6);
    } else {
      let dy = IN.aimYaw - P.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      const dp = IN.aimPitch - P.pitch;
      P.highG = braking && (Math.abs(dy) > 0.08 || Math.abs(dp) > 0.08);
      const hg = P.highG ? 1.42 : 1.0;
      const lim = activeStats.turn * cf * hg;
      P.yaw += clamp(dy * 4.5, -lim, lim) * dt;
      P.pitch = clamp(P.pitch + clamp(dp * 4.5, -lim * 0.85, lim * 0.85) * dt, -1.13, 1.13);
      const targetRoll = clamp(dy * 1.4, -1.1, 1.1) + (IN.rollL ? 0.5 : 0) + (IN.rollR ? -0.5 : 0);
      P.roll += (targetRoll - P.roll) * Math.min(1, dt * 6);
    }
    turnMag = (Math.abs(P.yaw - prevYaw) + Math.abs(P.pitch - prevPitch)) / dt;
    rollMag = Math.abs(P.roll - prevRoll) / dt;
    pitchSin = Math.sin(P.pitch);
    if (P.pos.y < 38) { P.pos.y = 38; if (P.pitch < 0) P.pitch = 0.16; if (IN.aimPitch < 0) IN.aimPitch = 0.16; }
    jetModel.group.rotation.order = 'YXZ';
    jetModel.group.rotation.set(P.pitch, P.yaw, P.roll);
  }

  // 推力 + 能量機動 + 軟失速 (<400 km/h)
  if (IN.up || IN.boost) P.speed += (activeStats.maxSpd - P.speed) * activeStats.accel * dt;
  else if (braking) P.speed += (55 - P.speed) * 1.1 * dt;
  else P.speed += (activeStats.cruiseSpd - P.speed) * 0.45 * dt;
  P.speed -= pitchSin * 36 * dt;
  P.speed -= (turnMag * 18 + rollMag * 6 + (P.highG ? 24 : 0)) * activeStats.dragMult * dt;
  P.speed = clamp(P.speed, 34, activeStats.maxSpd);

  P.stallWarn = P.speed < 40; // < 400 km/h
  if (P.stallWarn) {
    if (flightMode === 'standard') P.pitch = Math.max(-1.13, P.pitch - 0.32 * dt);
    if (Math.floor(elapsed * 3) !== Math.floor((elapsed - dt) * 3)) AudioSys.playStall();
  }
  $('stallWarn').style.display = P.stallWarn ? 'block' : 'none';
  $('gVig').style.opacity = P.highG ? '0.65' : '0';

  const fwd = getFwd();
  P.pos.addScaledVector(fwd, P.speed * dt);
  if (P.pos.y > 1050) P.pos.y = 1050;
  if (Math.abs(P.pos.x) > 3200 || Math.abs(P.pos.z) > 3200) {
    if (flightMode === 'standard') { P.yaw += Math.PI * 0.7 * dt; IN.aimYaw = P.yaw; }
    else P.pos.multiplyScalar(0.99);
    showRadio('AWACS 布魯塞爾-1', '警告！接近空域邊界，正在導引返航。', true);
  }
  jetModel.group.position.copy(P.pos);
  AudioSys.setEngine(clamp((P.speed - 40) / (activeStats.maxSpd - 40), 0, 1), true);

  // 引擎尾焰
  jetModel.flames.forEach(fl => fl.scale.y = 0.75 + (P.speed / activeStats.maxSpd) * 1.4 + Math.random() * 0.28);

  // 翼尖拉煙 (高 G 或急轉時噴出)
  if ((P.highG || turnMag > 0.9) && P.trailCd <= 0) {
    P.trailCd = P.highG ? 0.025 : 0.06;
    const lt = jetModel.leftTip.clone().applyMatrix4(jetModel.group.matrixWorld);
    const rt = jetModel.rightTip.clone().applyMatrix4(jetModel.group.matrixWorld);
    spawnPuff(lt, 0xf2f8ff, P.highG ? 0.65 : 0.4, 0.55, P.highG ? 0.55 : 0.3);
    spawnPuff(rt, 0xf2f8ff, P.highG ? 0.65 : 0.4, 0.55, P.highG ? 0.55 : 0.3);
  }
  if (P.trailCd > 0) P.trailCd -= dt;

  // 突破音速特效 (1225 km/h = 122.5)
  if (prevSpd < 122.5 && P.speed >= 122.5) {
    P.sonicFx = 0.95;
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.5, 4.2, 24), new THREE.MeshBasicMaterial({ color: 0xe8f7ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    ring.position.copy(P.pos); ring.lookAt(P.pos.clone().add(fwd)); scene.add(ring);
    parts.push({ mesh: ring, life: 0.55, max: 0.55, scale: 2.0 });
    AudioSys.playSonicBoom();
  }
  if (P.sonicFx > 0) P.sonicFx -= dt;
  const transOp = (P.speed >= 119 && P.speed <= 130) ? 0.28 : 0;
  const boomOp = P.sonicFx > 0 ? (P.sonicFx / 0.95) * 0.65 : 0;
  jetModel.vaporCone.material.opacity = Math.max(transOp, boomOp);
  const vsc = P.sonicFx > 0 ? 1 + (1 - P.sonicFx / 0.95) * 0.6 : 1;
  jetModel.vaporCone.scale.set(vsc, vsc, vsc);
  $('sonic').style.display = P.sonicFx > 0 ? 'block' : 'none';
  $('spdLines').style.opacity = P.speed >= 122.5 ? clamp((P.speed - 122.5) / 80, 0.15, 0.75) : '0';

  // 追尾攝影機 + 目標追視鏡頭 (長按 Tab 或 C)
  const focusActive = (focusKey || (tabHeld && performance.now() - tabDownT >= 240)) && primaryTgt && enemies.includes(primaryTgt);
  const upVec = flightMode === 'expert' && P.quat ? new THREE.Vector3(0, 1, 0).applyQuaternion(P.quat) : new THREE.Vector3(0, 1, 0);
  const camDir = focusActive
    ? primaryTgt.mesh.position.clone().sub(P.pos).normalize()
    : (mobileMode || flightMode === 'expert') ? fwd : fwd.clone().lerp(forwardFromEuler(IN.aimYaw, IN.aimPitch), 0.42).normalize();
  const camPos = P.pos.clone().addScaledVector(fwd, -25).addScaledVector(upVec, 6.8);
  if (camPos.y < 14) camPos.y = 14;
  camera.position.lerp(camPos, Math.min(1, dt * 10));
  camera.up.lerp(focusActive ? new THREE.Vector3(0, 1, 0) : upVec, Math.min(1, dt * 7));
  camera.lookAt(focusActive ? primaryTgt.mesh.position : P.pos.clone().addScaledVector(camDir, 45));
  const targetFov = P.speed > 122.5 ? 74 : 65;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();

  // 武器冷卻與雙掛架裝填
  if (P.gunCd > 0) P.gunCd -= dt;
  if (P.flareCd > 0) P.flareCd -= dt;
  if (P.flareActive > 0) P.flareActive -= dt;
  weaponSlots.forEach(sl => {
    if (sl.cd > 0) {
      sl.cd -= dt;
      if (sl.cd <= 0) {
        sl.cd = 0;
        if (sl.rail < sl.railMax && sl.ammo > 0) sl.rail++;
        if (sl.rail < sl.railMax && sl.ammo > 0) sl.cd = sl.cdMax;
      }
    }
  });
  if (IN.gun) fireGun();
  updateLocking(dt);

  // 玩家子彈
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i]; b.life -= dt;
    b.mesh.position.addScaledVector(b.vel, dt);
    let hit = false;
    for (const en of enemies) {
      const rad = en.type === 'TRANS' ? 14 : en.domain === 'GND' ? 10 : 8.5;
      if (b.mesh.position.distanceTo(en.mesh.position) < rad) { damageEnemy(en, 12, false, b.mesh.position); hit = true; break; }
    }
    if (hit || b.life <= 0) { scene.remove(b.mesh); bullets.splice(i, 1); }
  }

  // 玩家飛彈與火箭
  for (let i = missiles.length - 1; i >= 0; i--) {
    const m = missiles[i]; m.life -= dt; m.age += dt;
    if (m.burn > 0) {
      m.burn -= dt;
      if (!m.unguided) m.spd = Math.min(m.weap.maxSpd, m.spd + 155 * dt);
      m.smokeCd -= dt;
      if (m.smokeCd <= 0) { m.smokeCd = 0.045; spawnPuff(m.mesh.position, 0xd8e2ec, 0.65, 0.55, 0.5); }
    } else {
      if (m.flame) m.flame.visible = false;
      m.spd = Math.max(150, m.spd - 22 * dt);
    }
    if (!m.unguided && m.age > 0.12 && m.target && enemies.includes(m.target)) {
      const toT = m.target.mesh.position.clone().sub(m.mesh.position);
      const dist = toT.length();
      if (m.dir.dot(toT.clone().normalize()) < 0.45) m.target = null;
      else {
        const eFwd = m.target.domain === 'GND' ? new THREE.Vector3(0, 0, 0) : (m.target.type === 'TRANS' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(-Math.sin(m.target.yaw), 0, -Math.cos(m.target.yaw)));
        const lead = m.target.mesh.position.clone().addScaledVector(eFwd, m.target.speed * Math.min(0.8, dist / m.spd));
        const want = lead.sub(m.mesh.position).normalize();
        const tr = (m.burn > 0 ? m.weap.turn : m.weap.turn * 0.72) * activeStats.mslTurnMult * dt;
        m.dir.lerp(want, Math.min(1, tr)).normalize();
      }
    }
    m.mesh.position.addScaledVector(m.dir, m.spd * dt);
    m.mesh.lookAt(m.mesh.position.clone().add(m.dir));
    let hit = false;
    for (const en of enemies) {
      const rad = en.type === 'TRANS' ? 18 : en.domain === 'GND' ? 14 : 13;
      if (m.mesh.position.distanceTo(en.mesh.position) < rad) { damageEnemy(en, computeDamage(m.weap, en), true, m.mesh.position); hit = true; break; }
    }
    if (hit || m.life <= 0 || m.mesh.position.y < -2) { scene.remove(m.mesh); missiles.splice(i, 1); }
  }

  // 敵機 AI (近距離 4 種 BFM + 遠距加速追擊 + 熱焰彈 + 王牌)
  const df = DIFFS[diffKey];
  const airTgts = enemies.filter(e => e.isTgt);
  if (df.hasAce && !aceSpawned && airTgts.length <= 2) spawnAce();

  for (const en of enemies) {
    if (en.domain === 'GND') continue;
    if (en.flareCd > 0) en.flareCd -= dt;
    if (en.evadeTimer > 0) en.evadeTimer -= dt;
    if (en.gunCd > 0) en.gunCd -= dt;
    if (en.type !== 'TRANS') {
      for (const pm of missiles) {
        if (pm.target === en) {
          const md = pm.mesh.position.distanceTo(en.mesh.position);
          if (md < 580) {
            if (en.evadeTimer <= 0) { en.evadeTimer = 1.5; en.evadeDir = Math.random() < 0.5 ? 1 : -1; }
            if (en.flareCd <= 0 && en.flaresLeft > 0 && Math.random() < df.flareChance * activeStats.enemyFlareMult) {
              en.flareCd = df.flareCd; en.flaresLeft--;
              const eBack = new THREE.Vector3(Math.sin(en.yaw), 0, Math.cos(en.yaw));
              for (let k = 0; k < 4; k++) {
                const f = new THREE.Mesh(new THREE.SphereGeometry(0.65, 5, 5), new THREE.MeshBasicMaterial({ color: 0xfff08a }));
                f.position.copy(en.mesh.position).addScaledVector(eBack, 5); scene.add(f);
                flares.push({ mesh: f, vel: new THREE.Vector3((Math.random() - 0.5) * 30, -15 - Math.random() * 15, (Math.random() - 0.5) * 30), life: 1.6 });
              }
              if (md > 160) pm.target = null;
            }
          }
        }
      }
    }
    if (en.type === 'TRANS') {
      en.mesh.position.z += en.speed * dt;
      if (en.mesh.position.z > 2200) en.mesh.position.z = -1600;
    } else {
      const toP = P.pos.clone().sub(en.mesh.position), dist = toP.length();
      if (en.bfmCd > 0) en.bfmCd -= dt;
      if (en.bfmTimer > 0) en.bfmTimer -= dt;
      if (en.bfmTimer <= 0 && en.bfmCd <= 0 && dist < 420 && (en.type === 'ACE' || diffKey !== 'easy')) {
        en.bfmType = 1 + Math.floor(Math.random() * 4);
        en.bfmTimer = 2.8; en.bfmCd = en.type === 'ACE' ? 4.2 : 6.5; en.bfmDir = Math.random() < 0.5 ? 1 : -1;
        if (en.type === 'ACE') showRadio('⚠ 敵方王牌頻道', ['', '「進入 One-Circle！」', '「高空見！High Yo-Yo！」', '「跟得上我的剪刀機動嗎？」', '「拉開距離再反轉！」'][en.bfmType], false);
      }
      let tSpd = en.baseSpeed;
      if (dist > 1100) tSpd = en.baseSpeed * 1.55;
      else if (en.bfmTimer > 0) tSpd = en.bfmType === 1 ? en.baseSpeed * 0.72 : en.bfmType === 2 ? (en.bfmTimer > 1.4 ? en.baseSpeed * 0.82 : en.baseSpeed * 1.35) : en.bfmType === 3 ? en.baseSpeed * 0.76 : (en.bfmTimer > 1.4 ? en.baseSpeed * 1.7 : en.baseSpeed * 0.9);
      en.speed += (tSpd - en.speed) * Math.min(1, dt * 2.2);
      const tYaw = Math.atan2(-toP.x, -toP.z);
      let dy = tYaw - en.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      if (en.bfmTimer > 0) {
        const k = en.type === 'ACE' ? 1.35 : 1.0;
        if (en.bfmType === 1) { en.yaw += clamp(dy, -2.8 * k * dt, 2.8 * k * dt); en.mesh.rotation.z = clamp(dy * 2, -1.2, 1.2); en.mesh.position.y += clamp((P.pos.y - en.mesh.position.y) * 0.7, -35, 35) * dt; }
        else if (en.bfmType === 2) { en.yaw += clamp(dy, -2.1 * k * dt, 2.1 * k * dt); en.mesh.rotation.z = en.bfmDir * -0.95; en.mesh.position.y = clamp(en.mesh.position.y + (en.bfmTimer > 1.4 ? 55 : -50) * dt, 60, 880); }
        else if (en.bfmType === 3) { const sw = Math.sin(elapsed * 5.5) * en.bfmDir; en.yaw += sw * 2.2 * k * dt + clamp(dy, -0.8 * dt, 0.8 * dt); en.mesh.rotation.z = sw * 1.15; en.mesh.position.y = clamp(en.mesh.position.y + Math.cos(elapsed * 5.5) * 35 * dt, 60, 850); }
        else if (en.bfmTimer > 1.4) { en.yaw += en.bfmDir * 0.5 * dt; en.mesh.rotation.z = en.bfmDir * -0.45; en.mesh.position.y = clamp(en.mesh.position.y + 30 * dt, 60, 850); }
        else { en.yaw += clamp(dy, -3.0 * k * dt, 3.0 * k * dt); en.mesh.rotation.z = clamp(dy * 1.8, -1.15, 1.15); }
      } else if (en.evadeTimer > 0) {
        const lim = (en.type === 'ACE' ? 1.65 : 1.15) * (1 + 0.8 * df.evadeStr);
        en.yaw += en.evadeDir * lim * dt; en.mesh.rotation.z = en.evadeDir * -0.85;
      } else {
        const lim = en.type === 'ACE' ? 1.7 : 1.2;
        en.yaw += clamp(dy, -lim * dt, lim * dt); en.mesh.rotation.z = clamp(dy * 1.2, -0.75, 0.75);
        en.mesh.position.y += clamp((P.pos.y - en.mesh.position.y) * 0.3, -25, 25) * dt;
      }
      const ef = new THREE.Vector3(-Math.sin(en.yaw), 0, -Math.cos(en.yaw));
      en.mesh.position.addScaledVector(ef, en.speed * dt);
      en.mesh.rotation.y = en.yaw;
      en.fireCd -= dt;
      if (en.fireCd <= 0 && dist < 1200 && dist > 220 && ef.dot(toP.clone().normalize()) > 0.7) {
        en.fireCd = df.mslMin + Math.random() * (df.mslMax - df.mslMin);
        const { g, flame } = createMissileMesh(0xff6666, 0xff4422);
        g.position.copy(en.mesh.position).addScaledVector(ef, 6.5); g.lookAt(g.position.clone().add(ef)); scene.add(g);
        eMissiles.push({ mesh: g, flame, dir: ef.clone(), spd: en.speed + 85, age: 0, burn: 2.0, life: 6.5, smokeCd: 0, lost: false });
      }
      if (df.gunEnable && en.gunCd <= 0 && dist < 680 && ef.dot(toP.clone().normalize()) > 0.9) {
        en.gunCd = en.type === 'ACE' ? 0.18 : 0.35;
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 4.0), new THREE.MeshBasicMaterial({ color: 0xff4a4a }));
        m.position.copy(en.mesh.position).addScaledVector(ef, 6.5);
        const aimP = toP.clone().normalize(); m.lookAt(m.position.clone().add(aimP)); scene.add(m);
        eBullets.push({ mesh: m, vel: aimP.multiplyScalar(480), life: 1.4 });
      }
    }
  }

  // 敵方飛彈與子彈 (統一干擾規則: 按 F 100% 脫鎖)
  let alert = false;
  for (let i = eMissiles.length - 1; i >= 0; i--) {
    const m = eMissiles[i]; m.life -= dt; m.age += dt;
    if (m.burn > 0) { m.burn -= dt; m.spd = Math.min(310, m.spd + 135 * dt); m.smokeCd -= dt; if (m.smokeCd <= 0) { m.smokeCd = 0.06; spawnPuff(m.mesh.position, 0xffb8a8, 0.6, 0.45, 0.5); } }
    else { m.flame.visible = false; m.spd = Math.max(130, m.spd - 30 * dt); }
    const toP = P.pos.clone().sub(m.mesh.position), d = toP.length();
    if (m.age > 0.15 && !m.lost) {
      if (P.flareActive > 0 || m.dir.dot(toP.clone().normalize()) < 0.45) m.lost = true;
      else {
        const lead = P.pos.clone().addScaledVector(fwd, P.speed * Math.min(0.7, d / m.spd));
        m.dir.lerp(lead.sub(m.mesh.position).normalize(), Math.min(1, (m.burn > 0 ? df.eMslTurn : df.eMslTurn * 0.7) * dt)).normalize();
      }
    }
    m.mesh.position.addScaledVector(m.dir, m.spd * dt); m.mesh.lookAt(m.mesh.position.clone().add(m.dir));
    if (d < 850 && !m.lost) alert = true;
    if (d < 9) { P.hp -= 22; spawnExplosion(P.pos, 0.8); scene.remove(m.mesh); eMissiles.splice(i, 1); if (P.hp <= 0) { endGame(false); return; } continue; }
    if (m.life <= 0) { scene.remove(m.mesh); eMissiles.splice(i, 1); }
  }
  $('warn').style.display = alert ? 'block' : 'none';
  if (alert && Math.floor(elapsed * 4) !== Math.floor((elapsed - dt) * 4)) AudioSys.playAlert();

  for (let i = eBullets.length - 1; i >= 0; i--) {
    const b = eBullets[i]; b.life -= dt; b.mesh.position.addScaledVector(b.vel, dt);
    if (b.mesh.position.distanceTo(P.pos) < 7) { P.hp -= 4; AudioSys.beep(160, 0.08, 'sawtooth', 0.06); scene.remove(b.mesh); eBullets.splice(i, 1); if (P.hp <= 0) { endGame(false); return; } continue; }
    if (b.life <= 0) { scene.remove(b.mesh); eBullets.splice(i, 1); }
  }

  for (let i = flares.length - 1; i >= 0; i--) { const f = flares[i]; f.life -= dt; f.mesh.position.addScaledVector(f.vel, dt); if (f.life <= 0) { scene.remove(f.mesh); flares.splice(i, 1); } }
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; const k = 1 - p.life / p.max; p.mesh.scale.setScalar(1 + k * 3.5); p.mesh.material.opacity = Math.max(0, (1 - k) * 0.9); if (p.life <= 0) { scene.remove(p.mesh); parts.splice(i, 1); } }
  if (hitTimer > 0) { hitTimer -= dt; if (hitTimer <= 0) $('hitMsg').style.display = 'none'; }

  updateHUD();
  // 所有紅框主線 TGT 清除即過關
  if (enemies.filter(e => e.isTgt).length === 0) endGame(true);
}

function spawnExplosion(pos, sc = 1) {
  spawnPuff(pos, 0xff7b29, 3 * sc, 0.45, 0.95);
  spawnPuff(pos, 0xfff08a, 1.5 * sc, 0.25, 0.95);
  AudioSys.playExplosion();
}
function damageEnemy(en, dmg, isMsl, hitPos) {
  en.hp -= dmg;
  spawnPuff(hitPos || en.mesh.position, isMsl ? 0xffaa33 : 0xfff07a, isMsl ? 3.5 : 1.6, isMsl ? 0.3 : 0.16, 0.95);
  if (isMsl) AudioSys.playHitMsl(); else AudioSys.playHitCannon();
  if (en.hp > 0) {
    showHit(isMsl ? `💥 飛彈命中 (-${Math.round(dmg)}) [${Math.ceil(en.hp / en.maxHp * 100)}%]` : '✕ 機砲命中', isMsl ? '#ffaa44' : '#ffe45c', isMsl ? 0.65 : 0.22);
    return;
  }
  showHit(`🎯 擊墜 ${en.name}!`, '#4dff91', 0.9);
  spawnExplosion(en.mesh.position, en.type === 'TRANS' ? 2.6 : en.domain === 'GND' ? 1.5 : 1.3);
  scene.remove(en.mesh);
  enemies = enemies.filter(x => x !== en);
  kills++;
  score += Math.round(en.score * activeStats.scoreMult);
  if (en.type === 'TRUCK' && !convoyCommented) {
    convoyCommented = true; memeScore++;
    showRadio('🚜 烏克蘭農民頻道', '「感謝清除路障，我們拖拉機馬上來把剩下的拖回家！」', false);
  }
  if (primaryTgt === en) { primaryTgt = null; ensureValidTarget(false); }
}

/* ============ 清爽精簡 HUD、前置預測圈、邊緣箭頭與雷達 ============ */
function updateHUD() {
  const tgtLeft = enemies.filter(e => e.isTgt).length;
  $('hSpd').textContent = Math.round(P.speed * 10);
  $('hMach').textContent = `(M ${(P.speed / 122.5).toFixed(2)})`;
  $('hAlt').textContent = Math.round(P.pos.y * 5);
  $('hHp').textContent = Math.max(0, Math.round(P.hp / P.maxHp * 100));
  $('hLeft').textContent = tgtLeft;
  $('hScore').textContent = score;
  $('hMeme').textContent = memeScore;

  // 右下武器欄
  $('wepRack').innerHTML = weaponSlots.map((sl, i) => {
    const w = WEAPONS[sl.id], on = i === curWepIdx;
    const pct = sl.cd > 0 ? Math.round((1 - sl.cd / sl.cdMax) * 100) : 100;
    return `<div class="wrow${on ? ' on' : ''}"><span>${on ? '▶ ' : ''}${w.short}</span><b>${sl.ammo}</b><div class="wbar"><i style="width:${pct}%"></i></div></div>`;
  }).join('') + `<div class="wrow flrrow"><span>FLARE</span><b>${P.flareCd > 0 ? P.flareCd.toFixed(1) + 's' : 'RDY'}</b></div>`;

  // 準星、機砲 900m 前置預測圈、邊緣箭頭
  const w = window.innerWidth, h = window.innerHeight, fwd = getFwd();
  const np = P.pos.clone().addScaledVector(fwd, 800).project(camera);
  if (np.z <= 1) { $('crosshair').style.left = ((np.x * 0.5 + 0.5) * w) + 'px'; $('crosshair').style.top = ((-np.y * 0.5 + 0.5) * h) + 'px'; }
  if (!mobileMode && flightMode === 'standard') {
    const ap = P.pos.clone().addScaledVector(forwardFromEuler(IN.aimYaw, IN.aimPitch), 800).project(camera);
    if (ap.z <= 1) { $('aimDot').style.left = clamp((ap.x * 0.5 + 0.5) * w, 16, w - 16) + 'px'; $('aimDot').style.top = clamp((-ap.y * 0.5 + 0.5) * h, 16, h - 16) + 'px'; }
    $('aimDot').style.display = 'block';
  } else $('aimDot').style.display = 'none';

  // 機砲前置預測圈 (900m 內)
  let showLead = false;
  if (primaryTgt && enemies.includes(primaryTgt)) {
    const dist = primaryTgt.mesh.position.distanceTo(P.pos);
    if (dist <= 900) {
      const eFwd = primaryTgt.domain === 'GND' ? new THREE.Vector3() : (primaryTgt.type === 'TRANS' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(-Math.sin(primaryTgt.yaw), 0, -Math.cos(primaryTgt.yaw)));
      const leadPos = primaryTgt.mesh.position.clone().addScaledVector(eFwd, primaryTgt.speed * (dist / 640));
      const lv = leadPos.project(camera);
      if (lv.z <= 1) {
        showLead = true;
        $('leadDot').style.left = ((lv.x * 0.5 + 0.5) * w) + 'px';
        $('leadDot').style.top = ((-lv.y * 0.5 + 0.5) * h) + 'px';
      }
    }
  }
  $('leadDot').style.display = showLead ? 'block' : 'none';

  // 目標框 (紅 TGT / 綠次要 / 點擊可直接選為目標) + 邊緣箭頭
  const curW = getCurWeap();
  let html = '';
  let arrowShow = false;
  enemies.forEach((en, idx) => {
    const v = en.mesh.position.clone().project(camera);
    const sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
    const isPrim = en === primaryTgt;
    const offscreen = v.z > 1 || sx < 20 || sx > w - 20 || sy < 20 || sy > h - 20;
    if (isPrim && offscreen) {
      arrowShow = true;
      let dx = v.z > 1 ? -v.x : v.x, dy = v.z > 1 ? v.y : -v.y;
      const ang = Math.atan2(dy, dx);
      const ax = w / 2 + Math.cos(ang) * (Math.min(w, h) * 0.36);
      const ay = h / 2 + Math.sin(ang) * (Math.min(w, h) * 0.36);
      $('tgtArrow').style.left = ax + 'px'; $('tgtArrow').style.top = ay + 'px';
      $('tgtArrow').style.transform = `translate(-50%,-50%) rotate(${ang * 180 / Math.PI + 90}deg)`;
    }
    if (offscreen) return;
    const dist = Math.round(en.mesh.position.distanceTo(P.pos));
    const locked = multiLocks.includes(en);
    const cls = ['tbox', en.isTgt ? 'tgt' : 'sec', isPrim ? 'prim' : '', locked ? 'lock' : '', (en.type === 'TRANS' || en.type === 'ACE') ? 'boss' : ''].join(' ');
    const hpTxt = (en.type === 'TRANS' || en.type === 'ACE' || en.heavy) ? ` ${Math.ceil(en.hp / en.maxHp * 100)}%` : '';
    const tag = locked ? 'LOCK ' : (isPrim && !isTargetLegal(curW, en) && !curW.unguided ? '無效 ' : (en.isTgt ? 'TGT ' : ''));
    html += `<div class="${cls}" data-i="${idx}" onclick="pickTargetByIdx(${idx})" style="left:${sx}px;top:${sy}px"><span>${tag}${en.name}${hpTxt}</span><i>${dist}m</i></div>`;
  });
  $('targets').innerHTML = html;
  $('tgtArrow').style.display = arrowShow ? 'block' : 'none';

  // 雷達繪製
  const ctx = $('radarCanvas').getContext('2d');
  ctx.clearRect(0, 0, 112, 112);
  ctx.strokeStyle = '#4dff9144'; ctx.beginPath(); ctx.arc(56, 56, 26, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.fillRect(54, 54, 4, 4);
  const cos = Math.cos(P.yaw), sin = Math.sin(P.yaw);
  enemies.forEach(en => {
    const dx = en.mesh.position.x - P.pos.x, dz = en.mesh.position.z - P.pos.z;
    const rx = (dx * cos - dz * sin) / 48, ry = (dx * sin + dz * cos) / 48;
    const d = Math.hypot(rx, ry);
    const px = 56 + (d > 50 ? rx / d * 50 : rx), py = 56 + (d > 50 ? ry / d * 50 : ry);
    ctx.fillStyle = en === primaryTgt ? '#ffd54a' : en.isTgt ? '#ff5252' : '#4dff91';
    ctx.fillRect(px - (en === primaryTgt ? 3.5 : 2), py - (en === primaryTgt ? 3.5 : 2), en === primaryTgt ? 7 : 4, en === primaryTgt ? 7 : 4);
  });
}
function pickTargetByIdx(idx) {
  if (enemies[idx]) { primaryTgt = enemies[idx]; multiLocks = []; AudioSys.playSwitch(); }
}

function endGame(win) {
  running = false; paused = false;
  AudioSys.stopBGM(); AudioSys.setEngine(0, false);
  if (document.pointerLockElement) try { document.exitPointerLock(); } catch (e) {}
  $('pauseOverlay').style.display = 'none'; $('hud').style.display = 'none';
  $('topBtns').style.display = 'none'; $('mobileCtrl').style.display = 'none'; $('radio').style.display = 'none';
  $('end').style.display = 'flex';
  const rank = score >= 2400 ? 'S (基輔幽靈本尊)' : score >= 1600 ? 'A' : score >= 900 ? 'B' : 'C';
  campaignState.memeScore += memeScore;
  if (win) {
    campaignState.m1Cleared = true;
    campaignState.ranks.m1 = rank[0];
    try { localStorage.setItem('ace_eu_save', JSON.stringify({ m1Cleared: true })); } catch (e) {}
  }
  $('endTitle').textContent = win ? '🏆 MISSION 01 完成：基輔領空確保' : '💥 戰機受損迫降';
  $('endDesc').textContent = win
    ? '全部紅框主線目標已清除！布魯塞爾總部正在召開緊急會議，準備播放 2D 歐盟戰術簡報過場動畫並解鎖 Su-27 側衛。'
    : '你及時彈射逃生，地面上的農民開著拖拉機把你接了回來。回機庫調整配裝再起飛吧！';
  $('endStats').innerHTML = `總分：<b>${score}</b> · 擊墜數：<b>${kills}</b> · 迷因值：<b>${memeScore}</b><br>評價：<b>${rank}</b> · 耗時：<b>${elapsed.toFixed(1)} 秒</b>`;
  $('btnCutscene').style.display = win ? 'block' : 'none';
}
function playAfterActionCutscene() {
  $('end').style.display = 'none';
  Cutscene.playM1(() => {
    selAc = 'su27';
    $('menu').style.display = 'flex';
    renderHangar();
  });
}
function backToHangar() {
  $('end').style.display = 'none';
  $('menu').style.display = 'flex';
  renderHangar();
}

renderHangar();
