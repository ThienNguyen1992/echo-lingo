import { z } from 'zod';

/** A video suggested in the conversation (feature 006, backlog YT-01). */
export const VideoResult = z.object({
  id: z.string().min(1),
  title: z.string(),
  channel: z.string(),
  thumbnail: z.url(),
  durationSec: z.int().min(0),
  hasCaptions: z.boolean(),
  embedUrl: z.url(),
});
export type VideoResult = z.infer<typeof VideoResult>;

/** An image shown in the conversation (feature 007, backlog IM-01). */
export const ImageResult = z.object({
  url: z.url(),
  thumbUrl: z.url(),
  width: z.int().positive(),
  height: z.int().positive(),
  alt: z.string(),
  author: z.string(),
  authorUrl: z.url(),
  source: z.enum(['unsplash', 'pexels', 'upload']),
});
export type ImageResult = z.infer<typeof ImageResult>;
