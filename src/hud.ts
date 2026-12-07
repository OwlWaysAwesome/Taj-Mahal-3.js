import { CamPresetId, QUALITY_CONFIGS, QualityTier } from './config';
import { ControlMode } from './controls';

export interface HudCallbacks {
  onTimeChange: (t: number) => void;
  onModeToggle: (mode: ControlMode) => void;
  onPresetSelect: (id: CamPresetId) => void;
  onQualityChange: (q: QualityTier) => void;
  onAudioToggle: () => boolean;
}

function getPhaseLabel(t: number): string {
  if (t < 0.22) return 'Agra Dawn';
  if (t < 0.56) return 'High Sun';
  if (t < 0.84) return 'Golden Dusk';
  return 'Moonlight';
}

export class MinimalHud {
  private readonly root: HTMLElement;
  private readonly pillEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly debugEl: HTMLElement;
  private readonly timeSlider: HTMLInputElement;
  private readonly timeLabel: HTMLElement;
  private readonly modeButtons: Record<'walk' | 'drone', HTMLButtonElement>;
  private readonly presetButtons: Partial<Record<CamPresetId | 'demo', HTMLButtonElement>> = {};
  private readonly qualityButtons: Record<QualityTier, HTMLButtonElement>;
  private readonly audioButton: HTMLButtonElement;

  private hidden = false;

  constructor(
    mount: HTMLElement,
    initialT: number,
    initialQ: QualityTier,
    initialMode: ControlMode,
    showDebug: boolean,
    startHidden: boolean,
    cb: HudCallbacks
  ) {
    this.root = mount;
    this.hidden = startHidden;

    // Minimal editorial monument title (top-left, fades gently when H pressed)
    this.titleEl = document.createElement('div');
    this.titleEl.className = 'taj-title';
    this.titleEl.innerHTML = `<div class="taj-title-main">The Taj Mahal</div><div class="taj-title-sub">Agra</div>`;
    this.root.appendChild(this.titleEl);

    // Subtle key hint badge (top-right)
    this.hintEl = document.createElement('div');
    this.hintEl.className = 'taj-hint';
    this.hintEl.textContent = 'WASD Move   Drag Look   F Drone   H Hide UI';
    this.root.appendChild(this.hintEl);

    // Optional ?debug telemetry card
    this.debugEl = document.createElement('pre');
    this.debugEl.className = 'taj-debug';
    this.debugEl.style.display = showDebug ? 'block' : 'none';
    this.root.appendChild(this.debugEl);

    // Dark frosted-glass bottom pill (no slash characters or em dashes in any label)
    this.pillEl = document.createElement('div');
    this.pillEl.className = 'taj-pill';

    // 1. Time-of-Day slider section
    const todGroup = document.createElement('div');
    todGroup.className = 'pill-section pill-tod';
    this.timeLabel = document.createElement('span');
    this.timeLabel.className = 'pill-label';
    this.timeLabel.textContent = getPhaseLabel(initialT);
    this.timeSlider = document.createElement('input');
    this.timeSlider.type = 'range';
    this.timeSlider.min = '0';
    this.timeSlider.max = '1';
    this.timeSlider.step = '0.002';
    this.timeSlider.value = String(initialT);
    this.timeSlider.className = 'pill-slider';
    this.timeSlider.addEventListener('input', () => {
      const val = Number(this.timeSlider.value);
      this.timeLabel.textContent = getPhaseLabel(val);
      cb.onTimeChange(val);
    });
    todGroup.append(this.timeLabel, this.timeSlider);

    // 2. Walk or Drone toggle
    const modeGroup = document.createElement('div');
    modeGroup.className = 'pill-section pill-seg';
    const walkBtn = this.makeBtn('Walk', () => cb.onModeToggle('walk'));
    const droneBtn = this.makeBtn('Drone', () => cb.onModeToggle('drone'));
    this.modeButtons = { walk: walkBtn, drone: droneBtn };
    modeGroup.append(walkBtn, droneBtn);

    // 3. Camera Presets + Cinematic Tour
    const camGroup = document.createElement('div');
    camGroup.className = 'pill-section pill-seg';
    const presetDefs: { id: CamPresetId; label: string }[] = [
      { id: 'wide', label: 'Gate' },
      { id: 'hero', label: 'Hero' },
      { id: 'closeup', label: 'Pishtaq' },
      { id: 'dome', label: 'Dome' },
      { id: 'detail', label: 'Detail' },
      { id: 'interior', label: 'Sanctum' },
      { id: 'seam', label: 'Waterline' },
    ];
    for (const p of presetDefs) {
      const b = this.makeBtn(p.label, () => {
        this.highlightPreset(p.id);
        cb.onPresetSelect(p.id);
      });
      this.presetButtons[p.id] = b;
      camGroup.appendChild(b);
    }
    const tourBtn = this.makeBtn('Tour', () => {
      this.highlightPreset('demo');
      cb.onModeToggle('demo');
    });
    this.presetButtons.demo = tourBtn;
    camGroup.appendChild(tourBtn);

    // 4. Quality tier buttons
    const qGroup = document.createElement('div');
    qGroup.className = 'pill-section pill-seg';
    const qBtns = {} as Record<QualityTier, HTMLButtonElement>;
    ([0, 1, 2, 3] as QualityTier[]).forEach((tier) => {
      const b = this.makeBtn(QUALITY_CONFIGS[tier].label, () => {
        this.setQuality(tier);
        cb.onQualityChange(tier);
      });
      qBtns[tier] = b;
      qGroup.appendChild(b);
    });
    this.qualityButtons = qBtns;

    // 5. Audio toggle
    const audioGroup = document.createElement('div');
    audioGroup.className = 'pill-section';
    this.audioButton = this.makeBtn('Audio Off', () => {
      const on = cb.onAudioToggle();
      this.audioButton.textContent = on ? 'Audio On' : 'Audio Off';
      this.audioButton.classList.toggle('is-active', on);
    });
    audioGroup.appendChild(this.audioButton);

    this.pillEl.append(todGroup, modeGroup, camGroup, qGroup, audioGroup);
    this.root.appendChild(this.pillEl);

    this.setMode(initialMode);
    this.setQuality(initialQ);
    this.applyVisibility();

    window.addEventListener('keydown', this.onKeyDown);
  }

