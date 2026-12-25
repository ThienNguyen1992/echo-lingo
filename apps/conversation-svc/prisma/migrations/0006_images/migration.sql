-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "image_theme" VARCHAR(24);

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "image_step" SMALLINT;

-- CreateTable
CREATE TABLE "message_images" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "provider" VARCHAR(16),
    "provider_image_id" VARCHAR(64),
    "url" VARCHAR(500),
    "thumb_url" VARCHAR(500),
    "width" INTEGER,
    "height" INTEGER,
    "alt" VARCHAR(200),
    "photographer" VARCHAR(120),
    "photographer_url" VARCHAR(300),
    "page_url" VARCHAR(300),
    "subject" VARCHAR(80),
    "report_url" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "message_images_message_id_position_key" ON "message_images"("message_id", "position");

-- AddForeignKey
ALTER TABLE "message_images" ADD CONSTRAINT "message_images_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules Prisma cannot express (specs/007-image-discussion/data-model.md "sessions", "messages", "message_images").
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_image_theme_check" CHECK ("image_theme" IS NULL OR ("mode" = 'image' AND "image_theme" IN ('markets', 'travel', 'food', 'family', 'nature', 'city', 'work', 'sports', 'own')));
ALTER TABLE "messages" ADD CONSTRAINT "messages_image_step_check" CHECK ("image_step" IS NULL OR ("image_step" BETWEEN 1 AND 4 AND "author" = 'partner'));
ALTER TABLE "message_images" ADD CONSTRAINT "message_images_position_check" CHECK ("position" BETWEEN 0 AND 2);
ALTER TABLE "message_images" ADD CONSTRAINT "message_images_kind_check" CHECK ("kind" IN ('stock', 'upload'));
ALTER TABLE "message_images" ADD CONSTRAINT "message_images_provider_check" CHECK ("provider" IS NULL OR "provider" IN ('unsplash', 'pexels'));
ALTER TABLE "message_images" ADD CONSTRAINT "message_images_provider_image_id_check" CHECK ("provider_image_id" IS NULL OR "provider_image_id" ~ '^[A-Za-z0-9_-]{1,64}$');
ALTER TABLE "message_images" ADD CONSTRAINT "message_images_url_check" CHECK ("url" IS NULL OR "url" ~ '^https://images\.(unsplash|pexels)\.com/');
ALTER TABLE "message_images" ADD CONSTRAINT "message_images_thumb_url_check" CHECK ("thumb_url" IS NULL OR "thumb_url" ~ '^https://images\.(unsplash|pexels)\.com/');
ALTER TABLE "message_images" ADD CONSTRAINT "message_images_size_check" CHECK (("width" IS NULL AND "height" IS NULL) OR ("width" >= 1000 AND "height" >= 1 AND "width" >= 1.2 * "height"));
ALTER TABLE "message_images" ADD CONSTRAINT "message_images_report_url_check" CHECK ("report_url" IS NULL OR "report_url" ~ '^https://api\.unsplash\.com/photos/[A-Za-z0-9_-]{1,64}/download');
ALTER TABLE "message_images" ADD CONSTRAINT "message_images_kind_columns_check" CHECK (
  ("kind" = 'stock' AND "provider" IS NOT NULL AND "provider_image_id" IS NOT NULL AND "url" IS NOT NULL AND "thumb_url" IS NOT NULL AND "width" IS NOT NULL AND "height" IS NOT NULL AND "photographer" IS NOT NULL AND "photographer_url" IS NOT NULL AND "page_url" IS NOT NULL AND "subject" IS NOT NULL)
  OR ("kind" = 'upload' AND "provider" IS NULL AND "provider_image_id" IS NULL AND "url" IS NULL AND "thumb_url" IS NULL AND "width" IS NULL AND "height" IS NULL AND "alt" IS NULL AND "photographer" IS NULL AND "photographer_url" IS NULL AND "page_url" IS NULL AND "subject" IS NULL AND "report_url" IS NULL)
);
