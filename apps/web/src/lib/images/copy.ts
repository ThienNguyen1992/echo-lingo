/**
 * T027, T035 (feature 007, FR-038): the Vietnamese words of the picture cards in one place, so the
 * wording is checked by a test and carries no technical terms. No imports, so `node --test` loads it.
 */
export const IMAGE_COPY = {
  /** The label of the list of pictures under a partner message. */
  listLabel: 'Ảnh minh hoạ',
  /** The start of the source line of a real photo: "Ảnh thật · Unsplash · <tên>". */
  stockPrefix: 'Ảnh thật',
  /** The source line of a photo the learner uploaded. */
  ownLabel: 'Ảnh của bạn',
  /** What stands in the place of an own photo that is no longer in the page: it is not kept (SD-15). */
  ownNotKept: 'Ảnh của bạn · không được lưu trên máy chủ',
  /** The button on a picture, read out with what the picture shows. */
  enlarge: 'Phóng to ảnh',
  /** The label of the enlarged picture. */
  enlargedLabel: 'Ảnh phóng to',
  close: 'Đóng',
  /** What a picture is called when the service gave no description. */
  noDescription: 'Ảnh minh hoạ',
} as const;
