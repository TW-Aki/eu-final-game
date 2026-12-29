/* ============ 核心引擎: 機庫整備、滑鼠飛控、手動鎖定、多武器、M1 戰場 ============ */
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

function computeAllyPostHp(en, rawDmg) {
  const minHp = (en.isTgt || en.type === 'ACE') ? Math.ceil(en.maxHp * 0.1) : 0;
  return Math.max(minHp, en.hp - rawDmg);
}

function pickAllyTarget(ally, enemyList, playerPos, playerFwd) {
  const isSam = ally.type === 'SAM';
  const aPos = ally.mesh.position;
  const pool = enemyList.filter(e => {
    if (isSam) return e.domain === 'AIR' && e.mesh.position.distanceTo(aPos) <= 2400;
    return true;
  });
  if (!pool.length) return null;

  // 優先 1: 咬住玩家六點鐘方向的敵機（非運輸機）
  const threats = pool.filter(e => {
    if (e.domain !== 'AIR' || e.type === 'TRANS') return false;
    const toE = e.mesh.position.clone().sub(playerPos);
    const distP = toE.length();
    const behindPlayer = distP < 1400 && distP > 0.001 && toE.clone().normalize().dot(playerFwd) < -0.15;
    const tailingPlayer = (e.tailTime || 0) > 0.25;
    return behindPlayer || tailingPlayer;
  });
  if (threats.length) {
    threats.sort((a, b) => a.mesh.position.distanceTo(playerPos) - b.mesh.position.distanceTo(playerPos));
    return threats[0];
  }

  // 優先 2: 自由接戰（避開已壓至 10% 底線的主線/王牌）
  const fresh = pool.filter(e => e.hp > ((e.isTgt || e.type === 'ACE') ? Math.ceil(e.maxHp * 0.1) : 0));
  const cand = fresh.length ? fresh : pool;
  const scoreFn = e => {
    const d = e.mesh.position.distanceTo(aPos);
    return (!isSam && e.domain === 'GND') ? d + 900 : d;
  };
  cand.sort((a, b) => scoreFn(a) - scoreFn(b));
  return cand[0];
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
function toggleCtrlMode() {
  mobileMode = !mobileMode;
  applyCtrlMode();
  renderHangar();
}
function applyCtrlMode() {
  if (document.body && document.body.classList) document.body.classList.toggle('mob', mobileMode);
  $('mobileCtrl').style.display = (mobileMode && running) ? 'block' : 'none';
  $('ctrlHint').style.display = mobileMode ? 'none' : 'block';
  $('ctrlHint').textContent = '滑鼠引導 · 左鍵機砲 · 右鍵/空白鍵發射 · Q 切武 · Tab 換目標/長按追視 · W/S 加減速(轉彎按S高G) · F 干擾 · M 雷達縮放 · P 暫停';
  $('aimDot').style.display = (!mobileMode && running) ? 'block' : 'none';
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

  // 難度 / 裝置
  document.querySelectorAll('.diffBtn').forEach(b => b.classList.toggle('sel', b.dataset.k === diffKey));
  $('diffHint').textContent = `目前難度：${DIFFS[diffKey].n}`;
  $('deviceInfo').innerHTML = `🔍 自動偵測主機：<b>${detectedMobile ? '移動端裝置' : '桌機裝置'}</b> → <b>${mobileMode ? '觸控搖桿介面' : '桌機滑鼠鍵盤'}</b> <button class="btn smBtn" onclick="toggleCtrlMode()">手動切換</button>`;
}

/* ============ 遊戲主狀態 ============ */
let scene, camera, renderer, jetModel;
let enemies = [], allies = [], bullets = [], eBullets = [], allyBullets = [], missiles = [], eMissiles = [], allyMissiles = [], flares = [], parts = [];
let running = false, paused = false, aceSpawned = false, lastT = 0, elapsed = 0;
let score = 0, kills = 0, memeScore = 0, hitTimer = 0, radioTimer = 0, radioIdx = 0;
let allyRetreatedCount = 0, allyTeamBonus = 0;
const RADAR_ZOOMS = [
  { label: '2KM',   scale: 30 },
  { label: '5.5KM', scale: 83 },
  { label: '10KM',  scale: 152 }
];
let radarZoomIdx = 0;
let hitMarkTimer = 0, hitMarkCol = '#ffe45c';
let closestThreatMsl = null;
let activeStats = null, weaponSlots = [], curWepIdx = 0;
let primaryTgt = null, multiLocks = [], multiTimer = 0;
let tabDownT = 0, tabHeld = false, lastTabSwitchT = -99, focusKey = false, convoyCommented = false;
let inputsBound = false;

const P = {
  pos: new THREE.Vector3(0, 220, 1250),
  yaw: 0, pitch: 0, roll: 0,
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
function showHitMark(col, dur = 0.2) {
  hitMarkCol = col;
  hitMarkTimer = Math.max(hitMarkTimer, dur);
}
function cycleRadarZoom() {
  radarZoomIdx = (radarZoomIdx + 1) % RADAR_ZOOMS.length;
  AudioSys.playSwitch();
}
function computeHeadingDeg(yaw) {
  return (((-yaw * 180 / Math.PI) % 360) + 360) % 360;
}
function getDamageState(hp, maxHp) {
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (ratio > 0.6) return 'ok';
  if (ratio > 0.3) return 'mid';
  return 'crit';
}
function computeUiScale(w, h) {
  return clamp(Number(Math.min(w / 1440, h / 810).toFixed(3)), 0.62, 1.95);
}
function updateUiScale() {
  const w = window.innerWidth || 1280, h = window.innerHeight || 720;
  const ui = computeUiScale(w, h);
  const menuUi = clamp(ui, 0.85, 1.35);
  const mobUi = clamp(Number((ui * 1.18).toFixed(3)), 0.78, 1.32);
  if (document.documentElement && document.documentElement.style) {
    document.documentElement.style.setProperty('--ui', ui);
    document.documentElement.style.setProperty('--menu-ui', menuUi);
    document.documentElement.style.setProperty('--mob-ui', mobUi);
  }
  const backing = clamp(ui * Math.min(window.devicePixelRatio || 1, 2), 1, 3);
  [['compassCanvas', 320, 28], ['spdCanvas', 76, 190], ['altCanvas', 76, 190], ['radarCanvas', 144, 144]].forEach(([id, lw, lh]) => {
    const cv = $(id);
    if (!cv) return;
    cv._lw = lw; cv._lh = lh; cv._dpr = backing;
    const pw = Math.round(lw * backing), ph = Math.round(lh * backing);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
  });
  return ui;
}

/* ============ 方向與武器計算 ============ */
function forwardFromEuler(yaw, pitch) {
  return new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).normalize();
}
function getFwd() {
  return forwardFromEuler(P.yaw, P.pitch);
}
function getAimDir() {
  if (!mobileMode) return forwardFromEuler(IN.aimYaw, IN.aimPitch);
  return getFwd();
}
function getCurSlot() { return weaponSlots[curWepIdx]; }
function getCurWeap() { return WEAPONS[getCurSlot().id]; }

function initWeaponSlots() {
  const ac = AIRCRAFT[selAc];
  weaponSlots = [{ id: 'msl', ammo: activeStats.stdAmmo, max: activeStats.stdAmmo, rails: [0, 0], cdMax: WEAPONS.msl.cd * activeStats.cdMult }];
  ac.sps.forEach(spId => {
    const w = WEAPONS[spId];
    weaponSlots.push({ id: spId, ammo: w.ammo, max: w.ammo, rails: [0], cdMax: w.cd * activeStats.cdMult });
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
  const flGeo = new THREE.ConeGeometry(0.32 * scale, 2.2 * scale, 6);
  if (flGeo.translate) flGeo.translate(0, 1.1 * scale, 0);
  const flame = new THREE.Mesh(flGeo, new THREE.MeshBasicMaterial({ color: flameCol }));
  flame.rotation.x = -Math.PI / 2; flame.position.z = -2.0 * scale;
  g.add(body); g.add(flame);
  attachExternalMissile(g, body, scale);
  return { g, flame };
}
function consumeJetPylon(jetObj, cdMax) {
  if (!jetObj || !jetObj.pylons || !jetObj.pylons.length) return null;
  const p = jetObj.pylons.find(x => x.mesh.visible && x.reloadTimer <= 0);
  if (p) {
    p.mesh.visible = false;
    p.reloadTimer = cdMax;
    return p.localPos.clone();
  }
  const idx = (jetObj._pylonCursor || 0) % jetObj.pylons.length;
  jetObj._pylonCursor = (idx + 1) % jetObj.pylons.length;
  return jetObj.pylons[idx].localPos.clone();
}
function updateJetPylons(jetObj, dt, totalGuidedAmmo) {
  if (!jetObj || !jetObj.pylons || !jetObj.pylons.length) return;
  jetObj.pylons.forEach(p => { if (p.reloadTimer > 0) p.reloadTimer = Math.max(0, p.reloadTimer - dt); });
  let vis = jetObj.pylons.filter(p => p.mesh.visible).length;
  for (const p of jetObj.pylons) {
    if (!p.mesh.visible && p.reloadTimer <= 0 && vis < totalGuidedAmmo) {
      p.mesh.visible = true;
      vis++;
    }
  }
}
function consumeEnemyPylon(en) {
  const pylons = en && en.mesh && en.mesh.userData && en.mesh.userData.pylons;
  if (!pylons || !pylons.length) return null;
  const p = pylons.find(x => x.mesh.visible);
  if (p) {
    p.mesh.visible = false;
    return p.localPos.clone();
  }
  const idx = (en._pylonCursor || 0) % pylons.length;
  en._pylonCursor = (idx + 1) % pylons.length;
  return pylons[idx].localPos.clone();
}
function updateControlSurfaces(jetObj, pitchCmd, rollCmd, yawCmd, braking, highG, dt) {
  const cs = jetObj && jetObj.ctrlSurfaces;
  if (!cs) return;
  const k = Math.min(1, dt * 12);
  const lerpA = (obj, axis, target) => { if (obj) obj.rotation[axis] += (target - obj.rotation[axis]) * k; };
  const flap = highG ? 0.18 : 0;
  lerpA(cs.ailL,  'x', clamp(-rollCmd * 0.45 + flap, -0.5, 0.5));
  lerpA(cs.ailR,  'x', clamp( rollCmd * 0.45 + flap, -0.5, 0.5));
  lerpA(cs.stabL, 'x', clamp(-pitchCmd * 0.44 - rollCmd * 0.16, -0.52, 0.46));
  lerpA(cs.stabR, 'x', clamp(-pitchCmd * 0.44 + rollCmd * 0.16, -0.52, 0.46));
  const canardTgt = clamp(pitchCmd * 0.42 + (highG ? 0.16 : 0), -0.42, 0.50);
  lerpA(cs.canardL, 'x', canardTgt);
  lerpA(cs.canardR, 'x', canardTgt);
  const brakeFlare = braking ? 0.16 : 0;
  lerpA(cs.rudL,  'y', clamp(-yawCmd * 0.42 + brakeFlare, -0.48, 0.48));
  lerpA(cs.rudR,  'y', clamp(-yawCmd * 0.42 - brakeFlare, -0.48, 0.48));
  lerpA(cs.rudC,  'y', clamp(-yawCmd * 0.44, -0.48, 0.48));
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
  if (sl.ammo <= 0) { showHit('NO AMMO', '#ff6b6b', 0.5); return; }
  if (w.unguided) {
    if (sl.rails[0] > 0) return;
    sl.ammo--; sl.rails[0] = sl.cdMax;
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
  let readyRail = -1;
  if (w.id === 'msl') {
    readyRail = sl.rails.findIndex(v => v <= 0);
    if (readyRail < 0) return;
  } else {
    if (sl.rails[0] > 0) return;
    readyRail = 0;
  }
  const targets = multiLocks.length ? multiLocks.slice(0, Math.min(w.multi, sl.ammo)) : [null];
  const fwd = getFwd();
  targets.forEach((tgt, idx) => {
    if (sl.ammo <= 0) return;
    sl.ammo--;
    if (w.id === 'msl') {
      if (idx === 0) sl.rails[readyRail] = sl.cdMax;
    } else if (idx === 0) {
      sl.rails[0] = sl.cdMax;
    }
    const { g, flame } = createMissileMesh(w.color, 0xff9d2e, w.id === 'scalp' || w.id === 'neptune' ? 1.3 : 1);
    const localPylon = consumeJetPylon(jetModel, sl.cdMax);
    if (localPylon && jetModel && jetModel.group) {
      if (jetModel.group.updateMatrixWorld) jetModel.group.updateMatrixWorld(true);
      g.position.copy(localPylon.applyMatrix4(jetModel.group.matrixWorld));
    } else {
      g.position.copy(P.pos).addScaledVector(fwd, 6.8).add(new THREE.Vector3((idx - (targets.length - 1) / 2) * 0.7, 0, 0));
    }
    g.lookAt(g.position.clone().add(fwd));
    scene.add(g);
    missiles.push({ mesh: g, flame, dir: fwd.clone(), spd: P.speed, target: tgt, weap: w, age: 0, burn: w.burn, life: 4.5, smokeCd: 0 });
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
    enemies.push({ type: 'FTR', domain: 'AIR', isTgt: true, heavy: false, name: 'Su-30 護航機', mesh: m, hp: 40, maxHp: 40, speed: 92, baseSpeed: 92, yaw: Math.random() * Math.PI * 2, fireCd: 4 + Math.random() * 6, gunCd: 2, tailTime: 0, flareCd: 0, flaresLeft: flrStock, evadeTimer: 0, evadeDir: 1, bfmType: 0, bfmTimer: 0, bfmCd: 0, bfmDir: 1, score: 180 });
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
  enemies.push({ type: 'ACE', domain: 'AIR', isTgt: true, heavy: false, name: '★ Su-35 莫斯科幽靈', mesh: m, hp, maxHp: hp, speed: 126, baseSpeed: 126, yaw: 0, fireCd: 3, gunCd: 1.5, tailTime: 0, flareCd: 0, flaresLeft: flrStock, evadeTimer: 0, evadeDir: 1, bfmType: 0, bfmTimer: 0, bfmCd: 0, bfmDir: 1, score: 900 });
  showRadio('⚠ 敵方王牌頻道', '「基輔幽靈？這片天空只有一個幽靈！」（王牌登場）', false);
  AudioSys.beep(440, 0.22, 'sawtooth', 0.1);
}

function spawnAllies() {
  allies = [];
  const defs = [
    { type: 'WINGMAN', name: '藍盾-1', pos: [-150, 235, 1180], formX: -140, hp: 120, fireCd: 3.5 },
    { type: 'WINGMAN', name: '藍盾-2', pos: [150, 235, 1180], formX: 140, hp: 120, fireCd: 5.0 },
    { type: 'SAM', name: '基輔防空-1', pos: [-180, 0, 220], hp: 100, fireCd: 8.0 },
    { type: 'SAM', name: '基輔防空-2', pos: [520, 0, -240], hp: 100, fireCd: 13.0 }
  ];
  defs.forEach(d => {
    const m = buildAllyMesh(d.type);
    m.position.set(d.pos[0], d.pos[1], d.pos[2]);
    scene.add(m);
    if (d.type === 'WINGMAN') {
      allies.push({
        type: 'WINGMAN', name: d.name, mesh: m, formX: d.formX,
        hp: d.hp, maxHp: d.hp, speed: 108, baseSpeed: 108, yaw: 0,
        state: 'ACTIVE', fireCd: d.fireCd, gunCd: 0.5, flareCd: 0, rtbTimer: 0, smokeCd: 0
      });
    } else {
      allies.push({
        type: 'SAM', name: d.name, mesh: m,
        hp: d.hp, maxHp: d.hp,
        state: 'ACTIVE', fireCd: d.fireCd, repairTimer: 0
      });
    }
  });
}

function damageAlly(ally, dmg) {
  if (!ally || ally.state !== 'ACTIVE') return;
  ally.hp = Math.max(0, ally.hp - dmg);
  spawnPuff(ally.mesh.position, 0xffcc66, 2.2, 0.22, 0.85);
  if (ally.hp > 0) return;
  if (ally.type === 'WINGMAN') {
    ally.state = 'RTB';
    ally.rtbTimer = 0;
    allyRetreatedCount++;
    showRadio('🇺🇦 ' + ally.name, '受損過重，先行返航！(RTB)', true);
  } else {
    ally.state = 'REPAIR';
    ally.repairTimer = 20;
    if (ally.mesh.userData.beacon && ally.mesh.userData.beacon.material) {
      ally.mesh.userData.beacon.material.color.setHex(0xffae42);
    }
    showRadio('🛡️ ' + ally.name, '防空陣地受損，緊急搶修中（20 秒後恢復運作）！', true);
  }
}

function damageEnemyByAlly(en, rawDmg, isMsl, hitPos) {
  if (!en || !enemies.includes(en)) return;
  const nextHp = computeAllyPostHp(en, rawDmg);
  en.hp = nextHp;
  spawnPuff(hitPos || en.mesh.position, isMsl ? 0x7ad8ff : 0x99ecff, isMsl ? 3.0 : 1.4, isMsl ? 0.28 : 0.14, 0.9);
  if (en.hp <= 0) {
    spawnExplosion(en.mesh.position, en.domain === 'GND' ? 1.4 : 1.2);
    scene.remove(en.mesh);
    enemies = enemies.filter(x => x !== en);
    showHit('🔵 友軍摧毀 ' + en.name, '#66ccff', 0.75);
    if (primaryTgt === en) { primaryTgt = null; ensureValidTarget(false); }
  }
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
    if (e.target && e.target.closest && e.target.closest('#radar')) return;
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
    if (e.code === 'KeyM') cycleRadarZoom();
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
    const scale = (r.width / 118) || 1;
    const dx = (t.clientX - (r.left + r.width / 2)) / scale;
    const dy = (t.clientY - (r.top + r.height / 2)) / scale;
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
  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 1, 7000);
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
  P.speed = activeStats.cruiseSpd; P.hp = activeStats.hp; P.maxHp = activeStats.hp;
  P.gunCd = 0; P.flareCd = 0; P.flareActive = 0; P.sonicFx = 0;
  IN.aimYaw = 0; IN.aimPitch = 0; IN.mx = 0; IN.my = 0;
  score = 0; kills = 0; memeScore = activeStats.memeBonus; elapsed = 0;
  radioIdx = 0; radioTimer = 0; hitTimer = 0; aceSpawned = false; convoyCommented = false;
  enemies = []; allies = []; bullets = []; eBullets = []; allyBullets = []; missiles = []; eMissiles = []; allyMissiles = []; flares = []; parts = [];
  allyRetreatedCount = 0; allyTeamBonus = 0;
  radarZoomIdx = 0; hitMarkTimer = 0; closestThreatMsl = null;
  $('dmgSvg').innerHTML = AIRCRAFT[selAc].svg;
  $('dmgBox').className = 'ok';
  initWeaponSlots();
  $('menu').style.display = 'none'; $('end').style.display = 'none';
  $('hud').style.display = 'block'; $('topBtns').style.display = 'flex';
  running = true; paused = false;
  updateUiScale();
  applyCtrlMode();
  init3D();
  preloadMissileModel();
  bindInputs();
  spawnWave();
  spawnAllies();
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

  // 飛控更新 (戰雷滑鼠引導 / 手機搖桿)
  const prevSpd = P.speed;
  const cf = getCornerFactor(P.speed, activeStats);
  const braking = IN.down || IN.brake;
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
  const turnMag = (Math.abs(P.yaw - prevYaw) + Math.abs(P.pitch - prevPitch)) / dt;
  const rollMag = Math.abs(P.roll - prevRoll) / dt;
  const pitchSin = Math.sin(P.pitch);
  if (P.pos.y < 38) { P.pos.y = 38; if (P.pitch < 0) P.pitch = 0.16; if (IN.aimPitch < 0) IN.aimPitch = 0.16; }
  jetModel.group.rotation.order = 'YXZ';
  jetModel.group.rotation.set(P.pitch, P.yaw, P.roll);
  let dYaw = P.yaw - prevYaw;
  while (dYaw > Math.PI) dYaw -= Math.PI * 2;
  while (dYaw < -Math.PI) dYaw += Math.PI * 2;
  const pitchCmd = clamp((P.pitch - prevPitch) / (Math.max(dt, 0.001) * 1.4), -1, 1);
  const rollCmd  = clamp((P.roll - prevRoll) / (Math.max(dt, 0.001) * 2.4) + clamp(P.roll * 0.35, -0.45, 0.45), -1, 1);
  const yawCmd   = clamp(dYaw / (Math.max(dt, 0.001) * 1.6), -1, 1);
  updateControlSurfaces(jetModel, pitchCmd, rollCmd, yawCmd, braking, P.highG, dt);

  // 推力 + 能量機動 + 軟失速 (<400 km/h)
  if (IN.up || IN.boost) P.speed += (activeStats.maxSpd - P.speed) * activeStats.accel * dt;
  else if (braking) P.speed += (55 - P.speed) * 1.1 * dt;
  else P.speed += (activeStats.cruiseSpd - P.speed) * 0.45 * dt;
  P.speed -= pitchSin * 36 * dt;
  P.speed -= (turnMag * 18 + rollMag * 6 + (P.highG ? 24 : 0)) * activeStats.dragMult * dt;
  P.speed = clamp(P.speed, 34, activeStats.maxSpd);

  P.stallWarn = P.speed < 40; // < 400 km/h
  if (P.stallWarn) {
    P.pitch = Math.max(-1.13, P.pitch - 0.32 * dt);
    if (Math.floor(elapsed * 3) !== Math.floor((elapsed - dt) * 3)) AudioSys.playStall();
  }
  $('stallWarn').style.display = P.stallWarn ? 'block' : 'none';
  $('gVig').style.opacity = P.highG ? '0.65' : '0';

  const fwd = getFwd();
  P.pos.addScaledVector(fwd, P.speed * dt);
  if (P.pos.y > 1050) P.pos.y = 1050;
  if (Math.abs(P.pos.x) > 3200 || Math.abs(P.pos.z) > 3200) {
    P.yaw += Math.PI * 0.7 * dt; IN.aimYaw = P.yaw;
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
  const upVec = new THREE.Vector3(0, 1, 0);
  const camDir = focusActive
    ? primaryTgt.mesh.position.clone().sub(P.pos).normalize()
    : mobileMode ? fwd : fwd.clone().lerp(forwardFromEuler(IN.aimYaw, IN.aimPitch), 0.42).normalize();
  const camPos = P.pos.clone().addScaledVector(fwd, -16.5).addScaledVector(upVec, 4.6);
  if (camPos.y < 14) camPos.y = 14;
  camera.position.lerp(camPos, Math.min(1, dt * 10));
  camera.up.lerp(upVec, Math.min(1, dt * 7));
  camera.lookAt(focusActive ? primaryTgt.mesh.position : P.pos.clone().addScaledVector(camDir, 45));
  const targetFov = P.speed > 122.5 ? 68 : 60;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();

  // 武器冷卻與雙掛架獨立裝填
  if (P.gunCd > 0) P.gunCd -= dt;
  if (P.flareCd > 0) P.flareCd -= dt;
  if (P.flareActive > 0) P.flareActive -= dt;
  weaponSlots.forEach(sl => {
    for (let r = 0; r < sl.rails.length; r++) {
      if (sl.rails[r] > 0) sl.rails[r] = Math.max(0, sl.rails[r] - dt);
    }
  });
  const totalGuidedAmmo = weaponSlots.reduce((sum, sl) => sum + (WEAPONS[sl.id].unguided ? 0 : sl.ammo), 0);
  updateJetPylons(jetModel, dt, totalGuidedAmmo);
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
    if (hit || m.life <= 0 || m.mesh.position.y < -2) {
      if (!hit && m.life <= 0) spawnPuff(m.mesh.position, 0xffb347, 1.8, 0.24, 0.85);
      scene.remove(m.mesh); missiles.splice(i, 1);
    }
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
            if (!pm.flareChecked && en.flareCd <= 0 && en.flaresLeft > 0) {
              pm.flareChecked = true;
              if (Math.random() < df.flareChance * activeStats.enemyFlareMult) {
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
    }
    if (en.type === 'TRANS') {
      en.mesh.position.z += en.speed * dt;
      if (en.mesh.position.z > 2200) en.mesh.position.z = -1600;
    } else {
      const toP = P.pos.clone().sub(en.mesh.position), distP = toP.length();
      // 友軍吸引敵方火力：FTR/ACE 可轉火附近活躍僚機或防空陣地
      let aggroTarget = null;
      let bestADist = Infinity;
      for (const a of allies) {
        if (a.state !== 'ACTIVE') continue;
        const ad = en.mesh.position.distanceTo(a.mesh.position);
        if (a.type === 'WINGMAN') {
          const canSwitch = (en.type === 'FTR' && ad < 900 && ad < distP * 0.9) || (en.type === 'ACE' && ad < 420);
          if (canSwitch && ad < bestADist) { bestADist = ad; aggroTarget = a; }
        } else if (a.type === 'SAM' && en.type === 'FTR' && ad < 950 && distP > 1200 && !aggroTarget) {
          bestADist = ad; aggroTarget = a;
        }
      }
      const targetPos = aggroTarget ? aggroTarget.mesh.position : P.pos;
      const toT = targetPos.clone().sub(en.mesh.position), dist = toT.length();
      if (en.bfmCd > 0) en.bfmCd -= dt;
      if (en.bfmTimer > 0) en.bfmTimer -= dt;
      if (!aggroTarget && en.bfmTimer <= 0 && en.bfmCd <= 0 && distP < 420 && (en.type === 'ACE' || diffKey !== 'easy')) {
        en.bfmType = 1 + Math.floor(Math.random() * 4);
        en.bfmTimer = 2.8; en.bfmCd = en.type === 'ACE' ? 4.2 : 6.5; en.bfmDir = Math.random() < 0.5 ? 1 : -1;
        if (en.type === 'ACE') showRadio('⚠ 敵方王牌頻道', ['', '「進入 One-Circle！」', '「高空見！High Yo-Yo！」', '「跟得上我的剪刀機動嗎？」', '「拉開距離再反轉！」'][en.bfmType], false);
      }
      let tSpd = en.baseSpeed;
      if (dist > 1100) tSpd = en.baseSpeed * 1.55;
      else if (en.bfmTimer > 0) tSpd = en.bfmType === 1 ? en.baseSpeed * 0.72 : en.bfmType === 2 ? (en.bfmTimer > 1.4 ? en.baseSpeed * 0.82 : en.baseSpeed * 1.35) : en.bfmType === 3 ? en.baseSpeed * 0.76 : (en.bfmTimer > 1.4 ? en.baseSpeed * 1.7 : en.baseSpeed * 0.9);
      en.speed += (tSpd - en.speed) * Math.min(1, dt * 2.2);
      const tYaw = Math.atan2(-toT.x, -toT.z);
      let dy = tYaw - en.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      if (en.bfmTimer > 0) {
        const k = en.type === 'ACE' ? 1.35 : 1.0;
        if (en.bfmType === 1) { en.yaw += clamp(dy, -2.8 * k * dt, 2.8 * k * dt); en.mesh.rotation.z = clamp(dy * 2, -1.2, 1.2); en.mesh.position.y += clamp((targetPos.y - en.mesh.position.y) * 0.7, -35, 35) * dt; }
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
        en.mesh.position.y = clamp(en.mesh.position.y + clamp((targetPos.y - en.mesh.position.y) * 0.3, -25, 25) * dt, 65, 880);
      }
      const ef = new THREE.Vector3(-Math.sin(en.yaw), 0, -Math.cos(en.yaw));
      en.mesh.position.addScaledVector(ef, en.speed * dt);
      en.mesh.rotation.y = en.yaw;
      const toTDir = toT.clone().normalize();
      en.fireCd -= dt;
      if (en.fireCd <= 0 && dist < 1200 && dist > 220 && ef.dot(toTDir) > 0.7) {
        en.fireCd = df.mslMin + Math.random() * (df.mslMax - df.mslMin);
        const { g, flame } = createMissileMesh(0xff6666, 0xff4422);
        const eLocal = consumeEnemyPylon(en);
        if (eLocal) {
          if (en.mesh.updateMatrixWorld) en.mesh.updateMatrixWorld(true);
          g.position.copy(eLocal.applyMatrix4(en.mesh.matrixWorld));
        } else {
          g.position.copy(en.mesh.position).addScaledVector(ef, 6.5);
        }
        g.lookAt(g.position.clone().add(ef)); scene.add(g);
        eMissiles.push({ mesh: g, flame, dir: ef.clone(), spd: en.speed + 85, age: 0, burn: 2.0, life: 4.5, smokeCd: 0, lost: false, targetAlly: aggroTarget || null });
      }
      // 一般 AI 需持續追尾超過門檻時間才會使用機砲，王牌維持積極開火
      if (!aggroTarget) {
        const toPDir = toTDir;
        if (ef.dot(toPDir) > 0.82 && fwd.dot(toPDir) > 0.45 && dist < 750) {
          en.tailTime = (en.tailTime || 0) + dt;
        } else {
          en.tailTime = Math.max(0, (en.tailTime || 0) - dt * 1.5);
        }
        const tailReq = diffKey === 'hard' ? 1.8 : 2.5;
        const canGun = en.type === 'ACE'
          ? (dist < 680 && ef.dot(toPDir) > 0.9)
          : (en.tailTime >= tailReq && dist < 680 && ef.dot(toPDir) > 0.88);
        if (df.gunEnable && en.gunCd <= 0 && canGun) {
          en.gunCd = en.type === 'ACE' ? 0.18 : 0.42;
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 4.0), new THREE.MeshBasicMaterial({ color: 0xff4a4a }));
          m.position.copy(en.mesh.position).addScaledVector(ef, 6.5);
          const aimP = toPDir.clone();
          if (en.type !== 'ACE') {
            aimP.x += (Math.random() - 0.5) * 0.04;
            aimP.y += (Math.random() - 0.5) * 0.04;
            aimP.z += (Math.random() - 0.5) * 0.04;
            aimP.normalize();
          }
          m.lookAt(m.position.clone().add(aimP)); scene.add(m);
          eBullets.push({ mesh: m, vel: aimP.multiplyScalar(480), life: 1.4 });
        }
      } else {
        en.tailTime = Math.max(0, (en.tailTime || 0) - dt * 1.5);
        if (df.gunEnable && en.gunCd <= 0 && dist < 620 && ef.dot(toTDir) > 0.88) {
          en.gunCd = en.type === 'ACE' ? 0.22 : 0.44;
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 4.0), new THREE.MeshBasicMaterial({ color: 0xff4a4a }));
          m.position.copy(en.mesh.position).addScaledVector(ef, 6.5);
          const aimA = toTDir.clone();
          aimA.x += (Math.random() - 0.5) * 0.035;
          aimA.y += (Math.random() - 0.5) * 0.035;
          aimA.z += (Math.random() - 0.5) * 0.035;
          aimA.normalize();
          m.lookAt(m.position.clone().add(aimA)); scene.add(m);
          eBullets.push({ mesh: m, vel: aimA.multiplyScalar(480), life: 1.4 });
        }
      }
    }
  }

  // 友軍單位 AI（僚機自主掩護＋基輔防空飛彈陣地）
  for (const a of allies) {
    if (a.type === 'SAM') {
      if (a.mesh.userData.radar) a.mesh.userData.radar.rotation.y += dt * (a.state === 'ACTIVE' ? 2.2 : 0.25);
      if (a.state === 'REPAIR') {
        a.repairTimer -= dt;
        if (a.repairTimer <= 0) {
          a.state = 'ACTIVE'; a.hp = a.maxHp; a.repairTimer = 0; a.fireCd = 6.0;
          if (a.mesh.userData.beacon && a.mesh.userData.beacon.material) {
            a.mesh.userData.beacon.material.color.setHex(0x4fd2ff);
          }
          showRadio('🛡️ ' + a.name, '搶修完成，基輔防空飛彈恢復發射！', true);
        }
      } else if (a.state === 'ACTIVE') {
        a.fireCd -= dt;
        const tgt = pickAllyTarget(a, enemies, P.pos, fwd);
        if (tgt && a.fireCd <= 0) {
          a.fireCd = 16 + Math.random() * 6;
          const launchPos = a.mesh.position.clone().add(new THREE.Vector3(0, 12, 0));
          const initDir = tgt.mesh.position.clone().sub(launchPos).normalize().add(new THREE.Vector3(0, 0.45, 0)).normalize();
          const { g, flame } = createMissileMesh(0x52c4ff, 0x9be8ff, 1.25);
          g.position.copy(launchPos); g.lookAt(launchPos.clone().add(initDir)); scene.add(g);
          allyMissiles.push({ mesh: g, flame, dir: initDir, spd: 95, maxSpd: 285, turn: 3.1, target: tgt, dmg: 38, age: 0, burn: 3.0, life: 4.5, smokeCd: 0 });
        }
      }
      continue;
    }

    // WINGMAN
    if (a.state === 'GONE') continue;
    if (a.mesh.userData.flames) {
      a.mesh.userData.flames.forEach(fl => fl.scale.y = 0.75 + (a.speed / 145) * 1.1 + Math.random() * 0.25);
    }
    if (a.state === 'RTB') {
      a.rtbTimer += dt;
      a.smokeCd -= dt;
      if (a.smokeCd <= 0) {
        a.smokeCd = 0.14;
        spawnPuff(a.mesh.position, 0xcad6e2, 1.2, 0.8, 0.48);
      }
      const home = new THREE.Vector3(0, 320, 3600).sub(a.mesh.position);
      const tYaw = Math.atan2(-home.x, -home.z);
      let dy = tYaw - a.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      a.yaw += clamp(dy, -1.6 * dt, 1.6 * dt);
      a.mesh.rotation.z = clamp(dy * 1.1, -0.7, 0.7);
      a.speed = 125;
      const af = new THREE.Vector3(-Math.sin(a.yaw), 0, -Math.cos(a.yaw));
      a.mesh.position.addScaledVector(af, a.speed * dt);
      a.mesh.position.y = clamp(a.mesh.position.y + 18 * dt, 75, 900);
      a.mesh.rotation.y = a.yaw;
      if (a.rtbTimer > 12 || a.mesh.position.z > 2900) {
        scene.remove(a.mesh);
        a.state = 'GONE';
      }
      continue;
    }

    // ACTIVE WINGMAN
    a.fireCd -= dt; a.gunCd -= dt;
    const tgt = pickAllyTarget(a, enemies, P.pos, fwd);
    let goalPos;
    if (tgt) {
      goalPos = tgt.mesh.position;
    } else {
      const right = new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
      goalPos = P.pos.clone().addScaledVector(right, a.formX || 140).addScaledVector(fwd, -40);
    }
    const toG = goalPos.clone().sub(a.mesh.position);
    const dist = toG.length();
    const tYaw = Math.atan2(-toG.x, -toG.z);
    let dy = tYaw - a.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    a.yaw += clamp(dy, -1.65 * dt, 1.65 * dt);
    a.mesh.rotation.z = clamp(dy * 1.25, -0.95, 0.95);
    const tSpd = tgt ? (dist > 950 ? 145 : dist < 280 ? 85 : 112) : clamp(P.speed, 85, 145);
    a.speed += (tSpd - a.speed) * Math.min(1, dt * 2.5);
    const af = new THREE.Vector3(-Math.sin(a.yaw), 0, -Math.cos(a.yaw));
    a.mesh.position.addScaledVector(af, a.speed * dt);
    a.mesh.position.x = clamp(a.mesh.position.x, -3000, 3000);
    a.mesh.position.z = clamp(a.mesh.position.z, -3000, 3000);
    a.mesh.position.y = clamp(a.mesh.position.y + clamp((goalPos.y - a.mesh.position.y) * 0.55, -35, 35) * dt, 75, 900);
    a.mesh.rotation.y = a.yaw;

    if (tgt) {
      const toTDir = toG.clone().normalize();
      if (a.fireCd <= 0 && dist < 1450 && dist > 200 && af.dot(toTDir) > 0.72) {
        a.fireCd = 5.5 + Math.random() * 3.0;
        const { g, flame } = createMissileMesh(0x52c4ff, 0x9be8ff, 1.0);
        const aLocal = consumeEnemyPylon(a);
        if (aLocal) {
          if (a.mesh.updateMatrixWorld) a.mesh.updateMatrixWorld(true);
          g.position.copy(aLocal.applyMatrix4(a.mesh.matrixWorld));
        } else {
          g.position.copy(a.mesh.position).addScaledVector(af, 6.5);
        }
        g.lookAt(g.position.clone().add(af)); scene.add(g);
        allyMissiles.push({ mesh: g, flame, dir: af.clone(), spd: a.speed, maxSpd: 295, turn: 3.2, target: tgt, dmg: 34, age: 0, burn: 2.2, life: 4.5, smokeCd: 0 });
      }
      if (a.gunCd <= 0 && dist < 620 && af.dot(toTDir) > 0.86) {
        a.gunCd = 0.26;
        const bm = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 4.2), new THREE.MeshBasicMaterial({ color: 0x66e0ff }));
        bm.position.copy(a.mesh.position).addScaledVector(af, 6.5);
        bm.lookAt(bm.position.clone().add(toTDir)); scene.add(bm);
        allyBullets.push({ mesh: bm, vel: toTDir.clone().multiplyScalar(560), life: 1.3, dmg: 7 });
      }
    }
  }

  // 友軍飛彈（藍色尾煙）
  for (let i = allyMissiles.length - 1; i >= 0; i--) {
    const m = allyMissiles[i]; m.life -= dt; m.age += dt;
    if (m.burn > 0) {
      m.burn -= dt;
      m.spd = Math.min(m.maxSpd, m.spd + 145 * dt);
      m.smokeCd -= dt;
      if (m.smokeCd <= 0) { m.smokeCd = 0.05; spawnPuff(m.mesh.position, 0x5cc4ff, 0.7, 0.65, 0.52); }
    } else {
      if (m.flame) m.flame.visible = false;
      m.spd = Math.max(140, m.spd - 24 * dt);
    }
    if (m.age > 0.14 && m.target && enemies.includes(m.target)) {
      const toT = m.target.mesh.position.clone().sub(m.mesh.position);
      const dist = toT.length();
      if (m.dir.dot(toT.clone().normalize()) < 0.35) m.target = null;
      else {
        const eFwd = m.target.domain === 'GND' ? new THREE.Vector3(0, 0, 0) : (m.target.type === 'TRANS' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(-Math.sin(m.target.yaw), 0, -Math.cos(m.target.yaw)));
        const lead = m.target.mesh.position.clone().addScaledVector(eFwd, m.target.speed * Math.min(0.75, dist / m.spd));
        const want = lead.sub(m.mesh.position).normalize();
        m.dir.lerp(want, Math.min(1, (m.burn > 0 ? m.turn : m.turn * 0.7) * dt)).normalize();
      }
    }
    m.mesh.position.addScaledVector(m.dir, m.spd * dt);
    m.mesh.lookAt(m.mesh.position.clone().add(m.dir));
    let hit = false;
    for (const en of enemies) {
      const rad = en.type === 'TRANS' ? 18 : en.domain === 'GND' ? 14 : 13;
      if (m.mesh.position.distanceTo(en.mesh.position) < rad) { damageEnemyByAlly(en, m.dmg, true, m.mesh.position); hit = true; break; }
    }
    if (hit || m.life <= 0 || m.mesh.position.y < -2) {
      if (!hit && m.life <= 0) spawnPuff(m.mesh.position, 0x7ad8ff, 1.8, 0.24, 0.85);
      scene.remove(m.mesh); allyMissiles.splice(i, 1);
    }
  }

  // 友軍機砲
  for (let i = allyBullets.length - 1; i >= 0; i--) {
    const b = allyBullets[i]; b.life -= dt;
    b.mesh.position.addScaledVector(b.vel, dt);
    let hit = false;
    for (const en of enemies) {
      const rad = en.type === 'TRANS' ? 14 : en.domain === 'GND' ? 10 : 8.5;
      if (b.mesh.position.distanceTo(en.mesh.position) < rad) { damageEnemyByAlly(en, b.dmg, false, b.mesh.position); hit = true; break; }
    }
    if (hit || b.life <= 0) { scene.remove(b.mesh); allyBullets.splice(i, 1); }
  }

  // 敵方飛彈與子彈 (統一干擾規則: 按 F 100% 脫鎖)
  let alert = false;
  closestThreatMsl = null;
  let closestThreatDist = Infinity;
  for (let i = eMissiles.length - 1; i >= 0; i--) {
    const m = eMissiles[i]; m.life -= dt; m.age += dt;
    if (m.burn > 0) { m.burn -= dt; m.spd = Math.min(310, m.spd + 135 * dt); m.smokeCd -= dt; if (m.smokeCd <= 0) { m.smokeCd = 0.06; spawnPuff(m.mesh.position, 0xffb8a8, 0.6, 0.45, 0.5); } }
    else { m.flame.visible = false; m.spd = Math.max(130, m.spd - 30 * dt); }
    if (m.targetAlly) {
      if (m.targetAlly.state !== 'ACTIVE') m.lost = true;
      const toA = m.targetAlly.mesh.position.clone().sub(m.mesh.position), d = toA.length();
      if (m.age > 0.15 && !m.lost) {
        if (m.dir.dot(toA.clone().normalize()) < 0.4) m.lost = true;
        else m.dir.lerp(toA.normalize(), Math.min(1, (m.burn > 0 ? df.eMslTurn : df.eMslTurn * 0.7) * dt)).normalize();
      }
      m.mesh.position.addScaledVector(m.dir, m.spd * dt); m.mesh.lookAt(m.mesh.position.clone().add(m.dir));
      if (!m.lost && d < 10) { damageAlly(m.targetAlly, 28); spawnExplosion(m.targetAlly.mesh.position, 0.65); scene.remove(m.mesh); eMissiles.splice(i, 1); continue; }
      if (m.life <= 0) { spawnPuff(m.mesh.position, 0xff6b4a, 1.8, 0.24, 0.85); scene.remove(m.mesh); eMissiles.splice(i, 1); }
      continue;
    }
    const toP = P.pos.clone().sub(m.mesh.position), d = toP.length();
    if (m.age > 0.15 && !m.lost) {
      if (P.flareActive > 0 || m.dir.dot(toP.clone().normalize()) < 0.45) m.lost = true;
      else {
        const lead = P.pos.clone().addScaledVector(fwd, P.speed * Math.min(0.7, d / m.spd));
        m.dir.lerp(lead.sub(m.mesh.position).normalize(), Math.min(1, (m.burn > 0 ? df.eMslTurn : df.eMslTurn * 0.7) * dt)).normalize();
      }
    }
    m.mesh.position.addScaledVector(m.dir, m.spd * dt); m.mesh.lookAt(m.mesh.position.clone().add(m.dir));
    if (!m.lost && d < 1200 && d < closestThreatDist) { closestThreatDist = d; closestThreatMsl = m; }
    if (d < 850 && !m.lost) alert = true;
    if (d < 9) { P.hp -= 22; spawnExplosion(P.pos, 0.8); scene.remove(m.mesh); eMissiles.splice(i, 1); if (P.hp <= 0) { endGame(false); return; } continue; }
    if (m.life <= 0) { spawnPuff(m.mesh.position, 0xff6b4a, 1.8, 0.24, 0.85); scene.remove(m.mesh); eMissiles.splice(i, 1); }
  }
  $('warn').style.display = alert ? 'block' : 'none';
  if (alert && Math.floor(elapsed * 4) !== Math.floor((elapsed - dt) * 4)) AudioSys.playAlert();

  for (let i = eBullets.length - 1; i >= 0; i--) {
    const b = eBullets[i]; b.life -= dt; b.mesh.position.addScaledVector(b.vel, dt);
    if (b.mesh.position.distanceTo(P.pos) < 7) { P.hp -= 4; AudioSys.beep(160, 0.08, 'sawtooth', 0.06); scene.remove(b.mesh); eBullets.splice(i, 1); if (P.hp <= 0) { endGame(false); return; } continue; }
    let hitAlly = false;
    for (const a of allies) {
      if (a.state !== 'ACTIVE') continue;
      const rad = a.type === 'SAM' ? 11 : 8;
      if (b.mesh.position.distanceTo(a.mesh.position) < rad) { damageAlly(a, 5); hitAlly = true; break; }
    }
    if (hitAlly || b.life <= 0) { scene.remove(b.mesh); eBullets.splice(i, 1); }
  }

  for (let i = flares.length - 1; i >= 0; i--) { const f = flares[i]; f.life -= dt; f.mesh.position.addScaledVector(f.vel, dt); if (f.life <= 0) { scene.remove(f.mesh); flares.splice(i, 1); } }
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; const k = 1 - p.life / p.max; p.mesh.scale.setScalar(1 + k * 3.5); p.mesh.material.opacity = Math.max(0, (1 - k) * 0.9); if (p.life <= 0) { scene.remove(p.mesh); parts.splice(i, 1); } }
  if (hitTimer > 0) { hitTimer -= dt; if (hitTimer <= 0) $('hitMsg').style.display = 'none'; }
  if (hitMarkTimer > 0) { hitMarkTimer -= dt; if (hitMarkTimer <= 0) $('hitMarker').style.display = 'none'; }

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
  showHitMark(en.hp <= 0 ? '#4dff91' : isMsl ? '#ff9d3b' : '#ffe45c', en.hp <= 0 ? 0.34 : isMsl ? 0.28 : 0.16);
  if (en.hp > 0) {
    showHit(isMsl ? `HIT · -${Math.round(dmg)} [${Math.ceil(en.hp / en.maxHp * 100)}%]` : 'HIT', isMsl ? '#ffaa44' : '#ffe45c', isMsl ? 0.65 : 0.22);
    return;
  }
  showHit(`DESTROYED · ${en.name}`, '#4dff91', 0.95);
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

