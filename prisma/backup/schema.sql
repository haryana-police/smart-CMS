--
-- PostgreSQL database dump
--

\restrict zFDhRllWK3aCr1d5jShxt8Pcw4yJO8c0uKxKzw1K4fH5xON2MJYXbPPTPY8CWrH

-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.12

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: sync_cms_location_masters(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_cms_location_masters() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO "LocationState" (id, code, name, status, details)
  SELECT r->>'id', r->>'code', r->>'name', r->>'status', r
  FROM jsonb_array_elements(NEW.payload->'states') r
  ON CONFLICT (id) DO UPDATE SET code=EXCLUDED.code, name=EXCLUDED.name, status=EXCLUDED.status, details=EXCLUDED.details;

  INSERT INTO "LocationRange" (id, code, name, status, "stateId", details)
  SELECT r->>'id', r->>'code', r->>'name', r->>'status', r->>'stateId', r
  FROM jsonb_array_elements(NEW.payload->'ranges') r
  ON CONFLICT (id) DO UPDATE SET code=EXCLUDED.code, name=EXCLUDED.name, status=EXCLUDED.status, "stateId"=EXCLUDED."stateId", details=EXCLUDED.details;

  INSERT INTO "District" (id, code, name, status, "rangeId", details)
  SELECT r->>'id', r->>'code', r->>'name', r->>'status', r->>'rangeId', r
  FROM jsonb_array_elements(NEW.payload->'districts') r
  ON CONFLICT (id) DO UPDATE SET code=EXCLUDED.code, name=EXCLUDED.name, status=EXCLUDED.status, "rangeId"=EXCLUDED."rangeId", details=EXCLUDED.details;

  INSERT INTO "LocationPoliceStation" (id, code, name, status, "districtId", details)
  SELECT r->>'id', r->>'code', r->>'name', r->>'status', r->>'districtId', r
  FROM jsonb_array_elements(NEW.payload->'policeStations') r
  ON CONFLICT (id) DO UPDATE SET code=EXCLUDED.code, name=EXCLUDED.name, status=EXCLUDED.status, "districtId"=EXCLUDED."districtId", details=EXCLUDED.details;

  DELETE FROM "LocationPoliceStation" s WHERE NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.payload->'policeStations') r WHERE r->>'id' = s.id
  );
  DELETE FROM "District" d WHERE NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.payload->'districts') r WHERE r->>'id' = d.id
  );
  DELETE FROM "LocationRange" g WHERE NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.payload->'ranges') r WHERE r->>'id' = g.id
  );
  DELETE FROM "LocationState" s WHERE NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.payload->'states') r WHERE r->>'id' = s.id
  );
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ApprovalHistory; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ApprovalHistory" (
    id text NOT NULL,
    "reportId" text NOT NULL,
    "complaintId" text NOT NULL,
    "approverId" text NOT NULL,
    "approverRole" text NOT NULL,
    decision text NOT NULL,
    "officialRemarks" text NOT NULL,
    "decisionDate" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: AuditLog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AuditLog" (
    id text NOT NULL,
    "timestamp" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "userId" text,
    "userPno" text,
    "userRole" text,
    action text NOT NULL,
    "entityName" text NOT NULL,
    "entityId" text NOT NULL,
    "ipAddress" text,
    "userAgent" text,
    details text
);


--
-- Name: BuilderDraft; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BuilderDraft" (
    id text NOT NULL,
    name text NOT NULL,
    description text,
    content text NOT NULL,
    "documentStructure" text,
    "customFields" text,
    "caseId" text,
    "complaintNumber" text,
    "templateId" text,
    "createdBy" text NOT NULL,
    "createdByName" text,
    "createdByRank" text,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: BuilderTemplate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BuilderTemplate" (
    id text NOT NULL,
    name text NOT NULL,
    description text,
    content text NOT NULL,
    "documentStructure" text,
    "customFields" text,
    "createdBy" text NOT NULL,
    "createdByName" text,
    "createdByRank" text,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    "authSource" text DEFAULT 'HRMS'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: CaseDocumentEvent; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CaseDocumentEvent" (
    id bigint NOT NULL,
    kind text NOT NULL,
    "recordId" text NOT NULL,
    "officerId" text NOT NULL,
    action text NOT NULL,
    "timestamp" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: CaseDocumentEvent_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."CaseDocumentEvent_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: CaseDocumentEvent_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."CaseDocumentEvent_id_seq" OWNED BY public."CaseDocumentEvent".id;


