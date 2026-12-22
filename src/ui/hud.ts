export class Hud {
  private readonly root: HTMLDivElement;
  private readonly vignette: HTMLDivElement;
  private readonly distText: HTMLSpanElement;
  private readonly goalBadge: HTMLSpanElement;
  private readonly barFill: HTMLDivElement;
  private readonly heartsEl: HTMLDivElement;
  private readonly alertEl: HTMLDivElement;
  private readonly endOverlay: HTMLDivElement;
  private readonly endTitle: HTMLDivElement;
  private readonly endSub: HTMLDivElement;
  private alertTimeout: number | null = null;
  private flashTimeout: number | null = null;

  constructor(container: HTMLElement, onRestartClick: () => void) {
    this.root = document.createElement('div');
    this.root.style.cssText =
      'position:absolute;inset:0;pointer-events:none;display:flex;flex-direction:column;justify-content:space-between;padding:14px;z-index:10;user-select:none;';

    this.vignette = document.createElement('div');
    this.vignette.style.cssText =
      'position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 70px rgba(0,0,0,0.75);transition:box-shadow 0.2s ease;';

    const top = document.createElement('div');
    top.style.cssText = 'position:relative;display:flex;flex-direction:column;gap:8px;background:rgba(4,8,18,0.68);border:1px solid rgba(255,255,255,0.14);border-radius:12px;padding:10px 12px;backdrop-filter:blur(6px);';

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-weight:900;font-size:13px;letter-spacing:0.4px;';

    const leftCol = document.createElement('div');
    leftCol.style.cssText = 'display:flex;align-items:baseline;gap:6px;';
    this.distText = document.createElement('span');
    this.distText.style.cssText = 'font-size:18px;color:#f8fafc;font-variant-numeric:tabular-nums;';
    this.goalBadge = document.createElement('span');
    this.goalBadge.style.cssText = 'font-size:12px;color:#94a3b8;font-variant-numeric:tabular-nums;';
    leftCol.append(this.distText, this.goalBadge);

    this.heartsEl = document.createElement('div');
    this.heartsEl.style.cssText = 'display:flex;gap:5px;align-items:center;';
    row.append(leftCol, this.heartsEl);

    const barTrack = document.createElement('div');
    barTrack.style.cssText = 'height:9px;width:100%;background:rgba(15,23,42,0.95);border:1px solid rgba(255,255,255,0.18);border-radius:99px;overflow:hidden;';
    this.barFill = document.createElement('div');
    this.barFill.style.cssText = 'height:100%;width:0%;background:linear-gradient(90deg,#ef4444,#f59e0b,#22c55e);box-shadow:0 0 10px rgba(245,158,11,0.6);transition:width 0.08s linear;';
    barTrack.appendChild(this.barFill);

    top.append(row, barTrack);

    this.alertEl = document.createElement('div');
    this.alertEl.style.cssText =
      'align-self:center;margin-top:6px;padding:8px 14px;border-radius:9px;background:rgba(185,28,28,0.92);border:1px solid rgba(255,255,255,0.28);color:#fff;font-weight:800;font-size:12.5px;letter-spacing:0.3px;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,0.65);opacity:0;transform:translateY(-8px) scale(0.96);transition:opacity 0.16s,transform 0.16s;';

    const topWrap = document.createElement('div');
    topWrap.style.cssText = 'display:flex;flex-direction:column;';
    topWrap.append(top, this.alertEl);

    const hint = document.createElement('div');
    hint.textContent = 'A / D Carril · ESPACIO Saltar · S Deslizar';
    hint.style.cssText = 'align-self:flex-start;font-size:10px;font-weight:700;color:rgba(203,213,225,0.72);background:rgba(4,8,18,0.6);padding:4px 8px;border-radius:6px;border:1px solid rgba(255,255,255,0.1);';

    this.endOverlay = document.createElement('div');
    this.endOverlay.style.cssText =
      'position:absolute;inset:0;background:rgba(2,5,14,0.86);backdrop-filter:blur(6px);display:none;flex-direction:column;align-items:center;justify-content:center;gap:12px;pointer-events:auto;text-align:center;padding:24px;z-index:25;';

    this.endTitle = document.createElement('div');
    this.endTitle.style.cssText = 'font-size:28px;font-weight:900;letter-spacing:1px;text-shadow:0 4px 18px rgba(0,0,0,0.8);';
    this.endSub = document.createElement('div');
    this.endSub.style.cssText = 'font-size:14px;color:#cbd5e1;max-width:260px;line-height:1.4;';

    const retryBtn = document.createElement('button');
    retryBtn.textContent = 'NUEVA CARRERA [6]';
    retryBtn.style.cssText =
      'margin-top:10px;padding:11px 22px;border:1px solid rgba(255,255,255,0.25);border-radius:9px;background:linear-gradient(135deg,#ef4444,#b91c1c);color:#fff;font-weight:900;font-size:13px;letter-spacing:0.6px;cursor:pointer;box-shadow:0 6px 20px rgba(239,68,68,0.45);';
    retryBtn.onclick = onRestartClick;

    this.endOverlay.append(this.endTitle, this.endSub, retryBtn);
    this.root.append(this.vignette, topWrap, hint, this.endOverlay);
    container.appendChild(this.root);
    this.update(0, 1000, 3, 3);
  }

  public update(distance: number, goal: number, lives: number, maxLives: number): void {
    const shownDist = Math.min(Math.floor(distance), Math.floor(goal));
    const pct = Math.min(100, Math.max(0, (distance / goal) * 100));
    this.distText.textContent = `${shownDist.toLocaleString('en-US')}m`;
    this.goalBadge.textContent = `/ ${Math.floor(goal).toLocaleString('en-US')}m META`;
    this.barFill.style.width = `${pct.toFixed(1)}%`;

    this.heartsEl.innerHTML = '';
    for (let i = 0; i < maxLives; i++) {
      const pip = document.createElement('span');
      const alive = i < lives;
      pip.style.cssText = `width:18px;height:11px;border-radius:3px;border:1px solid ${alive ? '#fca5a5' : 'rgba(255,255,255,0.2)'};background:${alive ? 'linear-gradient(180deg,#ef4444,#991b1b)' : 'rgba(255,255,255,0.08)'};box-shadow:${alive ? '0 0 8px rgba(239,68,68,0.6)' : 'none'};`;
      this.heartsEl.appendChild(pip);
    }
  }

  public flashDamage(): void {
    this.vignette.style.boxShadow = 'inset 0 0 95px rgba(220,38,38,0.88)';
    if (this.flashTimeout !== null) window.clearTimeout(this.flashTimeout);
    this.flashTimeout = window.setTimeout(() => {
      this.vignette.style.boxShadow = 'inset 0 0 70px rgba(0,0,0,0.75)';
    }, 320);
  }

  public showAlert(message: string, durationMs = 2000): void {
    this.alertEl.textContent = message;
    this.alertEl.style.opacity = '1';
    this.alertEl.style.transform = 'translateY(0) scale(1)';
    if (this.alertTimeout !== null) window.clearTimeout(this.alertTimeout);
    this.alertTimeout = window.setTimeout(() => {
      this.alertEl.style.opacity = '0';
      this.alertEl.style.transform = 'translateY(-8px) scale(0.96)';
    }, durationMs);
  }

  public showEnd(victory: boolean, distance: number): void {
    this.endOverlay.style.display = 'flex';
    this.endTitle.textContent = victory ? '¡ZONA DE EVACUACIÓN!' : 'DEVORADO POR LA HORDA';
    this.endTitle.style.color = victory ? '#22c55e' : '#ef4444';
    this.endSub.textContent = victory
      ? 'Cruzaste el bloqueo nocturno y sobreviviste al chat en vivo.'
      : `Caíste a los ${Math.floor(distance).toLocaleString('en-US')}m. El chat frenó tu escape.`;
  }

  public hideEnd(): void {
    this.endOverlay.style.display = 'none';
  }
}
