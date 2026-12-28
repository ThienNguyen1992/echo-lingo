import type { AvatarMood, AvatarState } from '@/lib/avatar/avatar-state';

/**
 * Mẫu Adapter (https://refactoring.guru/design-patterns/adapter): hợp nhất bộ vẽ nhân vật 2D (SVG)
 * và 3D (VRM) sau cùng một giao diện để AvatarPanel thay thế mà không đổi vòng lặp khung hình.
 */
export interface AvatarRenderer {
  mount(container: HTMLElement): void;
  setState(state: AvatarState): void;
  setMouth(level: number): void;
  setMood(mood: AvatarMood): void;
  dispose(): void;
}
