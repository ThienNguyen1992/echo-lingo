import type * as ThreeVrm from '@pixiv/three-vrm';
import type { VRM } from '@pixiv/three-vrm';
import type * as THREE from 'three';

import type { AvatarRenderer } from './avatar-renderer';

import { AVATAR_MODEL_TIMEOUT_MS, AVATAR_MODEL_URL } from '@/lib/avatar/avatar-choice';
import type { AvatarMood, AvatarState } from '@/lib/avatar/avatar-state';
import { MOUTH_GAIN } from '@/lib/avatar/mouth-level';

type ThreeModule = typeof THREE;
type ThreeVrmModule = typeof ThreeVrm;

export interface Avatar3DOptions {
  modelUrl?: string;
  timeoutMs?: number;
  reducedMotion?: boolean;
  onReady?: () => void;
  onError?: () => void;
}

const BLINK_DURATION_SEC = 0.14;

function nextBlinkDelay(): number {
  return 2.4 + Math.random() * 3.4;
}

function disposeObjectResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as unknown as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    mesh.geometry?.dispose?.();
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of materials) {
      // Không phải vật liệu nào cũng có `map` (MToon của VRM dùng nhiều texture khác).
      (mat as { map?: { dispose?: () => void } | null }).map?.dispose?.();
      mat.dispose();
    }
  });
}

function frameCamera(THREE: ThreeModule, vrm: VRM, camera: THREE.PerspectiveCamera): void {
  const head = vrm.humanoid?.getNormalizedBoneNode('head');
  const pos = new THREE.Vector3(0, 1.45, 0);
  if (head) head.getWorldPosition(pos);
  camera.position.set(pos.x, pos.y + 0.02, pos.z + 0.65);
  camera.lookAt(pos.x, pos.y, pos.z);
  if (vrm.lookAt) vrm.lookAt.target = camera;
}

/**
 * Chờ tải model tối đa `timeoutMs`. Nếu hết giờ mà lần tải vẫn chạy tiếp, model tải xong muộn
 * được giao cho `onLate` để giải phóng, không để rò geometry và texture.
 */
