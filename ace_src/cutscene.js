/* ============ 2D 戰術簡報過場動畫 (Ace Combat 風 + 歐盟概論) ============ */
const Cutscene = {
  timer: null, elapsed: 0, onDone: null,

  playM1(onDone) {
    this.onDone = onDone;
    this.elapsed = 0;
    const ov = $('cutscene');
    ov.style.display = 'flex';
    const cv = $('csCanvas');
    const ctx = cv.getContext('2d');
    const sub = $('csSub');
    const btnDone = $('csDoneBtn');
    btnDone.style.display = 'none';

    const draw = () => {
      const t = this.elapsed;
      const W = cv.width, H = cv.height;
      ctx.fillStyle = '#071224';
      ctx.fillRect(0, 0, W, H);

      // 背景格線
      ctx.strokeStyle = 'rgba(77,155,255,0.12)';
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

      if (t < 4.2) {
        // 幕 1: 戰術地圖 (烏克蘭 -> 布魯塞爾緊急通訊)
        const p = Math.min(1, t / 3.5);
        ctx.fillStyle = '#7fb3ff';
        ctx.font = 'bold 20px "Microsoft JhengHei",monospace';
        ctx.fillText('2022 / 02 / 26–28 · 布魯塞爾緊急戰術連線', 28, 38);

        // 簡化歐洲/烏克蘭地圖輪廓
        ctx.fillStyle = '#142a4a'; ctx.strokeStyle = '#3c6eb8'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(70, 90, 260, 175, 22); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#9fc4ff'; ctx.font = 'bold 14px "Microsoft JhengHei"';
        ctx.fillText('🇪🇺 歐盟 27 國', 150, 118);

        // 歐盟 12 星環
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2 + t * 0.3;
          ctx.fillStyle = '#ffd54a';
          ctx.beginPath(); ctx.arc(200 + Math.cos(a) * 44, 185 + Math.sin(a) * 44, 3.2, 0, Math.PI * 2); ctx.fill();
        }

        // 烏克蘭
        ctx.fillStyle = '#1b3a66'; ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(470, 145); ctx.lineTo(630, 130); ctx.lineTo(680, 195); ctx.lineTo(615, 255); ctx.lineTo(485, 240); ctx.closePath(); ctx.fill(); ctx.stroke();
        const pulse = 10 + Math.sin(t * 7) * 5;
        ctx.fillStyle = 'rgba(255,213,74,0.35)';
        ctx.beginPath(); ctx.arc(560, 175, pulse, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd54a';
        ctx.beginPath(); ctx.arc(560, 175, 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillText('🇺🇦 基輔（領空確保）', 505, 118);

        // 連線箭頭
        const ex = 555 + (245 - 555) * p, ey = 175 + (185 - 175) * p;
        ctx.strokeStyle = '#4dff91'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.moveTo(555, 175); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#4dff91'; ctx.beginPath(); ctx.arc(ex, ey, 5, 0, Math.PI * 2); ctx.fill();
        sub.textContent = '基輔領空守住了！2/28 烏克蘭正式提交歐盟入盟申請，訊號直連布魯塞爾總部。';
      } else if (t < 9.0) {
        // 幕 2: 歐盟理事會緊急表決 + 歐洲和平基金 (EPF)
        const p = Math.min(1, (t - 4.2) / 2.2);
        ctx.fillStyle = '#ffd54a';
        ctx.font = 'bold 20px "Microsoft JhengHei",monospace';
        ctx.fillText('🇪🇺 歐盟理事會緊急表決：一致同意（UNANIMITY）', 28, 38);

        const blocs = [
          { n: '鷹派（波蘭 / 波羅的海）', c: '#4dff91', v: 95 },
          { n: '核心國（德 / 法）', c: '#7fb3ff', v: 82 },
          { n: '疑歐派（匈牙利等）', c: '#ffd54a', v: 64 }
        ];
        blocs.forEach((b, i) => {
          const y = 85 + i * 54;
          ctx.fillStyle = '#d8e8ff'; ctx.font = '14px "Microsoft JhengHei"';
          ctx.fillText(b.n, 36, y);
          ctx.fillStyle = '#0d1b30'; ctx.fillRect(36, y + 8, 440, 22);
          ctx.fillStyle = b.c; ctx.fillRect(36, y + 8, 440 * (b.v / 100) * p, 22);
          if (p > 0.85) { ctx.fillStyle = '#071224'; ctx.font = 'bold 13px "Microsoft JhengHei"'; ctx.fillText('✓ 贊成', 46, y + 24); }
        });

        // 報紙頭條卡
        if (t > 5.8) {
          ctx.save(); ctx.translate(585, 165); ctx.rotate(-0.08);
          ctx.fillStyle = '#f2ede0'; ctx.fillRect(-105, -75, 210, 150);
          ctx.strokeStyle = '#1b2638'; ctx.lineWidth = 3; ctx.strokeRect(-105, -75, 210, 150);
          ctx.fillStyle = '#141c2b'; ctx.font = 'bold 15px "Microsoft JhengHei"';
          ctx.fillText('布魯塞爾日報 · 號外', -76, -42);
          ctx.fillStyle = '#b32d2d'; ctx.font = 'bold 17px "Microsoft JhengHei"';
          ctx.fillText('SWIFT 制裁啟動！', -72, -6);
          ctx.fillStyle = '#1b355e'; ctx.font = 'bold 14px "Microsoft JhengHei"';
          ctx.fillText('歐盟破例動用', -48, 26);
          ctx.fillText('歐洲和平基金 (EPF)', -68, 48);
          ctx.fillText('資助致命性防衛武器！', -72, 68);
          ctx.restore();
        }
        sub.textContent = '歐盟破天荒首度以「歐洲和平基金 (EPF)」資助武器裝備，並同步凍結俄央行資產、踢出部分俄銀 SWIFT！';
      } else {
        // 幕 3: 解鎖戰報
        ctx.fillStyle = '#4dff91';
        ctx.font = 'bold 22px "Microsoft JhengHei",monospace';
        ctx.fillText('✔ 戰報更新：新戰機與武裝已運抵機庫！', 28, 46);

        ctx.fillStyle = '#102442'; ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 2;
        ctx.fillRect(36, 78, W - 72, 185); ctx.strokeRect(36, 78, W - 72, 185);

        ctx.fillStyle = '#ffd54a'; ctx.font = 'bold 20px "Microsoft JhengHei"';
        ctx.fillText('✈ 解鎖重型戰機：Su-27 側衛（極速 2500 km/h · HP 135）', 62, 122);
        ctx.fillStyle = '#d8eeff'; ctx.font = '15px "Microsoft JhengHei"';
        ctx.fillText('• 同時掛載 3 款 SP：海王星反艦飛彈 / 4AAM 多目標防空彈 / 重型火箭夾艙', 62, 162);
        ctx.fillText('• 解鎖歐盟/迷因整備零件（機庫最多裝備 3 格）', 62, 196);
        ctx.fillStyle = '#8fe08f';
        ctx.fillText('• 下一關預告：MISSION 02 · 黑海風暴（旗艦「莫斯科號」Boss 戰）', 62, 232);

        sub.textContent = '整備完成！現在可返回機庫換裝 Su-27 側衛並裝備新解鎖的歐盟零件。';
        btnDone.style.display = 'inline-block';
      }
    };

    draw();
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.elapsed += 0.05;
      draw();
      if (this.elapsed >= 12.2) { clearInterval(this.timer); this.timer = null; btnDone.style.display = 'inline-block'; }
    }, 50);
  },

  finish() {
    clearInterval(this.timer); this.timer = null;
    $('cutscene').style.display = 'none';
    if (this.onDone) this.onDone();
  }
};
