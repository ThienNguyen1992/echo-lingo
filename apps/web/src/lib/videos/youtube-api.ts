/**
 * T044 (feature 006, FR-018, R8): the YouTube IFrame Player API, loaded only when a learner presses
 * "Phát" (never with a page or a card), and the one thing the page needs from it: to create a
 * player for one video and be told when it ends or cannot play.
 */

const API_SRC = 'https://www.youtube.com/iframe_api';
const PLAYER_HOST = 'https://www.youtube-nocookie.com';
/** Longest wait for the script (a network that blocks it never answers). */
const LOAD_TIMEOUT_MS = 10_000;
/** `YT.PlayerState.ENDED`. */
const ENDED = 0;

interface YouTubePlayer {
  destroy(): void;
  getIframe?(): HTMLIFrameElement;
}

interface YouTubeNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      host: string;
      playerVars: Record<string, number>;
      events: { onStateChange(event: { data: number }): void; onError(): void };
    },
  ) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YouTubeNamespace> | null = null;

/** The script is added once; a failed load can be tried again by the next "Phát". */
export function loadYouTubeApi(): Promise<YouTubeNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  loading ??= new Promise<YouTubeNamespace>((resolve, reject) => {
    const fail = (reason: string) => {
      loading = null;
      reject(new Error(reason));
    };
    const timer = window.setTimeout(() => fail('timeout'), LOAD_TIMEOUT_MS);
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timer);
      if (window.YT?.Player) resolve(window.YT);
      else fail('no player');
    };
    const script = document.createElement('script');
    script.src = API_SRC;
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timer);
      script.remove();
      fail('blocked');
    };
    document.head.appendChild(script);
  });
  return loading;
}

export interface PlayerHandle {
  destroy(): void;
}

export interface PlayerCallbacks {
  onEnded(): void;
  onFailed(): void;
}

/** Puts a player for `videoId` into `container`; `onFailed` when the API or the video cannot play. */
export function createPlayer(
  container: HTMLElement,
  videoId: string,
  title: string,
  callbacks: PlayerCallbacks,
): PlayerHandle {
  let player: YouTubePlayer | null = null;
  let destroyed = false;
  void loadYouTubeApi().then(
    (yt) => {
      if (destroyed) return;
      // The API replaces the element it is given, so it gets a fresh one React does not own.
      const host = document.createElement('div');
      container.appendChild(host);
      player = new yt.Player(host, {
        videoId,
        host: PLAYER_HOST,
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
        events: {
          onStateChange: (event) => {
            if (event.data === ENDED) callbacks.onEnded();
          },
          onError: () => callbacks.onFailed(),
        },
      });
      const frame = player.getIframe?.();
      if (frame) {
        frame.title = title;
        frame.className = 'aspect-video w-full';
      }
    },
    () => {
      if (!destroyed) callbacks.onFailed();
    },
  );
  return {
    destroy() {
      destroyed = true;
      player?.destroy();
      container.replaceChildren();
    },
  };
}
