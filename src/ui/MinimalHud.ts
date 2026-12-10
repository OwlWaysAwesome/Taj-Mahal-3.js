import type { CameraPresetId, ExplorerMode } from '../controls/ExplorerController';

export interface HudCallbacks {
  onTimeOfDayChange(t: number, immediateIbl: boolean): void;
  onModeChange(mode: ExplorerMode): void;
  onPresetClick(preset: CameraPresetId): void;
  onQualityChange(q: number): void;
  onAudioToggle(): Promise<boolean>;
}

export interface DebugTelemetry {
  gpu: string;
  sceneCalls: number;
  totalCalls: number;
  triangles: number;
  fps: number;
  frameMs: number;
  quality: number;
}

export interface MinimalHudHandle {
  setVisible(visible: boolean): void;
  isVisible(): boolean;
  syncTimeOfDay(t: number, phaseLabel: string): void;
  syncMode(mode: ExplorerMode): void;
  syncQuality(q: number): void;
  updateDebug(info: DebugTelemetry): void;
  dispose(): void;
}

export function createMinimalHud(
  callbacks: HudCallbacks,
  opts: {
    initialT: number;
    initialPhaseLabel: string;
    initialMode: ExplorerMode;
    initialQuality: number;
    startHidden: boolean;
    showDebug: boolean;
  },
): MinimalHudHandle {
  let visible = !opts.startHidden;

  const root = document.createElement('div');
  root.className = 'taj-hud-root';
  if (!visible) root.classList.add('is-hidden');

  // Subtle top-left editorial monument wordmark (max two fonts, zero slashes or em dashes)
  const titleBadge = document.createElement('div');
  titleBadge.className = 'taj-title-badge';
  titleBadge.innerHTML = `<span class="taj-title-main">Taj Mahal</span><span class="taj-title-sub">Agra</span>`;
  root.appendChild(titleBadge);

  // Optional ?debug telemetry card
  const debugCard = document.createElement('div');
  debugCard.className = 'taj-debug-card';
  if (!opts.showDebug) debugCard.style.display = 'none';
  root.appendChild(debugCard);

  // Subtle keybind hint bar above pill
  const hint = document.createElement('div');
  hint.className = 'taj-hint';
  hint.textContent = 'WASD Move   Drag Look   F Drone   H Hide UI';
  root.appendChild(hint);

  // Main bottom frosted-glass pill
  const pill = document.createElement('div');
  pill.className = 'taj-hud-pill';
  root.appendChild(pill);

  // 1) Time-of-Day slider & phase label
  const todGroup = document.createElement('div');
  todGroup.className = 'taj-group taj-tod-group';

  const todHeader = document.createElement('div');
  todHeader.className = 'taj-tod-header';
  const todTitle = document.createElement('span');
  todTitle.className = 'taj-label';
  todTitle.textContent = 'Sky';
  const todPhase = document.createElement('span');
  todPhase.className = 'taj-phase';
  todPhase.textContent = opts.initialPhaseLabel;
  todHeader.append(todTitle, todPhase);

  const todSlider = document.createElement('input');
  todSlider.type = 'range';
  todSlider.min = '0';
  todSlider.max = '1';
  todSlider.step = '0.005';
  todSlider.value = String(opts.initialT);
  todSlider.className = 'taj-slider';
  todSlider.setAttribute('aria-label', 'Time of Day');
  todSlider.addEventListener('input', () => {
    callbacks.onTimeOfDayChange(parseFloat(todSlider.value), false);
  });
  todSlider.addEventListener('change', () => {
    callbacks.onTimeOfDayChange(parseFloat(todSlider.value), true);
  });

  todGroup.append(todHeader, todSlider);
  pill.appendChild(todGroup);

  const makeDivider = (): HTMLDivElement => {
    const d = document.createElement('div');
    d.className = 'taj-divider';
    return d;
  };

  pill.appendChild(makeDivider());

  // 2) Walk, Drone, Demo mode toggles
  const modeGroup = document.createElement('div');
  modeGroup.className = 'taj-group';
  const modeButtons = new Map<ExplorerMode, HTMLButtonElement>();
  const modeItems: Array<{ id: ExplorerMode; label: string }> = [
    { id: 'walk', label: 'Walk' },
    { id: 'drone', label: 'Drone' },
    { id: 'demo', label: 'Demo' },
  ];
  for (const item of modeItems) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'taj-btn';
    btn.textContent = item.label;
    if (item.id === opts.initialMode) btn.classList.add('is-active');
    btn.addEventListener('click', () => callbacks.onModeChange(item.id));
    modeButtons.set(item.id, btn);
    modeGroup.appendChild(btn);
  }
  pill.appendChild(modeGroup);

  pill.appendChild(makeDivider());

  // 3) Camera presets
  const camGroup = document.createElement('div');
  camGroup.className = 'taj-group';
  const presets: Array<{ id: CameraPresetId; label: string }> = [
    { id: 'wide', label: 'Gate' },
    { id: 'hero', label: 'Hero' },
    { id: 'closeup', label: 'Arch' },
    { id: 'detail', label: 'Detail' },
    { id: 'seam', label: 'Seam' },
    { id: 'interior', label: 'Chamber' },
  ];
  for (const p of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'taj-btn';
    btn.textContent = p.label;
    btn.addEventListener('click', () => callbacks.onPresetClick(p.id));
    camGroup.appendChild(btn);
  }
  pill.appendChild(camGroup);

  pill.appendChild(makeDivider());

  // 4) Quality tier selector
  const qualGroup = document.createElement('div');
  qualGroup.className = 'taj-group';
  const qualButtons = new Map<number, HTMLButtonElement>();
  const qualLabels = ['Low', 'Med', 'High', 'Ultra'];
  qualLabels.forEach((label, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'taj-btn taj-btn-sm';
    btn.textContent = label;
    if (idx === opts.initialQuality) btn.classList.add('is-active');
    btn.addEventListener('click', () => callbacks.onQualityChange(idx));
    qualButtons.set(idx, btn);
    qualGroup.appendChild(btn);
  });
  pill.appendChild(qualGroup);

  pill.appendChild(makeDivider());

  // 5) Audio toggle
  const audioBtn = document.createElement('button');
  audioBtn.type = 'button';
  audioBtn.className = 'taj-btn taj-audio-btn';
  audioBtn.textContent = 'Audio Off';
  audioBtn.addEventListener('click', async () => {
    const active = await callbacks.onAudioToggle();
    audioBtn.textContent = active ? 'Audio On' : 'Audio Off';
    audioBtn.classList.toggle('is-active', active);
  });
  pill.appendChild(audioBtn);

  document.body.appendChild(root);

  function setVisible(next: boolean): void {
    visible = next;
    root.classList.toggle('is-hidden', !visible);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'KeyH') {
      e.preventDefault();
      setVisible(!visible);
    }
  }
  window.addEventListener('keydown', onKeyDown);

  return {
    setVisible,
    isVisible: () => visible,
    syncTimeOfDay(t: number, phaseLabel: string) {
      if (document.activeElement !== todSlider) {
        todSlider.value = t.toFixed(3);
      }
      todPhase.textContent = phaseLabel;
    },
    syncMode(mode: ExplorerMode) {
      for (const [id, btn] of modeButtons) {
        btn.classList.toggle('is-active', id === mode);
      }
    },
    syncQuality(q: number) {
      for (const [idx, btn] of qualButtons) {
        btn.classList.toggle('is-active', idx === q);
      }
    },
    updateDebug(info: DebugTelemetry) {
      if (!opts.showDebug) return;
      debugCard.innerHTML = [
        `<div><strong>GPU</strong> ${info.gpu}</div>`,
        `<div><strong>Calls</strong> ${info.totalCalls} total (${info.sceneCalls} main)</div>`,
        `<div><strong>Triangles</strong> ${(info.triangles / 1000).toFixed(1)}k</div>`,
        `<div><strong>Frame</strong> ${info.fps.toFixed(1)} fps  ${info.frameMs.toFixed(1)} ms  Q${info.quality}</div>`,
      ].join('');
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      root.remove();
    },
  };
}
