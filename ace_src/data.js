/* ============ 靜態資料:戰機、武器、零件、難度、無線電 ============ */
const AIRCRAFT = {
  mig29: {
    id: 'mig29', name: 'MiG-29 支點', tag: '均衡入門 · 初始可用', unlockMission: 0,
    maxSpd: 221.5, cruiseSpd: 112, accel: 0.44, cornerMin: 85, cornerMax: 115,
    turn: 1.85, roll: 2.2, dragMult: 1.0, hp: 100, stdAmmo: 40,
    sps: ['r77', 'lagm'], spNote: '同時攜帶 2 款 SP',
    bars: { spd: 76, acc: 70, mob: 76, arm: 62, aa: 72, ag: 66 },
    svg: `<svg viewBox="0 0 120 80"><polygon points="60,4 66,24 72,38 106,54 106,60 72,56 70,70 82,76 66,74 62,64 58,64 54,74 38,76 50,70 48,56 14,60 14,54 48,38 54,24" fill="#5da0ff" stroke="#d8eeff" stroke-width="1.2"/><ellipse cx="60" cy="24" rx="3.2" ry="9" fill="#ffd54a" opacity=".9"/><line x1="54" y1="64" x2="54" y2="75" stroke="#ff9d2e" stroke-width="2.5"/><line x1="66" y1="64" x2="66" y2="75" stroke="#ff9d2e" stroke-width="2.5"/></svg>`
  },
  su27: {
    id: 'su27', name: 'Su-27 側衛', tag: '重型戰機 · M1 過關解鎖', unlockMission: 1,
    maxSpd: 250.0, cruiseSpd: 118, accel: 0.50, cornerMin: 90, cornerMax: 125,
    turn: 1.62, roll: 1.85, dragMult: 0.78, hp: 135, stdAmmo: 50,
    sps: ['neptune', 'aam4', 'rkt'], spNote: '重型同時攜帶 3 款 SP',
    bars: { spd: 96, acc: 78, mob: 66, arm: 94, aa: 86, ag: 88 },
    svg: `<svg viewBox="0 0 120 80"><polygon points="60,2 64,20 71,34 112,50 112,56 74,54 74,66 88,75 68,72 64,62 60,72 56,62 52,72 32,75 46,66 46,54 8,56 8,50 49,34 56,20" fill="#4f83d6" stroke="#d8eeff" stroke-width="1.2"/><ellipse cx="60" cy="20" rx="3" ry="8.5" fill="#ffd54a" opacity=".9"/><line x1="53" y1="62" x2="53" y2="76" stroke="#ff9d2e" stroke-width="2.8"/><line x1="67" y1="62" x2="67" y2="76" stroke="#ff9d2e" stroke-width="2.8"/></svg>`
  },
  f16: {
    id: 'f16', name: 'F-16AM 戰隼', tag: '敏捷多用途 · M3 過關解鎖', unlockMission: 3,
    maxSpd: 212.0, cruiseSpd: 112, accel: 0.64, cornerMin: 78, cornerMax: 110,
    turn: 2.15, roll: 2.8, dragMult: 0.92, hp: 95, stdAmmo: 44,
    sps: ['aim120', 'agm4'], spNote: '同時攜帶 2 款 SP',
    bars: { spd: 72, acc: 96, mob: 92, arm: 58, aa: 90, ag: 84 },
    svg: `<svg viewBox="0 0 120 80"><polygon points="60,6 65,24 68,36 102,48 102,55 68,53 67,62 80,72 64,69 60,65 56,69 40,72 53,62 52,53 18,55 18,48 52,36 55,24" fill="#6d92c4" stroke="#e4f2ff" stroke-width="1.2"/><ellipse cx="60" cy="23" rx="3.4" ry="8.5" fill="#7be0ff" opacity=".9"/><line x1="60" y1="65" x2="60" y2="76" stroke="#ff9d2e" stroke-width="3.2"/></svg>`
  },
  rafale: {
    id: 'rafale', name: 'Rafale 法國陣風', tag: '頂級全能 · M4 過關解鎖', unlockMission: 4,
    maxSpd: 215.0, cruiseSpd: 114, accel: 0.58, cornerMin: 70, cornerMax: 115,
    turn: 2.30, roll: 2.6, dragMult: 0.85, hp: 120, stdAmmo: 52,
    sps: ['scalp', 'mica'], spNote: '可帶 3 款（第 3 掛點待定預留）',
    bars: { spd: 75, acc: 88, mob: 98, arm: 82, aa: 92, ag: 94 },
    svg: `<svg viewBox="0 0 120 80"><polygon points="60,4 65,22 76,26 76,30 67,31 104,58 104,64 68,62 64,68 56,68 52,62 16,64 16,58 53,31 44,30 44,26 55,22" fill="#7aa0d8" stroke="#f0f7ff" stroke-width="1.2"/><ellipse cx="60" cy="21" rx="3" ry="8" fill="#ffd54a" opacity=".9"/><line x1="55" y1="66" x2="55" y2="76" stroke="#ff9d2e" stroke-width="2.5"/><line x1="65" y1="66" x2="65" y2="76" stroke="#ff9d2e" stroke-width="2.5"/></svg>`
  }
};
const AIRCRAFT_ORDER = ['mig29', 'su27', 'f16', 'rafale'];

