import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { readMasterLocationReferences } from "@/services/masterLocationReferences";
import type { ComplaintEvidenceAttachment, ComplaintItem } from "@/types";

type AttachmentDb = Pick<Prisma.TransactionClient, "complaintAttachment">;
type StoredAttachment = ComplaintEvidenceAttachment & { dataUrl?: unknown };

/**
 * Stable, same-origin URL for an attachment whose bytes live in
 * ComplaintAttachment instead of ComplaintRecord.payload. Keeping this in the
 * existing dataUrl field lets the current client/services use the URL without
 * changing their hydration or preview logic.
 */
export function complaintAttachmentUrl(complaintId: string, attachmentId: string): string {
  return `/api/complaints/${encodeURIComponent(complaintId)}/attachments/${encodeURIComponent(attachmentId)}`;
}

function isStoredDataUrl(value: unknown): value is string {
  return typeof value === "string" && (
    value.startsWith("data:") ||
    value.startsWith("http://") ||
    value.startsWith("https://")
  );
}

/**
 * Adds a lazy same-origin URL to attachments whose bytes were extracted from
 * the JSONB payload. Legacy records that still carry inline bytes keep working
 * until the migration/backfill removes them.
 */
export function withComplaintAttachmentUrls<T extends Pick<ComplaintItem, "id" | "attachments">>(
  complaint: T,
  forceStoredUrls = false,
): T {
  if (!Array.isArray(complaint.attachments)) return complaint;
  return {
    ...complaint,
    attachments: complaint.attachments.map((attachment) => {
      const candidate = attachment as StoredAttachment;
      const id = typeof candidate?.id === "string" ? candidate.id.trim() : "";
      if (!id) return attachment;
      if (!forceStoredUrls && isStoredDataUrl(candidate.dataUrl)) return attachment;
      if (typeof candidate.dataUrl === "string" && candidate.dataUrl.startsWith("/api/complaints/")) {
        return attachment;
      }
      return {
        ...attachment,
        dataUrl: complaintAttachmentUrl(complaint.id, id),
      };
    }) as ComplaintItem["attachments"],
  };
}

/** Removes the transport/storage dataUrl before the metadata is persisted. */
export function stripComplaintAttachmentDataUrls<T extends Pick<ComplaintItem, "attachments">>(
  complaint: T,
): T {
  if (!Array.isArray(complaint.attachments)) return complaint;
  return {
    ...complaint,
    attachments: complaint.attachments.map((attachment) => {
      const { dataUrl: _dataUrl, ...metadata } = attachment as StoredAttachment;
      return metadata as ComplaintEvidenceAttachment;
    }),
  };
}

/**
 * Stores attachment bytes out-of-line and returns the metadata-only record for
 * ComplaintRecord.payload. Incoming API URLs are ignored here; only fresh inline
 * data URLs are written, so a save round-trip cannot overwrite stored bytes with
 * a URL string.
 */
export async function storeComplaintAttachments<T extends Pick<ComplaintItem, "id" | "attachments">>(
  db: AttachmentDb,
  complaint: T,
): Promise<T> {
  if (!Array.isArray(complaint.attachments)) return complaint;

  const storedIds = new Set<string>();
  for (let index = 0; index < complaint.attachments.length; index += 1) {
    const attachment = complaint.attachments[index] as StoredAttachment;
    const id = typeof attachment?.id === "string" ? attachment.id.trim() : "";
    if (!id) continue;
    storedIds.add(id);

    if (!isStoredDataUrl(attachment.dataUrl)) continue;
    const dataUrl = attachment.dataUrl;
    await db.complaintAttachment.upsert({
      where: { complaintId_id: { complaintId: complaint.id, id } },
      create: {
        complaintId: complaint.id,
        id,
        position: index,
        dataUrl,
      },
      update: {
        position: index,
        dataUrl,
      },
      select: { id: true },
    });
  }

  if (storedIds.size === 0) {
    await db.complaintAttachment.deleteMany({ where: { complaintId: complaint.id } });
  } else {
    await db.complaintAttachment.deleteMany({
      where: { complaintId: complaint.id, id: { notIn: Array.from(storedIds) } },
    });
  }

  return stripComplaintAttachmentDataUrls(complaint);
}

export async function readComplaintAttachmentDataUrl(
  complaintId: string,
  attachmentId: string,
  db: AttachmentDb = prisma,
): Promise<string | null> {
  const row = await db.complaintAttachment.findUnique({
    where: { complaintId_id: { complaintId, id: attachmentId } },
    select: { dataUrl: true },
  });
  return row?.dataUrl ?? null;
}

export async function readComplaintAttachmentMetadata(
  complaintId: string,
  attachmentId: string,
  db: Pick<Prisma.TransactionClient, "$queryRaw"> = prisma,
): Promise<Pick<ComplaintEvidenceAttachment, "name" | "type" | "category"> | null> {
  const rows = await db.$queryRaw<{
    metadata: Pick<ComplaintEvidenceAttachment, "name" | "type" | "category"> | null;
  }[]>`
    SELECT (
      SELECT attachment - 'dataUrl'
      FROM "ComplaintRecord" complaint
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(complaint.payload -> 'attachments') = 'array'
          THEN complaint.payload -> 'attachments'
          ELSE '[]'::jsonb
        END
      ) attachment
      WHERE complaint.id = ${complaintId}
        AND attachment ->> 'id' = ${attachmentId}
      LIMIT 1
    ) AS metadata
  `;
  return rows[0]?.metadata ?? null;
}

/**
 * Minimal complaint projection for attachment authorization. It deliberately
 * does not select documents, reports, notes, or any other large payload field.
 */
export async function readComplaintForAttachmentAccess(
  complaintId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<ComplaintItem | null> {
  const rows = await db.$queryRaw<{ payload: ComplaintItem }[]>`
    SELECT jsonb_build_object(
      'id', payload->'id',
      'district', payload->'district',
      'policeStation', payload->'policeStation',
      'custodyUnit', payload->'custodyUnit',
      'assignedEoId', payload->'assignedEoId',
      'assignedEoPno', payload->'assignedEoPno',
      'assignedEoName', payload->'assignedEoName'
    ) AS payload
    FROM "ComplaintRecord"
    WHERE id = ${complaintId}
    LIMIT 1
  `;
  if (!rows[0]) return null;
  const locations = await readMasterLocationReferences(db);
  return locations.caseRecord(rows[0].payload, "name");
}
