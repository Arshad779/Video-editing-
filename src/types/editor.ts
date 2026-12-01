export type TabId =
  | 'media'
  | 'aud'
  | 'txt'
  | 'txtfx'
  | 'stk'
  | 'anim'
  | 'fx'
  | 'tr'
  | 'flt'
  | 'cap'
  | 'car'
  | 'tpl'
  | 'edit'
  | 'proj'
  | 'exp';

export type TimelineToolMode = 'select' | 'razor' | 'trim';

export interface SpeedCurvePoint {
  t: number; // normalized 0..1 position across clip
  v: number; // multiplier 0.1..8
}

export type MediaKind = 'image' | 'video' | 'audio';

export interface AssetManifestItem {
  id: string;
  name: string;
  mimeType: string;
  kind: MediaKind;
  size: number;
  duration?: number;
  width?: number;
  height?: number;
}

export type ClipEffectId =
  | 'blur'
  | 'glow'
  | 'motionBlur'
  | 'lensBlur'
  | 'rgbSplit'
  | 'chromaticAberration'
  | 'glitch'
  | 'vhs'
  | 'flash'
  | 'lightLeak'
  | 'lightStreaks'
  | 'fireOverlay'
  | 'smokeOverlay'
  | 'filmGrain'
  | 'vignette'
  | 'cameraShake'
  | 'slowZoom'
  | 'dynamicZoom'
  | 'smoothPan'
  | 'vintageRetro';

export interface ClipEffect {
  id: ClipEffectId;
  strength: number; // 0..100
  duration: number; // seconds (0 = full clip)
  enabled: boolean;
}

export type EasingType = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'spring';

export type ClipAnimIn =
  | 'none'
  | 'fade'
  | 'fadeSlow'
  | 'zoomIn'
  | 'zoomOutIn'
  | 'punchZoom'
  | 'whipZoom'
  | 'kenBurns'
  | 'shakeZoom'
  | 'slideLeft'
  | 'slideRight'
  | 'slideUp'
  | 'slideDown'
  | 'whipLeft'
  | 'whipRight'
  | 'spin'
  | 'spinCCW'
  | 'vortexIn'
  | 'bounce'
  | 'elasticDrop'
  | 'springUp'
  | 'flip'
  | 'flipY'
  | 'glitchIn'
  | 'blurToSharp'
  | 'flashIn'
  | 'curtainOpen';

export type ClipAnimOut =
  | 'none'
  | 'fade'
  | 'fadeSlow'
  | 'zoomOut'
  | 'whipZoomOut'
  | 'slideLeft'
  | 'slideRight'
  | 'slideUp'
  | 'slideDown'
  | 'whipLeft'
  | 'spin'
  | 'spinCCW'
  | 'shrink'
  | 'flipOut'
  | 'blurOut'
  | 'glitchOut';

export type ClipAnimCombo =
  | 'none'
  | 'pulse'
  | 'pulseZoom'
  | 'heartbeat'
  | 'shake'
  | 'shakeZoom'
  | 'float'
  | 'swing'
  | 'wobble'
  | 'rubber'
  | 'glitchLoop'
  | 'flicker'
  | 'kenBurnsLoop'
  | 'slowZoomLoop'
  | 'slowZoomOutLoop'
  | 'panLeftLoop'
  | 'panRightLoop';

export interface ClipAnimationConfig {
  inAnim: ClipAnimIn;
  inDur: number; // 0.1..3.0s
  outAnim: ClipAnimOut;
  outDur: number; // 0.1..3.0s
  comboAnim: ClipAnimCombo;
  comboIntensity: number; // 0..100
  easing: EasingType;
}

export interface ClipKeyframe {
  id: string;
  t: number; // normalized 0..1 position across clip
  scale: number;
  posX: number;
  posY: number;
  rotation: number;
  opacity: number;
}

export interface ChromaKeyConfig {
  enabled: boolean;
  color: string; // hex e.g. #00ff00
  similarity: number; // 0..100
  smoothness: number; // 0..100
}

export interface CropConfig {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  w: number; // 0.1..1
  h: number; // 0.1..1
}