const WEAPONS = {
  msl:     { id: 'msl',     name: 'AIM-9L 標準彈', short: 'MSL',     domain: 'ALL', range: 3600, cone: 0.88, dmg: 55,  heavyMult: 0.5, burn: 2.2, maxSpd: 306, turn: 3.8, multi: 1, cd: 4.2, railMax: 2, color: 0xf0f4f8 },
  r77:     { id: 'r77',     name: 'R-77 中距彈',   short: 'R-77',    domain: 'AIR', ammo: 8,  range: 4400, cone: 0.89, dmg: 65,  burn: 2.6, maxSpd: 335, turn: 3.6, multi: 1, cd: 3.5, color: 0x7fd8ff },
  lagm:    { id: 'lagm',    name: '長距離空地彈',  short: 'LAGM',    domain: 'GND', ammo: 6,  range: 4600, cone: 0.86, dmg: 165, burn: 2.8, maxSpd: 295, turn: 3.2, multi: 1, cd: 4.0, color: 0xffd54a },
  neptune: { id: 'neptune', name: '海王星反艦彈',  short: 'ASM',     domain: 'GND', ammo: 6,  range: 4800, cone: 0.86, dmg: 195, burn: 3.0, maxSpd: 280, turn: 2.8, multi: 1, cd: 4.2, color: 0xffa64d },
  aam4:    { id: 'aam4',    name: '4AAM 多目標彈', short: '4AAM',    domain: 'AIR', ammo: 12, range: 4200, cone: 0.84, dmg: 55,  burn: 2.4, maxSpd: 320, turn: 3.6, multi: 4, cd: 4.5, color: 0x62f5a8 },
  rkt:     { id: 'rkt',     name: '重型火箭夾艙',  short: 'RKT',     domain: 'UN',  ammo: 8,  unguided: true, dmg: 45, salvo: 6, cd: 2.2, color: 0xffe066 },
  aim120:  { id: 'aim120',  name: 'AIM-120 中距彈', short: 'AMRAAM', domain: 'AIR', ammo: 10, range: 5200, cone: 0.88, dmg: 70,  burn: 2.8, maxSpd: 350, turn: 3.8, multi: 1, cd: 3.6, color: 0xb8e6ff },
  agm4:    { id: 'agm4',    name: '4AGM 四目標對地', short: '4AGM',  domain: 'GND', ammo: 12, range: 4200, cone: 0.82, dmg: 150, burn: 2.4, maxSpd: 290, turn: 3.4, multi: 4, cd: 4.5, color: 0xffb84d },
  scalp:   { id: 'scalp',   name: 'SCALP 巡弋飛彈', short: 'SCALP',  domain: 'GND', ammo: 4,  range: 5600, cone: 0.85, dmg: 240, burn: 3.2, maxSpd: 285, turn: 2.6, multi: 1, cd: 5.5, color: 0xd0e2ff },
  mica:    { id: 'mica',    name: 'MICA 高機動彈', short: 'MICA',    domain: 'AIR', ammo: 10, range: 3800, cone: 0.78, dmg: 60,  burn: 2.3, maxSpd: 325, turn: 4.8, multi: 1, cd: 3.2, color: 0x9cf0ff }
};