/* ============ 精煉《Ace Combat 7》軍綠戰術 HUD 繪製函式 ============ */
function drawCompassTape() {
  const cv = $('compassCanvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv._lw || cv.width, H = cv._lh || cv.height, dpr = cv._dpr || 1, cx = W / 2;
  if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const hdg = computeHeadingDeg(P.yaw);
  const pxPerDeg = 3.2;
  const card = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

  ctx.strokeStyle = '#4dff91aa';
  ctx.fillStyle = '#4dff91';
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  const startDeg = Math.floor(hdg - 55);
  const endDeg = Math.ceil(hdg + 55);
  for (let d = startDeg; d <= endDeg; d++) {
    if (d % 5 !== 0) continue;
    const x = cx + (d - hdg) * pxPerDeg;
    if (x < 6 || x > W - 6) continue;
    const norm = ((d % 360) + 360) % 360;
    const major = norm % 15 === 0;
    ctx.beginPath();
    ctx.moveTo(x, H - 1);
    ctx.lineTo(x, H - (major ? 9 : 5));
    ctx.stroke();
    if (major) {
      const lbl = card[norm] || String(norm).padStart(3, '0');
      ctx.fillText(lbl, x, 3);
    }
  }

  // 主目標方位菱形刻度
  if (primaryTgt && enemies.includes(primaryTgt)) {
    const dx = primaryTgt.mesh.position.x - P.pos.x;
    const dz = primaryTgt.mesh.position.z - P.pos.z;
    const tHdg = ((Math.atan2(dx, -dz) * 180 / Math.PI) % 360 + 360) % 360;
    let diff = tHdg - hdg;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    const tx = clamp(cx + diff * pxPerDeg, 10, W - 10);
    ctx.fillStyle = '#ffd54a';
    ctx.beginPath();
    ctx.moveTo(tx, H - 10); ctx.lineTo(tx + 4, H - 6); ctx.lineTo(tx, H - 2); ctx.lineTo(tx - 4, H - 6);
    ctx.closePath(); ctx.fill();
  }

  // 中央指標與數位航向
  ctx.fillStyle = '#04180ddd';
  ctx.fillRect(cx - 17, 0, 34, 14);
  ctx.strokeStyle = '#4dff91';
  ctx.strokeRect(cx - 17, 0.5, 34, 14);
  ctx.fillStyle = '#d8ffe8';
  ctx.font = 'bold 10.5px monospace';
  ctx.fillText(String(Math.round(hdg) % 360).padStart(3, '0'), cx, 2);
  ctx.fillStyle = '#4dff91';
  ctx.beginPath(); ctx.moveTo(cx, H - 1); ctx.lineTo(cx - 4, H - 6); ctx.lineTo(cx + 4, H - 6); ctx.closePath(); ctx.fill();
}

function drawSpeedTape() {
  const cv = $('spdCanvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv._lw || cv.width, H = cv._lh || cv.height, dpr = cv._dpr || 1, cy = H / 2;
  if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const spdKmh = P.speed * 10;
  const pxPerKmh = 0.085;
  const col = spdKmh < 400 ? '#ffae42' : spdKmh >= 1225 ? '#7ce8ff' : '#4dff91';

  // 垂直軸線
  ctx.strokeStyle = '#4dff9155';
  ctx.beginPath(); ctx.moveTo(W - 14, 6); ctx.lineTo(W - 14, H - 6); ctx.stroke();

  // Corner Speed 最佳機動速區綠色指示帶
  const cMinY = clamp(cy - (activeStats.cornerMin * 10 - spdKmh) * pxPerKmh, 6, H - 6);
  const cMaxY = clamp(cy - (activeStats.cornerMax * 10 - spdKmh) * pxPerKmh, 6, H - 6);
  ctx.fillStyle = '#4dff9144';
  ctx.fillRect(W - 14, Math.min(cMinY, cMaxY), 5, Math.abs(cMinY - cMaxY));

  ctx.strokeStyle = '#4dff91aa';
  ctx.fillStyle = '#8ef7b4';
  ctx.font = '9.5px monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const base = Math.floor((spdKmh - 950) / 100) * 100;
  for (let v = base; v <= spdKmh + 950; v += 100) {
    if (v < 0) continue;
    const y = cy - (v - spdKmh) * pxPerKmh;
    if (y < 8 || y > H - 8) continue;
    const major = v % 200 === 0;
    ctx.beginPath(); ctx.moveTo(W - 14, y); ctx.lineTo(W - (major ? 22 : 18), y); ctx.stroke();
    if (major && Math.abs(y - cy) > 18) ctx.fillText(String(v), W - 24, y);
  }

  // 中央讀數框
  ctx.fillStyle = '#04180ddd';
  ctx.fillRect(2, cy - 13, W - 18, 26);
  ctx.strokeStyle = col;
  ctx.strokeRect(2, cy - 13, W - 18, 26);
  ctx.fillStyle = col;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(String(Math.round(spdKmh)), W - 21, cy - 3);
  ctx.font = '8.5px monospace';
  ctx.fillText(`M${(P.speed / 122.5).toFixed(2)}`, W - 21, cy + 7);
}

function drawAltTape() {
  const cv = $('altCanvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv._lw || cv.width, H = cv._lh || cv.height, dpr = cv._dpr || 1, cy = H / 2;
  if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const altM = P.pos.y * 5;
  const pxPerM = 0.042;
  const col = altM < 350 ? '#ffae42' : '#4dff91';

  ctx.strokeStyle = '#4dff9155';
  ctx.beginPath(); ctx.moveTo(14, 6); ctx.lineTo(14, H - 6); ctx.stroke();

  ctx.strokeStyle = '#4dff91aa';
  ctx.fillStyle = '#8ef7b4';
  ctx.font = '9.5px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const base = Math.floor((altM - 2000) / 250) * 250;
  for (let v = base; v <= altM + 2000; v += 250) {
    if (v < 0) continue;
    const y = cy - (v - altM) * pxPerM;
    if (y < 8 || y > H - 8) continue;
    const major = v % 500 === 0;
    ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(major ? 22 : 18, y); ctx.stroke();
    if (major && Math.abs(y - cy) > 18) ctx.fillText(String(v), 24, y);
  }

  ctx.fillStyle = '#04180ddd';
  ctx.fillRect(16, cy - 13, W - 18, 26);
  ctx.strokeStyle = col;
  ctx.strokeRect(16, cy - 13, W - 18, 26);
  ctx.fillStyle = col;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(String(Math.round(altM)), 20, cy - 2);
  ctx.font = '8.5px monospace';
  ctx.fillText('ALT M', 20, cy + 8);
}

function drawTacticalRadar() {
  const cv = $('radarCanvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv._lw || cv.width, H = cv._lh || cv.height, dpr = cv._dpr || 1, cx = W / 2, cy = H / 2, maxR = cx - 6;
  if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const z = RADAR_ZOOMS[radarZoomIdx];
  $('radarZoomTag').textContent = `${z.label} [M]`;
  ctx.clearRect(0, 0, W, H);

  // 距離圈與十字線
  ctx.strokeStyle = '#4dff9133';
  ctx.lineWidth = 1;
  [0.35, 0.7, 1.0].forEach(r => {
    ctx.beginPath(); ctx.arc(cx, cy, maxR * r, 0, Math.PI * 2); ctx.stroke();
  });
  ctx.beginPath(); ctx.moveTo(cx, 6); ctx.lineTo(cx, H - 6); ctx.moveTo(6, cy); ctx.lineTo(W - 6, cy); ctx.stroke();

  // 65° 玩家視野扇形錐 (FOV)
  const halfFov = 32.5 * Math.PI / 180;
  ctx.fillStyle = 'rgba(77,255,145,0.11)';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, maxR, -Math.PI / 2 - halfFov, -Math.PI / 2 + halfFov);
  ctx.closePath();
  ctx.fill();

  const cos = Math.cos(P.yaw), sin = Math.sin(P.yaw);
  const toRadar = (wx, wz) => {
    const dx = wx - P.pos.x, dz = wz - P.pos.z;
    let rx = (dx * cos - dz * sin) / z.scale;
    let ry = (dx * sin + dz * cos) / z.scale;
    const d = Math.hypot(rx, ry);
    if (d > maxR - 2) { rx = rx / d * (maxR - 2); ry = ry / d * (maxR - 2); }
    return { x: cx + rx, y: cy + ry, rawD: d };
  };

  // 友軍 (藍軍朝向三角 / SAM 菱形)
  allies.forEach(a => {
    if (a.state === 'GONE') return;
    const pt = toRadar(a.mesh.position.x, a.mesh.position.z);
    ctx.fillStyle = a.state === 'REPAIR' ? '#ffae42' : a.state === 'RTB' ? '#38b6ff66' : '#38b6ff';
    if (a.type === 'SAM') {
      ctx.beginPath(); ctx.moveTo(pt.x, pt.y - 3.5); ctx.lineTo(pt.x + 3.5, pt.y); ctx.lineTo(pt.x, pt.y + 3.5); ctx.lineTo(pt.x - 3.5, pt.y); ctx.closePath(); ctx.fill();
    } else {
      ctx.save(); ctx.translate(pt.x, pt.y); ctx.rotate(P.yaw - a.yaw);
      ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(3.2, 3); ctx.lineTo(0, 1.5); ctx.lineTo(-3.2, 3); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  });

  // 敵軍 (空中朝向三角 / 地面方塊)
  enemies.forEach(en => {
    const pt = toRadar(en.mesh.position.x, en.mesh.position.z);
    const isPrim = en === primaryTgt;
    ctx.fillStyle = isPrim ? '#ffd54a' : en.isTgt ? '#ff5252' : '#4dff91';
    if (en.domain === 'GND') {
      const s = isPrim ? 6 : 4.5;
      ctx.fillRect(pt.x - s / 2, pt.y - s / 2, s, s);
    } else {
      ctx.save(); ctx.translate(pt.x, pt.y);
      ctx.rotate(P.yaw - (en.type === 'TRANS' ? Math.PI : en.yaw));
      const sz = (isPrim || en.type === 'ACE') ? 4.8 : 3.6;
      ctx.beginPath(); ctx.moveTo(0, -sz); ctx.lineTo(sz * 0.85, sz * 0.85); ctx.lineTo(-sz * 0.85, sz * 0.85); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    if (isPrim) {
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2); ctx.stroke();
    }
  });

  // 友軍與玩家飛彈小點
  ctx.fillStyle = '#7ce8ff';
  allyMissiles.forEach(m => {
    const pt = toRadar(m.mesh.position.x, m.mesh.position.z);
    if (pt.rawD <= maxR) { ctx.beginPath(); ctx.arc(pt.x, pt.y, 1.8, 0, Math.PI * 2); ctx.fill(); }
  });

  // 來襲敵方飛彈 (紅點＋尾跡短線)
  eMissiles.forEach(m => {
    if (m.lost) return;
    const pt = toRadar(m.mesh.position.x, m.mesh.position.z);
    const bx = m.mesh.position.x - m.dir.x * 160;
    const bz = m.mesh.position.z - m.dir.z * 160;
    const tail = toRadar(bx, bz);
    ctx.strokeStyle = m.targetAlly ? '#ff8888aa' : '#ff3b3b';
    ctx.lineWidth = m.targetAlly ? 1 : 1.5;
    ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(pt.x, pt.y); ctx.stroke();
    ctx.fillStyle = m.targetAlly ? '#ff9999' : '#ff2b2b';
    ctx.beginPath(); ctx.arc(pt.x, pt.y, m.targetAlly ? 1.8 : 2.6, 0, Math.PI * 2); ctx.fill();
  });

  // 中心玩家機頭三角
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(cx, cy - 4.5); ctx.lineTo(cx + 3.5, cy + 3.5); ctx.lineTo(cx - 3.5, cy + 3.5); ctx.closePath(); ctx.fill();
}

/* ============ HUD 更新主入口 ============ */
function updateHUD() {
  const tgtLeft = enemies.filter(e => e.isTgt).length;
  $('hHp').textContent = Math.max(0, Math.round(P.hp / P.maxHp * 100));
  $('dmgBox').className = getDamageState(P.hp, P.maxHp);
  $('hLeft').textContent = tgtLeft;
  $('hAlly').textContent = `${allies.filter(a => a.state === 'ACTIVE').length}/${allies.length}`;
  $('hScore').textContent = score;
  $('hMeme').textContent = memeScore;

  // 右下武器欄（標準彈雙掛架獨立進度條＋SP 裝填條＋干擾彈）
  $('wepRack').innerHTML = weaponSlots.map((sl, i) => {
    const w = WEAPONS[sl.id], on = i === curWepIdx;
    const railsHtml = sl.rails.map(cd => {
      const pct = cd > 0 ? Math.round((1 - cd / sl.cdMax) * 100) : 100;
      return `<div class="rbar"><i style="width:${pct}%"></i></div>`;
    }).join('');
    return `<div class="wrow${on ? ' on' : ''}"><span>${on ? '▶ ' : ''}${w.short}</span><b>${sl.ammo}</b><div class="rails">${railsHtml}</div></div>`;
  }).join('') + `<div class="wrow flrrow"><span>FLARE</span><b>${P.flareCd > 0 ? P.flareCd.toFixed(1) + 's' : 'RDY'}</b><div class="wbar"><i style="width:${P.flareCd > 0 ? Math.round((1 - P.flareCd / (5.5 * activeStats.flareCdMult)) * 100) : 100}%"></i></div></div>`;

  // 準星、命中 X Hitmarker、機砲 900m 前置預測圈、邊緣箭頭
  const w = window.innerWidth, h = window.innerHeight, fwd = getFwd();
  const np = P.pos.clone().addScaledVector(fwd, 800).project(camera);
  let chX = w / 2, chY = h / 2;
  if (np.z <= 1) {
    chX = (np.x * 0.5 + 0.5) * w;
    chY = (-np.y * 0.5 + 0.5) * h;
    $('crosshair').style.left = chX + 'px';
    $('crosshair').style.top = chY + 'px';
  }
  const hm = $('hitMarker');
  if (hitMarkTimer > 0) {
    hm.style.display = 'block';
    hm.style.left = chX + 'px';
    hm.style.top = chY + 'px';
    hm.querySelectorAll('line').forEach(l => l.setAttribute('stroke', hitMarkCol));
  } else {
    hm.style.display = 'none';
  }

  if (!mobileMode) {
    const ap = P.pos.clone().addScaledVector(forwardFromEuler(IN.aimYaw, IN.aimPitch), 800).project(camera);
    if (ap.z <= 1) { $('aimDot').style.left = clamp((ap.x * 0.5 + 0.5) * w, 16, w - 16) + 'px'; $('aimDot').style.top = clamp((-ap.y * 0.5 + 0.5) * h, 16, h - 16) + 'px'; }
    $('aimDot').style.display = 'block';
  } else $('aimDot').style.display = 'none';

  // 中央外圈紅色飛彈來襲方向弧
  if (closestThreatMsl) {
    const mv = closestThreatMsl.mesh.position.clone().project(camera);
    const mdx = mv.z > 1 ? -mv.x : mv.x;
    const mdy = mv.z > 1 ? mv.y : -mv.y;
    const deg = Math.atan2(mdy, mdx) * 180 / Math.PI + 90;
    $('mslArc').style.display = 'block';
    $('mslArc').style.transform = `rotate(${deg}deg)`;
  } else {
    $('mslArc').style.display = 'none';
  }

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

  // 分層減噪目標框（主目標／鎖定：完整括弧＋HP條＋距離；其他敵軍／友軍：精簡小菱形／短代號）
  const curW = getCurWeap();
  let html = '';
  let arrowShow = false;
  allies.forEach(a => {
    if (a.state === 'GONE') return;
    const v = a.mesh.position.clone().project(camera);
    const sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
    if (v.z > 1 || sx < 16 || sx > w - 16 || sy < 16 || sy > h - 16) return;
    const cls = ['tbox', 'ally', 'mini', a.state === 'REPAIR' ? 'repair' : a.state === 'RTB' ? 'rtb' : ''].join(' ');
    const stTxt = a.state === 'REPAIR' ? ` [${Math.ceil(a.repairTimer)}s]` : a.state === 'RTB' ? ' [RTB]' : '';
    html += `<div class="${cls}" style="left:${sx}px;top:${sy}px"><span>ALLY${stTxt}</span></div>`;
  });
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
    const locked = multiLocks.includes(en);
    if (isPrim || locked) {
      const dist = Math.round(en.mesh.position.distanceTo(P.pos));
      const hpPct = Math.max(0, Math.min(100, Math.ceil(en.hp / en.maxHp * 100)));
      const cls = ['tbox', 'full', en.isTgt ? 'tgt' : 'sec', isPrim ? 'prim' : '', locked ? 'lock' : '', (en.type === 'TRANS' || en.type === 'ACE') ? 'boss' : ''].join(' ');
      const tag = locked ? 'LOCK ' : (isPrim && !isTargetLegal(curW, en) && !curW.unguided ? 'N/A ' : (en.isTgt ? 'TGT ' : ''));
      html += `<div class="${cls}" data-i="${idx}" onclick="pickTargetByIdx(${idx})" style="left:${sx}px;top:${sy}px"><span>${tag}${en.name}</span><div class="thp"><i style="width:${hpPct}%"></i></div><i>${dist}m</i></div>`;
    } else {
      const cls = ['tbox', 'mini', en.isTgt ? 'tgt' : 'sec'].join(' ');
      const shortTag = en.type === 'ACE' ? 'ACE' : (en.isTgt ? 'TGT' : 'GND');
      html += `<div class="${cls}" data-i="${idx}" onclick="pickTargetByIdx(${idx})" style="left:${sx}px;top:${sy}px"><span>${shortTag}</span></div>`;
    }
  });
  $('targets').innerHTML = html;
  $('tgtArrow').style.display = arrowShow ? 'block' : 'none';

  drawCompassTape();
  drawSpeedTape();
  drawAltTape();
  drawTacticalRadar();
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
  allyTeamBonus = (win && allyRetreatedCount === 0) ? 500 : 0;
  score += allyTeamBonus;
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
  const allyLine = allyTeamBonus > 0
    ? `<br><span style="color:#66ccff">🛡️ 團隊守護獎分：+${allyTeamBonus}（全員未撤離）</span>`
    : (win ? `<br><span style="color:#9ab4d6">友軍返航撤離數：${allyRetreatedCount}</span>` : '');
  $('endStats').innerHTML = `總分：<b>${score}</b> · 擊墜數：<b>${kills}</b> · 迷因值：<b>${memeScore}</b><br>評價：<b>${rank}</b> · 耗時：<b>${elapsed.toFixed(1)} 秒</b>${allyLine}`;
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

window.addEventListener('resize', updateUiScale);
updateUiScale();
renderHangar();
