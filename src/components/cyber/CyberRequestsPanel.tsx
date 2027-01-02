"use client";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, Eye, FileText, Paperclip, Printer, Send, ShieldCheck, Upload, X } from "lucide-react";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { useAuth } from "@/context/AuthContext";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import { buildCyberProformaHtml, CYBER_PROFORMA_OPTIONS } from "@/lib/cyberProforma";
import {
  canHandleCyberRequests,
  canShoForwardCyberRequest,
  canViewCyberRequest,
  cyberStatusLabel,
  cyberStatusTone,
  IT_CELL_ITEM_OPTIONS,
  itItemLabel,
  requestCellLabel,
  requestCellTypeOf,
} from "@/lib/cyberRequests";
import { cyberRequestService } from "@/services/cyberRequestService";
import { firPersistence, persistentFirService as firService } from "@/services/persistentFirService";
import { ComplaintService } from "@/services/complaintService";
import { CyberProformaDocument, type CyberProformaFields } from "@/components/cyber/CyberProformaDocument";
import { SearchableCaseSelect } from "@/components/cyber/SearchableCaseSelect";
import { downloadHtmlAsPdf, generateHtmlAsPdfDataUrl, printHtmlContent } from "@/utils/printElement";
import type { CyberAttachment, CyberRequest, ItCellItemType, RequestCellType } from "@/types/cyberRequest";
import type { ComplaintItem, FIRItem } from "@/types";

type PreviewFile = { fileName: string; dataUrl: string; mimeType?: string };

/** Every file filed with a request: IO attachments, the proforma and the reply files. */
type RequestFile = PreviewFile & { id: string; fromReply?: boolean; attachment?: CyberAttachment };

function requestFilesOf(request: CyberRequest): RequestFile[] {
  const files: RequestFile[] = request.requestDocuments.map((file) => ({
    id: file.id,
    fileName: file.fileName,
    dataUrl: file.dataUrl,
    mimeType: file.mimeType,
    attachment: file,
  }));
  if (request.proformaDocument) {
    files.push({
      id: `proforma-${request.id}`,
      fileName: request.proformaDocument.fileName,
      dataUrl: request.proformaDocument.dataUrl,
    });
  }
  for (const file of request.replyDocuments || []) {
    files.push({
      id: file.id,
      fileName: file.fileName,
      dataUrl: file.dataUrl,
      mimeType: file.mimeType,
      fromReply: true,
      attachment: file,
    });
  }
  return files;
}

/** How the in-app viewer should render a case / request file. */
function previewKind(file: PreviewFile): "image" | "pdf" | "html" | "other" {
  const mime = (file.mimeType || "").toLowerCase();
  const name = (file.fileName || "").toLowerCase();
  const dataPrefix = (file.dataUrl || "").slice(0, 30).toLowerCase();
  if (mime.startsWith("image/") || dataPrefix.startsWith("data:image/") || /\.(png|jpe?g|gif|webp|bmp)$/.test(name)) return "image";
  if (mime === "application/pdf" || dataPrefix.startsWith("data:application/pdf") || name.endsWith(".pdf")) return "pdf";
  if (mime.startsWith("text/") || mime.includes("html") || /\.html?$/.test(name) || dataPrefix.startsWith("data:text/html")) return "html";
  return "other";
}

/**
 * A request / reply attachment chip: the name (and the eye icon) opens the
 * in-app preview, the download icon keeps the old "save the file" action.
 */
function FileChip({ file, tone, onPreview }: { file: PreviewFile & { id: string }; tone: "blue" | "emerald"; onPreview: (file: PreviewFile) => void }) {
  const palette = tone === "emerald" ? "bg-white text-emerald-800" : "bg-slate-100 text-blue-700";
  const target = { fileName: file.fileName, dataUrl: file.dataUrl, mimeType: file.mimeType };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold ${palette}`}>
      <Paperclip className="h-3 w-3 shrink-0" />
      <button
        type="button"
        onClick={() => onPreview(target)}
        title={`Preview ${file.fileName}`}
        className="max-w-[220px] truncate text-left hover:underline"
      >
        {file.fileName}
      </button>
      <button type="button" onClick={() => onPreview(target)} title="Preview" aria-label={`Preview ${file.fileName}`} className="rounded p-0.5 hover:bg-black/5">
        <Eye className="h-3 w-3" />
      </button>
      <a href={file.dataUrl} download={file.fileName} title="Download" aria-label={`Download ${file.fileName}`} className="rounded p-0.5 hover:bg-black/5">
        <Download className="h-3 w-3" />
      </a>
    </span>
  );
}

const readFile = (file: File, uploadedBy: string) =>
  new Promise<CyberAttachment>((resolve, reject) => {
    if (file.size > 50 * 1024 * 1024) {
      reject(new Error(`${file.name} is larger than 50 MB.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      dataUrl: String(reader.result || ""),
      uploadedBy,
      uploadedAt: new Date().toISOString(),
    });
    reader.onerror = () => reject(new Error(`${file.name} could not be read.`));
    reader.readAsDataURL(file);
  });

