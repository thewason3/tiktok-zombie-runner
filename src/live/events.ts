export interface LiveEventHandlers {
  onLike: () => void;
  onComment: (username: string) => void;
  onGiftSmall: () => void;
  onGiftMedium: () => void;
  onGiftBig: () => void;
  onReset: () => void;
}

const DEMO_USERS = ['Carlos', 'Valentina', 'ElProfe', 'Luna99', 'MateoTV', 'SofiLive'];
let handlers: LiveEventHandlers | null = null;
let demoIndex = 0;

export function onLike(): void {
  handlers?.onLike();
}

export function onComment(username: string): void {
  handlers?.onComment(username);
}

export function onGiftSmall(): void {
  handlers?.onGiftSmall();
}

export function onGiftMedium(): void {
  handlers?.onGiftMedium();
}

export function onGiftBig(): void {
  handlers?.onGiftBig();
}

export function initLiveEvents(container: HTMLElement, nextHandlers: LiveEventHandlers): void {
  handlers = nextHandlers;

  const panel = document.createElement('div');
  panel.style.cssText =
    'position:absolute;right:8px;bottom:8px;z-index:20;display:flex;flex-direction:column;gap:4px;padding:6px;border-radius:8px;background:rgba(4,7,16,0.78);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(4px);';

  const title = document.createElement('div');
  title.textContent = 'LIVE TEST [P]';
  title.style.cssText = 'font-size:10px;font-weight:800;color:#94a3b8;text-align:center;letter-spacing:0.6px;';
  panel.appendChild(title);

  const nextUser = (): string => DEMO_USERS[demoIndex++ % DEMO_USERS.length];

  const actions: [string, () => void][] = [
    ['1 Like', () => onLike()],
    ['2 Comentario', () => onComment(nextUser())],
    ['3 Regalo Peq.', () => onGiftSmall()],
    ['4 Regalo Med.', () => onGiftMedium()],
    ['5 Regalo Grd.', () => onGiftBig()],
    ['6 Reiniciar', () => handlers?.onReset()],
  ];

  for (const [label, fn] of actions) {
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.style.cssText =
      'padding:4px 7px;border:1px solid rgba(255,255,255,0.2);border-radius:5px;background:rgba(30,41,59,0.85);color:#f8fafc;font-size:10px;font-weight:700;cursor:pointer;text-align:left;';
    btn.onclick = fn;
    panel.appendChild(btn);
  }

  container.appendChild(panel);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP') {
      panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
      return;
    }
    if (e.key === '1') onLike();
    else if (e.key === '2') onComment(nextUser());
    else if (e.key === '3') onGiftSmall();
    else if (e.key === '4') onGiftMedium();
    else if (e.key === '5') onGiftBig();
    else if (e.key === '6') handlers?.onReset();
  });
}
