-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "video_offer_topic" VARCHAR(120);

-- CreateTable
CREATE TABLE "message_videos" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "video_id" VARCHAR(32) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "channel" VARCHAR(120) NOT NULL,
    "duration_sec" INTEGER NOT NULL,
    "thumbnail_url" VARCHAR(300) NOT NULL,
    "has_captions" BOOLEAN NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "followed_up_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_videos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "message_videos_message_id_position_key" ON "message_videos"("message_id", "position");

-- AddForeignKey
ALTER TABLE "message_videos" ADD CONSTRAINT "message_videos_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Rules Prisma cannot express (specs/006-youtube-suggestion/data-model.md "message_videos", "messages").
ALTER TABLE "messages" ADD CONSTRAINT "messages_video_offer_topic_check" CHECK ("video_offer_topic" IS NULL OR (char_length("video_offer_topic") BETWEEN 1 AND 120 AND "author" = 'partner'));
ALTER TABLE "message_videos" ADD CONSTRAINT "message_videos_position_check" CHECK ("position" BETWEEN 0 AND 2);
ALTER TABLE "message_videos" ADD CONSTRAINT "message_videos_video_id_check" CHECK ("video_id" ~ '^[A-Za-z0-9_-]{1,32}$');
ALTER TABLE "message_videos" ADD CONSTRAINT "message_videos_duration_check" CHECK ("duration_sec" BETWEEN 1 AND 1200);
ALTER TABLE "message_videos" ADD CONSTRAINT "message_videos_thumbnail_check" CHECK ("thumbnail_url" LIKE 'https://i.ytimg.com/%');
ALTER TABLE "message_videos" ADD CONSTRAINT "message_videos_title_length_check" CHECK (char_length("title") >= 1);