  private makeBtn(label: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill-btn';
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'KeyH') {
      this.hidden = !this.hidden;
      this.applyVisibility();
    }
  };

  private applyVisibility(): void {
    const disp = this.hidden ? 'none' : '';
    this.pillEl.style.display = disp;
    this.titleEl.style.display = disp;
    this.hintEl.style.display = disp;
  }

  public setTime(t: number): void {
    this.timeSlider.value = String(t);
    this.timeLabel.textContent = getPhaseLabel(t);
  }

  public setMode(mode: ControlMode): void {
    this.modeButtons.walk.classList.toggle('is-active', mode === 'walk');
    this.modeButtons.drone.classList.toggle('is-active', mode === 'drone');
    if (mode === 'demo') {
      this.highlightPreset('demo');
    } else if (this.presetButtons.demo) {
      this.presetButtons.demo.classList.remove('is-active');
    }
  }

  public highlightPreset(active: CamPresetId | 'demo' | null): void {
    for (const [k, btn] of Object.entries(this.presetButtons)) {
      if (btn) btn.classList.toggle('is-active', k === active);
    }
  }

  public setQuality(q: QualityTier): void {
    ([0, 1, 2, 3] as QualityTier[]).forEach((tier) => {
      this.qualityButtons[tier].classList.toggle('is-active', tier === q);
    });
  }

  public updateDebug(info: {
    gpu: string;
    calls: number;
    triangles: number;
    frameMs: number;
    quality: QualityTier;
    timeOfDay: number;
  }): void {
    if (this.debugEl.style.display === 'none') return;
    const fps = info.frameMs > 0 ? Math.round(1000 / info.frameMs) : 0;
    this.debugEl.textContent =
      `GPU   ${info.gpu}\n` +
      `CALLS ${info.calls}   TRIS ${info.triangles.toLocaleString()}\n` +
      `FRAME ${info.frameMs.toFixed(1)} ms (${fps} fps)   Q${info.quality}   T ${info.timeOfDay.toFixed(2)}`;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
  }
}
