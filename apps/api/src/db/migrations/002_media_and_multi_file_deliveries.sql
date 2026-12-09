-- MEDIA: public listing images/videos, re-encoded, unencrypted
ALTER TABLE files DROP CONSTRAINT files_purpose_check;
ALTER TABLE files ADD CONSTRAINT files_purpose_check
  CHECK (purpose IN ('FINAL', 'PREVIEW', 'EVIDENCE', 'MEDIA'));

-- every file of a delivery, in order; deliveries.final_file_id/preview_file_id mirror position 0
CREATE TABLE delivery_files (
  delivery_id     uuid NOT NULL REFERENCES deliveries ON DELETE CASCADE,
  position        integer NOT NULL CHECK (position >= 0),
  file_id         uuid NOT NULL REFERENCES files,
  preview_file_id uuid REFERENCES files,
  preview_mode    text NOT NULL CHECK (preview_mode IN ('AUTO', 'CUSTOM', 'NONE')),
  PRIMARY KEY (delivery_id, position),
  CHECK ((preview_mode = 'NONE') = (preview_file_id IS NULL))
);
CREATE INDEX delivery_files_file ON delivery_files (file_id);
CREATE INDEX delivery_files_preview ON delivery_files (preview_file_id) WHERE preview_file_id IS NOT NULL;

INSERT INTO delivery_files (delivery_id, position, file_id, preview_file_id, preview_mode)
SELECT id, 0, final_file_id, preview_file_id, CASE WHEN preview_file_id IS NULL THEN 'NONE' ELSE 'CUSTOM' END
FROM deliveries;

CREATE TABLE listing_media (
  id              uuid PRIMARY KEY,
  deployment_id   text NOT NULL REFERENCES deployments ON DELETE CASCADE,
  listing_id      uuid NOT NULL REFERENCES commission_listings ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('IMAGE', 'VIDEO')),
  -- jpeg for images, mp4 for videos
  display_file_id uuid NOT NULL REFERENCES files,
  -- jpeg: small copy of the image, or a frame of the video
  thumb_file_id   uuid NOT NULL REFERENCES files,
  original_name   text NOT NULL,
  width           integer NOT NULL CHECK (width > 0),
  height          integer NOT NULL CHECK (height > 0),
  is_cover        boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX listing_media_listing ON listing_media (listing_id, created_at, id);
CREATE INDEX listing_media_display ON listing_media (display_file_id);
CREATE INDEX listing_media_thumb ON listing_media (thumb_file_id);
CREATE UNIQUE INDEX listing_media_one_cover ON listing_media (listing_id) WHERE is_cover;