--
-- Name: Complaint; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Complaint" (
    id text NOT NULL,
    "complaintNumber" text NOT NULL,
    source text DEFAULT 'WALK_IN_STATION'::text NOT NULL,
    category text NOT NULL,
    "subCategory" text,
    priority text DEFAULT 'ROUTINE'::text NOT NULL,
    status text DEFAULT 'REGISTERED'::text NOT NULL,
    "incidentDate" timestamp(3) without time zone,
    "incidentPlace" text NOT NULL,
    "incidentLandmark" text,
    "incidentDetails" text NOT NULL,
    "complainantName" text NOT NULL,
    "complainantFatherSpouse" text,
    "complainantGender" text NOT NULL,
    "complainantAge" integer,
    "complainantMobile" text NOT NULL,
    "complainantAltPhone" text,
    "complainantAadhaar" text,
    "complainantAddress" text NOT NULL,
    "complainantCity" text NOT NULL,
    "complainantDistrict" text NOT NULL,
    "complainantState" text DEFAULT 'Haryana'::text NOT NULL,
    "accusedDetails" text,
    "policeStationId" text NOT NULL,
    "registeredById" text NOT NULL,
    "assignedEoId" text,
    "assignedById" text,
    "assignedAt" timestamp(3) without time zone,
    "targetResolutionDate" timestamp(3) without time zone,
    "isSensitive" boolean DEFAULT false NOT NULL,
    "isFIRRecommended" boolean DEFAULT false NOT NULL,
    "recommendedFIRNumber" text,
    "directSendToFir" boolean DEFAULT false NOT NULL,
    "shoDecision" text,
    "rejectionReason" text,
    "rejectionAt" timestamp(3) without time zone,
    "rejectionBy" text,
    "rejectionCount" integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: ComplaintAssignmentHistory; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ComplaintAssignmentHistory" (
    id text NOT NULL,
    "complaintId" text NOT NULL,
    "previousEoId" text,
    "newEoId" text NOT NULL,
    "assignedById" text NOT NULL,
    "assignmentReason" text,
    "assignedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: ComplaintEvidence; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ComplaintEvidence" (
    id text NOT NULL,
    "complaintId" text NOT NULL,
    title text NOT NULL,
    "evidenceType" text NOT NULL,
    "fileUrl" text NOT NULL,
    "fileName" text NOT NULL,
    "fileSize" integer NOT NULL,
    "fileMimeType" text NOT NULL,
    "sha256Hash" text NOT NULL,
    "collectedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "collectedPlace" text,
    description text,
    "chainOfCustody" text,
    "uploadedById" text NOT NULL,
    "uploadedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: ComplaintRecord; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ComplaintRecord" (
    id text NOT NULL,
    "position" bigint NOT NULL,
    payload jsonb NOT NULL,
    district text GENERATED ALWAYS AS ((payload ->> 'district'::text)) STORED,
    "policeStation" text GENERATED ALWAYS AS ((payload ->> 'policeStation'::text)) STORED,
    "registrationNumber" text GENERATED ALWAYS AS ((payload ->> 'complaintNumber'::text)) STORED,
    "registrationDate" text GENERATED ALWAYS AS ("left"((payload ->> 'createdAt'::text), 10)) STORED,
    "registrationYear" text GENERATED ALWAYS AS ("left"((payload ->> 'createdAt'::text), 4)) STORED,
    status text GENERATED ALWAYS AS ((payload ->> 'status'::text)) STORED
);


--
-- Name: District; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."District" (
    id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    status text NOT NULL,
    "rangeId" text NOT NULL,
    details jsonb NOT NULL
);


--
-- Name: EnquiryActionLog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."EnquiryActionLog" (
    id text NOT NULL,
    "complaintId" text NOT NULL,
    "officerId" text NOT NULL,
    "actionType" text NOT NULL,
    "actionDate" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "locationVisited" text,
    "personsExamined" text,
    "summaryOfAction" text NOT NULL,
    "nextActionPlan" text,
    attachments text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: EnquiryReport; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."EnquiryReport" (
    id text NOT NULL,
    "complaintId" text NOT NULL,
    "submittedById" text NOT NULL,
    "briefFacts" text NOT NULL,
    "enquiryConductSummary" text NOT NULL,
    "keyFindings" text NOT NULL,
    recommendation text NOT NULL,
    "proposedLegalSections" text,
    "detailedRemarks" text,
    "isDraft" boolean DEFAULT true NOT NULL,
    "isApproved" boolean DEFAULT false NOT NULL,
    "submittedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: FirBailDetail; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FirBailDetail" (
    id text NOT NULL,
    "firId" text NOT NULL,
    "accusedId" text NOT NULL,
    "policeStation" text NOT NULL,
    district text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    "firSnapshotJson" text NOT NULL,
    "dataJson" text NOT NULL,
    "createdBy" text NOT NULL,
    "updatedBy" text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: FirCaseDiary; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FirCaseDiary" (
    "firId" text NOT NULL,
    id text NOT NULL,
    "position" bigint NOT NULL,
    payload jsonb NOT NULL
);


--
-- Name: FirCaseDiaryEvent; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FirCaseDiaryEvent" (
    id bigint NOT NULL,
    "firId" text NOT NULL,
    "diaryId" text NOT NULL,
    "officerId" text,
    action text NOT NULL,
    "timestamp" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: FirCaseDiaryEvent_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."FirCaseDiaryEvent_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: FirCaseDiaryEvent_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."FirCaseDiaryEvent_id_seq" OWNED BY public."FirCaseDiaryEvent".id;


--
-- Name: FirFinalReport; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FirFinalReport" (
    id text NOT NULL,
    "firId" text NOT NULL,
    "firNumber" text NOT NULL,
    "policeStation" text NOT NULL,
    district text NOT NULL,
    "reportNumber" text NOT NULL,
    "reportType" text NOT NULL,
    "reportCategory" text NOT NULL,
    "finalReportReason" text NOT NULL,
    "investigationStatus" text NOT NULL,
    "chargeSheetType" text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    state text DEFAULT 'SAVED'::text NOT NULL,
    "formDataJson" text NOT NULL,
    "firSnapshotJson" text NOT NULL,
    "reportJson" text NOT NULL,
    "createdBy" text NOT NULL,
    "updatedBy" text NOT NULL,
    "sentToShoAt" timestamp(3) without time zone,
    "sentToShoBy" text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: FirFinalReportAccused; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FirFinalReportAccused" (
    id text NOT NULL,
    "reportId" text NOT NULL,
    "accusedId" text NOT NULL,
    name text NOT NULL,
    action text NOT NULL,
    status text NOT NULL,
    "detailsJson" text NOT NULL
);


--
-- Name: FirFinalReportEvent; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FirFinalReportEvent" (
    id text NOT NULL,
    "reportId" text NOT NULL,
    "firId" text NOT NULL,
    action text NOT NULL,
    version integer NOT NULL,
    "actorId" text NOT NULL,
    "snapshotJson" text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: FirRecord; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FirRecord" (
    id text NOT NULL,
    "position" bigint NOT NULL,
    payload jsonb NOT NULL,
    district text GENERATED ALWAYS AS ((payload ->> 'district'::text)) STORED,
    "policeStation" text GENERATED ALWAYS AS ((payload ->> 'policeStation'::text)) STORED,
    "registrationNumber" text GENERATED ALWAYS AS ((payload ->> 'firNumber'::text)) STORED,
    "registrationDate" text GENERATED ALWAYS AS ("left"((payload ->> 'firDate'::text), 10)) STORED,
    "registrationYear" text GENERATED ALWAYS AS ("left"((payload ->> 'firDate'::text), 4)) STORED,
    status text GENERATED ALWAYS AS ((payload ->> 'status'::text)) STORED
);


--
-- Name: GDRecord; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."GDRecord" (
    id text NOT NULL,
    "gdNumber" text NOT NULL,
    "sequencePerDay" integer NOT NULL,
    "gdDate" timestamp(3) without time zone NOT NULL,
    "entryDateTime" timestamp(3) without time zone NOT NULL,
    "policeStation" text DEFAULT 'PS City Thanesar'::text NOT NULL,
    district text DEFAULT 'Kurukshetra'::text NOT NULL,
    "typeCode" text NOT NULL,
    category text NOT NULL,
    "typeDisplay" text NOT NULL,
    "typeDisplayHi" text NOT NULL,
    subject text NOT NULL,
    narrative text NOT NULL,
    "entryForOfficerJson" text NOT NULL,
    "actualAuthorJson" text NOT NULL,
    status text DEFAULT 'LOCKED'::text NOT NULL,
    source text DEFAULT 'MANUAL_ENTRY'::text NOT NULL,
    "isLocked" boolean DEFAULT true NOT NULL,
    "isDraft" boolean DEFAULT false NOT NULL,
    "relatedRecordsJson" text,
    "auditTrailJson" text,
    "verificationAuditId" text,
    "verifiedByJson" text,
    "verificationTimestamp" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: GeneralDiaryEntry; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."GeneralDiaryEntry" (
    id text NOT NULL,
    "gdNumber" text NOT NULL,
    "sequencePerDay" integer NOT NULL,
    "gdDate" timestamp(3) without time zone NOT NULL,
    "entryTime" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "entryType" text NOT NULL,
    subject text NOT NULL,
    narrative text NOT NULL,
    "policeStationId" text NOT NULL,
    "loggedById" text NOT NULL,
    "relatedComplaintId" text,
    "isLocked" boolean DEFAULT true NOT NULL,
    "isAddendum" boolean DEFAULT false NOT NULL,
    "parentGdEntryId" text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: Grievance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Grievance" (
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
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: GrievanceComment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."GrievanceComment" (
    id text NOT NULL,
    "grievanceId" text NOT NULL,
    "authorId" text NOT NULL,
    "authorName" text NOT NULL,
    "authorRole" text NOT NULL,
    body text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: ImportedJsonDocument; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ImportedJsonDocument" (
    path text NOT NULL,
    payload jsonb NOT NULL
);


--
-- Name: KalandraRecord; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."KalandraRecord" (
    id text NOT NULL,
    "ownerId" text NOT NULL,
    district text NOT NULL,
    "policeStation" text NOT NULL,
    "registrationDate" text NOT NULL,
    "registrationYear" text NOT NULL,
    "registrationNumber" text NOT NULL,
    sequence integer NOT NULL,
    status text NOT NULL,
    "updatedAt" text NOT NULL,
    archived boolean DEFAULT false NOT NULL,
    payload jsonb NOT NULL
);


--
-- Name: LocationPoliceStation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LocationPoliceStation" (
    id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    status text NOT NULL,
    "districtId" text NOT NULL,
    details jsonb NOT NULL
);


--
-- Name: LocationRange; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LocationRange" (
    id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    status text NOT NULL,
    "stateId" text NOT NULL,
    details jsonb NOT NULL
);


--
-- Name: LocationState; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LocationState" (
    id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    status text NOT NULL,
    details jsonb NOT NULL
);


