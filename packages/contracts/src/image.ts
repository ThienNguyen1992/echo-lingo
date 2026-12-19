import { z } from 'zod';

import { Uuid } from './common.js';

// Feature 007 (specs/007-image-discussion/data-model.md, contracts/rest-and-events.md): the pictures
// shown in the conversation, the answer of media-svc's photo search, the Image talk themes and steps,
// and the limits they obey. Replaces the placeholder `ImageResult` of feature 001.

/** Limits shared by media-svc, conversation-svc, the gateway and the page. */
export const IMAGE_LIMITS = {
  /** FR-004: one reply never shows more than three pictures. */
  MAX_PER_REPLY: 3,
  /** Candidates kept per subject after the filters (research R4). */
  MAX_CANDIDATES: 10,
  /** `message_images.subject` and one subject of the `show_image` tool. */
  SUBJECT_MAX: 80,
  ALT_MAX: 200,
  PHOTOGRAPHER_MAX: 120,
  URL_MAX: 500,
  LINK_MAX: 300,
  /** FR-008: only landscape photos of at least this width. */
  MIN_WIDTH: 1000,
  /** FR-008: width divided by height must be at least this. */
  MIN_RATIO: 1.2,
  /** FR-024: an uploaded photo is at most 5 MB. */
  UPLOAD_MAX_BYTES: 5 * 1024 * 1024,
  /** Research R7: an uploaded photo is re-encoded with its longest side at most this. */
  UPLOAD_MAX_SIDE_PX: 1568,
} as const;

/**
 * What the learner message holds when a photo comes with no caption (research R7). English, as the model
 * reads it; the page shows "Ảnh của bạn" instead of this line.
 */
export const UPLOAD_PLACEHOLDER = '(The learner shared a photo.)';

export const IMAGE_PROVIDERS = ['unsplash', 'pexels'] as const;
export const ImageProvider = z.enum(IMAGE_PROVIDERS);
export type ImageProvider = z.infer<typeof ImageProvider>;

/** Pictures are shown from the service's own image host only (data-model.md `message_images.url`). */
export const IMAGE_HOSTS = ['images.unsplash.com', 'images.pexels.com'] as const;
const ImageAddress = z
  .url({ protocol: /^https$/, hostname: /^images\.(unsplash|pexels)\.com$/ })
  .max(IMAGE_LIMITS.URL_MAX);

/** A link to a page of the photo service (photographer, photo). */
const ServiceLink = z
  .url({ protocol: /^https$/, hostname: /^(www\.)?(unsplash|pexels)\.com$/ })
  .max(IMAGE_LIMITS.LINK_MAX);

/** Unsplash's use-report address (`message_images.report_url`); never sent to the page. */
const REPORT_PATH = /^\/photos\/[A-Za-z0-9_-]{1,64}\/download$/;
export const ImageReportUrl = z
  .url({ protocol: /^https$/, hostname: /^api\.unsplash\.com$/ })
  .max(IMAGE_LIMITS.LINK_MAX)
  .refine(
    (value) => {
      // The check runs even when the address itself was refused, so it must not throw on garbage.
      try {
        return REPORT_PATH.test(new URL(value).pathname);
      } catch {
        return false;
      }
    },
    { error: 'must be /photos/<id>/download' },
  );

/** The service's own photo id; it ends up in saved rows and links (`message_images.provider_image_id`). */
export const IMAGE_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const ImageId = z.string().regex(IMAGE_ID);

/** One subject of a search: trimmed, 1–80 characters, never a list (no `;`). */
export const ImageSubject = z
  .string()
  .trim()
  .min(1)
  .max(IMAGE_LIMITS.SUBJECT_MAX)
  .refine((value) => !value.includes(';'), { error: 'one subject only' });
export type ImageSubject = z.infer<typeof ImageSubject>;

/** The text description of a photo is data to show, with no control characters. */
// eslint-disable-next-line no-control-regex
const NoControlChars = /^[^\u0000-\u001f\u007f]*$/;
const Alt = z.string().max(IMAGE_LIMITS.ALT_MAX).regex(NoControlChars);

/** A photo as media-svc returns it, already filtered (data-model.md `ImageCandidate`). */
export const ImageCandidate = z
  .object({
    provider: ImageProvider,
    imageId: ImageId,
    url: ImageAddress,
    thumbUrl: ImageAddress,
    width: z.int().min(IMAGE_LIMITS.MIN_WIDTH),
    height: z.int().min(1),
    alt: Alt,
    photographer: z.string().trim().min(1).max(IMAGE_LIMITS.PHOTOGRAPHER_MAX),
    photographerUrl: ServiceLink,
    pageUrl: ServiceLink,
    reportUrl: ImageReportUrl.optional(),
  })
  .refine((photo) => photo.width >= IMAGE_LIMITS.MIN_RATIO * photo.height, {
    error: 'must be a landscape photo',
  });
export type ImageCandidate = z.infer<typeof ImageCandidate>;

/** `GET /images/search` answer: `none` means it searched and nothing passed the filters. */
export const ImageSearchResult = z.object({
  status: z.enum(['ok', 'none']),
  source: z.enum(['cache', 'api']),
  images: z.array(ImageCandidate).max(IMAGE_LIMITS.MAX_CANDIDATES),
});
export type ImageSearchResult = z.infer<typeof ImageSearchResult>;

