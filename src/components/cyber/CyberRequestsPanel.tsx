"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, Paperclip, Printer, RefreshCw, Send, ShieldCheck, Upload, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import { buildCyberProformaHtml, CYBER_PROFORMA_OPTIONS } from "@/lib/cyberProforma";
import { canHandleCyberRequests, canViewCyberRequest, cyberStatusLabel, cyberStatusTone } from "@/lib/cyberRequests";
import { cyberRequestService } from "@/services/cyberRequestService";
import { firPersistence, persistentFirService as firService } from "@/services/persistentFirService";
import { ComplaintService } from "@/services/complaintService";
import { CyberProformaDocument, type CyberProformaFields } from "@/components/cyber/CyberProformaDocument";
import { SearchableCaseSelect } from "@/components/cyber/SearchableCaseSelect";
import { downloadHtmlAsPdf, generateHtmlAsPdfDataUrl, printHtmlContent } from "@/utils/printElement";
import type { CyberAttachment, CyberRequest } from "@/types/cyberRequest";
import type { ComplaintItem, FIRItem } from "@/types";

const readFile = (file: File, uploadedBy: string) =>
  new Promise<CyberAttachment>((resolve, reject) => {
    if (file.size > 4 * 1024 * 1024) {
      reject(new Error(`${file.name} is larger than 4 MB.`));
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

export default function CyberRequestsPanel() {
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
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [replyNote, setReplyNote] = useState("");
  const [replyFiles, setReplyFiles] = useState<CyberAttachment[]>([]);
  const [rejectReason, setRejectReason] = useState("");
  const [view, setView] = useState<"requests" | "forms">("requests");
  const [fromForms, setFromForms] = useState(false);
  const [uploadedProforma, setUploadedProforma] = useState<CyberAttachment | null>(null);
  const [existingDocId, setExistingDocId] = useState("");
  // Dialog-local copies of the case / proforma choice so working in the New
  // Request dialog never changes the Forms tab rendered behind it.
  const [dlgLinkType, setDlgLinkType] = useState<"FIR" | "COMPLAINT">("FIR");
  const [dlgFirId, setDlgFirId] = useState("");
  const [dlgComplaintId, setDlgComplaintId] = useState("");
  const [dlgProformaType, setDlgProformaType] = useState("CDR");
  const [iframeHeight, setIframeHeight] = useState(1100);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeObserverRef = useRef<ResizeObserver | null>(null);
  const iframeWheelCleanupRef = useRef<(() => void) | null>(null);
  const readOnlyRef = useRef(false);
  // A request is created once per dialog; retrying after a later step (proforma
  // attach, case document save) reuses it instead of issuing a duplicate CCR.
  const pendingCreatedRef = useRef<CyberRequest | null>(null);

  const canReply = canHandleCyberRequests(currentUser);

  const load = async () => {
    if (!currentUser) return;
    setLoading(true);
    setError("");
    try {
      const list = await cyberRequestService.list();
      setRequests(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Requests could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!currentUser) return;
    setFirs(firService.getAllFirs().filter((fir) => isFirVisibleToUser(currentUser, fir)));
    void ComplaintService.getComplaints().then((list) => setComplaints(list)).catch(() => setComplaints([]));
    void load();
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
    shoName,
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
      case "shoName": setShoName(value); break;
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
    () => firs.map((fir) => ({ id: fir.id, label: `${fir.firNumber} · ${fir.complainantName} · ${fir.policeStation}` })),
    [firs],
  );
  const complaintOptions = useMemo(
    () => visibleComplaints.map((item) => ({ id: item.id, label: `${item.complaintNumber} · ${item.complainantName} · ${item.policeStation}` })),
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

  const openRequestDialog = (fromFormsFlow: boolean) => {
    if (fromFormsFlow) {
      setDlgLinkType(linkType);
      setDlgFirId(linkedFirId);
      setDlgComplaintId(linkedComplaintId);
      setDlgProformaType(proformaType);
    } else {
      // Quick request: starts clean and is independent of the Forms tab.
      setDlgLinkType("FIR");
      setDlgFirId("");
      setDlgComplaintId("");
      setDlgProformaType("CDR");
    }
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

  const attachIframeResize = () => {
    syncIframeHeight();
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
    if (linkType === "FIR" && linkedFirId) {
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
    if (!subject.trim()) {
      setError("Subject likhein.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let existingProforma: CyberAttachment | null = null;
      if (!fromForms && !uploadedProforma) {
        const chosen = caseDocuments.find((doc) => doc.id === existingDocId);
        if (!chosen) {
          setError("Pehle case ka saved notice / proforma select karein ya file upload karein.");
          setBusy(false);
          return;
        }
        existingProforma = await resolveExistingDoc(chosen);
        if (!existingProforma) {
          setError("Selected document ka file nahi mila. Dobara upload karein.");
          setBusy(false);
          return;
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
          subject: subject.trim(),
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
        shoName: proformaFields.shoName || undefined,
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

  const act = async (request: CyberRequest, patch: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      const updated = await cyberRequestService.update(request.id, patch);
      setRequests((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setSelected(updated);
      setNotice(`${updated.requestNumber}: ${cyberStatusLabel(updated.status)}`);
      setReplyNote("");
      setReplyFiles([]);
      setRejectReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request could not be updated.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="text-lg font-bold text-slate-800">Cyber Cell Requests</h2>
          <div className="flex gap-1">
            <button onClick={() => setView("requests")} className={`rounded-md px-2.5 py-1.5 text-xs font-bold ${view === "requests" ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100"}`}>Requests</button>
            <button onClick={() => setView("forms")} className={`rounded-md px-2.5 py-1.5 text-xs font-bold ${view === "forms" ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100"}`}>Forms</button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button onClick={() => openRequestDialog(false)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">
            <Send className="h-3.5 w-3.5" /> New Request
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{notice}</div>}

      {view === "forms" ? (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
          <div className="flex gap-2">
            <button onClick={() => setLinkType("FIR")} className={`rounded-lg border px-3 py-1.5 font-semibold ${linkType === "FIR" ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-600"}`}>FIR</button>
            <button onClick={() => setLinkType("COMPLAINT")} className={`rounded-lg border px-3 py-1.5 font-semibold ${linkType === "COMPLAINT" ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-600"}`}>Complaint</button>
          </div>
          <div className="grid items-end gap-3 sm:grid-cols-2">
            <div className="block">
              <span className="mb-1 block font-bold text-slate-700">{linkType === "FIR" ? "FIR *" : "Complaint *"}</span>
              {linkType === "FIR" ? (
                <SearchableCaseSelect options={firOptions} value={linkedFirId} onChange={setLinkedFirId} placeholder="-- Select FIR --" />
              ) : (
                <SearchableCaseSelect options={complaintOptions} value={linkedComplaintId} onChange={setLinkedComplaintId} placeholder="-- Select Complaint --" />
              )}
            </div>
            <div className="block">
              <span className="mb-1 block font-bold text-slate-700">Proforma *</span>
              <select value={proformaType} onChange={(event) => setProformaType(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {CYBER_PROFORMA_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </div>
          </div>
          {linkType === "FIR" && linkedFirId ? (
            <iframe
              key={`proforma-${linkedFirId}-${proformaType}`}
              ref={iframeRef}
              title="Proforma template"
              src={`/fir-workspace/templates?firId=${encodeURIComponent(linkedFirId)}&template=${proformaType === "NATGRID" ? "natgrid_proforma" : "cdr_requisition"}&embed=1`}
              onLoad={attachIframeResize}
              style={{ height: `${iframeHeight}px` }}
              className="w-full rounded-lg border border-slate-200 bg-white"
            />
          ) : (
            <CyberProformaDocument fields={proformaFields} set={setProformaField} />
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              title="Print A4 Notice"
              onClick={() => {
                if (!(linkType === "FIR" ? linkedFirId : linkedComplaintId)) { setError("Pehle FIR ya complaint select karein."); return; }
                printHtmlContent(buildPreviewHtml(), previewFileName());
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
      ) : !requests.length ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <FileText className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="text-sm font-semibold text-slate-600">Abhi koi request nahi hai.</p>
          <p className="text-xs text-slate-500">FIR/complaint se ya "New Request" se cyber cell ko requisition bhejein.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Total Requests: <span className="text-slate-900">{requests.length}</span>
            </p>
            <p className="text-[11px] text-slate-500">Kisi bhi row par click karke reply / status dekhein</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5">Request No.</th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5">Status</th>
                  <th scope="col" className="px-4 py-2.5">Subject</th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5">Case</th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5">Police Station</th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5">Requested By</th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5">Date</th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-right">Type</th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((request) => (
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
                      <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${cyberStatusTone(request.status)}`}>
                        {cyberStatusLabel(request.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="block max-w-[320px] truncate font-semibold text-slate-800" title={request.subject}>
                        {request.subject}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-700">
                      {request.firNumber ? `FIR ${request.firNumber}` : `Complaint ${request.complaintNumber}`}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{request.policeStation}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{request.requestedBy}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{request.requestedAt.slice(0, 10)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-[11px] font-semibold text-slate-700">
                      {CYBER_PROFORMA_OPTIONS.find((option) => option.id === request.proformaType)?.short || request.proformaType}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {canReply && request.status === "SENT" && (
                          <button
                            type="button"
                            onClick={(event) => { event.stopPropagation(); void act(request, { action: "acknowledge" }); }}
                            className="rounded-md border border-blue-300 bg-white px-2 py-1 text-[10px] font-bold text-blue-800 hover:bg-blue-50"
                          >
                            Acknowledge
                          </button>
                        )}
                        {canReply && (request.status === "SENT" || request.status === "ACKNOWLEDGED") && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelected(request);
                              setReplyNote("");
                              setReplyFiles([]);
                              setRejectReason("");
                            }}
                            className="rounded-md bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-800"
                          >
                            Reply
                          </button>
                        )}
                        {request.status === "REPLIED" && request.requestedById === currentUser?.id && (
                          <button
                            type="button"
                            onClick={(event) => { event.stopPropagation(); void act(request, { action: "close" }); }}
                            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                          >
                            Close
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelected(request);
                            setReplyNote("");
                            setReplyFiles([]);
                            setRejectReason("");
                          }}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
                        >
                          View
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-4">
                <h3 className="text-sm font-bold text-slate-800">New Cyber Cell Request</h3>
                {!fromForms && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-700">Link to *</span>
                    <div className="flex gap-1.5">
                      <button onClick={() => setDlgLinkType("FIR")} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${dlgLinkType === "FIR" ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-600"}`}>FIR</button>
                      <button onClick={() => setDlgLinkType("COMPLAINT")} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${dlgLinkType === "COMPLAINT" ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-600"}`}>Complaint</button>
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
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="block">
                      <span className="mb-1 block font-bold text-slate-700">{dlgLinkType === "FIR" ? "FIR *" : "Complaint *"}</span>
                      {dlgLinkType === "FIR" ? (
                        <SearchableCaseSelect options={firOptions} value={dlgFirId} onChange={setDlgFirId} placeholder="-- Select FIR --" />
                      ) : (
                        <SearchableCaseSelect options={complaintOptions} value={dlgComplaintId} onChange={setDlgComplaintId} placeholder="-- Select Complaint --" />
                      )}
                    </div>
                    <div className="block">
                      <span className="mb-1 block font-bold text-slate-700">Case ke saved Notice / Proforma (CDR / NATGRID / IPDR)</span>
                      {caseDocumentOptions.length ? (
                        <SearchableCaseSelect
                          options={caseDocumentOptions}
                          value={existingDocId}
                          onChange={setExistingDocId}
                          placeholder="-- Select saved notice / proforma --"
                        />
                      ) : (
                        <p className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-[11px] text-slate-500">
                          No Uploaded File Found
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block font-bold text-slate-700">Proforma *</span>
                      <select value={dlgProformaType} onChange={(event) => setDlgProformaType(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                        {CYBER_PROFORMA_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                      </select>
                    </label>
                    <div className="block">
                      <span className="mb-1 block font-bold text-slate-700">Upload Notice / Proforma</span>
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
                  </div>
                </>
              )}
              <label className="block">
                <span className="mb-1 block font-bold text-slate-700">Subject *</span>
                <input value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Jaise: CDR / IPDR for mobile 98xxxxxx" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>

              <label className="block">
                <span className="mb-1 block font-bold text-slate-700">Purpose / details</span>
                <textarea value={purpose} onChange={(event) => setPurpose(event.target.value)} rows={3} placeholder="Kya chahiye aur kis liye" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block font-bold text-slate-700">Reply required by</span>
                  <input type="date" value={requiredBy} onChange={(event) => setRequiredBy(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
                <label className="block">
                  <span className="mb-1 block font-bold text-slate-700">Attachments (Aadhaar / PDF / photo)</span>
                  <input type="file" multiple onChange={(event) => void addFiles(event.target.files, "request")} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
              </div>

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
                <button onClick={() => void submit()} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 font-bold text-white disabled:opacity-50">
                  <Send className="h-3.5 w-3.5" /> {busy ? "Sending…" : "Send to Cyber Cell"}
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
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${cyberStatusTone(selected.status)}`}>{cyberStatusLabel(selected.status)}</span>
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-800">{selected.subject}</p>
                <p className="text-[11px] text-slate-500">
                  {selected.firNumber ? `FIR ${selected.firNumber}` : `Complaint ${selected.complaintNumber}`} · {selected.policeStation} · {selected.district}
                </p>
              </div>
              <button onClick={() => setSelected(null)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>

            <dl className="grid gap-2 text-xs sm:grid-cols-2">
              <div><dt className="font-bold text-slate-500">Proforma</dt><dd>{CYBER_PROFORMA_OPTIONS.find((option) => option.id === selected.proformaType)?.label}</dd></div>
              <div><dt className="font-bold text-slate-500">Requested by</dt><dd>{selected.requestedBy} · {selected.requestedAt.slice(0, 16).replace("T", " ")}</dd></div>
              <div><dt className="font-bold text-slate-500">Required by</dt><dd>{selected.requiredBy || "—"}</dd></div>
              <div><dt className="font-bold text-slate-500">Priority</dt><dd>{selected.priority === "URGENT" ? "Urgent" : "Normal"}</dd></div>
              <div className="sm:col-span-2"><dt className="font-bold text-slate-500">Purpose</dt><dd>{selected.purpose || "—"}</dd></div>
            </dl>

            {selected.requestDocuments.length > 0 && (
              <div className="mt-3">
                <p className="text-[11px] font-bold text-slate-600">Request files</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {selected.requestDocuments.map((file) => (
                    <a key={file.id} href={file.dataUrl} download={file.fileName} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-blue-700">
                      <Paperclip className="h-3 w-3" /> {file.fileName}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {selected.proformaDocument && (
              <div className="mt-3">
                <p className="text-[11px] font-bold text-slate-600">Requisition proforma</p>
                <iframe title="proforma" src={selected.proformaDocument.dataUrl} className="mt-1 h-96 w-full rounded-lg border border-slate-200 bg-white" />
              </div>
            )}

            {selected.replyNote || selected.replyDocuments?.length ? (
              <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-[11px] font-bold text-emerald-800">Cyber Cell reply · {selected.repliedBy} · {selected.repliedAt?.slice(0, 16).replace("T", " ")}</p>
                {selected.replyNote && <p className="mt-1 whitespace-pre-wrap text-xs text-emerald-900">{selected.replyNote}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {(selected.replyDocuments || []).map((file) => (
                    <a key={file.id} href={file.dataUrl} download={file.fileName} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-emerald-800">
                      <Paperclip className="h-3 w-3" /> {file.fileName}
                    </a>
                  ))}
                </div>
              </div>
            ) : null}

            {canReply && (
              <div className="mt-4 space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3">
                <p className="text-[11px] font-bold text-blue-900">Cyber Cell action</p>
                {selected.status === "SENT" && (
                  <button onClick={() => void act(selected, { action: "acknowledge" })} className="rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-[11px] font-bold text-blue-800">
                    Acknowledge
                  </button>
                )}
                <textarea value={replyNote} onChange={(event) => setReplyNote(event.target.value)} rows={3} placeholder="Reply note (jo chahiye tha, kya bheja ja raha hai)" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
                <input type="file" multiple onChange={(event) => void addFiles(event.target.files, "reply")} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
                <div className="flex flex-wrap gap-2">
                  {replyFiles.map((file) => (
                    <span key={file.id} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-blue-800">
                      <Paperclip className="h-3 w-3" /> {file.fileName}
                      <button onClick={() => setReplyFiles((prev) => prev.filter((item) => item.id !== file.id))}><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => void act(selected, { action: "reply", replyNote, replyDocuments: replyFiles })} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white">
                    <ShieldCheck className="h-3.5 w-3.5" /> Send reply
                  </button>
                  <input value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="Reject reason" className="rounded-lg border border-slate-300 px-2 py-1.5 text-[11px]" />
                  <button onClick={() => void act(selected, { action: "reject", rejectionReason: rejectReason })} className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-[11px] font-bold text-red-700">
                    Reject
                  </button>
                </div>
              </div>
            )}

            {selected.status === "REPLIED" && selected.requestedById === currentUser?.id && (
              <button onClick={() => void act(selected, { action: "close" })} className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700">
                Mark closed
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