const PARTS = [
  { id: 'helmets',     name: '德國 5000 頂頭盔裝甲板', desc: '裝甲 HP +25% · 迷因 +1',         fx: { hpMult: 1.25, meme: 1 },                            bars: { arm: 18 } },
  { id: 'euChip',      name: '歐盟高階晶片尋標器',     desc: '鎖定距 +20% · 尋標錐加寬 · 追蹤強化', fx: { lockRangeMult: 1.2, coneBonus: 0.04, mslTurnMult: 1.2 }, bars: { aa: 12, ag: 10 } },
  { id: 'plRack',      name: '波蘭邊境快拆掛架',       desc: '全部飛彈裝填冷卻 −25%',         fx: { cdMult: 0.75 },                                     bars: { aa: 10, ag: 10 } },
  { id: 'repower',     name: 'REPowerEU 合成燃油',     desc: '加力加速 +25% · 機動掉速 −22%', fx: { accelMult: 1.25, dragMult: 0.78 },                  bars: { spd: 8, acc: 16 } },
  { id: 'chaffPod',    name: '加強型誘餌彈莢艙',       desc: '干擾彈冷卻時間減半',             fx: { flareCdMult: 0.5 },                                 bars: { arm: 10 } },
  { id: 'euSpeaker',   name: '歐盟議會擴音器',         desc: '擊墜分數 +35% · 迷因 +1',       fx: { scoreMult: 1.35, meme: 1 },                         bars: { aa: 6 } },
  { id: 'canardKit',   name: '歐洲航電飛控晶片',       desc: '轉彎與滾轉角速度 +15%',          fx: { turnMult: 1.15 },                                   bars: { mob: 14 } },
  { id: 'sanctionKit', name: '歐盟晶片禁運協同',       desc: '敵機熱焰彈成功誘騙率 −45%',      fx: { enemyFlareMult: 0.55 },                             bars: { aa: 10 } }
];

const DIFFS = {
  easy:   { n: '簡單', flareChance: 0,    flareCd: 99,  flares: 0, evadeStr: 0.15, mslMin: 11,  mslMax: 15,  eMslTurn: 1.6, gunEnable: false, hasAce: false },
  normal: { n: '普通', flareChance: 0.10, flareCd: 14,  flares: 2, evadeStr: 0.65, mslMin: 7,   mslMax: 11,  eMslTurn: 2.2, gunEnable: true,  hasAce: true  },
  hard:   { n: '困難', flareChance: 0.35, flareCd: 8.5, flares: 4, evadeStr: 1.15, mslMin: 4.5, mslMax: 7.5, eMslTurn: 2.8, gunEnable: true,  hasAce: true  }
};

const M1_RADIO = [
  { t: 2,  spk: 'AWACS 布魯塞爾-1', eu: 1, txt: '基輔幽靈，這裡是布魯塞爾一號。清除全部紅框 TGT 空中目標即可確保領空！按 Tab 切換目標、Q 切換特武。' },
  { t: 5,  spk: '🇺🇦 藍盾-1（僚機）', eu: 1, txt: '藍盾小隊兩架 MiG-29 已進入掩護空域，基輔防空陣地同步上線！我們會幫你盯緊六點鐘方向。' },
  { t: 9,  spk: '🇩🇪 德國後勤部', eu: 1, txt: '通知：你們申請的 5000 頂頭盔已獲批准，正在填寫海關表格第 42 頁。' },
  { t: 19, spk: '🇵🇱 波蘭隊友', eu: 1, txt: '我們把幾架「報廢零件」停在邊境森林了，風吹一吹說不定就能飛起來，別問我。' },
  { t: 31, spk: '🛣 偵察頻道', eu: 0, txt: '北邊公路發現一支長達 64 公里的補給車隊卡在原地！用空地彈掃過去可以賺加分。' },
  { t: 44, spk: '🇭🇺 匈牙利代表', eu: 1, txt: '這項攔截行動不符合我們的程序……（無線電訊號中斷，前往喝咖啡中）' },
  { t: 58, spk: '📡 蛇島頻道', eu: 0, txt: '這裡是蛇島守軍。對方要我們投降，我們禮貌地請他們自己找路回去。' },
  { t: 74, spk: 'AWACS 布魯塞爾-1', eu: 1, txt: '歐盟已召開緊急峰會討論 SWIFT 制裁與歐洲和平基金（EPF），繼續撐住基輔空域！' }
];