export default function CyberRequestsPanel({
  initialView = "requests",
  initialFirId,
  autoOpenNew = false,
}: {
  initialView?: "requests" | "forms";
  initialFirId?: string;
  autoOpenNew?: boolean;
}) {
  const { currentUser } = useAuth();
  const [requests, setRequests] = useState<CyberRequest[]>([]);
  const [firs, setFirs] = useState<FIRItem[]>([]);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<CyberRequest | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const [linkType, setLinkType] = useState<"FIR" | "COMPLAINT">("FIR");
  const [search, setSearch] = useState("");
  const [linkedFirId, setLinkedFirId] = useState("");
  const [linkedComplaintId, setLinkedComplaintId] = useState("");
  const [proformaType, setProformaType] = useState("CDR");
  const [subject, setSubject] = useState("");
  const [purpose, setPurpose] = useState("");
  const [requiredBy, setRequiredBy] = useState("");
  const [priority, setPriority] = useState<"NORMAL" | "URGENT">("NORMAL");
  const [files, setFiles] = useState<CyberAttachment[]>([]);
  const [dispatchNo, setDispatchNo] = useState("");
  const [toAuthority, setToAuthority] = useState("");
  const [noticeeName, setNoticeeName] = useState("");
  const [noticeeFather, setNoticeeFather] = useState("");
  const [noticeeAddress, setNoticeeAddress] = useState("");
  const [incidentDate, setIncidentDate] = useState("");
  const [allegations, setAllegations] = useState("");
  const [documentsRequired, setDocumentsRequired] = useState("");
  const [shoName, setShoName] = useState("");
  const [shoRank, setShoRank] = useState("");
  const [shoPhone, setShoPhone] = useState("");
  const [natgridReason, setNatgridReason] = useState("");
  const [natgridDepartments, setNatgridDepartments] = useState("");
  const [natgridInfoRequired, setNatgridInfoRequired] = useState("");
  const [policeStation, setPoliceStation] = useState("");
  const [district, setDistrict] = useState("");
  const [sections, setSections] = useState("");
  const [complainantName, setComplainantName] = useState("");
  const [targetNumbers, setTargetNumbers] = useState("");
  const [targetPeriod, setTargetPeriod] = useState("");
  const [ioRank, setIoRank] = useState("");
  const [ioPno, setIoPno] = useState("");
  const [ioPhone, setIoPhone] = useState("");
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Auto-carry IO details from logged-in user & live Station SHO from HRMS/PostgreSQL roster
  useEffect(() => {
    if (!currentUser) return;
    if (!ioRank) setIoRank(currentUser.rankDisplay || currentUser.rank || "");
    if (!ioPno) setIoPno(currentUser.pno || "");
    if (!ioPhone) setIoPhone((currentUser as { phone?: string; mobile?: string }).phone || (currentUser as { phone?: string; mobile?: string }).mobile || "");
  }, [currentUser, ioRank, ioPno, ioPhone]);

  useEffect(() => {
    const ps = (policeStation || currentUser?.stationName || "").trim();
    const dist = (district || currentUser?.district || "").trim();
    if (!ps) return;
    let cancelled = false;
    const params = new URLSearchParams({ purpose: "transfer", station: ps });
    if (dist) params.set("district", dist);
    fetch(`/api/fir/io-roster?${params.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { officers: [] }))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.officers)) return;
        const sho = data.officers.find(
          (o: { role?: string; name?: string }) =>
            String(o.role || "").toUpperCase() === "SHO"
        );
        if (sho) {
          setShoName((prev) => prev || sho.name || "");
          setShoRank((prev) => prev || sho.rank || "SHO");
          setShoPhone((prev) => prev || sho.phone || sho.mobile || "");
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [policeStation, district, currentUser?.stationName, currentUser?.district]);

  const [replyNote, setReplyNote] = useState("");
  const [replyFiles, setReplyFiles] = useState<CyberAttachment[]>([]);
  const [rejectReason, setRejectReason] = useState("");
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);
  // Row popovers are positioned with the button rect so the table's own
  // horizontal scroll container cannot clip them.
  const [rowMenu, setRowMenu] = useState<{ id: string; left: number; top: number } | null>(null);
  const [docsMenu, setDocsMenu] = useState<{ id: string; mode: "request" | "reply"; left: number; top: number } | null>(null);
  const [replyTarget, setReplyTarget] = useState<CyberRequest | null>(null);
  const [rejectTarget, setRejectTarget] = useState<CyberRequest | null>(null);
  const [previewSaveNote, setPreviewSaveNote] = useState("");
  const [view, setView] = useState<"requests" | "forms">(initialView);
  useEffect(() => {
    setView(initialView);
  }, [initialView]);
  const [fromForms, setFromForms] = useState(false);
  const [uploadedProforma, setUploadedProforma] = useState<CyberAttachment | null>(null);
  const [existingDocId, setExistingDocId] = useState("");
  // Dialog-local copies of the case / proforma choice so working in the New
  // Request dialog never changes the Forms tab rendered behind it.
  const [dlgLinkType, setDlgLinkType] = useState<"FIR" | "COMPLAINT">("FIR");
  const [dlgFirId, setDlgFirId] = useState("");
  const [dlgComplaintId, setDlgComplaintId] = useState("");
  const [dlgProformaType, setDlgProformaType] = useState("CDR");
  const [dlgCellType, setDlgCellType] = useState<RequestCellType>("CYBER_CELL");
  const [dlgItemType, setDlgItemType] = useState<ItCellItemType>("PENDRIVE");
  const [dlgItemSpec, setDlgItemSpec] = useState("");
  const [cellFilter, setCellFilter] = useState<"ALL" | RequestCellType>("ALL");
  const [iframeHeight, setIframeHeight] = useState(1100);
  const [iframeSrc] = useState(
    () =>
      `/fir-workspace/templates?template=${
        proformaType === "NATGRID" ? "natgrid_proforma" : "cdr_requisition"
      }&embed=1`
  );
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeObserverRef = useRef<ResizeObserver | null>(null);
  const iframeWheelCleanupRef = useRef<(() => void) | null>(null);
  const readOnlyRef = useRef(false);
  // A request is created once per dialog; retrying after a later step (proforma
  // attach, case document save) reuses it instead of issuing a duplicate CCR.
  const pendingCreatedRef = useRef<CyberRequest | null>(null);

  const canReply = canHandleCyberRequests(currentUser);

  const load = async ({ silent = false }: { silent?: boolean } = {}) => {
    if (!currentUser) return;
    if (!silent) {
      setLoading(true);
      setError("");
    }
    try {
      const list = await cyberRequestService.list();
      setRequests(list);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Requests could not be loaded.");
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  };

  useAutoRefresh(() => load({ silent: true }), {
    enabled:
      Boolean(currentUser) &&
      view !== "forms" &&
      !showForm &&
      !selected &&
      !replyTarget &&
      !rejectTarget &&
      !previewFile,
  });

  useEffect(() => {
    if (!currentUser) return;
    const syncVisibleFirs = () => {
      setFirs(firService.getAllFirs().filter((fir) => isFirVisibleToUser(currentUser, fir)));
    };
    syncVisibleFirs();
    void firPersistence.hydrate(currentUser).then(syncVisibleFirs).catch(() => {});
    const unsubscribe = firPersistence.subscribe(syncVisibleFirs);
    void ComplaintService.getComplaints().then((list) => setComplaints(list)).catch(() => setComplaints([]));
    void load();
    return () => {
      unsubscribe();
    };
  }, [currentUser?.id]);

  // The Forms tab starts with the first visible FIR selected, and carrying the
  // selected case's facts into the proforma before the officer fills the rest.
  useEffect(() => {
    const fir = firs.find((item) => item.id === linkedFirId);
    if (fir) {
      setIncidentDate((prev) => prev || fir.firDate || "");
      setAllegations((prev) => prev || fir.firContentText || fir.incidentDetails || "");
      setNoticeeName((prev) => prev || fir.accusedList?.[0]?.name || "");
      setPoliceStation((prev) => prev || fir.policeStation || "");
      setDistrict((prev) => prev || fir.district || "");
      setSections((prev) => prev || fir.actsAndSections || "");
      setComplainantName((prev) => prev || fir.complainantName || "");
      return;
    }
    const complaint = complaints.find((item) => item.id === linkedComplaintId);
    if (complaint) {
      setIncidentDate((prev) => prev || complaint.incidentDate || "");
      setAllegations((prev) => prev || complaint.incidentDetails || "");
      setPoliceStation((prev) => prev || complaint.policeStation || "");
      setDistrict((prev) => prev || complaint.district || "");
      setSections((prev) => prev || (complaint as { sectionsOfLaw?: string }).sectionsOfLaw || "");
      setComplainantName((prev) => prev || complaint.complainantName || "");
    }
  }, [linkedFirId, linkedComplaintId, firs, complaints]);

  useEffect(() => {
    if (!currentUser) return;
    const user = currentUser as { rank?: string; pno?: string; beltNumber?: string };
    setIoRank((prev) => prev || user.rank || "");
    setIoPno((prev) => prev || user.pno || user.beltNumber || "");
  }, [currentUser]);

  useEffect(() => {
    setExistingDocId("");
  }, [dlgFirId, dlgComplaintId, dlgLinkType]);

  useEffect(() => {
    if (!previewFile) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreviewFile(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewFile]);

  useEffect(() => {
    if (!rowMenu && !docsMenu) return;
    const close = () => {
      setRowMenu(null);
      setDocsMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", close, true);
    };
  }, [rowMenu, docsMenu]);

  const proformaFields: CyberProformaFields = {
    proformaType,
    policeStation,
    district,
    dispatchNo,
    issueDate,
    firNumber: firs.find((item) => item.id === linkedFirId)?.firNumber || "",
    complaintNumber: complaints.find((item) => item.id === linkedComplaintId)?.complaintNumber || "",
    sections,
    complainantName,
    incidentDate,
    toAuthority,
    allegations,
    documentsRequired,
    targetNumbers,
    targetPeriod,
    noticeeName,
    noticeeFather,
    noticeeAddress,
    ioName: currentUser?.name || "",
    ioRank,
    ioPno,
    ioPhone,
    shoName,
    shoRank,
    shoPhone,
    natgridReason,
    natgridDepartments,
    natgridInfoRequired,
  };

  const setProformaField = <K extends keyof CyberProformaFields>(key: K, value: string) => {
    switch (key) {
      case "proformaType": setProformaType(value); break;
      case "policeStation": setPoliceStation(value); break;
      case "district": setDistrict(value); break;
      case "dispatchNo": setDispatchNo(value); break;
      case "issueDate": setIssueDate(value); break;
      case "sections": setSections(value); break;
      case "complainantName": setComplainantName(value); break;
      case "incidentDate": setIncidentDate(value); break;
      case "toAuthority": setToAuthority(value); break;
      case "allegations": setAllegations(value); break;
      case "documentsRequired": setDocumentsRequired(value); break;
      case "targetNumbers": setTargetNumbers(value); break;
      case "targetPeriod": setTargetPeriod(value); break;
      case "noticeeName": setNoticeeName(value); break;
      case "noticeeFather": setNoticeeFather(value); break;
      case "noticeeAddress": setNoticeeAddress(value); break;
      case "ioRank": setIoRank(value); break;
      case "ioPno": setIoPno(value); break;
      case "ioPhone": setIoPhone(value); break;
      case "shoName": setShoName(value); break;
      case "shoRank": setShoRank(value); break;
      case "shoPhone": setShoPhone(value); break;
      case "natgridReason": setNatgridReason(value); break;
      case "natgridDepartments": setNatgridDepartments(value); break;
      case "natgridInfoRequired": setNatgridInfoRequired(value); break;
      default: break;
    }
  };

  const visibleComplaints = useMemo(
    () => complaints.filter((item) => canViewCyberRequest(currentUser, { district: item.district, policeStation: item.policeStation, requestedById: currentUser?.id } as CyberRequest)),
    [complaints, currentUser],
  );

  const filteredFirs = useMemo(
    () => firs.filter((fir) => !search || `${fir.firNumber} ${fir.complainantName} ${fir.policeStation}`.toLowerCase().includes(search.toLowerCase())).slice(0, 25),
    [firs, search],
  );

  const filteredComplaints = useMemo(
    () => visibleComplaints.filter((item) => !search || `${item.complaintNumber} ${item.complainantName} ${item.policeStation}`.toLowerCase().includes(search.toLowerCase())).slice(0, 25),
    [visibleComplaints, search],
  );

  const firOptions = useMemo(
    () =>
      firs.map((fir) => {
        const firNo = fir.firNumber || "";
        const unpaddedNo = firNo.replace(/\b0+(\d)/g, "$1");
        const date = (fir.firDate || fir.createdAt || "").slice(0, 10);
        return {
          id: fir.id,
          label: `${firNo} · ${fir.complainantName} · ${fir.policeStation}`,
          date,
          searchText: `${firNo} ${unpaddedNo} ${firNo.replace(/[/-]/g, " ")} ${fir.actsAndSections || ""}`,
        };
      }),
    [firs],
  );
  const complaintOptions = useMemo(
    () =>
      visibleComplaints.map((item) => {
        const compNo = item.complaintNumber || "";
        const unpaddedNo = compNo.replace(/\b0+(\d)/g, "$1");
        const date = (item.incidentDate || item.createdAt || "").slice(0, 10);
        return {
          id: item.id,
          label: `${compNo} · ${item.complainantName} · ${item.policeStation}`,
          date,
          searchText: `${compNo} ${unpaddedNo} ${compNo.replace(/[/-]/g, " ")}`,
        };
      }),
    [visibleComplaints],
  );

  // Notice / proforma documents already saved in the linked FIR or complaint
  // (CDR, NATGRID, IPDR etc.) that can be sent as-is to the cyber cell.
  const caseDocuments = useMemo(() => {
    const relevant = /(cdr|natgrid|ipdr|notice|proforma|requisition|digital evidence|cms_cyber_proforma|statutory_notice)/i;
    if (dlgLinkType === "FIR") {
      const fir = firs.find((item) => item.id === dlgFirId);
      return (fir?.documents || [])
        .filter((doc) => relevant.test(`${doc.title} ${doc.fileName} ${doc.category} ${doc.description || ""}`))
        .map((doc) => ({
          id: doc.id,
          label: `${doc.title || doc.fileName} · ${doc.category}${doc.uploadedAt ? ` · ${doc.uploadedAt.slice(0, 10)}` : ""}`,
          fileName: doc.fileName,
          fileSize: doc.fileSize,
          dataUrl: doc.dataUrl,
          fileUrl: doc.fileUrl,
        }));
    }
    const complaint = complaints.find((item) => item.id === dlgComplaintId);
    return (complaint?.documents || [])
      .filter((doc) => relevant.test(`${doc.fileName} ${doc.fileCategory} ${doc.description || ""}`))
      .map((doc) => ({
        id: doc.id,
        label: `${doc.fileName} · ${doc.fileCategory}${doc.uploadedAt ? ` · ${doc.uploadedAt.slice(0, 10)}` : ""}`,
        fileName: doc.fileName,
        fileSize: doc.fileSize,
        dataUrl: doc.dataUrl,
        fileUrl: doc.fileUrl,
      }));
  }, [dlgLinkType, dlgFirId, dlgComplaintId, firs, complaints]);

  const caseDocumentOptions = useMemo(
    () => caseDocuments.map((doc) => ({ id: doc.id, label: doc.label })),
    [caseDocuments],
  );

  const addProformaUpload = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file || !currentUser) return;
    try {
      const uploaded = await readFile(file, currentUser.name || "IO");
      setUploadedProforma(uploaded);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Proforma file could not be read.");
    }
  };

  const addFiles = async (fileList: FileList | null, target: "request" | "reply") => {
    if (!fileList?.length || !currentUser) return;
    try {
      const added: CyberAttachment[] = [];
      for (const file of Array.from(fileList)) added.push(await readFile(file, currentUser.name || "IO"));
      if (target === "request") setFiles((prev) => [...prev, ...added].slice(0, 5));
      else setReplyFiles((prev) => [...prev, ...added].slice(0, 5));
    } catch (err) {
      setError(err instanceof Error ? err.message : "The file could not be attached.");
    }
  };

  const closeDialog = () => {
    setShowForm(false);
    setUploadedProforma(null);
    setExistingDocId("");
    setSubject("");
    setPurpose("");
    setRequiredBy("");
    setPriority("NORMAL");
    setFiles([]);
    pendingCreatedRef.current = null;
  };

  const autoOpenedRef = useRef(false);

  const openRequestDialog = (fromFormsFlow: boolean, preselectFirId?: string) => {
    if (fromFormsFlow) {
      setDlgLinkType(linkType);
      setDlgFirId(linkedFirId);
      setDlgComplaintId(linkedComplaintId);
      setDlgProformaType(proformaType);
      setDlgCellType("CYBER_CELL");
    } else {
      // Quick request: starts clean and is independent of the Forms tab.
      setDlgLinkType("FIR");
      setDlgFirId(preselectFirId || "");
      setDlgComplaintId("");
      setDlgProformaType("CDR");
      setDlgCellType(cellFilter === "IT_CELL" ? "IT_CELL" : "CYBER_CELL");
    }
    setDlgItemType("PENDRIVE");
    setDlgItemSpec("");
    setFromForms(fromFormsFlow);
    setUploadedProforma(null);
    setExistingDocId("");
    setSubject("");
    setPurpose("");
    setRequiredBy("");
    setPriority("NORMAL");
    setFiles([]);
    setError("");
    pendingCreatedRef.current = null;
    setShowForm(true);
  };

  useEffect(() => {
    if (!autoOpenNew || autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    openRequestDialog(false, initialFirId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenNew, initialFirId]);

  const syncIframeHeight = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      const body = doc?.body;
      if (!doc || !body) return;
      const printable = doc.getElementById("fir-printable-notice");
      const height = printable
        ? Math.ceil(printable.getBoundingClientRect().bottom + (doc.defaultView?.scrollY || 0)) + 40
        : Math.max(doc.documentElement?.scrollHeight || 0, body.scrollHeight || 0);
      if (height <= 0) return;
      const next = Math.min(Math.max(height, 700), 20000);
      setIframeHeight((prev) => (Math.abs(prev - next) > 2 ? next : prev));
    } catch {
      /* cross-origin guard */
    }
  };

  const postFirToIframe = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const tpl = proformaType === "NATGRID" ? "natgrid_proforma" : "cdr_requisition";
    if (linkType === "FIR" && linkedFirId) {
      const fir = firs.find((item) => item.id === linkedFirId);
      if (fir) {
        win.postMessage({ type: "CMS_TEMPLATE_FIR_DATA", fir, template: tpl, linkType: "FIR" }, window.location.origin);
        return;
      }
    }
    if (linkType === "COMPLAINT" && linkedComplaintId) {
      const cmp = complaints.find((item) => item.id === linkedComplaintId);
      if (cmp) {
        const mappedFir = {
          id: cmp.id,
          firNumber: cmp.complaintNumber,
          firDate: cmp.createdAt,
          policeStation: cmp.policeStation,
          district: cmp.district,
          complainantName: cmp.complainantName,
          actsAndSections: (cmp as { sectionsOfLaw?: string }).sectionsOfLaw || "",
          ioName: cmp.assignedEoName || currentUser?.name || "",
        };
        win.postMessage({ type: "CMS_TEMPLATE_FIR_DATA", fir: mappedFir, template: tpl, linkType: "COMPLAINT" }, window.location.origin);
        return;
      }
    }
    win.postMessage({ type: "CMS_TEMPLATE_FIR_DATA", fir: null, template: tpl, linkType }, window.location.origin);
  };

  // Push FIR / Complaint / proforma changes into the already-mounted iframe instantly (no full reload)
  useEffect(() => {
    if (view === "forms") {
      postFirToIframe();
    }
  }, [view, linkType, linkedFirId, linkedComplaintId, proformaType, firs, complaints]);

  const attachIframeResize = () => {
    syncIframeHeight();
    postFirToIframe();
    try {
      const frame = iframeRef.current;
      const body = frame?.contentDocument?.body;
      if (!frame || !body) return;
      iframeObserverRef.current?.disconnect();
      const observer = new ResizeObserver(() => syncIframeHeight());
      observer.observe(body);
      iframeObserverRef.current = observer;

      // The iframe is exactly as tall as its content, so it never scrolls by
      // itself. Forward mouse-wheel scrolling to the module page instead of
      // letting the wheel die inside the iframe.
      iframeWheelCleanupRef.current?.();
      const win = frame.contentWindow;
      if (win) {
        const onWheel = (event: WheelEvent) => {
          if (event.ctrlKey) return;
          event.preventDefault();
          window.scrollBy({ top: event.deltaY, left: event.deltaX });
        };
        win.addEventListener("wheel", onWheel, { passive: false });
        iframeWheelCleanupRef.current = () => win.removeEventListener("wheel", onWheel);
      }
    } catch {
      /* ignore */
    }
  };

  useEffect(() => () => {
    iframeObserverRef.current?.disconnect();
    iframeWheelCleanupRef.current?.();
  }, []);

  const captureProformaIframe = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      const node = doc?.getElementById("fir-printable-notice");
      if (!doc || !node) return "";
      let styles = "";
      // The printable notice is styled with Tailwind classes, so the exported/printed
      // copy must carry the iframe's own CSS rules — otherwise it comes out unstyled.
      try {
        for (const sheet of Array.from(doc.styleSheets)) {
          try {
            styles += Array.from(sheet.cssRules || []).map((rule) => rule.cssText).join("\n") + "\n";
          } catch {
            /* skip inaccessible sheets */
          }
        }
      } catch {
        /* ignore */
      }
      const clone = node.cloneNode(true) as HTMLElement;
      const liveFields = Array.from(node.querySelectorAll("input, textarea, select"));
      const cloneFields = Array.from(clone.querySelectorAll("input, textarea, select"));
      liveFields.forEach((live, index) => {
        const copy = cloneFields[index] as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | undefined;
        if (!copy) return;
        if (live.tagName === "INPUT") {
          const input = live as HTMLInputElement;
          if (input.type === "checkbox" || input.type === "radio") {
            if (input.checked) copy.setAttribute("checked", "checked");
            else copy.removeAttribute("checked");
          } else {
            copy.setAttribute("value", input.value);
          }
        } else if (live.tagName === "TEXTAREA") {
          copy.textContent = (live as HTMLTextAreaElement).value;
        } else if (live.tagName === "SELECT") {
          const liveOptions = Array.from((live as HTMLSelectElement).options);
          Array.from((copy as HTMLSelectElement).options).forEach((option, optionIndex) => {
            if (liveOptions[optionIndex]?.selected) option.setAttribute("selected", "selected");
            else option.removeAttribute("selected");
          });
        }
      });
      clone.querySelectorAll("button, svg, .no-print, [role='button']").forEach((el) => el.remove());
      return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>${styles}</style><style>body{margin:0;background:#fff;color:#0f172a;font-family:"Segoe UI",Arial,"Noto Sans Devanagari",sans-serif;} #fir-printable-notice{width:100% !important;max-width:794px !important;border:0 !important;box-shadow:none !important;border-radius:0 !important;background:#fff !important;margin:0 auto !important;}</style></head><body>${clone.outerHTML}</body></html>`;
    } catch {
      return "";
    }
  };

  const previewFileName = () => {
    const fir = firs.find((item) => item.id === linkedFirId);
    const complaint = complaints.find((item) => item.id === linkedComplaintId);
    return `${(fir?.firNumber || complaint?.complaintNumber || "CMS").replace(/[\/\s]/g, "_")}_${proformaType}_requisition`;
  };

  const buildPreviewHtml = () => {
    if ((linkType === "FIR" && linkedFirId) || (linkType === "COMPLAINT" && linkedComplaintId)) {
      const captured = captureProformaIframe();
      if (captured) return captured;
    }
    const fir = firs.find((item) => item.id === linkedFirId);
    const complaint = complaints.find((item) => item.id === linkedComplaintId);
    return buildCyberProformaHtml({
      requestNumber: "PREVIEW",
      proformaType,
      subject: CYBER_PROFORMA_OPTIONS.find((option) => option.id === proformaType)?.label || "Cyber Cell Requisition",
      firNumber: fir?.firNumber,
      complaintNumber: complaint?.complaintNumber,
      policeStation: proformaFields.policeStation,
      district: proformaFields.district,
      sections: proformaFields.sections,
      complainantName: proformaFields.complainantName,
      ioName: proformaFields.ioName || currentUser?.name || "",
      stationName: proformaFields.policeStation,
      issuedAt: proformaFields.issueDate,
      documents: [proformaFields.documentsRequired].filter(Boolean),
      dispatchNo: proformaFields.dispatchNo || undefined,
      toAuthority: proformaFields.toAuthority || undefined,
      noticeeName: proformaFields.noticeeName || undefined,
      noticeeFather: proformaFields.noticeeFather || undefined,
      noticeeAddress: proformaFields.noticeeAddress || undefined,
      incidentDate: proformaFields.incidentDate,
      allegations: proformaFields.allegations,
      documentsRequired: proformaFields.documentsRequired || undefined,
      officerName: proformaFields.ioName,
      officerRank: proformaFields.ioRank,
      officerPno: proformaFields.ioPno,
      shoName: proformaFields.shoName || undefined,
      natgridReason: proformaFields.natgridReason || undefined,
      natgridDepartments: proformaFields.natgridDepartments || undefined,
      natgridInfoRequired: proformaFields.natgridInfoRequired || undefined,
      targetNumbers: proformaFields.targetNumbers || undefined,
      targetPeriod: proformaFields.targetPeriod || undefined,
    });
  };

  const resolveExistingDoc = async (doc: { fileName: string; dataUrl?: string; fileUrl?: string; fileSize?: string }): Promise<CyberAttachment | null> => {
    let dataUrl = doc.dataUrl && doc.dataUrl.startsWith("data:") ? doc.dataUrl : "";
    if (!dataUrl && doc.fileUrl) {
      try {
        const response = await fetch(doc.fileUrl, { cache: "no-store" });
        if (response.ok) {
          const blob = await response.blob();
          dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(new Error("File read failed"));
            reader.readAsDataURL(blob);
          });
        }
      } catch {
        dataUrl = "";
      }
    }
    if (!dataUrl) return null;
    const sizeMatch = /([\d.]+)\s*KB/i.exec(doc.fileSize || "");
    const sizeBytes = sizeMatch ? Math.round(Number(sizeMatch[1]) * 1024) : Math.round((dataUrl.length * 3) / 4);
    return {
      id: `existing-${Date.now()}`,
      fileName: doc.fileName,
      mimeType: dataUrl.slice(5, Math.max(6, dataUrl.indexOf(";"))),
      size: sizeBytes,
      dataUrl,
      uploadedBy: currentUser?.name || "IO",
      uploadedAt: new Date().toISOString(),
    };
  };

  const submit = async () => {
    if (!currentUser) return;
    const fir = firs.find((item) => item.id === dlgFirId);
    const complaint = complaints.find((item) => item.id === dlgComplaintId);
    if (!fir && !complaint) {
      setError("Pehle FIR ya complaint link karein.");
      return;
    }
    if (dlgCellType !== "IT_CELL" && !fromForms && !files.length && !uploadedProforma) {
      setError("Send karne se pehle kam se kam 1 file upload karein (max 50 MB).");
      return;
    }
    const resolvedSubject =
      subject.trim() ||
      (dlgCellType === "IT_CELL" && !fromForms
        ? [itItemLabel(dlgItemType), dlgItemSpec.trim()].filter(Boolean).join(" - ") || "IT Cell Request"
        : CYBER_PROFORMA_OPTIONS.find((option) => option.id === dlgProformaType)?.label ||
          "Cyber Cell Requisition");
    setBusy(true);
    setError("");
    try {
      if (dlgCellType === "IT_CELL" && !fromForms) {
        const created = await cyberRequestService.create({
          cellType: "IT_CELL",
          itemType: dlgItemType,
          itemSpecification: dlgItemSpec.trim() || undefined,
          firId: fir?.id,
          firNumber: fir?.firNumber,
          complaintId: complaint?.id,
          complaintNumber: complaint?.complaintNumber,
          policeStation: fir?.policeStation || complaint?.policeStation || "",
          district: fir?.district || complaint?.district || "",
          proformaType: "IT_HARDWARE",
          subject: resolvedSubject,
          purpose: purpose.trim() || undefined,
          requiredBy: requiredBy || undefined,
          priority,
          requestDocuments: files,
        });
        setRequests((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
        setError("");
        setNotice(`${created.requestNumber} IT Cell ko send ho gaya.`);
        closeDialog();
        return;
      }

      let existingProforma: CyberAttachment | null = null;
      if (!fromForms && !uploadedProforma && existingDocId) {
        const chosen = caseDocuments.find((doc) => doc.id === existingDocId);
        if (chosen) {
          existingProforma = await resolveExistingDoc(chosen);
        }
      }
      let created = pendingCreatedRef.current;
      if (!created) {
        created = await cyberRequestService.create({
          firId: fir?.id,
          firNumber: fir?.firNumber,
          complaintId: complaint?.id,
          complaintNumber: complaint?.complaintNumber,
          policeStation: fir?.policeStation || complaint?.policeStation || "",
          district: fir?.district || complaint?.district || "",
          proformaType: dlgProformaType as CyberRequest["proformaType"],
          subject: resolvedSubject,
          purpose: purpose.trim() || undefined,
          requiredBy: requiredBy || undefined,
          priority,
          requestDocuments: files,
        });
        pendingCreatedRef.current = created;
      }

      const frameHtml = fromForms ? captureProformaIframe() : "";
      const html = frameHtml || buildCyberProformaHtml({
        requestNumber: created.requestNumber,
        proformaType: created.proformaType,
        subject: created.subject,
        purpose: created.purpose,
        requiredBy: created.requiredBy,
        firNumber: fir?.firNumber,
        complaintNumber: complaint?.complaintNumber,
        policeStation: created.policeStation,
        district: created.district,
        sections: proformaFields.sections || fir?.actsAndSections || (complaint as { sectionsOfLaw?: string } | undefined)?.sectionsOfLaw || "",
        complainantName: proformaFields.complainantName || fir?.complainantName || complaint?.complainantName,
        ioName: proformaFields.ioName || currentUser.name,
        stationName: created.policeStation,
        issuedAt: proformaFields.issueDate || new Date().toISOString().slice(0, 10),
        documents: [documentsRequired].filter(Boolean),
        dispatchNo: proformaFields.dispatchNo || undefined,
        toAuthority: proformaFields.toAuthority || undefined,
        noticeeName: proformaFields.noticeeName || undefined,
        noticeeFather: proformaFields.noticeeFather || undefined,
        noticeeAddress: proformaFields.noticeeAddress || undefined,
        incidentDate: proformaFields.incidentDate || fir?.firDate || complaint?.incidentDate,
        allegations: proformaFields.allegations || fir?.firContentText || fir?.incidentDetails || complaint?.incidentDetails,
        documentsRequired: proformaFields.documentsRequired || undefined,
        officerName: proformaFields.ioName || currentUser.name,
        officerRank: proformaFields.ioRank || (currentUser as { rank?: string }).rank,
        officerPno: proformaFields.ioPno || (currentUser as { pno?: string }).pno,
        officerPhone: proformaFields.ioPhone || undefined,
        shoName: proformaFields.shoName || undefined,
        shoRank: proformaFields.shoRank || undefined,
        shoPhone: proformaFields.shoPhone || undefined,
        natgridReason: proformaFields.natgridReason || undefined,
        natgridDepartments: proformaFields.natgridDepartments || undefined,
        natgridInfoRequired: proformaFields.natgridInfoRequired || undefined,
        targetNumbers: proformaFields.targetNumbers || undefined,
        targetPeriod: proformaFields.targetPeriod || undefined,
      });

      const baseName = `${created.requestNumber.replace(/[\/\s]/g, "_")}_requisition`;
      let fileName = `${baseName}.html`;
      let documentDataUrl = html;
      let documentSizeKb = Number((new Blob([html]).size / 1024).toFixed(1));
      let docContentHtml: string | undefined = html;
      const providedProforma = uploadedProforma || existingProforma;
      const usingExistingDocument = !uploadedProforma && Boolean(existingProforma);
      if (providedProforma) {
        fileName = providedProforma.fileName;
        documentDataUrl = providedProforma.dataUrl;
        documentSizeKb = Number((providedProforma.size / 1024).toFixed(1));
        docContentHtml = undefined;
      } else {
        try {
          const pdf = await generateHtmlAsPdfDataUrl(html);
          fileName = `${baseName}.pdf`;
          documentDataUrl = pdf.dataUrl;
          documentSizeKb = pdf.sizeKb;
        } catch (pdfError) {
          console.warn("Proforma PDF generation failed, keeping HTML document:", pdfError);
        }
      }

      const proformaDocument = {
        id: `doc-cyber-${created.id}`,
        title: `Cyber Cell Requisition - ${created.requestNumber}`,
        fileName,
        dataUrl: documentDataUrl,
        uploadedAt: new Date().toISOString().replace("T", " ").slice(0, 16),
        uploadedBy: currentUser.name || "IO",
      };

      // Attach the requisition through the action the API understands. A bare
      // patch used to be rejected with "Unknown action." and left the dialog open.
      const saved = await cyberRequestService.update(created.id, {
        action: "attach",
        proformaDocument,
        purpose: purpose.trim() || undefined,
        requiredBy: requiredBy || undefined,
      });
      pendingCreatedRef.current = null;

      // The same requisition is filed in the case's Documents tab. A failure
      // there must not hide the fact that the request itself has been sent.
      const documentIssues: string[] = [];
      if (!usingExistingDocument) {
        if (fir) {
          // Pull the current register first: the FIR page may have saved since this
          // panel loaded, and a stale persistenceVersion is rejected as a conflict.
          try {
            await firPersistence.refresh();
          } catch {
            /* keep going — addDocument reports its own failure below */
          }
          try {
            await firService.addDocument(fir.id, {
              id: proformaDocument.id,
              title: proformaDocument.title,
              fileName,
              category: "CMS_CYBER_PROFORMA",
              uploadedBy: proformaDocument.uploadedBy,
              uploadedAt: proformaDocument.uploadedAt,
              fileSize: `${documentSizeKb} KB`,
              dataUrl: documentDataUrl,
            });
          } catch (docError) {
            documentIssues.push(
              `FIR documents me proforma save nahi hua (${docError instanceof Error ? docError.message : "unknown error"}).`,
            );
          }
        }
        if (complaint) {
          try {
            await ComplaintService.addDocument(complaint.id, {
              fileName,
              fileCategory: "Cyber Cell Requisition",
              fileSize: `${documentSizeKb} KB`,
              dataUrl: documentDataUrl,
              contentHtml: docContentHtml,
              description: `Cyber cell requisition ${saved.requestNumber} for ${complaint.complaintNumber}.`,
              uploadedBy: currentUser.name || "IO",
              source: "GENERATED",
            });
          } catch (docError) {
            documentIssues.push(
              `Complaint documents me proforma save nahi hua (${docError instanceof Error ? docError.message : "unknown error"}).`,
            );
          }
        }
      }

      setRequests((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
      const baseNotice = usingExistingDocument
        ? `${saved.requestNumber} send ho gaya — case ka saved document request ke saath attach hai.`
        : `${saved.requestNumber} send ho gaya — proforma FIR${complaint ? " aur complaint" : ""} documents me bhi save hai.`;
      if (documentIssues.length) {
        setNotice("");
        setError(`${saved.requestNumber} send ho gaya, lekin: ${documentIssues.join(" ")}`);
      } else {
        setError("");
        setNotice(baseNotice);
      }
      closeDialog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request could not be sent.");
    } finally {
      setBusy(false);
    }
  };

  const act = async (request: CyberRequest, patch: Record<string, unknown>): Promise<boolean> => {
    setBusy(true);
    setError("");
    try {
      const saved = await cyberRequestService.update(request.id, patch);
      setRequests((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
      // Table actions must never pop the detail dialog — only refresh it when it is
      // already open for this request.
      setSelected((prev) => (prev && prev.id === saved.id ? saved : prev));
      setNotice(`${saved.requestNumber}: ${cyberStatusLabel(saved.status, requestCellTypeOf(saved))}`);
      setReplyNote("");
      setReplyFiles([]);
      setRejectReason("");
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request could not be updated.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const popoverPosition = (rect: DOMRect, width: number, height: number) => {
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const below = rect.bottom + 4;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 4) : below;
    return { left, top };
  };

  const openRowMenu = (event: React.MouseEvent<HTMLElement>, request: CyberRequest) => {
    event.stopPropagation();
    setDocsMenu(null);
    // Read the rect now: React nulls out currentTarget once the handler returns.
    const position = popoverPosition(event.currentTarget.getBoundingClientRect(), 184, 210);
    setRowMenu((prev) => (prev?.id === request.id ? null : { id: request.id, ...position }));
  };

  const openDocsMenu = (event: React.MouseEvent<HTMLElement>, request: CyberRequest, mode: "request" | "reply" = "request") => {
    event.stopPropagation();
    setRowMenu(null);
    const list = requestFilesOf(request).filter((f) => (mode === "reply" ? Boolean(f.fromReply) : !f.fromReply));
    const position = popoverPosition(event.currentTarget.getBoundingClientRect(), 264, 44 + list.length * 34);
    setDocsMenu((prev) => (prev?.id === request.id && prev?.mode === mode ? null : { id: request.id, mode, ...position }));
  };

  const showPreview = (file: PreviewFile) => {
    setRowMenu(null);
    setDocsMenu(null);
    setPreviewSaveNote("");
    setPreviewFile(file);
  };

  /**
   * Filing a cyber cell reply document into the requesting case. The IO opens the
   * reply file from the row; that same file is written to the FIR / complaint
   * Documents tab so the case record carries the evidence.
   */
  const saveReplyDocumentToCase = async (request: CyberRequest, file: CyberAttachment) => {
    if (!currentUser || request.requestedById !== currentUser.id) return;
    const docId = `cyber-reply-${request.id}-${file.id}`;
    setPreviewSaveNote("Reply file case documents me save ho rahi hai…");
    const doc = {
      id: docId,
      title: `Cyber Cell Reply - ${request.requestNumber}`,
      fileName: file.fileName,
      category: "CYBER_CELL_REPLY",
      uploadedBy: file.uploadedBy || request.repliedBy || "Cyber Cell",
      uploadedAt: (file.uploadedAt || new Date().toISOString()).replace("T", " ").slice(0, 16),
      fileSize: `${Math.max(1, Math.round((file.size || 0) / 1024))} KB`,
      dataUrl: file.dataUrl,
    };
    try {
      let savedTo = "";
      let alreadyFiledIn = "";
      if (request.firId) {
        // Prefer the live store over this component's snapshot so a file that was
        // already filed is recognised on the next click too.
        const record = firService.getAllFirs().find((item) => item.id === request.firId) || firs.find((item) => item.id === request.firId);
        if (record && (record.documents || []).some((item) => item.id === docId)) {
          alreadyFiledIn = `FIR ${record.firNumber}`;
        } else if (record) {
          await firPersistence.refresh().catch(() => {});
          await firService.addDocument(record.id, doc);
          savedTo = `FIR ${record.firNumber}`;
        }
      }
      if (request.complaintId) {
        const complaintList = await ComplaintService.getComplaints().catch(() => complaints);
        const complaint = complaintList.find((item) => item.id === request.complaintId);
        const alreadyFiled = (complaint?.documents || []).some(
          (item) => item.fileName === file.fileName && (item.description || "").includes(request.requestNumber),
        );
        if (complaint && !alreadyFiled) {
          await ComplaintService.addDocument(complaint.id, {
            fileName: file.fileName,
            fileCategory: "Cyber Cell Reply",
            fileSize: doc.fileSize,
            dataUrl: file.dataUrl,
            description: `Cyber cell reply ${request.requestNumber} — ${file.fileName}.`,
            uploadedBy: doc.uploadedBy,
            source: "UPLOADED",
          });
          savedTo = savedTo ? `${savedTo} + complaint ${complaint.complaintNumber}` : `complaint ${complaint.complaintNumber}`;
        } else if (complaint && alreadyFiled) {
          alreadyFiledIn = alreadyFiledIn || `complaint ${complaint.complaintNumber}`;
        }
      }
      if (savedTo) {
        setNotice(`Reply file ${file.fileName} ${savedTo} ke documents me save ho gaya.`);
        setPreviewSaveNote(`Saved to ${savedTo} documents.`);
      } else if (alreadyFiledIn) {
        setNotice(`Reply file ${file.fileName} pehle se ${alreadyFiledIn} ke documents me save hai.`);
        setPreviewSaveNote(`Pehle se ${alreadyFiledIn} documents me saved hai.`);
      } else {
        setError("Reply file case documents me save nahi hua — linked FIR/complaint nahi mila.");
        setPreviewSaveNote("Save nahi hua: linked FIR/complaint nahi mila.");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "unknown error";
      setError(`Reply file case documents me save nahi hua (${message}).`);
      setPreviewSaveNote(`Save fail: ${message}`);
    }
  };

  const openReplyPanel = (request: CyberRequest) => {
    setRowMenu(null);
    setError("");
    setNotice("");
    setReplyNote("");
    setReplyFiles([]);
    setReplyTarget(request);
  };

  const openRejectPanel = (request: CyberRequest) => {
    setRowMenu(null);
    setError("");
    setNotice("");
    setRejectReason("");
    setRejectTarget(request);
  };

  const sendReply = async () => {
    if (!replyTarget) return;
    if (!replyFiles.length) {
      setError("Reply ke liye kam se kam 1 file upload karein.");
      return;
    }
    if (await act(replyTarget, { action: "reply", replyDocuments: replyFiles })) setReplyTarget(null);
  };

  const sendReject = async () => {
    if (!rejectTarget) return;
    const reason = rejectReason.trim();
    if (!reason) {
      setError("Reject karne ke liye reason likhein.");
      return;
    }
    if (await act(rejectTarget, { action: "reject", rejectionReason: reason })) setRejectTarget(null);
  };

  return (
    <div className="space-y-2.5">
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{notice}</div>}

      {view === "forms" ? (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button onClick={() => setLinkType("FIR")} className={`rounded-lg border px-3 py-1.5 font-semibold ${linkType === "FIR" ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-600"}`}>FIR</button>
              <button onClick={() => setLinkType("COMPLAINT")} className={`rounded-lg border px-3 py-1.5 font-semibold ${linkType === "COMPLAINT" ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-600"}`}>Complaint</button>
            </div>
            <button
              type="button"
              onClick={() => setView("requests")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              ← Back to Requests
            </button>
          </div>
          <div className="grid items-end gap-3 sm:grid-cols-2">
            <div className="block">
              <span className="mb-1 block font-bold text-slate-700">{linkType === "FIR" ? "FIR *" : "Complaint *"}</span>
              {linkType === "FIR" ? (
                <SearchableCaseSelect options={firOptions} value={linkedFirId} onChange={setLinkedFirId} placeholder="-- Select FIR --" enableDateFilter />
              ) : (
                <SearchableCaseSelect options={complaintOptions} value={linkedComplaintId} onChange={setLinkedComplaintId} placeholder="-- Select Complaint --" enableDateFilter />
              )}
            </div>
            <div className="block">
              <span className="mb-1 block font-bold text-slate-700">Proforma *</span>
              <select value={proformaType} onChange={(event) => setProformaType(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {CYBER_PROFORMA_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </div>
          </div>
          <iframe
            key="proforma-embed"
            ref={iframeRef}
            title="Proforma template"
            src={iframeSrc}
            onLoad={attachIframeResize}
            style={{ height: `${iframeHeight}px` }}
            className="w-full rounded-lg border border-slate-200 bg-white"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              title="Print A4 Notice"
              onClick={() => {
                if (!(linkType === "FIR" ? linkedFirId : linkedComplaintId)) { setError("Pehle FIR ya complaint select karein."); return; }
                const win = iframeRef.current?.contentWindow;
                if (win) {
                  win.postMessage({ type: "CMS_TEMPLATE_PRINT" }, window.location.origin);
                } else {
                  printHtmlContent(buildPreviewHtml(), previewFileName());
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" /> Print A4
            </button>
            <button
              type="button"
              title="Download template as PDF"
              onClick={() => {
                if (!(linkType === "FIR" ? linkedFirId : linkedComplaintId)) { setError("Pehle FIR ya complaint select karein."); return; }
                void downloadHtmlAsPdf(buildPreviewHtml(), `${previewFileName()}.pdf`);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Download PDF
            </button>
            <button onClick={() => {
              if (!(linkType === "FIR" ? linkedFirId : linkedComplaintId)) { setError("Pehle FIR ya complaint select karein."); return; }
              setError("");
              openRequestDialog(true);
            }} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">
              <Send className="h-3.5 w-3.5" /> Save &amp; Send Request
            </button>
          </div>
        </div>
      ) : loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Requests load ho rahi hain…</div>
      ) : (() => {
        const visibleRequests = requests;
        const roleUpper = String(currentUser?.role || "").toUpperCase();
        const isShoViewer = roleUpper === "SHO";
        const isIoViewer = ["IO", "ENQUIRY_OFFICER"].includes(roleUpper);
        const showPoliceStationCol = !isIoViewer && !isShoViewer;
        const showRequestedByCol = !isIoViewer;

        return (
          <div className="space-y-3">
            {!visibleRequests.length ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
                <FileText className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                <p className="text-sm font-semibold text-slate-600">Abhi koi request nahi hai.</p>
                <p className="text-xs text-slate-500">FIR/complaint se ya &quot;New Request&quot; se IT Cell ya Cyber Cell ko request bhejein.</p>
                <div className="flex items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setView("forms")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5 text-blue-700" /> Forms
                  </button>
                  <button
                    type="button"
                    onClick={() => openRequestDialog(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" /> New Request
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Showing: <span className="text-slate-900">{visibleRequests.length}</span> Total Requests
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setView("forms")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5 text-blue-700" /> Forms
                    </button>
                    <button
                      type="button"
                      onClick={() => openRequestDialog(false)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" /> New Request
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1320px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        <th scope="col" className="whitespace-nowrap px-4 py-2.5">Request No.</th>
                        <th scope="col" className="whitespace-nowrap px-4 py-2.5">Cell</th>
                        <th scope="col" className="whitespace-nowrap px-4 py-2.5">Status</th>
                        <th scope="col" className="whitespace-nowrap px-4 py-2.5">Case</th>
                        {showPoliceStationCol && <th scope="col" className="whitespace-nowrap px-4 py-2.5">Police Station</th>}
                        {showRequestedByCol && <th scope="col" className="whitespace-nowrap px-4 py-2.5">Requested By</th>}
                        <th scope="col" className="whitespace-nowrap px-4 py-2.5">Date</th>
                        <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-right">Type / Item</th>
                        <th scope="col" className="whitespace-nowrap px-4 py-2.5">Documents</th>
                        <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleRequests.map((request) => {
                        const cell = requestCellTypeOf(request);
                        const isIt = cell === "IT_CELL";
                        return (
                        <tr
                          key={request.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => { setSelected(request); setReplyNote(""); setReplyFiles([]); setRejectReason(""); }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setSelected(request); setReplyNote(""); setReplyFiles([]); setRejectReason("");
                            }
                          }}
                          className="cursor-pointer align-top hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                        >
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-xs font-bold text-blue-800">{request.requestNumber}</span>
                              {request.priority === "URGENT" && (
                                <span className="rounded-full bg-red-50 px-1.5 py-0.5 text-[9px] font-bold text-red-700">Urgent</span>
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${isIt ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-sky-200 bg-sky-50 text-sky-700"}`}>
                              {requestCellLabel(cell)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${cyberStatusTone(request.status)}`}>
                              {cyberStatusLabel(request.status, cell)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-700">
                            {request.firNumber ? `FIR ${request.firNumber}` : `Complaint ${request.complaintNumber}`}
                          </td>
                          {showPoliceStationCol && <td className="whitespace-nowrap px-4 py-3 text-slate-600">{request.policeStation}</td>}
                          {showRequestedByCol && <td className="whitespace-nowrap px-4 py-3 text-slate-600">{request.requestedBy}</td>}
                          <td className="whitespace-nowrap px-4 py-3 text-slate-600">{request.requestedAt.slice(0, 10)}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right text-[11px] font-semibold text-slate-700">
                            {isIt
                              ? `${itItemLabel(request.itemType, true)}${request.itemSpecification ? ` · ${request.itemSpecification}` : ""}`
                              : (CYBER_PROFORMA_OPTIONS.find((option) => option.id === request.proformaType)?.short || request.proformaType)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {(() => {
                              const allFiles = requestFilesOf(request);
                              const reqFiles = allFiles.filter((f) => !f.fromReply);
                              const repFiles = allFiles.filter((f) => f.fromReply);
                              if (!allFiles.length) return <span className="text-[11px] text-slate-400">—</span>;
                              return (
                                <div className="inline-flex items-center gap-1.5">
                                  {reqFiles.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={(event) => openDocsMenu(event, request, "request")}
                                      title="Request documents dekhein"
                                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                    >
                                      <Paperclip className="h-3 w-3" /> {reqFiles.length}
                                    </button>
                                  )}
                                  {repFiles.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={(event) => openDocsMenu(event, request, "reply")}
                                      title="Reply documents dekhein"
                                      className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                                    >
                                      <Paperclip className="h-3 w-3" /> {repFiles.length}
                                    </button>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="flex items-center justify-end">
                              <button
                                type="button"
                                onClick={(event) => openRowMenu(event, request)}
                                title="Actions"
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                              >
                                Action <ChevronDown className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-4">
                {!fromForms && (
                  <div className="flex items-center gap-2">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDlgCellType("CYBER_CELL")}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${dlgCellType === "CYBER_CELL" ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-600"}`}
                      >
                        Cyber Cell
                      </button>
                      <button
                        type="button"
                        onClick={() => setDlgCellType("IT_CELL")}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${dlgCellType === "IT_CELL" ? "border-indigo-600 bg-indigo-50 text-indigo-800" : "border-slate-300 text-slate-600"}`}
                      >
                        IT Cell
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <button onClick={closeDialog} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>

            <div className="space-y-3 text-xs">
              {fromForms && (dlgLinkType === "FIR" ? dlgFirId : dlgComplaintId) ? (
                <>
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-blue-800">
                      {dlgLinkType === "FIR" ? "Linked FIR" : "Linked Complaint"}
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-900">
                      {dlgLinkType === "FIR"
                        ? (() => { const fir = firs.find((item) => item.id === dlgFirId); return fir ? `${fir.firNumber} · ${fir.complainantName} · ${fir.policeStation}` : ""; })()
                        : (() => { const item = complaints.find((row) => row.id === dlgComplaintId); return item ? `${item.complaintNumber} · ${item.complainantName} · ${item.policeStation}` : ""; })()}
                    </p>
                    <p className="mt-1 text-[11px] text-blue-900">
                      Proforma: {CYBER_PROFORMA_OPTIONS.find((option) => option.id === dlgProformaType)?.label}
                    </p>
                  </div>
                  <div>
                    <span className="mb-1 block font-bold text-slate-700">Already-ready Notice / Proforma upload karein (optional)</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" /> Upload file
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"
                        className="hidden"
                        onChange={(event) => void addProformaUpload(event.target.files)}
                      />
                    </label>
                    {uploadedProforma && (
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-600">
                        <Paperclip className="h-3 w-3" /> <span className="truncate">{uploadedProforma.fileName}</span>
                        <button type="button" onClick={() => setUploadedProforma(null)} className="text-slate-500"><X className="h-3 w-3" /></button>
                      </div>
                    )}
                  </div>
                </>
              ) : dlgCellType === "IT_CELL" ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="block">
                      <div className="mb-1 flex items-center gap-3">
                        <span className="font-bold text-slate-700">{dlgLinkType === "FIR" ? "FIR *" : "Complaint *"}</span>
                        {!fromForms && (
                          <div className="flex items-center gap-3 text-xs font-semibold text-slate-700">
                            <label className="inline-flex cursor-pointer items-center gap-1">
                              <input
                                type="radio"
                                name="cyberLinkType"
                                checked={dlgLinkType === "FIR"}
                                onChange={() => setDlgLinkType("FIR")}
                                className="h-3.5 w-3.5 accent-blue-700"
                              />
                              <span>FIR</span>
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-1">
                              <input
                                type="radio"
                                name="cyberLinkType"
                                checked={dlgLinkType === "COMPLAINT"}
                                onChange={() => setDlgLinkType("COMPLAINT")}
                                className="h-3.5 w-3.5 accent-blue-700"
                              />
                              <span>Complaint</span>
                            </label>
                          </div>
                        )}
                      </div>
                      {dlgLinkType === "FIR" ? (
                        <SearchableCaseSelect
                          options={firOptions}
                          value={dlgFirId}
                          onChange={setDlgFirId}
                          placeholder="-- Select FIR --"
                          searchPlaceholder="Search by FIR no., name, station or date (DD/MM/YYYY)"
                        />
                      ) : (
                        <SearchableCaseSelect
                          options={complaintOptions}
                          value={dlgComplaintId}
                          onChange={setDlgComplaintId}
                          placeholder="-- Select Complaint --"
                          searchPlaceholder="Search by complaint no., name, station or date (DD/MM/YYYY)"
                        />
                      )}
                    </div>
                    <label className="block">
                      <span className="mb-1 block font-bold text-slate-700">IT Item *</span>
                      <select value={dlgItemType} onChange={(event) => setDlgItemType(event.target.value as ItCellItemType)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                        {IT_CELL_ITEM_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                      </select>
                    </label>
                  </div>
                  <div>
                    <label className="block">
                      <span className="mb-1 block font-bold text-slate-700">Capacity / Quantity (optional)</span>
                      <input
                        value={dlgItemSpec}
                        onChange={(event) => setDlgItemSpec(event.target.value)}
                        placeholder="Jaise: 64 GB Pendrive × 1 ya 1 TB HDD"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2"
                      />
                    </label>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-3">
                    <div className="block">
                      <div className="mb-1 flex items-center gap-3">
                        <span className="font-bold text-slate-700">{dlgLinkType === "FIR" ? "FIR *" : "Complaint *"}</span>
                        {!fromForms && (
                          <div className="flex items-center gap-3 text-xs font-semibold text-slate-700">
                            <label className="inline-flex cursor-pointer items-center gap-1">
                              <input
                                type="radio"
                                name="cyberLinkType"
                                checked={dlgLinkType === "FIR"}
                                onChange={() => setDlgLinkType("FIR")}
                                className="h-3.5 w-3.5 accent-blue-700"
                              />
                              <span>FIR</span>
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-1">
                              <input
                                type="radio"
                                name="cyberLinkType"
                                checked={dlgLinkType === "COMPLAINT"}
                                onChange={() => setDlgLinkType("COMPLAINT")}
                                className="h-3.5 w-3.5 accent-blue-700"
                              />
                              <span>Complaint</span>
                            </label>
                          </div>
                        )}
                      </div>
                      {dlgLinkType === "FIR" ? (
                        <SearchableCaseSelect
                          options={firOptions}
                          value={dlgFirId}
                          onChange={setDlgFirId}
                          placeholder="-- Select FIR --"
                          searchPlaceholder="Search by FIR no., name, station or date (DD/MM/YYYY)"
                        />
                      ) : (
                        <SearchableCaseSelect
                          options={complaintOptions}
                          value={dlgComplaintId}
                          onChange={setDlgComplaintId}
                          placeholder="-- Select Complaint --"
                          searchPlaceholder="Search by complaint no., name, station or date (DD/MM/YYYY)"
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-bold text-slate-700">Proforma *</span>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-700">
                        {CYBER_PROFORMA_OPTIONS.map((option) => (
                          <label key={option.id} className="inline-flex cursor-pointer items-center gap-1">
                            <input
                              type="radio"
                              name="cyberProformaType"
                              checked={dlgProformaType === option.id}
                              onChange={() => setDlgProformaType(option.id)}
                              className="h-3.5 w-3.5 accent-blue-700"
                            />
                            <span>{option.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="block">
                      <span className="mb-1 block font-bold text-slate-700">
                        Upload Notice / Proforma <span className="text-red-600">*</span>
                        <span className="ml-1.5 font-normal text-[11px] text-slate-500">(Min 1 file · Max 50 MB · Multiple)</span>
                      </span>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50">
                        <Upload className="h-3.5 w-3.5" /> Upload file(s)
                        <input
                          type="file"
                          multiple
                          className="hidden"
                          onChange={(event) => void addFiles(event.target.files, "request")}
                        />
                      </label>
                    </div>
                  </div>
                </>
              )}

              {files.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {files.map((file) => (
                    <span key={file.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">
                      <Paperclip className="h-3 w-3" /> {file.fileName}
                      <button onClick={() => setFiles((prev) => prev.filter((item) => item.id !== file.id))} className="text-slate-500"><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button onClick={closeDialog} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-600">Cancel</button>
                <button onClick={() => void submit()} disabled={busy || (dlgCellType !== "IT_CELL" && !fromForms && !files.length && !uploadedProforma)} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-bold text-white disabled:opacity-50 ${dlgCellType === "IT_CELL" && !fromForms ? "bg-indigo-700" : "bg-blue-700"}`}>
                  <Send className="h-3.5 w-3.5" /> {busy ? "Sending…" : dlgCellType === "IT_CELL" && !fromForms ? "Send to IT Cell" : "Send to Cyber Cell"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-mono text-sm font-bold text-blue-800">{selected.requestNumber}</h3>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${requestCellTypeOf(selected) === "IT_CELL" ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-sky-200 bg-sky-50 text-sky-700"}`}>
                    {requestCellLabel(requestCellTypeOf(selected))}
                  </span>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${cyberStatusTone(selected.status)}`}>
                    {cyberStatusLabel(selected.status, requestCellTypeOf(selected))}
                  </span>
                </div>
                {requestCellTypeOf(selected) === "IT_CELL" && (
                  <p className="mt-1 text-xs font-semibold text-indigo-800">
                    Item: {itItemLabel(selected.itemType)}
                    {selected.itemSpecification ? ` (${selected.itemSpecification})` : ""}
                  </p>
                )}
              </div>
              <button onClick={() => setSelected(null)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">Case</p>
                <p className="font-semibold text-slate-800">{selected.firNumber ? `FIR ${selected.firNumber}` : `Complaint ${selected.complaintNumber || "—"}`}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">Police Station</p>
                <p className="font-semibold text-slate-800">{selected.policeStation || "—"}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">Requested By</p>
                <p className="font-semibold text-slate-800">{selected.requestedBy || "—"}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">Requested Date</p>
                <p className="font-mono font-semibold text-slate-800">{selected.requestedAt ? selected.requestedAt.slice(0, 10) : "—"}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">Type / Item</p>
                <p className="font-semibold text-slate-800">
                  {requestCellTypeOf(selected) === "IT_CELL"
                    ? `${itItemLabel(selected.itemType)}${selected.itemSpecification ? ` (${selected.itemSpecification})` : ""}`
                    : (CYBER_PROFORMA_OPTIONS.find((o) => o.id === selected.proformaType)?.label || selected.proformaType || "—")}
                </p>
              </div>
              {selected.repliedBy && (
                <div>
                  <p className="text-[10px] font-bold uppercase text-emerald-700">Replied By</p>
                  <p className="font-semibold text-emerald-900">{selected.repliedBy}{selected.repliedAt ? ` (${selected.repliedAt.slice(0, 10)})` : ""}</p>
                </div>
              )}
              {selected.forwardedBySho && (
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-500">Forwarded By SHO</p>
                  <p className="font-semibold text-slate-800">{selected.forwardedBySho}{selected.forwardedByShoAt ? ` (${selected.forwardedByShoAt.slice(0, 10)})` : ""}</p>
                </div>
              )}
              {selected.rejectionReason && (
                <div className="col-span-2 sm:col-span-3">
                  <p className="text-[10px] font-bold uppercase text-red-700">Rejection Reason</p>
                  <p className="font-semibold text-red-800">{selected.rejectionReason}</p>
                </div>
              )}
            </div>

            {selected.proformaDocument && (
              <div className="mt-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-slate-600">Requisition proforma</p>
                  <a
                    href={selected.proformaDocument.dataUrl}
                    download={selected.proformaDocument.fileName}
                    title={`Download ${selected.proformaDocument.fileName}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" /> Download
                  </a>
                </div>
                <iframe title="proforma" src={selected.proformaDocument.dataUrl} className="mt-1 h-96 w-full rounded-lg border border-slate-200 bg-white" />
              </div>
            )}

            {selected.replyNote || selected.replyDocuments?.length ? (
              <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-[11px] font-bold text-emerald-800">Cyber Cell reply · {selected.repliedBy} · {selected.repliedAt?.slice(0, 16).replace("T", " ")}</p>
                {selected.replyNote && <p className="mt-1 whitespace-pre-wrap text-xs text-emerald-900">{selected.replyNote}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {(selected.replyDocuments || []).map((file) => (
                    <FileChip
                      key={file.id}
                      file={file}
                      tone="emerald"
                      onPreview={() => {
                        showPreview({ fileName: file.fileName, dataUrl: file.dataUrl, mimeType: file.mimeType });
                        void saveReplyDocumentToCase(selected, file);
                      }}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            <p className="mt-3 text-[11px] text-slate-500">
              Reply / reject / close ke liye table ke <span className="font-bold">Action</span> menu ka use karein.
            </p>
          </div>
        </div>
      )}

      {previewFile && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 p-4"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-blue-700" />
                <p className="truncate text-xs font-bold text-slate-800" title={previewFile.fileName}>{previewFile.fileName}</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewFile.dataUrl}
                  download={previewFile.fileName}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3 w-3" /> Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  title="Close preview"
                  aria-label="Close preview"
                  className="rounded p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            {previewSaveNote && (
              <div
                className={`border-b px-4 py-1.5 text-[11px] font-semibold ${
                  previewSaveNote.includes("fail") || previewSaveNote.includes("nahi hua")
                    ? "border-red-200 bg-red-50 text-red-700"
                    : previewSaveNote.startsWith("Saved")
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                {previewSaveNote}
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-auto bg-slate-100">
              {previewKind(previewFile) === "image" ? (
                <img src={previewFile.dataUrl} alt={previewFile.fileName} className="mx-auto block max-h-[80vh] w-auto max-w-full p-3" />
              ) : previewKind(previewFile) === "pdf" || previewKind(previewFile) === "html" ? (
                <iframe title={previewFile.fileName} src={previewFile.dataUrl} className="h-[78vh] w-full bg-white" />
              ) : (
                <div className="p-8 text-center">
                  <FileText className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                  <p className="text-sm font-semibold text-slate-600">Is file ka preview browser me nahi khul sakta.</p>
                  <p className="mt-1 text-xs text-slate-500">Download karke dekhein — {previewFile.fileName}</p>
                  <a
                    href={previewFile.dataUrl}
                    download={previewFile.fileName}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white"
                  >
                    <Download className="h-3.5 w-3.5" /> Download file
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {rowMenu && (() => {
        const request = requests.find((item) => item.id === rowMenu.id);
        if (!request) return null;
        const isPendingSho = request.status === "PENDING_SHO";
        const canForward = isPendingSho && canShoForwardCyberRequest(currentUser, request);
        const pending =
          request.status === "SENT" ||
          request.status === "ACKNOWLEDGED" ||
          request.status === "FORWARDED_TO_SUPERVISOR";
        const hasReply = request.status === "REPLIED" || Boolean(request.replyDocuments?.length);
        const roleUpper = String(currentUser?.role || "").toUpperCase();
        const isShoViewer = roleUpper === "SHO";
        const isIoViewer = ["IO", "ENQUIRY_OFFICER"].includes(roleUpper);
        const isSpOrCell = canReply && !isShoViewer && !isIoViewer;
        const canRejectNow = isSpOrCell ? pending : isShoViewer ? canForward : false;
        const itemClass = "flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-300";
        return (
          <div
            className="fixed z-40 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
            style={{ left: rowMenu.left, top: rowMenu.top }}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <p className="truncate border-b border-slate-100 px-3 py-1.5 font-mono text-[10px] font-bold text-slate-400">{request.requestNumber}</p>

            {/* SP / Cyber Cell / Super Admin */}
            {isSpOrCell && (
              <>
                <button
                  type="button"
                  disabled={!pending}
                  onClick={() => openReplyPanel(request)}
                  className={itemClass}
                >
                  <Send className="h-3.5 w-3.5 text-emerald-700" /> Reply
                </button>
                <button
                  type="button"
                  disabled={!canRejectNow}
                  onClick={() => openRejectPanel(request)}
                  className={itemClass}
                >
                  <X className="h-3.5 w-3.5 text-red-600" /> Reject
                </button>
              </>
            )}

            {/* SHO */}
            {isShoViewer && (
              <>
                {canForward && (
                  <button
                    type="button"
                    onClick={() => { setRowMenu(null); void act(request, { action: "forward" }); }}
                    className={itemClass}
                  >
                    <Send className="h-3.5 w-3.5 text-blue-700" /> Send to SP
                  </button>
                )}
                {canForward && (
                  <button
                    type="button"
                    onClick={() => openRejectPanel(request)}
                    className={itemClass}
                  >
                    <X className="h-3.5 w-3.5 text-red-600" /> Reject
                  </button>
                )}
                {hasReply && (
                  <button
                    type="button"
                    onClick={() => { setRowMenu(null); setSelected(request); }}
                    className={itemClass}
                  >
                    <Eye className="h-3.5 w-3.5 text-emerald-700" /> View reply
                  </button>
                )}
              </>
            )}

            {/* IO / Enquiry Officer */}
            {isIoViewer && (
              <>
                <button
                  type="button"
                  disabled={!isPendingSho}
                  onClick={() => {
                    setRowMenu(null);
                    setNotice(`${request.requestNumber} already sent to SHO for forwarding to SP.`);
                  }}
                  className={itemClass}
                >
                  <Send className="h-3.5 w-3.5 text-blue-700" /> Send to SHO
                </button>
                {hasReply && (
                  <button
                    type="button"
                    onClick={() => { setRowMenu(null); setSelected(request); }}
                    className={itemClass}
                  >
                    <Eye className="h-3.5 w-3.5 text-emerald-700" /> View reply
                  </button>
                )}
              </>
            )}
          </div>
        );
      })()}

      {docsMenu && (() => {
        const request = requests.find((item) => item.id === docsMenu.id);
        if (!request) return null;
        const files = requestFilesOf(request).filter((f) =>
          docsMenu.mode === "reply" ? Boolean(f.fromReply) : !f.fromReply
        );
        return (
          <div
            className="fixed z-40 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
            style={{ left: docsMenu.left, top: docsMenu.top }}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <p className={`border-b border-slate-100 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider ${docsMenu.mode === "reply" ? "text-emerald-700 bg-emerald-50/60" : "text-slate-400"}`}>
              {docsMenu.mode === "reply" ? "Reply documents" : "Attached documents"}
            </p>
            {files.map((file) => (
              <button
                key={file.id}
                type="button"
                onClick={() => {
                  showPreview(file);
                  if (file.fromReply && file.attachment) void saveReplyDocumentToCase(request, file.attachment);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                title={`Preview ${file.fileName}`}
              >
                <Paperclip className={`h-3.5 w-3.5 shrink-0 ${file.fromReply ? "text-emerald-600" : "text-slate-400"}`} />
                <span className="min-w-0 flex-1 truncate">{file.fileName}</span>
                {file.fromReply && <span className="rounded bg-emerald-50 px-1 py-0.5 text-[9px] font-bold text-emerald-700">reply</span>}
                <Eye className="h-3.5 w-3.5 shrink-0 text-blue-700" />
              </button>
            ))}
          </div>
        );
      })()}

      {replyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-800">Reply to {replyTarget.requestNumber}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {replyTarget.firNumber ? `FIR ${replyTarget.firNumber}` : `Complaint ${replyTarget.complaintNumber}`} · {replyTarget.policeStation} · {replyTarget.requestedBy}
                </p>
              </div>
              <button type="button" onClick={() => setReplyTarget(null)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">{error}</div>}
              <div>
                <span className="mb-1 block font-bold text-slate-700">
                  Files upload karein <span className="text-red-600">*</span>
                  <span className="ml-1.5 font-normal text-[11px] text-slate-500">(Min 1 file · Max 50 MB · Any format)</span>
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" /> Upload
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(event) => void addFiles(event.target.files, "reply")}
                  />
                </label>
                {replyFiles.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {replyFiles.map((file) => (
                      <span key={file.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">
                        <Paperclip className="h-3 w-3" /> {file.fileName}
                        <button type="button" onClick={() => setReplyFiles((prev) => prev.filter((item) => item.id !== file.id))} className="text-slate-500"><X className="h-3 w-3" /></button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setReplyTarget(null)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-600">Cancel</button>
                <button
                  type="button"
                  onClick={() => void sendReply()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 font-bold text-white disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> {busy ? "Sending…" : "Send reply"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-800">Reject {rejectTarget.requestNumber}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{rejectTarget.subject}</p>
              </div>
              <button type="button" onClick={() => setRejectTarget(null)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <label className="block text-xs">
              {error && <div className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">{error}</div>}
              <span className="mb-1 block font-bold text-slate-700">Reason</span>
              <textarea
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value)}
                rows={4}
                placeholder="Reject karne ka reason likhein"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setRejectTarget(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
              <button
                type="button"
                onClick={() => void sendReject()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> {busy ? "Sending…" : "Send reject"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