export interface VisualClip {
  id: string;
  assetId: string;
  name: string;
  kind: 'image' | 'video';
  track: 0 | 1; // 0 = V1 Main Track, 1 = V2 Overlay / PiP Track
  startTime: number; // Used explicitly on V2 overlay track; V1 derives sequentially
  dur: number; // timeline duration in seconds
  inPoint: number; // source trim start in seconds (for video)
  sourceDuration: number; // original video length in seconds
  speed: number; // 0.1 .. 8
  speedMode?: 'normal' | 'curve';
  speedCurve?: SpeedCurvePoint[];
  reversed: boolean;
  freezeFrame: boolean;
  freezeAt: number; // source seconds
  fx: string; // camera motion preset id or 'auto'
  tr: string; // transition preset id or 'auto'
  trDur: number; // transition length in seconds
  txt: string; // optional quick label on clip
  // Transform & PiP
  scale: number; // 0.2 .. 3
  posX?: number; // inspector horizontal offset (-500..500)
  posY?: number; // inspector vertical offset (-500..500)
  pipX: number; // 0..1 center X
  pipY: number; // 0..1 center Y
  rotation: number; // degrees -180..180
  flipH: boolean;
  flipV: boolean;
  crop: CropConfig;
  // CapCut-style In/Out/Combo animations & Keyframes & Stabilization & Auto-reframe
  clipAnim?: ClipAnimationConfig;
  keyframes?: ClipKeyframe[];
  stabilize?: number; // 0..100
  subjectFollowPan?: number[]; // normalized horizontal pan points [-1..1] across clip
  // Color & Optical Adjustments
  opacity: number; // 0..100
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  exposure: number; // -100..100
  highlights?: number; // -100..100
  shadows?: number; // -100..100
  temperature?: number; // -100..100
  tint?: number; // -100..100
  colorWheelHue?: number; // 0..360
  colorWheelSat?: number; // 0..100
  blur: number; // 0..30 px
  sharpen: number; // 0..100
  clarity?: number; // 0..100
  denoise?: number; // 0..100
  vignette?: number; // 0..100
  autoEnhance?: boolean;
  filter: string; // preset filter id or 'inherit'
  filterStrength: number; // 0..100
  // Per-clip effects & chroma key
  effects: ClipEffect[];
  chromaKey: ChromaKeyConfig;
  // Video audio
  volume: number; // 0..150
  muted: boolean;
}

export type TextAnimation =
  | 'pop'
  | 'fade'
  | 'slideUp'
  | 'bounce'
  | 'fadeUp'
  | 'slide'
  | 'type'
  | 'zoomOut'
  | 'glitch'
  | 'none';

export type TextAlignment = 'left' | 'center' | 'right';

export interface TextStyleConfig {
  tplId: string;
  font: string;
  size: number; // normalized 0.02..0.22
  y: number; // normalized 0.04..0.96
  x: number; // normalized 0.04..0.96 (default 0.5)
  rotation?: number; // degrees -180..180
  align?: TextAlignment;
  anim: TextAnimation;
  exitAnim: 'fade' | 'slideDown' | 'none';
  c1: string; // text color
  c2: string; // accent / outline / shadow
  c3: string; // highlight / underline
  bgEnabled: boolean;
  bgColor: string;
  shadowBlur: number; // 0..24
  outlineWidth: number; // 0..0.4
  gradColors?: [string, string];
  glitch?: boolean;
}

export interface CarSpecConfig {
  carName: string;
  horsepower: string;
  zeroToHundred: string;
  topSpeed: string;
  accentColor: string;
  cardStyle: 'sport' | 'luxury' | 'neon';
}

export interface SpeedometerConfig {
  maxSpeed: number;
  targetSpeed: number;
  unit: 'KM/H' | 'MPH';
  maxRpm: number;
  accentColor: string;
  dialStyle: 'analog' | 'digital';
}

export interface TextOverlayItem {
  id: string;
  kind?: 'text' | 'sticker' | 'carspec' | 'speedometer';
  stickerId?: string;
  text: string;
  start: number;
  end: number;
  style: TextStyleConfig;
  clipAnim?: ClipAnimationConfig;
  carSpec?: CarSpecConfig;
  speedometer?: SpeedometerConfig;
}

export interface CaptionWord {
  text: string;
  a: number;
  b: number;
}

export interface CaptionItem {
  id: string;
  text: string;
  a: number;
  b: number;
  words?: CaptionWord[];
  x?: number; // per-caption horizontal override (0..1)
  y?: number; // per-caption vertical override (0..1)
  size?: number; // per-caption normalized font size override (0.02..0.22)
  rotation?: number; // per-caption rotation angle in degrees
  style?: Partial<TextStyleConfig>; // per-caption template/style override
  karaoke?: boolean; // per-caption karaoke toggle override
}

export interface AudioVolumeKeyframe {
  t: number; // normalized 0..1 across clip duration
  v: number; // volume percentage 0..150
}

