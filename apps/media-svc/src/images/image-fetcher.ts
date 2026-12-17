/** The bytes of one stock photo, as a service sent them. */
export interface FetchedImage {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  data: Uint8Array;
}

/**
 * A role-specific port (constitution Principle III): get the bytes of a stock photo so the model
 * can look at it (research R5). Only https addresses on the two photo hosts are fetched; anything
 * else is `ImageUrlRejected`, a missing photo is `ImageGone`, any other trouble `ImageUnavailable`.
 */
export abstract class ImageFetcher {
  abstract fetch(url: string, signal?: AbortSignal): Promise<FetchedImage>;
}

/** The most bytes of a photo the route will return (research R5.3). */
export const IMAGE_FETCH_MAX_BYTES = 3 * 1024 * 1024;
/** The most time one fetch may take, in ms. */
export const IMAGE_FETCH_TIMEOUT_MS = 3000;
