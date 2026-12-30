-- Move complaint attachment binaries out of ComplaintRecord.payload.
-- The payload keeps the small metadata entries (without dataUrl), while the
-- binary data lives in its own table and is only read when an attachment is
-- actually requested.
BEGIN;

CREATE TABLE "ComplaintAttachment" (
    "complaintId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "dataUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ComplaintAttachment_pkey" PRIMARY KEY ("complaintId", "id")
);

CREATE INDEX "ComplaintAttachment_complaintId_position_idx"
    ON "ComplaintAttachment"("complaintId", "position");

ALTER TABLE "ComplaintAttachment"
    ADD CONSTRAINT "ComplaintAttachment_complaintId_fkey"
    FOREIGN KEY ("complaintId") REFERENCES "ComplaintRecord"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "ComplaintAttachment" ("complaintId", "id", "position", "dataUrl", "updatedAt")
SELECT
    complaint.id,
    attachment.value ->> 'id',
    (attachment.ordinality - 1)::integer,
    attachment.value ->> 'dataUrl',
    CURRENT_TIMESTAMP
FROM "ComplaintRecord" complaint
CROSS JOIN LATERAL jsonb_array_elements(
    CASE
        WHEN jsonb_typeof(complaint.payload -> 'attachments') = 'array'
        THEN complaint.payload -> 'attachments'
        ELSE '[]'::jsonb
    END
) WITH ORDINALITY AS attachment(value, ordinality)
WHERE jsonb_typeof(attachment.value -> 'dataUrl') = 'string'
  AND attachment.value ->> 'id' IS NOT NULL
  AND attachment.value ->> 'id' <> ''
  AND attachment.value ->> 'dataUrl' <> ''
ON CONFLICT ("complaintId", "id") DO NOTHING;

UPDATE "ComplaintRecord" complaint
SET payload = jsonb_set(
    complaint.payload,
    '{attachments}',
    COALESCE(
        (
            SELECT jsonb_agg(attachment.value - 'dataUrl' ORDER BY attachment.ordinality)
            FROM jsonb_array_elements(complaint.payload -> 'attachments')
                WITH ORDINALITY AS attachment(value, ordinality)
        ),
        '[]'::jsonb
    ),
    false
)
WHERE jsonb_typeof(complaint.payload -> 'attachments') = 'array'
  AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(complaint.payload -> 'attachments') attachment
      WHERE attachment ? 'dataUrl'
  );

COMMIT;