export interface AudioClip {
  id: string;
  assetId: string;
  name: string;
  track: 0 | 1 | 2; // 0 = Voice (A1), 1 = Music (A2), 2 = Extra/SFX (A3)
  startOffset: number; // start position on timeline in seconds
  inPoint: number; // trim start within source audio
  dur: number; // clip duration on timeline
  sourceDuration: number;
  volume: number; // 0..150
  volumeKeyframes?: AudioVolumeKeyframe[];
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  loop: boolean;
  delay: number; // micro sync delay in seconds (-2..2)
  noiseReduction: boolean;
  muted: boolean;
}

export interface AudioTrackConfig {
  muted: boolean;
  solo: boolean;
  volume: number;
}

export type IntroOutroTemplateId =
  | 'none'
  | 'logoReveal'
  | 'channelIntro'
  | 'subscribeOutro';

export interface IntroOutroBlockConfig {
  enabled: boolean;
  template: IntroOutroTemplateId;
  dur: number; // 1.5..6s
  title: string;
  subtitle: string;
  accentColor: string;
  bgColor: string;
  logoDataUrl?: string;
}

export interface IntroOutroConfig {
  intro: IntroOutroBlockConfig;
  outro: IntroOutroBlockConfig;
}

export type AspectRatioOption = '16:9' | '9:16' | '1:1' | '4:5' | 'custom';
export type QualityOption = '480' | '720' | '1080' | '2160';

export type AutoEditStyleId =
  | 'cinematic'
  | 'luxury'
  | 'supercar'
  | 'documentary'
  | 'fastcuts'
  | 'ytreview'
  | 'shorts'
  | 'showcase';

export interface MasterColorSettings {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  temperature: number; // -100..100
  tint: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  vignette: number; // 0..100
  sharpen: number; // 0..100
  clarity: number; // 0..100
  denoise: number; // 0..100
  autoEnhance: boolean;
}

export interface ProjectSettings {
  projectName: string;
  templateId: string;
  autoEditStyle: AutoEditStyleId;
  script: string;
  openingTitle: string;
  endingText: string;
  watermark: string;
  // Global master visual settings (can be overridden per-clip)
  filter: string;
  filterStrength: number;
  masterColor?: MasterColorSettings;
  zoomStrength: number;
  transitionDur: number;
  effectStrength: number;
  effectDur: number;
  globalEffects: {
    shake: boolean;
    flash: boolean;
    glow: boolean;
    grain: boolean;
    glitch: boolean;
    rgb: boolean;
    vignette: boolean;
    bars: boolean;
  };
  // Intro & Outro templates
  introOutro?: IntroOutroConfig;
  // Text & Caption styles
  captionStyle: TextStyleConfig;
  titleStyle: TextStyleConfig;
  // Caption ASR & sync
  asrLang: string;
  asrModel: 'tiny' | 'base' | 'small';
  wordsPerCaption: number;
  captionOffset: number;
  karaoke: boolean;
  // Auto-edit & audio behavior
  autoStartOnDrop: boolean;
  autoExportAfterEdit: boolean;
  fitToVoice: boolean;
  audioDucking: boolean;
  duckingAmount: number; // 0.15..0.7 (multiplier for music when voice speaks)
  whooshSfx: boolean;
  audioTracks: [AudioTrackConfig, AudioTrackConfig, AudioTrackConfig];
  beatMarkers?: number[]; // timeline timestamps of detected beats
  // Export settings
  aspectRatio: AspectRatioOption;
  customWidth: number;
  customHeight: number;
  quality: QualityOption;
  fps: 30 | 60;
  bitrateMbps?: number; // 0 = auto
}

export interface ProjectSnapshot {
  visualClips: VisualClip[];
  textOverlays: TextOverlayItem[];
  captions: CaptionItem[];
  audioClips: AudioClip[];
  settings: ProjectSettings;
  seed: number;
}

export interface SavedProjectRecord {
  id: string;
  name: string;
  updatedAt: number;
  createdAt: number;
  durationSec: number;
  clipCount: number;
  aspectRatio: AspectRatioOption;
  templateId: string;
  assetManifest: AssetManifestItem[];
  snapshot: ProjectSnapshot;
}

export interface ExportedVideoItem {
  id: string;
  url: string;
  filename: string;
  mimeType: string;
  ext: string;
  duration: number;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: number;
}

export interface ComputedTimelineClip {
  clip: VisualClip;
  index: number;
  a: number;
  b: number;
  d: number;
  fx: string;
  tr: string;
}
