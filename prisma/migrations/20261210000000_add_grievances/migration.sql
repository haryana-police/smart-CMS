-- Developer support / grievance register.
-- The Grievance models have existed in prisma/postgresql/full/schema.prisma for a
-- while, but no table was ever created: /api/grievances raised P2021, Next answered
-- 500 with an empty body and the browser client failed with
-- "Unexpected end of JSON input". Every statement below is idempotent so the
-- migration is also safe on databases where the tables were created by hand.

CREATE TABLE IF NOT EXISTS "Grievance" (
    id text NOT NULL,
    "ticketNumber" text NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    category text DEFAULT 'TECHNICAL'::text NOT NULL,
    priority text DEFAULT 'MEDIUM'::text NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    "raisedById" text NOT NULL,
    "raisedByUsername" text NOT NULL,
    "raisedByName" text NOT NULL,
    "raisedByRole" text NOT NULL,
    "policeStation" text,
    district text,
    "attachmentName" text,
    "attachmentType" text,
    "attachmentData" text,
    "resolutionRemarks" text,
    "resolvedBy" text,
    "resolvedAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    CONSTRAINT "Grievance_pkey" PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS "Grievance_ticketNumber_key" ON public."Grievance" USING btree ("ticketNumber");

CREATE INDEX IF NOT EXISTS "Grievance_raisedById_idx" ON public."Grievance" USING btree ("raisedById");

CREATE INDEX IF NOT EXISTS "Grievance_status_idx" ON public."Grievance" USING btree (status);

CREATE TABLE IF NOT EXISTS "GrievanceComment" (
    id text NOT NULL,
    "grievanceId" text NOT NULL,
    "authorId" text NOT NULL,
    "authorName" text NOT NULL,
    "authorRole" text NOT NULL,
    body text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT "GrievanceComment_pkey" PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS "GrievanceComment_grievanceId_idx" ON public."GrievanceComment" USING btree ("grievanceId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'GrievanceComment_grievanceId_fkey'
    ) THEN
        ALTER TABLE ONLY public."GrievanceComment"
            ADD CONSTRAINT "GrievanceComment_grievanceId_fkey"
            FOREIGN KEY ("grievanceId") REFERENCES public."Grievance"(id) ON UPDATE CASCADE ON DELETE CASCADE;
    END IF;
END $$;
