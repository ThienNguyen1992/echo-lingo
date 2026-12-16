import { z } from 'zod';

// Videos (feature 006) live in `video.ts`: the placeholder `VideoResult` of feature 001 was replaced
// by `VideoCard` and `VideoCandidate`.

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