async function loadVrmWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  onLate: (late: T) => void,
): Promise<T> {
  let timer = 0;
  let timedOut = false;
  void promise.then(
    (late) => {
      if (timedOut) onLate(late);
    },
    () => undefined,
  );
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => {
          timedOut = true;
          reject(new Error('VRM load timeout'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * T028 — Mẫu Adapter (https://refactoring.guru/design-patterns/adapter):
 * bọc Three.js và `@pixiv/three-vrm` bằng dynamic `import()` sau giao diện `AvatarRenderer`,
 * điều khiển biểu cảm `aa`, `blink`, `happy`, `sad`, `surprised` và dọn sạch WebGL/geometry/texture khi unmount.
 */
export class Avatar3DAdapter implements AvatarRenderer {
  private readonly modelUrl: string;
  private readonly timeoutMs: number;
  private readonly onReady?: () => void;
  private readonly onError?: () => void;

  private container: HTMLElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private vrm: VRM | null = null;
  private threeVrm: ThreeVrmModule | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private visibilityListener: (() => void) | null = null;

  private state: AvatarState = 'idle';
  private mouth = 0;
  private mood: AvatarMood = 'neutral';
  private reducedMotion = false;
  private disposed = false;
  private rafId = 0;
  private elapsed = 0;
  private blinkWait = nextBlinkDelay();
  private blinkTime = -1;

  constructor(options: Avatar3DOptions = {}) {
    this.modelUrl = options.modelUrl ?? AVATAR_MODEL_URL;
    this.timeoutMs = options.timeoutMs ?? AVATAR_MODEL_TIMEOUT_MS;
    this.reducedMotion = options.reducedMotion ?? false;
    this.onReady = options.onReady;
    this.onError = options.onError;
  }

  mount(container: HTMLElement): void {
    this.container = container;
    void this.init(container);
  }

  setState(state: AvatarState): void {
    this.state = state;
  }

  setMouth(level: number): void {
    this.mouth = Math.max(0, Math.min(1, level));
    this.vrm?.expressionManager?.setValue('aa', Math.min(1, this.mouth * MOUTH_GAIN));
  }

  setMood(mood: AvatarMood): void {
    this.mood = mood;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.blinkTime = -1;
      this.vrm?.expressionManager?.setValue('blink', 0);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    if (this.visibilityListener) {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.cleanupScene();
    this.container = null;
  }

  private async init(container: HTMLElement): Promise<void> {
    try {
      const [THREE, { GLTFLoader }, threeVrm] = await Promise.all([
        import('three'),
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('@pixiv/three-vrm'),
      ]);
      if (this.disposed) return;
      this.threeVrm = threeVrm;
      this.setupRenderer(THREE, container);
      const loader = new GLTFLoader();
      loader.register((parser) => new threeVrm.VRMLoaderPlugin(parser));
      const gltf = await loadVrmWithTimeout(
        loader.loadAsync(this.modelUrl),
        this.timeoutMs,
        (late) => threeVrm.VRMUtils.deepDispose(late.scene),
      );
      const vrm = gltf.userData.vrm as VRM | undefined;
      if (this.disposed) {
        if (vrm) threeVrm.VRMUtils.deepDispose(vrm.scene);
        return;
      }
      if (!vrm) throw new Error('Invalid VRM model');
      this.attachVrm(THREE, threeVrm, vrm, container);
      this.onReady?.();
    } catch {
      this.dispose();
      this.onError?.();
    }
  }

  private setupRenderer(THREE: ThreeModule, container: HTMLElement): void {
    const width = container.clientWidth || 96;
    const height = container.clientHeight || 96;
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 20);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xf5e6d3, 0.9));
    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.4);
    keyLight.position.set(0.5, 1.8, 1.5);
    scene.add(keyLight);

    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
  }

  private attachVrm(
    THREE: ThreeModule,
    threeVrm: ThreeVrmModule,
    vrm: VRM,
    container: HTMLElement,
  ): void {
    if (!this.scene || !this.camera || !this.renderer) return;
    threeVrm.VRMUtils.rotateVRM0(vrm);
    this.vrm = vrm;
    this.scene.add(vrm.scene);
    frameCamera(THREE, vrm, this.camera);
    container.appendChild(this.renderer.domElement);
    this.observeResize(container);
    this.bindVisibility();
    this.startLoop();
  }

  private observeResize(container: HTMLElement): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => {
      if (!this.renderer || !this.camera) return;
      const width = container.clientWidth || 96;
      const height = container.clientHeight || 96;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
    });
    this.resizeObserver.observe(container);
  }

  private bindVisibility(): void {
    this.visibilityListener = () => {
      if (document.visibilityState === 'hidden') this.stopLoop();
      else this.startLoop();
    };
    document.addEventListener('visibilitychange', this.visibilityListener);
  }

  private stopLoop(): void {
    if (!this.rafId) return;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private startLoop(): void {
    if (this.disposed || this.rafId || document.visibilityState === 'hidden') return;
    let last = performance.now();
    const tick = (now: number) => {
      if (this.disposed || document.visibilityState === 'hidden') {
        this.rafId = 0;
        return;
      }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      this.stepVrm(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stepVrm(dt: number): void {
    if (!this.vrm || !this.renderer || !this.scene || !this.camera) return;
    this.elapsed += dt;
    this.applyExpressions(dt);
    this.applyMotion();
    this.vrm.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private applyExpressions(dt: number): void {
    const manager = this.vrm?.expressionManager;
    if (!manager) return;
    manager.setValue('aa', Math.min(1, this.mouth * MOUTH_GAIN));
    manager.setValue('happy', this.mood === 'happy' ? 0.85 : 0);
    manager.setValue('sad', this.mood === 'sad' ? 0.6 : 0);
    manager.setValue('surprised', this.mood === 'surprised' ? 0.7 : 0);
    if (this.reducedMotion) {
      manager.setValue('blink', 0);
      return;
    }
    manager.setValue('blink', this.stepBlink(dt));
  }

  private stepBlink(dt: number): number {
    if (this.blinkTime >= 0) {
      this.blinkTime += dt;
      if (this.blinkTime >= BLINK_DURATION_SEC) {
        this.blinkTime = -1;
        this.blinkWait = nextBlinkDelay();
        return 0;
      }
      const half = BLINK_DURATION_SEC / 2;
      return 1 - Math.abs(this.blinkTime - half) / half;
    }
    this.blinkWait -= dt;
    if (this.blinkWait <= 0) this.blinkTime = 0;
    return 0;
  }

  private applyMotion(): void {
    const head = this.vrm?.humanoid?.getNormalizedBoneNode('head');
    if (!head) return;
    if (this.reducedMotion) {
      head.rotation.set(0, 0, 0);
      return;
    }
    if (this.state === 'listening') {
      head.rotation.set(Math.sin(this.elapsed * 4) * 0.06, 0, 0);
    } else if (this.state === 'thinking') {
      head.rotation.set(0.03, 0.08, Math.sin(this.elapsed * 1.5) * 0.03);
    } else {
      head.rotation.set(Math.sin(this.elapsed * 1.6) * 0.015, 0, 0);
    }
  }

  private cleanupScene(): void {
    if (this.vrm) {
      this.threeVrm?.VRMUtils.deepDispose(this.vrm.scene);
      this.vrm = null;
    }
    if (this.scene) {
      disposeObjectResources(this.scene);
      this.scene = null;
    }
    if (this.renderer) {
      this.renderer.domElement.remove();
      this.renderer.dispose();
      // dispose() không trả WebGL context; trình duyệt chỉ cho khoảng 16 context cùng lúc.
      this.renderer.forceContextLoss();
      this.renderer = null;
    }
    this.camera = null;
  }
}