/** `GET /images/usage` answer: the day's figures for the demo and the report (FR-031). */
export const ImageUsage = z.object({
  day: z.iso.date(),
  searches: z.int().min(0),
  cacheHits: z.int().min(0),
  unsplash: z.int().min(0),
  pexels: z.int().min(0),
});
export type ImageUsage = z.infer<typeof ImageUsage>;

/** Errors of an uploaded photo; they travel in the turn stream's `error` event (contracts §3). */
export const IMAGE_UPLOAD_ERROR_CODES = {
  IMAGE_TOO_LARGE: 'IMAGE_TOO_LARGE',
  IMAGE_UNSUPPORTED: 'IMAGE_UNSUPPORTED',
  IMAGE_UNREADABLE: 'IMAGE_UNREADABLE',
} as const;

/** Error codes of media-svc's image routes (contracts §1) and of an upload (§3). */
export const IMAGE_ERROR_CODES = {
  IMAGE_LIMIT: 'IMAGE_LIMIT',
  IMAGE_QUOTA_EXHAUSTED: 'IMAGE_QUOTA_EXHAUSTED',
  IMAGE_UNAVAILABLE: 'IMAGE_UNAVAILABLE',
  IMAGE_GONE: 'IMAGE_GONE',
  ...IMAGE_UPLOAD_ERROR_CODES,
} as const;
export type ImageErrorCode = (typeof IMAGE_ERROR_CODES)[keyof typeof IMAGE_ERROR_CODES];

/** Types an uploaded photo may have (FR-024); checked again from the bytes by the server. */
export const IMAGE_UPLOAD_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const ImageUploadMime = z.enum(IMAGE_UPLOAD_MIMES);
export type ImageUploadMime = z.infer<typeof ImageUploadMime>;

/** A stock photo card under a partner message (data-model.md `message_images`, without the report address). */
export const StockImageCard = z.object({
  id: Uuid,
  kind: z.literal('stock'),
  provider: ImageProvider,
  url: ImageAddress,
  thumbUrl: ImageAddress,
  width: z.int().min(IMAGE_LIMITS.MIN_WIDTH),
  height: z.int().min(1),
  alt: Alt,
  photographer: z.string().trim().min(1).max(IMAGE_LIMITS.PHOTOGRAPHER_MAX),
  photographerUrl: ServiceLink,
  pageUrl: ServiceLink,
  /** The English subject it was searched for (the theme of "another picture"). */
  subject: ImageSubject,
  kept: z.literal(true),
});
export type StockImageCard = z.infer<typeof StockImageCard>;

/** An uploaded photo: only that it existed. Its bytes are in no response, ever (FR-026, FR-029). */
export const UploadImageCard = z.object({
  id: Uuid,
  kind: z.literal('upload'),
  kept: z.literal(false),
});
export type UploadImageCard = z.infer<typeof UploadImageCard>;

export const ImageCard = z.discriminatedUnion('kind', [StockImageCard, UploadImageCard]);
export type ImageCard = z.infer<typeof ImageCard>;

/** Turn stream event `images` and socket event `reply:images`: 1–3 cards, once per reply. */
export const ImagesEvent = z.object({
  cards: z.array(ImageCard).min(1).max(IMAGE_LIMITS.MAX_PER_REPLY),
});
export type ImagesEvent = z.infer<typeof ImagesEvent>;

/** Image talk steps (research R8): 1 Describe, 2 Guess, 3 Opinion, 4 Closing. */
export const ImageStep = z.int().min(1).max(4);
export type ImageStep = z.infer<typeof ImageStep>;
export const IMAGE_STEP_LABELS_VI = {
  1: 'Mô tả',
  2: 'Đoán',
  3: 'Ý kiến',
  4: 'Kết thúc',
} as const satisfies Record<ImageStep, string>;

/** The short fixed list of Image talk themes (spec Assumptions); the English subjects live in conversation-svc. */
export const IMAGE_THEMES = [
  { id: 'markets', labelVi: 'Chợ và mua bán' },
  { id: 'travel', labelVi: 'Du lịch' },
  { id: 'food', labelVi: 'Ẩm thực' },
  { id: 'family', labelVi: 'Gia đình' },
  { id: 'nature', labelVi: 'Thiên nhiên' },
  { id: 'city', labelVi: 'Cuộc sống thành phố' },
  { id: 'work', labelVi: 'Công việc' },
  { id: 'sports', labelVi: 'Thể thao' },
] as const;
export const IMAGE_THEME_IDS = IMAGE_THEMES.map((theme) => theme.id) as [
  (typeof IMAGE_THEMES)[number]['id'],
  ...(typeof IMAGE_THEMES)[number]['id'][],
];
export const ImageThemeId = z.enum(IMAGE_THEME_IDS);
export type ImageThemeId = z.infer<typeof ImageThemeId>;

/** What the learner picks when starting: a theme, a surprise, or their own photo. */
export const ImageThemeChoice = z.enum([...IMAGE_THEME_IDS, 'surprise', 'own']);
export type ImageThemeChoice = z.infer<typeof ImageThemeChoice>;

/** What is stored in `sessions.image_theme`: `surprise` is stored as the theme it became. */
export const ImageStoredTheme = z.enum([...IMAGE_THEME_IDS, 'own']);
export type ImageStoredTheme = z.infer<typeof ImageStoredTheme>;