--
-- Name: PoliceUnit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PoliceUnit" (
    id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    type text NOT NULL,
    district text NOT NULL,
    range text NOT NULL,
    "contactPhone" text,
    email text,
    address text,
    "parentId" text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: ScrutinyRecord; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ScrutinyRecord" (
    id text NOT NULL,
    "firId" text NOT NULL,
    "ownerId" text NOT NULL,
    revision text NOT NULL,
    "updatedAt" text NOT NULL,
    payload jsonb NOT NULL
);


--
-- Name: TaDaBill; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TaDaBill" (
    id text NOT NULL,
    "ownerId" text NOT NULL,
    status text NOT NULL,
    "updatedAt" text NOT NULL,
    deleted boolean DEFAULT false NOT NULL,
    payload text NOT NULL,
    "policeStation" text,
    district text,
    "registrationNumber" text,
    "registrationDate" text
);


--
-- Name: TaDaBillEvent; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TaDaBillEvent" (
    id text NOT NULL,
    "billId" text NOT NULL,
    "officerId" text NOT NULL,
    action text NOT NULL,
    "timestamp" text NOT NULL
);


--
-- Name: TaDaBillLine; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TaDaBillLine" (
    "billId" text NOT NULL,
    form text NOT NULL,
    "position" integer NOT NULL,
    payload text NOT NULL
);


