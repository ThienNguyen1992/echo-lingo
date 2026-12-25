'use client';

import { createContext, useContext } from 'react';

/** The photos the learner added in this page, by the id of their card: a local preview, never from the server. */
const PhotoPreviews = createContext<Readonly<Record<string, string>>>({});

export const PhotoPreviewsProvider = PhotoPreviews.Provider;

/** The local preview of an own photo, or undefined (a reload, another tab: the photo is not kept, SD-15). */
export function usePhotoPreview(cardId: string): string | undefined {
  return useContext(PhotoPreviews)[cardId];
}