--
-- Name: User; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."User" (
    id text NOT NULL,
    pno text NOT NULL,
    "beltNumber" text,
    "fullName" text NOT NULL,
    rank text NOT NULL,
    role text NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    "mobileNumber" text,
    email text,
    "passwordHash" text NOT NULL,
    "unitId" text NOT NULL,
    "lastLoginAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: WeeklyDiaryRecord; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WeeklyDiaryRecord" (
    key text NOT NULL,
    "ownerId" text,
    station text NOT NULL,
    "fromDate" text NOT NULL,
    "toDate" text NOT NULL,
    revision text,
    payload jsonb NOT NULL
);


--
-- Name: _prisma_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public._prisma_migrations (
    id character varying(36) NOT NULL,
    checksum character varying(64) NOT NULL,
    finished_at timestamp with time zone,
    migration_name character varying(255) NOT NULL,
    logs text,
    rolled_back_at timestamp with time zone,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    applied_steps_count integer DEFAULT 0 NOT NULL
);


--
-- Name: CaseDocumentEvent id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CaseDocumentEvent" ALTER COLUMN id SET DEFAULT nextval('public."CaseDocumentEvent_id_seq"'::regclass);


--
-- Name: FirCaseDiaryEvent id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirCaseDiaryEvent" ALTER COLUMN id SET DEFAULT nextval('public."FirCaseDiaryEvent_id_seq"'::regclass);


--
-- Name: ApprovalHistory ApprovalHistory_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApprovalHistory"
    ADD CONSTRAINT "ApprovalHistory_pkey" PRIMARY KEY (id);


--
-- Name: AuditLog AuditLog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AuditLog"
    ADD CONSTRAINT "AuditLog_pkey" PRIMARY KEY (id);


--
-- Name: BuilderDraft BuilderDraft_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BuilderDraft"
    ADD CONSTRAINT "BuilderDraft_pkey" PRIMARY KEY (id);


--
-- Name: BuilderTemplate BuilderTemplate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BuilderTemplate"
    ADD CONSTRAINT "BuilderTemplate_pkey" PRIMARY KEY (id);


--
-- Name: CaseDocumentEvent CaseDocumentEvent_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CaseDocumentEvent"
    ADD CONSTRAINT "CaseDocumentEvent_pkey" PRIMARY KEY (id);


--
-- Name: ComplaintAssignmentHistory ComplaintAssignmentHistory_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ComplaintAssignmentHistory"
    ADD CONSTRAINT "ComplaintAssignmentHistory_pkey" PRIMARY KEY (id);


--
-- Name: ComplaintEvidence ComplaintEvidence_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ComplaintEvidence"
    ADD CONSTRAINT "ComplaintEvidence_pkey" PRIMARY KEY (id);


--
-- Name: ComplaintRecord ComplaintRecord_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ComplaintRecord"
    ADD CONSTRAINT "ComplaintRecord_pkey" PRIMARY KEY (id);


--
-- Name: Complaint Complaint_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Complaint"
    ADD CONSTRAINT "Complaint_pkey" PRIMARY KEY (id);


--
-- Name: District District_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."District"
    ADD CONSTRAINT "District_pkey" PRIMARY KEY (id);


--
-- Name: EnquiryActionLog EnquiryActionLog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnquiryActionLog"
    ADD CONSTRAINT "EnquiryActionLog_pkey" PRIMARY KEY (id);


--
-- Name: EnquiryReport EnquiryReport_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnquiryReport"
    ADD CONSTRAINT "EnquiryReport_pkey" PRIMARY KEY (id);


--
-- Name: FirBailDetail FirBailDetail_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirBailDetail"
    ADD CONSTRAINT "FirBailDetail_pkey" PRIMARY KEY (id);


--
-- Name: FirCaseDiaryEvent FirCaseDiaryEvent_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirCaseDiaryEvent"
    ADD CONSTRAINT "FirCaseDiaryEvent_pkey" PRIMARY KEY (id);


--
-- Name: FirCaseDiary FirCaseDiary_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirCaseDiary"
    ADD CONSTRAINT "FirCaseDiary_pkey" PRIMARY KEY ("firId", id);


--
-- Name: FirFinalReportAccused FirFinalReportAccused_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirFinalReportAccused"
    ADD CONSTRAINT "FirFinalReportAccused_pkey" PRIMARY KEY (id);


--
-- Name: FirFinalReportEvent FirFinalReportEvent_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirFinalReportEvent"
    ADD CONSTRAINT "FirFinalReportEvent_pkey" PRIMARY KEY (id);


--
-- Name: FirFinalReport FirFinalReport_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirFinalReport"
    ADD CONSTRAINT "FirFinalReport_pkey" PRIMARY KEY (id);


--
-- Name: FirRecord FirRecord_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirRecord"
    ADD CONSTRAINT "FirRecord_pkey" PRIMARY KEY (id);


--
-- Name: GDRecord GDRecord_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GDRecord"
    ADD CONSTRAINT "GDRecord_pkey" PRIMARY KEY (id);


--
-- Name: GeneralDiaryEntry GeneralDiaryEntry_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GeneralDiaryEntry"
    ADD CONSTRAINT "GeneralDiaryEntry_pkey" PRIMARY KEY (id);


--
-- Name: GrievanceComment GrievanceComment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GrievanceComment"
    ADD CONSTRAINT "GrievanceComment_pkey" PRIMARY KEY (id);


--
-- Name: Grievance Grievance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Grievance"
    ADD CONSTRAINT "Grievance_pkey" PRIMARY KEY (id);


--
-- Name: ImportedJsonDocument ImportedJsonDocument_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ImportedJsonDocument"
    ADD CONSTRAINT "ImportedJsonDocument_pkey" PRIMARY KEY (path);


--
-- Name: KalandraRecord KalandraRecord_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."KalandraRecord"
    ADD CONSTRAINT "KalandraRecord_pkey" PRIMARY KEY (id);


--
-- Name: LocationPoliceStation LocationPoliceStation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LocationPoliceStation"
    ADD CONSTRAINT "LocationPoliceStation_pkey" PRIMARY KEY (id);


--
-- Name: LocationRange LocationRange_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LocationRange"
    ADD CONSTRAINT "LocationRange_pkey" PRIMARY KEY (id);


--
-- Name: LocationState LocationState_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LocationState"
    ADD CONSTRAINT "LocationState_pkey" PRIMARY KEY (id);


--
-- Name: PoliceUnit PoliceUnit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoliceUnit"
    ADD CONSTRAINT "PoliceUnit_pkey" PRIMARY KEY (id);


--
-- Name: ScrutinyRecord ScrutinyRecord_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ScrutinyRecord"
    ADD CONSTRAINT "ScrutinyRecord_pkey" PRIMARY KEY (id);


--
-- Name: TaDaBillEvent TaDaBillEvent_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TaDaBillEvent"
    ADD CONSTRAINT "TaDaBillEvent_pkey" PRIMARY KEY (id);


--
-- Name: TaDaBillLine TaDaBillLine_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TaDaBillLine"
    ADD CONSTRAINT "TaDaBillLine_pkey" PRIMARY KEY ("billId", form, "position");


--
-- Name: TaDaBill TaDaBill_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TaDaBill"
    ADD CONSTRAINT "TaDaBill_pkey" PRIMARY KEY (id);


--
-- Name: User User_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."User"
    ADD CONSTRAINT "User_pkey" PRIMARY KEY (id);


--
-- Name: WeeklyDiaryRecord WeeklyDiaryRecord_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WeeklyDiaryRecord"
    ADD CONSTRAINT "WeeklyDiaryRecord_pkey" PRIMARY KEY (key);


--
-- Name: _prisma_migrations _prisma_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public._prisma_migrations
    ADD CONSTRAINT _prisma_migrations_pkey PRIMARY KEY (id);


--
-- Name: ApprovalHistory_complaintId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ApprovalHistory_complaintId_idx" ON public."ApprovalHistory" USING btree ("complaintId");


--
-- Name: ApprovalHistory_reportId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ApprovalHistory_reportId_idx" ON public."ApprovalHistory" USING btree ("reportId");


--
-- Name: AuditLog_entityName_entityId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "AuditLog_entityName_entityId_idx" ON public."AuditLog" USING btree ("entityName", "entityId");


--
-- Name: AuditLog_timestamp_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "AuditLog_timestamp_idx" ON public."AuditLog" USING btree ("timestamp");


--
-- Name: AuditLog_userId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "AuditLog_userId_idx" ON public."AuditLog" USING btree ("userId");


--
-- Name: BuilderDraft_caseId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "BuilderDraft_caseId_idx" ON public."BuilderDraft" USING btree ("caseId");


--
-- Name: BuilderDraft_createdBy_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "BuilderDraft_createdBy_idx" ON public."BuilderDraft" USING btree ("createdBy");


--
-- Name: BuilderDraft_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "BuilderDraft_status_idx" ON public."BuilderDraft" USING btree (status);


--
-- Name: BuilderDraft_templateId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "BuilderDraft_templateId_idx" ON public."BuilderDraft" USING btree ("templateId");


--
-- Name: BuilderTemplate_createdBy_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "BuilderTemplate_createdBy_idx" ON public."BuilderTemplate" USING btree ("createdBy");


--
-- Name: BuilderTemplate_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "BuilderTemplate_status_idx" ON public."BuilderTemplate" USING btree (status);


--
-- Name: CaseDocumentEvent_kind_recordId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "CaseDocumentEvent_kind_recordId_idx" ON public."CaseDocumentEvent" USING btree (kind, "recordId");


--
-- Name: ComplaintAssignmentHistory_complaintId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ComplaintAssignmentHistory_complaintId_idx" ON public."ComplaintAssignmentHistory" USING btree ("complaintId");


--
-- Name: ComplaintEvidence_complaintId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ComplaintEvidence_complaintId_idx" ON public."ComplaintEvidence" USING btree ("complaintId");


--
-- Name: ComplaintEvidence_sha256Hash_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ComplaintEvidence_sha256Hash_idx" ON public."ComplaintEvidence" USING btree ("sha256Hash");


--
-- Name: ComplaintRecord_district_policeStation_registrationDate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ComplaintRecord_district_policeStation_registrationDate_idx" ON public."ComplaintRecord" USING btree (district, "policeStation", "registrationDate");


--
-- Name: ComplaintRecord_registration_identity_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "ComplaintRecord_registration_identity_key" ON public."ComplaintRecord" USING btree (district, "policeStation", "registrationYear", "registrationNumber");


--
-- Name: ComplaintRecord_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ComplaintRecord_status_idx" ON public."ComplaintRecord" USING btree (status);


--
-- Name: Complaint_assignedEoId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Complaint_assignedEoId_idx" ON public."Complaint" USING btree ("assignedEoId");


--
-- Name: Complaint_complaintNumber_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Complaint_complaintNumber_idx" ON public."Complaint" USING btree ("complaintNumber");


--
-- Name: Complaint_complaintNumber_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Complaint_complaintNumber_key" ON public."Complaint" USING btree ("complaintNumber");


--
-- Name: Complaint_policeStationId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Complaint_policeStationId_idx" ON public."Complaint" USING btree ("policeStationId");


--
-- Name: Complaint_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Complaint_status_idx" ON public."Complaint" USING btree (status);


--
-- Name: District_rangeId_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "District_rangeId_code_key" ON public."District" USING btree ("rangeId", code);


--
-- Name: EnquiryActionLog_complaintId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "EnquiryActionLog_complaintId_idx" ON public."EnquiryActionLog" USING btree ("complaintId");


--
-- Name: EnquiryActionLog_officerId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "EnquiryActionLog_officerId_idx" ON public."EnquiryActionLog" USING btree ("officerId");


--
-- Name: EnquiryReport_complaintId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "EnquiryReport_complaintId_idx" ON public."EnquiryReport" USING btree ("complaintId");


--
-- Name: FirBailDetail_firId_accusedId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "FirBailDetail_firId_accusedId_idx" ON public."FirBailDetail" USING btree ("firId", "accusedId");


--
-- Name: FirFinalReportAccused_accusedId_action_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "FirFinalReportAccused_accusedId_action_idx" ON public."FirFinalReportAccused" USING btree ("accusedId", action);


--
-- Name: FirFinalReportAccused_reportId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "FirFinalReportAccused_reportId_idx" ON public."FirFinalReportAccused" USING btree ("reportId");


--
-- Name: FirFinalReportEvent_firId_createdAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "FirFinalReportEvent_firId_createdAt_idx" ON public."FirFinalReportEvent" USING btree ("firId", "createdAt");


--
-- Name: FirFinalReportEvent_reportId_version_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "FirFinalReportEvent_reportId_version_idx" ON public."FirFinalReportEvent" USING btree ("reportId", version);


--
-- Name: FirFinalReport_firId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "FirFinalReport_firId_idx" ON public."FirFinalReport" USING btree ("firId");


--
-- Name: FirFinalReport_policeStation_state_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "FirFinalReport_policeStation_state_idx" ON public."FirFinalReport" USING btree ("policeStation", state);


--
-- Name: FirFinalReport_reportType_chargeSheetType_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "FirFinalReport_reportType_chargeSheetType_idx" ON public."FirFinalReport" USING btree ("reportType", "chargeSheetType");


--
-- Name: FirRecord_district_policeStation_registrationDate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "FirRecord_district_policeStation_registrationDate_idx" ON public."FirRecord" USING btree (district, "policeStation", "registrationDate");


--
-- Name: FirRecord_registration_identity_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "FirRecord_registration_identity_key" ON public."FirRecord" USING btree (district, "policeStation", "registrationYear", "registrationNumber");


--
-- Name: FirRecord_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "FirRecord_status_idx" ON public."FirRecord" USING btree (status);


--
-- Name: GDRecord_gdDate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "GDRecord_gdDate_idx" ON public."GDRecord" USING btree ("gdDate");


--
-- Name: GDRecord_gdNumber_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "GDRecord_gdNumber_key" ON public."GDRecord" USING btree ("gdNumber");


--
-- Name: GDRecord_isDraft_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "GDRecord_isDraft_idx" ON public."GDRecord" USING btree ("isDraft");


--
-- Name: GDRecord_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "GDRecord_status_idx" ON public."GDRecord" USING btree (status);


--
-- Name: GDRecord_subject_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "GDRecord_subject_idx" ON public."GDRecord" USING btree (subject);


--
-- Name: GDRecord_typeCode_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "GDRecord_typeCode_idx" ON public."GDRecord" USING btree ("typeCode");


--
-- Name: GeneralDiaryEntry_entryType_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "GeneralDiaryEntry_entryType_idx" ON public."GeneralDiaryEntry" USING btree ("entryType");


--
-- Name: GeneralDiaryEntry_policeStationId_gdDate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "GeneralDiaryEntry_policeStationId_gdDate_idx" ON public."GeneralDiaryEntry" USING btree ("policeStationId", "gdDate");


--
-- Name: GeneralDiaryEntry_policeStationId_gdDate_sequencePerDay_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "GeneralDiaryEntry_policeStationId_gdDate_sequencePerDay_key" ON public."GeneralDiaryEntry" USING btree ("policeStationId", "gdDate", "sequencePerDay");


--
-- Name: GrievanceComment_grievanceId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "GrievanceComment_grievanceId_idx" ON public."GrievanceComment" USING btree ("grievanceId");


--
-- Name: Grievance_raisedById_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Grievance_raisedById_idx" ON public."Grievance" USING btree ("raisedById");


--
-- Name: Grievance_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Grievance_status_idx" ON public."Grievance" USING btree (status);


--
-- Name: Grievance_ticketNumber_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Grievance_ticketNumber_key" ON public."Grievance" USING btree ("ticketNumber");


--
-- Name: KalandraRecord_station_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "KalandraRecord_station_date_idx" ON public."KalandraRecord" USING btree (district, "policeStation", "registrationDate");


--
-- Name: KalandraRecord_station_number_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "KalandraRecord_station_number_key" ON public."KalandraRecord" USING btree (district, "policeStation", "registrationNumber");


--
-- Name: KalandraRecord_station_year_sequence_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "KalandraRecord_station_year_sequence_key" ON public."KalandraRecord" USING btree (district, "policeStation", "registrationYear", sequence);


--
-- Name: LocationPoliceStation_districtId_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "LocationPoliceStation_districtId_code_key" ON public."LocationPoliceStation" USING btree ("districtId", code);


--
-- Name: LocationRange_stateId_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "LocationRange_stateId_code_key" ON public."LocationRange" USING btree ("stateId", code);


--
-- Name: LocationState_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "LocationState_code_key" ON public."LocationState" USING btree (code);


--
-- Name: PoliceUnit_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "PoliceUnit_code_key" ON public."PoliceUnit" USING btree (code);


--
-- Name: PoliceUnit_district_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "PoliceUnit_district_idx" ON public."PoliceUnit" USING btree (district);


--
-- Name: PoliceUnit_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "PoliceUnit_type_idx" ON public."PoliceUnit" USING btree (type);


--
-- Name: ScrutinyRecord_firId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ScrutinyRecord_firId_idx" ON public."ScrutinyRecord" USING btree ("firId");


--
-- Name: ScrutinyRecord_ownerId_updatedAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ScrutinyRecord_ownerId_updatedAt_idx" ON public."ScrutinyRecord" USING btree ("ownerId", "updatedAt");


--
-- Name: TaDaBill_ownerId_updatedAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "TaDaBill_ownerId_updatedAt_idx" ON public."TaDaBill" USING btree ("ownerId", "updatedAt");


--
-- Name: TaDaBill_station_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "TaDaBill_station_date_idx" ON public."TaDaBill" USING btree (district, "policeStation", "registrationDate");


--
-- Name: User_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "User_email_key" ON public."User" USING btree (email);


--
-- Name: User_mobileNumber_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "User_mobileNumber_key" ON public."User" USING btree ("mobileNumber");


--
-- Name: User_pno_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "User_pno_key" ON public."User" USING btree (pno);


--
-- Name: User_role_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "User_role_idx" ON public."User" USING btree (role);


--
-- Name: User_unitId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "User_unitId_idx" ON public."User" USING btree ("unitId");


--
-- Name: ImportedJsonDocument sync_cms_location_masters; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_cms_location_masters AFTER INSERT OR UPDATE OF payload ON public."ImportedJsonDocument" FOR EACH ROW WHEN ((new.path = 'locations-master-store.json'::text)) EXECUTE FUNCTION public.sync_cms_location_masters();


--
-- Name: ApprovalHistory ApprovalHistory_approverId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApprovalHistory"
    ADD CONSTRAINT "ApprovalHistory_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: ApprovalHistory ApprovalHistory_complaintId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApprovalHistory"
    ADD CONSTRAINT "ApprovalHistory_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES public."Complaint"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ApprovalHistory ApprovalHistory_reportId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApprovalHistory"
    ADD CONSTRAINT "ApprovalHistory_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES public."EnquiryReport"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: AuditLog AuditLog_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AuditLog"
    ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BuilderDraft BuilderDraft_templateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BuilderDraft"
    ADD CONSTRAINT "BuilderDraft_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES public."BuilderTemplate"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ComplaintAssignmentHistory ComplaintAssignmentHistory_complaintId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ComplaintAssignmentHistory"
    ADD CONSTRAINT "ComplaintAssignmentHistory_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES public."Complaint"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ComplaintEvidence ComplaintEvidence_complaintId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ComplaintEvidence"
    ADD CONSTRAINT "ComplaintEvidence_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES public."Complaint"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Complaint Complaint_assignedById_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Complaint"
    ADD CONSTRAINT "Complaint_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Complaint Complaint_assignedEoId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Complaint"
    ADD CONSTRAINT "Complaint_assignedEoId_fkey" FOREIGN KEY ("assignedEoId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Complaint Complaint_policeStationId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Complaint"
    ADD CONSTRAINT "Complaint_policeStationId_fkey" FOREIGN KEY ("policeStationId") REFERENCES public."PoliceUnit"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Complaint Complaint_registeredById_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Complaint"
    ADD CONSTRAINT "Complaint_registeredById_fkey" FOREIGN KEY ("registeredById") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: District District_rangeId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."District"
    ADD CONSTRAINT "District_rangeId_fkey" FOREIGN KEY ("rangeId") REFERENCES public."LocationRange"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: EnquiryActionLog EnquiryActionLog_complaintId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnquiryActionLog"
    ADD CONSTRAINT "EnquiryActionLog_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES public."Complaint"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: EnquiryActionLog EnquiryActionLog_officerId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnquiryActionLog"
    ADD CONSTRAINT "EnquiryActionLog_officerId_fkey" FOREIGN KEY ("officerId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: EnquiryReport EnquiryReport_complaintId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnquiryReport"
    ADD CONSTRAINT "EnquiryReport_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES public."Complaint"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: EnquiryReport EnquiryReport_submittedById_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnquiryReport"
    ADD CONSTRAINT "EnquiryReport_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: FirCaseDiaryEvent FirCaseDiaryEvent_firId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirCaseDiaryEvent"
    ADD CONSTRAINT "FirCaseDiaryEvent_firId_fkey" FOREIGN KEY ("firId") REFERENCES public."FirRecord"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: FirCaseDiary FirCaseDiary_firId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirCaseDiary"
    ADD CONSTRAINT "FirCaseDiary_firId_fkey" FOREIGN KEY ("firId") REFERENCES public."FirRecord"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: FirFinalReportAccused FirFinalReportAccused_reportId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirFinalReportAccused"
    ADD CONSTRAINT "FirFinalReportAccused_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES public."FirFinalReport"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: FirFinalReportEvent FirFinalReportEvent_reportId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FirFinalReportEvent"
    ADD CONSTRAINT "FirFinalReportEvent_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES public."FirFinalReport"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: GeneralDiaryEntry GeneralDiaryEntry_loggedById_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GeneralDiaryEntry"
    ADD CONSTRAINT "GeneralDiaryEntry_loggedById_fkey" FOREIGN KEY ("loggedById") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: GeneralDiaryEntry GeneralDiaryEntry_parentGdEntryId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GeneralDiaryEntry"
    ADD CONSTRAINT "GeneralDiaryEntry_parentGdEntryId_fkey" FOREIGN KEY ("parentGdEntryId") REFERENCES public."GeneralDiaryEntry"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: GeneralDiaryEntry GeneralDiaryEntry_policeStationId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GeneralDiaryEntry"
    ADD CONSTRAINT "GeneralDiaryEntry_policeStationId_fkey" FOREIGN KEY ("policeStationId") REFERENCES public."PoliceUnit"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: GeneralDiaryEntry GeneralDiaryEntry_relatedComplaintId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GeneralDiaryEntry"
    ADD CONSTRAINT "GeneralDiaryEntry_relatedComplaintId_fkey" FOREIGN KEY ("relatedComplaintId") REFERENCES public."Complaint"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: GrievanceComment GrievanceComment_grievanceId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GrievanceComment"
    ADD CONSTRAINT "GrievanceComment_grievanceId_fkey" FOREIGN KEY ("grievanceId") REFERENCES public."Grievance"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: LocationPoliceStation LocationPoliceStation_districtId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LocationPoliceStation"
    ADD CONSTRAINT "LocationPoliceStation_districtId_fkey" FOREIGN KEY ("districtId") REFERENCES public."District"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: LocationRange LocationRange_stateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LocationRange"
    ADD CONSTRAINT "LocationRange_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES public."LocationState"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: PoliceUnit PoliceUnit_parentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoliceUnit"
    ADD CONSTRAINT "PoliceUnit_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES public."PoliceUnit"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ScrutinyRecord ScrutinyRecord_firId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ScrutinyRecord"
    ADD CONSTRAINT "ScrutinyRecord_firId_fkey" FOREIGN KEY ("firId") REFERENCES public."FirRecord"(id) ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;


--
-- Name: TaDaBillEvent TaDaBillEvent_billId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TaDaBillEvent"
    ADD CONSTRAINT "TaDaBillEvent_billId_fkey" FOREIGN KEY ("billId") REFERENCES public."TaDaBill"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: TaDaBillLine TaDaBillLine_billId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TaDaBillLine"
    ADD CONSTRAINT "TaDaBillLine_billId_fkey" FOREIGN KEY ("billId") REFERENCES public."TaDaBill"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: User User_unitId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."User"
    ADD CONSTRAINT "User_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES public."PoliceUnit"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Grievances & Developer Support (Grievance, GrievanceComment)
-- Added by migration 20261210000000_add_grievances; repeated here because the
-- bootstrap script builds a fresh database from this dump, not from migrations.
--

CREATE TABLE IF NOT EXISTS public."Grievance" (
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

CREATE TABLE IF NOT EXISTS public."GrievanceComment" (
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


--
-- PostgreSQL database dump complete
--

\unrestrict zFDhRllWK3aCr1d5jShxt8Pcw4yJO8c0uKxKzw1K4fH5xON2MJYXbPPTPY8CWrH

-- Special Investigation Team (SIT) tables. Kept idempotent so reloading this
-- dump never drops already-created SIT records.
CREATE TABLE IF NOT EXISTS "Sit" (
    "id" TEXT NOT NULL,
    "sitNumber" TEXT NOT NULL,
    "title" TEXT,
    "purpose" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "district" TEXT,
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdByRole" TEXT,
    "createdByStation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "closedByName" TEXT,
    CONSTRAINT "Sit_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Sit_sitNumber_key" ON "Sit"("sitNumber");
CREATE INDEX IF NOT EXISTS "Sit_status_idx" ON "Sit"("status");
CREATE INDEX IF NOT EXISTS "Sit_createdById_idx" ON "Sit"("createdById");
CREATE INDEX IF NOT EXISTS "Sit_district_idx" ON "Sit"("district");
CREATE TABLE IF NOT EXISTS "SitFir" (
    "id" TEXT NOT NULL,
    "sitId" TEXT NOT NULL,
    "firId" TEXT NOT NULL,
    "firNumber" TEXT,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SitFir_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SitFir_sitId_firId_key" ON "SitFir"("sitId", "firId");
CREATE INDEX IF NOT EXISTS "SitFir_firId_idx" ON "SitFir"("firId");
CREATE INDEX IF NOT EXISTS "SitFir_sitId_idx" ON "SitFir"("sitId");
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SitFir_sitId_fkey') THEN
        ALTER TABLE "SitFir" ADD CONSTRAINT "SitFir_sitId_fkey"
            FOREIGN KEY ("sitId") REFERENCES "Sit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
CREATE TABLE IF NOT EXISTS "SitMember" (
    "id" TEXT NOT NULL,
    "sitId" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "rank" TEXT,
    "pno" TEXT,
    "role" TEXT,
    "policeStation" TEXT,
    "policeStationId" TEXT,
    "district" TEXT,
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SitMember_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SitMember_sitId_idx" ON "SitMember"("sitId");
CREATE INDEX IF NOT EXISTS "SitMember_userId_idx" ON "SitMember"("userId");
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SitMember_sitId_fkey') THEN
        ALTER TABLE "SitMember" ADD CONSTRAINT "SitMember_sitId_fkey"
            FOREIGN KEY ("sitId") REFERENCES "Sit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
CREATE TABLE IF NOT EXISTS "SitCounter" (
    "periodKey" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "SitCounter_pkey" PRIMARY KEY ("periodKey")
);

--
-- Complaint attachment data lives outside ComplaintRecord.payload.
--

CREATE TABLE public."ComplaintAttachment" (
    "complaintId" text NOT NULL,
    id text NOT NULL,
    "position" integer NOT NULL,
    "dataUrl" text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);

ALTER TABLE ONLY public."ComplaintAttachment"
    ADD CONSTRAINT "ComplaintAttachment_pkey" PRIMARY KEY ("complaintId", id);

CREATE INDEX "ComplaintAttachment_complaintId_position_idx"
    ON public."ComplaintAttachment" USING btree ("complaintId", "position");

ALTER TABLE ONLY public."ComplaintAttachment"
    ADD CONSTRAINT "ComplaintAttachment_complaintId_fkey"
    FOREIGN KEY ("complaintId") REFERENCES public."ComplaintRecord"(id)
    ON UPDATE CASCADE ON DELETE CASCADE;
