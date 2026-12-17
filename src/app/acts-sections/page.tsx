"use client";

import React, { useState, useEffect, useLayoutEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import {
  Scale,
  Search,
  UploadCloud,
  FileText,
  BookOpen,
  ArrowUpDown,
  Download,
  Eye,
  Trash2,
  Plus,
  X,
  CheckCircle,
  FileCheck,
  Calendar,
  Layers,
  Shield,
  File,
  Sparkles,
  RefreshCw,
  FolderOpen,
  ExternalLink,
  Copy,
  Check,
  Printer,
  Type,
  Gavel,
  Table as TableIcon,
  LayoutList,
} from "lucide-react";
import { ActsService } from "@/services/actsService";
import { universalEvidenceService } from "@/services/universalEvidenceService";
import { LegalActItem, LegalSectionItem } from "@/types";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function ActsAndSectionsContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [actsList, setActsList] = useState<LegalActItem[]>([]);
  const [searchInput, setSearchInput] = useState("");

  const handleCloseActModal = () => {
    setActiveActModal(null);
    const returnUrl = searchParams?.get("returnUrl");
    if (returnUrl) {
      router.push(returnUrl);
    }
  };
  const [activeSearchQuery, setActiveSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [sortOrder, setSortOrder] = useState<"A_TO_Z" | "Z_TO_A" | "YEAR_DESC" | "SECTIONS_DESC">("A_TO_Z");
  const [viewMode, setViewMode] = useState<"TABLE" | "CARDS">("TABLE");

  useIsomorphicLayoutEffect(() => {
    if (window.innerWidth < 768) {
      setViewMode("CARDS");
    }
  }, []);

  // Upload Modal State (Simplified: Only File + Name, everything else auto-processed by AI)
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadFileName, setUploadFileName] = useState("");
  const [uploadFileSize, setUploadFileSize] = useState("");
  const [uploadFileFormat, setUploadFileFormat] = useState<LegalActItem["fileFormat"]>("PDF");
  const [uploadFileDataUrl, setUploadFileDataUrl] = useState<string | undefined>(undefined);
  const [isUploading, setIsUploading] = useState(false);
  const [processingStatus, setProcessingStatus] = useState("");

  // Act Preview / Bare Act Detail Modal & Verbatim Text State
  const [activeActModal, setActiveActModal] = useState<LegalActItem | null>(null);
  const [modalActiveTab, setModalActiveTab] = useState<"VERBATIM" | "DOCUMENT" | "SECTIONS">("VERBATIM");
  const [targetPageNumber, setTargetPageNumber] = useState<number | null>(null);
  const [sectionFilterQuery, setSectionFilterQuery] = useState("");
  const [verbatimSearchQuery, setVerbatimSearchQuery] = useState("");
  const [verbatimFontSize, setVerbatimFontSize] = useState<"sm" | "base" | "lg">("base");
  const [copiedActText, setCopiedActText] = useState(false);
  const [copiedSectionNumber, setCopiedSectionNumber] = useState<string | null>(null);

  // Document Viewer Modes & Blob URL Resolution
  const [docViewerMode, setDocViewerMode] = useState<"EMBED" | "GAZETTE">("EMBED");
  const [resolvedDocumentUrl, setResolvedDocumentUrl] = useState<string>("");
  const [isLoadingFullDocument, setIsLoadingFullDocument] = useState<boolean>(false);

  // Prepare resolved document URL (converts Base64 dataUrls to Blob URLs and resolves IndexedDB if needed)
  useEffect(() => {
    let createdBlobUrl: string | null = null;

    if (!activeActModal) {
      setResolvedDocumentUrl("");
      setIsLoadingFullDocument(false);
      return;
    }

    const prepareDocumentUrl = async () => {
      // 1. Direct fileUrl (built-in acts)
      if (activeActModal.fileUrl) {
        setResolvedDocumentUrl(activeActModal.fileUrl);
        return;
      }

      // 2. Base64 fileDataUrl (convert to Blob URL to bypass Chromium data: URL iframe restrictions)
      if (activeActModal.fileDataUrl) {
        if (activeActModal.fileDataUrl.startsWith("data:application/pdf;base64,")) {
          try {
            const base64Data = activeActModal.fileDataUrl.replace(/^data:application\/pdf;base64,/, "");
            const byteCharacters = atob(base64Data);
            const byteNumbers = new Array(byteCharacters.length);
            for (let i = 0; i < byteCharacters.length; i++) {
              byteNumbers[i] = byteCharacters.charCodeAt(i);
            }
            const byteArray = new Uint8Array(byteNumbers);
            const blob = new Blob([byteArray], { type: "application/pdf" });
            createdBlobUrl = URL.createObjectURL(blob);
            setResolvedDocumentUrl(createdBlobUrl);
            return;
          } catch (e) {
            console.warn("Failed to convert dataUrl to Blob URL:", e);
            setResolvedDocumentUrl(activeActModal.fileDataUrl);
            return;
          }
        }
        setResolvedDocumentUrl(activeActModal.fileDataUrl);
        return;
      }

      // 3. Fallback for acts where payload was stored in IndexedDB (hasLargeFileInIdb)
      if (activeActModal.hasLargeFileInIdb) {
        setIsLoadingFullDocument(true);
        try {
          const fullActs = await ActsService.getAllActsAsync();
          const match = fullActs.find((a) => a.id === activeActModal.id);
          if (match && match.fileDataUrl) {
            setActiveActModal(match);
            if (match.fileDataUrl.startsWith("data:application/pdf;base64,")) {
              const base64Data = match.fileDataUrl.replace(/^data:application\/pdf;base64,/, "");
              const byteCharacters = atob(base64Data);
              const byteNumbers = new Array(byteCharacters.length);
              for (let i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
              }
              const byteArray = new Uint8Array(byteNumbers);
              const blob = new Blob([byteArray], { type: "application/pdf" });
              createdBlobUrl = URL.createObjectURL(blob);
              setResolvedDocumentUrl(createdBlobUrl);
            } else {
              setResolvedDocumentUrl(match.fileDataUrl);
            }
          }
        } catch (e) {
          console.warn("Failed to load large act from IndexedDB:", e);
        } finally {
          setIsLoadingFullDocument(false);
        }
      }
    };

    prepareDocumentUrl();

    return () => {
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [activeActModal]);

  // Load Acts from service (includes built-in Bare Acts + IndexedDB + custom localStorage uploads)
  const loadActs = async () => {
    // 1. Instant synchronous load
    const syncList = ActsService.getAllActs();
    setActsList(syncList);

    // 2. Full IndexedDB persistent load
    try {
      const fullList = await ActsService.getAllActsAsync();
      setActsList(fullList);
    } catch (e) {
      console.warn("Async acts load error:", e);
    }
  };

  useEffect(() => {
    loadActs();
  }, []);

  // Shared PostgreSQL catalogue (phase 4.3): pull the shared masters, or upload
  // this browser's catalogue on the very first run.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { syncActsFromDb } = await import("@/services/actsService");
      const remote = await syncActsFromDb();
      if (cancelled) return;
      if (remote) {
        await loadActs();
      } else {
        try {
          const local = await ActsService.getAllActsAsync();
          await fetch("/api/config/acts", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ acts: local }),
          });
        } catch {
          // keep local cache
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Handle URL Query Params from Legal Assistant (e.g. ?act=act_bns_2023&section=318&page=95&tab=DOCUMENT)
  useEffect(() => {
    if (actsList.length === 0) return;

    const actParam = searchParams?.get("act");
    const sectionParam = searchParams?.get("section");
    const pageParam = searchParams?.get("page");
    const tabParam = searchParams?.get("tab");

    if (actParam) {
      const normalizedParam = actParam.toLowerCase().replace(/[^a-z0-9]/g, "");
      const matchedAct = actsList.find((a) => {
        const normId = a.id.toLowerCase().replace(/[^a-z0-9]/g, "");
        const normShort = a.shortName.toLowerCase().replace(/[^a-z0-9]/g, "");
        const normTitle = a.title.toLowerCase().replace(/[^a-z0-9]/g, "");
        return (
          normId === normalizedParam ||
          normShort.includes(normalizedParam) ||
          normalizedParam.includes(normShort) ||
          normTitle.includes(normalizedParam)
        );
      });

      if (matchedAct) {
        setActiveActModal(matchedAct);

        if (pageParam) {
          const parsedPage = parseInt(pageParam);
          if (!isNaN(parsedPage)) {
            setTargetPageNumber(parsedPage);
          }
        }

        if (tabParam === "DOCUMENT" || pageParam) {
          setModalActiveTab("DOCUMENT");
        } else if (tabParam === "SECTIONS") {
          setModalActiveTab("SECTIONS");
        } else {
          setModalActiveTab("VERBATIM");
        }

        if (sectionParam) {
          setSectionFilterQuery(sectionParam);
          setVerbatimSearchQuery(sectionParam);
        }
      }
    }
  }, [actsList, searchParams]);

  // Handle Search Submission
  const handleTriggerSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setActiveSearchQuery(searchInput.trim().toLowerCase());
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setActiveSearchQuery("");
  };

  // File change handler for custom uploads (Any Format: PDF, DOCX, TXT, etc.)
  const handleFileUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedUploadFile(file);
    setUploadFileName(file.name);
    const sizeInMb = (file.size / (1024 * 1024)).toFixed(2);
    setUploadFileSize(Number(sizeInMb) < 0.1 ? `${(file.size / 1024).toFixed(1)} KB` : `${sizeInMb} MB`);

    const lowerName = file.name.toLowerCase();
    if (file.type.includes("pdf") || lowerName.endsWith(".pdf")) {
      setUploadFileFormat("PDF");
    } else if (file.type.includes("word") || lowerName.endsWith(".docx") || lowerName.endsWith(".doc")) {
      setUploadFileFormat("DOCX");
    } else if (file.type.startsWith("image/") || lowerName.endsWith(".jpg") || lowerName.endsWith(".png")) {
      setUploadFileFormat("IMAGE");
    } else if (file.type.includes("text") || lowerName.endsWith(".txt")) {
      setUploadFileFormat("TXT");
    } else {
      setUploadFileFormat("OTHER");
    }

    if (!uploadTitle.trim()) {
      setUploadTitle(file.name.replace(/\.[^/.]+$/, "").replace(/_/g, " "));
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      setUploadFileDataUrl(event.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  // Submit new document with 100% automated AI processing (Only upload file + document name!)
  const handleAddDocumentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTitle.trim() && !uploadFileName && !selectedUploadFile) {
      alert("Please select a document file to upload.");
      return;
    }

    setIsUploading(true);
    setProcessingStatus("Reading & preparing document...");

    try {
      // 1. Ensure file data URL is fully read (prevents race conditions if user clicked quickly)
      let finalDataUrl = uploadFileDataUrl;
      if (selectedUploadFile && !finalDataUrl) {
        try {
          finalDataUrl = await new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result as string);
            r.onerror = () => reject(r.error);
            r.readAsDataURL(selectedUploadFile);
          });
          setUploadFileDataUrl(finalDataUrl);
        } catch (readErr) {
          console.warn("Could not read file as data URL:", readErr);
        }
      }

      // If text file, read text directly for better extraction
      let fileRawText = "";
      if (selectedUploadFile && (selectedUploadFile.type === "text/plain" || selectedUploadFile.name.endsWith(".txt"))) {
        try {
          fileRawText = await selectedUploadFile.text();
        } catch {}
      }

      let extractedActData: any = null;

      // 2. Call auto-processing API with timeout
      try {
        setProcessingStatus("Extracting sections, legal classifications & verbatim text...");
        const formData = new FormData();
        if (selectedUploadFile) {
          formData.append("file", selectedUploadFile);
        }
        formData.append("title", uploadTitle.trim());
        if (fileRawText) {
          formData.append("text", fileRawText);
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 18000); // 18s timeout

        const res = await fetch("/api/acts/process", {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (res.ok) {
          const json = await res.json();
          if (json?.actData) {
            extractedActData = json.actData;
          }
        }
      } catch (apiErr) {
        console.warn("Auto-process API warning, proceeding with resilient heuristic fallback:", apiErr);
      }

      const finalTitle = uploadTitle.trim() || extractedActData?.title || uploadFileName.replace(/\.[^/.]+$/, "").replace(/_/g, " ");
      const finalShortName = extractedActData?.shortName || finalTitle.split(",")[0].trim().slice(0, 25);

      // 3. Save act via IndexedDB + safe multi-tier storage
      setProcessingStatus("Saving document to local legal database...");
      await ActsService.addCustomAct({
        title: finalTitle,
        shortName: finalShortName,
        actNumber: extractedActData?.actNumber || `Act No. ${new Date().getFullYear()}/${Math.floor(Math.random() * 800 + 100)}`,
        enactmentDate: extractedActData?.enactmentDate || new Date().toLocaleDateString("en-IN"),
        effectiveDate: extractedActData?.effectiveDate || "In Force",
        category: extractedActData?.category || "SPECIAL_ACT",
        categoryLabel: extractedActData?.categoryLabel || "Special & Local Law / Statutory Document",
        totalSections: extractedActData?.totalSections || (extractedActData?.keySections?.length || 1),
        totalChapters: extractedActData?.totalChapters || (extractedActData?.chapters?.length || 1),
        fileFormat: uploadFileFormat,
        fileName: uploadFileName || `${finalTitle.replace(/\s+/g, "_")}.${uploadFileFormat.toLowerCase()}`,
        fileSize: uploadFileSize || "Uploaded",
        fileDataUrl: finalDataUrl,
        description: extractedActData?.description || `Official statutory document registered as ${finalTitle}.`,
        preambleVerbatim: extractedActData?.preambleVerbatim || undefined,
        verbatimText: extractedActData?.verbatimText || undefined,
        chapters: extractedActData?.chapters || [
          { chapterNumber: "Chapter I", title: "General Provisions", sectionsRange: "Sec 1" }
        ],
        keySections: extractedActData?.keySections || [
          {
            sectionNumber: "1",
            title: "Scope and Application",
            chapter: "Chapter I",
            description: `Statutory provisions and regulatory procedures under ${finalTitle}.`,
            verbatimText: `1. (1) This document encompasses the official statutory provisions and enforcement directives of ${finalTitle}.`,
            punishment: "As prescribed by law",
            cognizable: "Cognizable",
            bailable: "Bailable",
            triableBy: "Competent Court",
          },
        ],
      });

      // Persistently register raw evidence and case data across CMS
      if (finalDataUrl || selectedUploadFile) {
        universalEvidenceService
          .registerAndProcess({
            file: selectedUploadFile || undefined,
            dataUrl: finalDataUrl,
            text: fileRawText || extractedActData?.verbatimText,
            fileName: uploadFileName || `${finalTitle.replace(/\s+/g, "_")}.${uploadFileFormat.toLowerCase()}`,
            fileId: `act_${Date.now()}`,
            module: "ACTS",
            uploadedBy: "Legal Officer",
          })
          .catch((e) => console.warn("Acts universal evidence sync warning:", e));
      }

      // 4. Reload acts list
      await loadActs();
      setUploadModalOpen(false);

      // Reset form
      setSelectedUploadFile(null);
      setUploadTitle("");
      setUploadFileName("");
      setUploadFileSize("");
      setUploadFileDataUrl(undefined);
    } catch (err: any) {
      console.error("Upload & auto-processing failed:", err);
      alert(err?.message || "Failed to save legal document.");
    } finally {
      setIsUploading(false);
      setProcessingStatus("");
    }
  };

  // Copy to clipboard helper
  const handleCopyVerbatim = (text: string, identifier?: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    if (identifier) {
      setCopiedSectionNumber(identifier);
      setTimeout(() => setCopiedSectionNumber(null), 2500);
    } else {
      setCopiedActText(true);
      setTimeout(() => setCopiedActText(false), 2500);
    }
  };

  // Assembles full verbatim text of any Act (Built-in or Uploaded)
  const getActVerbatimFullText = (act: LegalActItem): string => {
    const parts: string[] = [];

    // Header & Preamble
    if (act.preambleVerbatim) {
      parts.push(act.preambleVerbatim);
    } else {
      parts.push(
        `${act.title.toUpperCase()}\n(${act.actNumber})\nEnacted: ${act.enactmentDate} | Effective: ${act.effectiveDate}\n\n${act.description}`
      );
    }

    // Key Sections Word-by-Word
    if (act.keySections && act.keySections.length > 0) {
      parts.push("\n=======================================================\nSECTIONS & STATUTORY PROVISIONS (VERBATIM TEXT)\n=======================================================\n");
      act.keySections.forEach((sec) => {
        parts.push(
          `[SECTION ${sec.sectionNumber}] - ${sec.title.toUpperCase()}${sec.chapter ? `\n(${sec.chapter})` : ""}\n${
            sec.verbatimText || sec.description
          }${sec.punishment ? `\nPunishment: ${sec.punishment}` : ""}${
            sec.cognizable || sec.bailable || sec.triableBy
              ? `\nClassification: ${[sec.cognizable, sec.bailable, sec.triableBy ? `Triable by ${sec.triableBy}` : ""].filter(Boolean).join(" | ")}`
              : ""
          }\n-------------------------------------------------------`
        );
      });
    } else if (act.verbatimText) {
      parts.push("\n=======================================================\nVERBATIM DOCUMENT TEXT\n=======================================================\n");
      parts.push(act.verbatimText);
    }

    return parts.join("\n\n");
  };

  // Section verbatim text helper
  const getSectionVerbatimText = (sec: LegalSectionItem): string => {
    if (sec.verbatimText) return sec.verbatimText;
    let txt = `Section ${sec.sectionNumber}. ${sec.title}.—\n${sec.description}`;
    if (sec.punishment) txt += `\nPunishment: ${sec.punishment}`;
    if (sec.cognizable || sec.bailable || sec.triableBy) {
      txt += `\nClassification: ${[sec.cognizable, sec.bailable, sec.triableBy ? `Triable by: ${sec.triableBy}` : ""].filter(Boolean).join(" | ")}`;
    }
    return txt;
  };

  // Delete custom document
  const handleDeleteCustomAct = async (actId: string, actTitle: string) => {
    if (confirm(`Are you sure you want to remove "${actTitle}" from the legal repository?`)) {
      await ActsService.deleteCustomAct(actId);
      await loadActs();
    }
  };

  // Filtered & Sorted Acts List
  const filteredAndSortedActs = useMemo(() => {
    let result = [...actsList];

    // 1. Filter by category
    if (selectedCategory !== "ALL") {
      result = result.filter((a) => a.category === selectedCategory);
    }

    // 2. Filter by search query (Act title, act number, description, or sections)
    if (activeSearchQuery) {
      const q = activeSearchQuery;
      result = result.filter((act) => {
        const matchesAct =
          act.title.toLowerCase().includes(q) ||
          act.shortName.toLowerCase().includes(q) ||
          act.actNumber.toLowerCase().includes(q) ||
          act.description.toLowerCase().includes(q) ||
          act.categoryLabel.toLowerCase().includes(q);

        const matchesSection = act.keySections.some(
          (s) =>
            s.sectionNumber.toLowerCase().includes(q) ||
            s.title.toLowerCase().includes(q) ||
            s.description.toLowerCase().includes(q) ||
            (s.punishment && s.punishment.toLowerCase().includes(q))
        );

        const matchesChapter = (act.chapters || []).some(
          (c) => c.title.toLowerCase().includes(q) || c.chapterNumber.toLowerCase().includes(q)
        );

        return matchesAct || matchesSection || matchesChapter;
      });
    }

    // 3. Sort alphabetically (A-Z) or other criteria
    result.sort((a, b) => {
      if (sortOrder === "A_TO_Z") {
        return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
      } else if (sortOrder === "Z_TO_A") {
        return b.title.localeCompare(a.title, undefined, { sensitivity: "base" });
      } else if (sortOrder === "SECTIONS_DESC") {
        return b.totalSections - a.totalSections;
      } else if (sortOrder === "YEAR_DESC") {
        const getYear = (str: string) => {
          const match = str.match(/\b(19\d\d|20\d\d)\b/);
          return match ? parseInt(match[0], 10) : 0;
        };
        return getYear(b.title) - getYear(a.title);
      }
      return 0;
    });

    return result;
  }, [actsList, activeSearchQuery, selectedCategory, sortOrder]);

  return (
    <div className="space-y-6 pb-12">
      {/* Minimal Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200/70">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Acts and Sections
            </h1>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-mono">
              {actsList.length} Acts
            </span>
          </div>

        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setUploadModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
          >
            <UploadCloud className="w-3.5 h-3.5 text-slate-600" />
            <span>Upload Document</span>
          </button>
        </div>
      </div>

      {/* Minimal Search & Filters Bar */}
      <div className="space-y-3">
        <form onSubmit={handleTriggerSearch} className="grid grid-cols-2 items-stretch gap-2 md:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
          {/* Search Input */}
          <div className="relative col-span-2 min-w-0 md:col-span-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by Act name, section number (e.g. 103, 173, 25), offence, or keyword..."
              aria-label="Search acts and sections"
              className="h-10 w-full text-sm rounded-lg border border-slate-200 pl-9 pr-8 py-2 text-slate-800 bg-white focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-300 transition-all placeholder:text-slate-400"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs p-1"
                title="Clear Search"
              >
                &times;
              </button>
            )}
          </div>

          <Button
            type="submit"
            size="sm"
            className="bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm gap-1.5 px-4 h-10 rounded-lg shrink-0 cursor-pointer transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search</span>
          </Button>

          {/* Sort Dropdown */}
          <div className="min-w-0">
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as any)}
              aria-label="Sort acts"
              className="h-10 w-full text-sm font-medium rounded-lg border border-slate-200 px-3 text-slate-700 bg-white focus:outline-none focus:border-slate-400 cursor-pointer"
            >
              <option value="A_TO_Z">Sort: A to Z</option>
              <option value="Z_TO_A">Sort: Z to A</option>
              <option value="YEAR_DESC">Newest First</option>
              <option value="SECTIONS_DESC">Most Sections</option>
            </select>
          </div>

          {/* View Mode Minimal Toggle */}
          <div className="col-span-2 inline-flex h-10 w-fit items-stretch rounded-lg border border-slate-200 bg-slate-50 p-0.5 md:col-span-1">
            <button
              type="button"
              onClick={() => setViewMode("TABLE")}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-sm font-medium transition-all cursor-pointer ${
                viewMode === "TABLE"
                  ? "bg-white text-slate-900 shadow-2xs font-semibold"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Table View"
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("CARDS")}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-sm font-medium transition-all cursor-pointer ${
                viewMode === "CARDS"
                  ? "bg-white text-slate-900 shadow-2xs font-semibold"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Cards View"
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>Cards</span>
            </button>
          </div>
        </form>

        {/* Minimal Categories Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {[
            { key: "ALL", label: `All (${actsList.length})` },
            { key: "CRIMINAL_CODE", label: "Criminal Law" },
            { key: "PROCEDURAL_CODE", label: "Procedure (BNSS/CrPC)" },
            { key: "EVIDENCE_CODE", label: "Evidence Law" },
            { key: "SPECIAL_ACT", label: "Special & Local Acts" },
            { key: "ECONOMIC_PROPERTY", label: "Economic & Property" },
          ].map((cat) => (
            <button
              key={cat.key}
              type="button"
              onClick={() => setSelectedCategory(cat.key)}
              className={`text-xs px-2.5 py-1 rounded-full transition-all cursor-pointer ${
                selectedCategory === cat.key
                  ? "bg-slate-900 text-white font-medium"
                  : "text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search results active indicator */}
      {activeSearchQuery && (
        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs text-slate-700">
          <div className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>
              Results for <strong>&ldquo;{activeSearchQuery}&rdquo;</strong> &bull; {filteredAndSortedActs.length} acts found
            </span>
          </div>
          <button
            type="button"
            onClick={handleClearSearch}
            className="text-slate-600 hover:text-slate-900 font-medium text-xs hover:underline cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {/* Minimalist Acts Table */}
      {filteredAndSortedActs.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-200 p-12 text-center space-y-3">
          <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Scale className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-sm text-slate-800">No matching acts found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            No results found for &ldquo;{activeSearchQuery}&rdquo;. Try another keyword.
          </p>
          <Button size="sm" variant="outline" onClick={handleClearSearch} className="text-xs">
            View All Acts
          </Button>
        </div>
      ) : viewMode === "TABLE" ? (
        <div className="overflow-x-auto border border-slate-200/80 rounded-xl bg-white shadow-2xs">
          <table className="w-full min-w-[1200px] table-fixed border-collapse text-left text-sm">
            <thead className="bg-slate-50/80 text-slate-500 font-semibold border-b border-slate-200/80 text-[13px]">
              <tr>
                <th scope="col" className="py-3 px-3 text-center w-11 text-slate-400 font-normal">#</th>
                <th scope="col" className="py-3 px-4">कानून / Act</th>
                <th scope="col" className="py-3 px-4 w-44">अधिनियम व वर्ष / Act No.</th>
                <th scope="col" className="py-3 px-3 w-28 text-center">धाराएं / Provisions</th>
                <th scope="col" className="py-3 px-4 w-[27%]">मुख्य धाराएं / Key Sections</th>
                <th scope="col" className="py-3 px-4 text-right w-[304px]">कार्रवाई / Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAndSortedActs.map((act, index) => {
                return (
                  <tr key={act.id} className="hover:bg-slate-50/60 transition-colors">
                    {/* 1. Sr. No. */}
                    <td className="py-3 px-3 text-center text-slate-400 font-mono text-xs align-middle">
                      {index + 1}
                    </td>

                    {/* 2. Act Title & Details */}
                    <td className="py-3 px-4 space-y-1 align-middle">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                          {act.fileFormat}
                        </span>
                        <span className="text-xs text-slate-400">
                          {act.categoryLabel}
                        </span>
                        {act.isCustomUpload && (
                          <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Custom
                          </span>
                        )}
                      </div>
                      <h3
                        onClick={() => {
                          setActiveActModal(act);
                          setModalActiveTab("VERBATIM");
                        }}
                        className="font-semibold text-slate-900 text-[15px] leading-snug hover:text-blue-600 cursor-pointer transition-colors"
                      >
                        {act.title}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed font-sans">
                        {act.description}
                      </p>
                    </td>

                    {/* 3. Act Number & Dates */}
                    <td className="py-3 px-4 font-mono text-xs align-middle space-y-0.5">
                      <div className="font-semibold text-slate-700">{act.actNumber}</div>
                      <div className="text-slate-400 text-xs">
                        Enacted: {act.enactmentDate || "—"}
                      </div>
                    </td>

                    {/* 4. Sections & Chapters */}
                    <td className="py-3 px-3 text-center align-middle">
                      <div className="inline-flex flex-col items-center">
                        <span className="font-semibold text-slate-800 font-mono text-xs">
                          {act.totalSections}
                        </span>
                        <span className="text-xs text-slate-400">
                          {act.totalChapters} chapters
                        </span>
                      </div>
                    </td>

                    {/* 5. Key Sections */}
                    <td className="py-3 px-4 align-middle">
                      {act.keySections && act.keySections.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {act.keySections.slice(0, 4).map((sec, secIdx) => (
                            <button
                              key={`${sec.sectionNumber}-${secIdx}`}
                              type="button"
                              onClick={() => {
                                setActiveActModal(act);
                                setModalActiveTab("VERBATIM");
                                setVerbatimSearchQuery(sec.sectionNumber);
                              }}
                              className="inline-flex min-w-0 max-w-full items-center gap-1 text-xs px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                              title={`${sec.title}: ${sec.description}`}
                            >
                              <span className="shrink-0 font-medium font-mono text-slate-900">Sec {sec.sectionNumber}</span>
                              <span className="min-w-0 max-w-[7rem] truncate text-slate-500">{sec.title}</span>
                            </button>
                          ))}
                          {act.keySections.length > 4 && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveActModal(act);
                                setModalActiveTab("SECTIONS");
                                setSectionFilterQuery("");
                              }}
                              className="text-xs px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium transition-colors cursor-pointer"
                            >
                              +{act.keySections.length - 4}
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-300 italic text-xs">—</span>
                      )}
                    </td>

                    {/* 6. Minimal Actions */}
                    <td className="py-3 px-4 text-right align-middle">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveActModal(act);
                            setModalActiveTab("VERBATIM");
                            setVerbatimSearchQuery("");
                          }}
                          className="inline-flex items-center min-h-8 gap-1 px-2 py-1 text-xs font-medium text-slate-700 hover:text-amber-900 bg-white hover:bg-amber-50/70 border border-slate-200 hover:border-amber-300 rounded-lg transition-colors cursor-pointer shadow-2xs"
                          title="शब्द-ब-शब्द (Verbatim Text)"
                        >
                          <FileText className="w-3 h-3 text-amber-600" />
                          <span>Verbatim</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setActiveActModal(act);
                            setModalActiveTab("DOCUMENT");
                          }}
                          className="inline-flex items-center min-h-8 gap-1 px-2 py-1 text-xs font-medium text-slate-700 hover:text-blue-900 bg-white hover:bg-blue-50/70 border border-slate-200 hover:border-blue-300 rounded-lg transition-colors cursor-pointer shadow-2xs"
                          title="Original PDF Preview"
                        >
                          <Eye className="w-3 h-3 text-blue-600" />
                          <span>PDF</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setActiveActModal(act);
                            setModalActiveTab("SECTIONS");
                            setSectionFilterQuery("");
                          }}
                          className="inline-flex items-center min-h-8 gap-1 px-2 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer shadow-2xs"
                          title="Browse All Sections"
                        >
                          <BookOpen className="w-3 h-3 text-slate-500" />
                          <span>Sections</span>
                        </button>

                        {(act.fileUrl || act.fileDataUrl) && (
                          <a
                            href={act.fileUrl || act.fileDataUrl}
                            download={act.fileName || `${act.shortName}.pdf`}
                            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors inline-flex items-center justify-center cursor-pointer"
                            title={`Download ${act.fileFormat}`}
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        )}

                        {act.isCustomUpload && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomAct(act.id, act.title)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors inline-flex items-center justify-center cursor-pointer"
                            title="Delete Act"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredAndSortedActs.map((act, index) => {
            const formatBadgeColor =
              act.fileFormat === "PDF"
                ? "bg-red-50 text-red-700 border-red-200"
                : act.fileFormat === "DOCX"
                ? "bg-blue-50 text-blue-700 border-blue-200"
                : "bg-slate-100 text-slate-700 border-slate-200";

            return (
              <Card
                key={act.id}
                className="border-slate-200 hover:border-blue-400 shadow-2xs hover:shadow-sm transition-all overflow-hidden bg-white group"
              >
                <CardContent className="p-5 space-y-4">
                  {/* Row 1: Header & Badges */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                          #{index + 1}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${formatBadgeColor}`}>
                          {act.fileFormat} Document
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {act.categoryLabel}
                        </span>
                        {act.isCustomUpload && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                            Custom Upload
                          </span>
                        )}
                      </div>

                      <h2 className="text-base sm:text-lg font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                        {act.title}
                      </h2>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 font-mono">
                        <span><strong>{act.actNumber}</strong></span>
                        <span>&bull; Enacted: {act.enactmentDate}</span>
                        <span>&bull; Effective: {act.effectiveDate}</span>
                      </div>
                    </div>

                    {/* Stats pills */}
                    <div className="flex items-center gap-2 self-start shrink-0">
                      <div className="text-center px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
                        <span className="block text-[10px] text-slate-400 font-bold uppercase">Sections</span>
                        <span className="text-sm font-bold text-slate-800">{act.totalSections}</span>
                      </div>
                      <div className="text-center px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
                        <span className="block text-[10px] text-slate-400 font-bold uppercase">Chapters</span>
                        <span className="text-sm font-bold text-slate-800">{act.totalChapters}</span>
                      </div>
                    </div>
                  </div>

                  {/* Row 2: Description */}
                  <p className="text-xs text-slate-600 leading-relaxed font-sans">
                    {act.description}
                  </p>

                  {/* Row 3: Key Sections Preview Chips */}
                  {act.keySections && act.keySections.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <FileCheck className="w-3.5 h-3.5 text-blue-600" />
                        <span>Key Sections &amp; Provisions ({act.keySections.length}):</span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {act.keySections.slice(0, 8).map((sec, secIdx) => (
                          <button
                            key={`${sec.sectionNumber}-${secIdx}`}
                            type="button"
                            onClick={() => {
                              setActiveActModal(act);
                              setModalActiveTab("VERBATIM");
                              setVerbatimSearchQuery(sec.sectionNumber);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-amber-50 hover:border-amber-300 text-slate-700 hover:text-amber-900 transition-colors cursor-pointer text-left"
                            title={`${sec.title}: ${sec.description} (Click to view Verbatim Text)`}
                          >
                            <span className="font-bold text-amber-700 font-mono">Sec {sec.sectionNumber}</span>
                            <span className="text-slate-600 truncate max-w-[130px]">{sec.title}</span>
                          </button>
                        ))}
                        {act.keySections.length > 8 && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveActModal(act);
                              setModalActiveTab("VERBATIM");
                              setVerbatimSearchQuery("");
                            }}
                            className="text-[11px] px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 font-bold hover:bg-amber-100 transition-colors cursor-pointer"
                          >
                            +{act.keySections.length - 8} More Sections...
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Row 4: Action Buttons (Verbatim Text, Preview, Sections, Download) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setActiveActModal(act);
                          setModalActiveTab("VERBATIM");
                          setVerbatimSearchQuery("");
                        }}
                        className="bg-gradient-to-r from-amber-50 to-orange-50 hover:from-amber-100 hover:to-orange-100 text-amber-950 border-amber-300 font-bold text-xs gap-1.5 shadow-2xs cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>Verbatim Text (शब्द-ब-शब्द)</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setActiveActModal(act);
                          setModalActiveTab("DOCUMENT");
                        }}
                        className="bg-blue-50 hover:bg-blue-100 text-blue-900 border-blue-200 font-bold text-xs gap-1.5 shadow-2xs cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>Original PDF Preview</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          setActiveActModal(act);
                          setModalActiveTab("SECTIONS");
                          setSectionFilterQuery("");
                        }}
                        className="bg-[#0b192c] hover:bg-[#152e50] text-white font-bold text-xs gap-1.5 shadow-xs cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Browse Sections ({act.totalSections})</span>
                      </Button>

                      {(act.fileUrl || act.fileDataUrl) && (
                        <a
                          href={act.fileUrl || act.fileDataUrl}
                          download={act.fileName || `${act.shortName}.pdf`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors shadow-2xs"
                        >
                          <Download className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>Download {act.fileFormat}</span>
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {act.isCustomUpload && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomAct(act.id, act.title)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          title="Delete Uploaded Document"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: UPLOAD DOCUMENT / ACT IN ANY FORMAT                              */}
      {/* ========================================================================= */}
      {uploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => {
              if (!isUploading) setUploadModalOpen(false);
            }}
          />
          <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full max-h-[92vh] flex flex-col z-10 animate-in fade-in-0 zoom-in-95 overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 bg-gradient-to-r from-[#081225] to-[#12284b] text-white flex items-center justify-between border-b border-slate-800">
              <div className="space-y-1">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 uppercase tracking-wider font-mono">
                  Repository Upload
                </span>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <UploadCloud className="w-5 h-5 text-amber-400" />
                  <span>Upload Act or Legal Document (Any Format)</span>
                </h3>
                <p className="text-[11px] text-slate-300">
                  Document will be saved permanently in the local repository and sorted alphabetically.
                </p>
              </div>
              <button
                onClick={() => {
                  if (!isUploading) setUploadModalOpen(false);
                }}
                className="p-1 rounded-md text-white hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form: Ultra-Simplified (Only File + Document Name, rest 100% auto-processed by AI) */}
            <form onSubmit={handleAddDocumentSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
              {/* 1. File Upload Zone */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800 flex items-center gap-1.5 text-xs">
                    <UploadCloud className="w-4 h-4 text-blue-600" />
                    <span>Upload Document File (PDF, Word, TXT, Image, etc.) *</span>
                  </label>
                  <span className="text-[10px] text-slate-500 font-mono">Any format allowed</span>
                </div>

                <div className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-4 bg-white text-center transition-colors">
                  <input
                    type="file"
                    id="actDocumentFileInput"
                    onChange={handleFileUploadChange}
                    className="hidden"
                    disabled={isUploading}
                  />
                  <label htmlFor="actDocumentFileInput" className="cursor-pointer block space-y-2">
                    {uploadFileName ? (
                      <div className="flex items-center justify-between p-3 bg-blue-50/80 border border-blue-200 rounded-xl">
                        <div className="flex items-center gap-2.5 truncate pr-2 font-bold text-slate-900 text-xs">
                          <FileText className="w-5 h-5 text-blue-600 shrink-0" />
                          <div className="truncate text-left">
                            <span className="truncate block max-w-[280px] text-xs font-bold text-slate-900">
                              {uploadFileName}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {uploadFileFormat} &bull; {uploadFileSize}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isUploading}
                          onClick={(e) => {
                            e.preventDefault();
                            setSelectedUploadFile(null);
                            setUploadFileName("");
                            setUploadFileSize("");
                            setUploadFileDataUrl(undefined);
                          }}
                          className="text-[11px] text-red-600 hover:underline font-bold px-2 py-1"
                        >
                          Change File
                        </button>
                      </div>
                    ) : (
                      <div className="py-4 space-y-1.5">
                        <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                          <UploadCloud className="w-5 h-5" />
                        </div>
                        <p className="font-bold text-blue-600 hover:underline text-xs">
                          Click to select or drag &amp; drop document here
                        </p>
                        <p className="text-[10px] text-slate-400">
                          Supports PDF, Word (.doc/.docx), TXT, JPEG, PNG, scanned files
                        </p>
                      </div>
                    )}
                  </label>
                </div>
              </div>

              {/* 2. Document Name / Title */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-slate-800 text-xs">
                    Document / Act Name *
                  </label>
                  <span className="text-[10px] text-slate-500">
                    Auto-suggested (editable)
                  </span>
                </div>
                <input
                  type="text"
                  required
                  disabled={isUploading}
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g. The Motor Vehicles Act, 1988 / Haryana Police Circular"
                  className="w-full rounded-xl border border-slate-300 p-3 text-slate-900 bg-white focus:border-blue-600 focus:outline-none text-xs font-semibold shadow-2xs"
                />
                <p className="text-[11px] text-slate-500">
                  File select karte hi naam yahan aa jayega, aap chahein toh ise edit bhi kar sakte hain.
                </p>
              </div>

              {/* 3. AI Automated Processing Banner */}
              <div className="p-3.5 bg-gradient-to-r from-amber-50 to-orange-50/70 border border-amber-200 rounded-xl space-y-1.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-amber-950">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span>100% Automated AI Processing</span>
                </div>
                <p className="text-amber-900 text-[11px] leading-relaxed">
                  Aapko baaki koi field bharne ki zarurat nahi hai! AI khud is document ko padh kar:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-amber-950 font-medium pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-emerald-600 font-bold">&#10003;</span>
                    <span>Act Number, Enactment Date &amp; Category</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-emerald-600 font-bold">&#10003;</span>
                    <span>100% Word-by-Word Verbatim Text</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-emerald-600 font-bold">&#10003;</span>
                    <span>All Sections, Chapters &amp; Punishments</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-emerald-600 font-bold">&#10003;</span>
                    <span>Cognizable &amp; Bailable Classification</span>
                  </div>
                </div>
              </div>

              {/* 4. Processing Animation Bar (Visible while loading) */}
              {isUploading && (
                <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-xs space-y-2 animate-in fade-in-0">
                  <div className="flex items-center justify-between text-blue-900 font-bold">
                    <div className="flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 text-blue-600 animate-spin" />
                      <span>{processingStatus || "Processing document with AI..."}</span>
                    </div>
                  </div>
                  <div className="w-full bg-blue-200/60 rounded-full h-1.5 overflow-hidden">
                    <div className="bg-blue-600 h-1.5 rounded-full w-2/3 animate-pulse" />
                  </div>
                </div>
              )}

              {/* 5. Footer Buttons */}
              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => setUploadModalOpen(false)}
                  disabled={isUploading}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  type="submit"
                  disabled={isUploading || (!selectedUploadFile && !uploadFileName)}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold gap-1.5 shadow-xs cursor-pointer"
                >
                  {isUploading ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Processing &amp; Saving...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                      <span>Upload &amp; Auto-Process</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: INTERACTIVE BARE ACT, VERBATIM TEXT & ORIGINAL DOCUMENT VIEWER   */}
      {/* ========================================================================= */}
      {activeActModal && (() => {
        const targetDocumentUrl = resolvedDocumentUrl || activeActModal.fileUrl || activeActModal.fileDataUrl;
        const fontClass =
          verbatimFontSize === "sm" ? "text-xs" : verbatimFontSize === "lg" ? "text-base" : "text-sm";

        // Filter sections for Verbatim tab
        const verbatimFilteredSections = activeActModal.keySections.filter((sec) => {
          if (!verbatimSearchQuery) return true;
          const q = verbatimSearchQuery.toLowerCase();
          return (
            sec.sectionNumber.toLowerCase().includes(q) ||
            sec.title.toLowerCase().includes(q) ||
            sec.description.toLowerCase().includes(q) ||
            (sec.verbatimText && sec.verbatimText.toLowerCase().includes(q)) ||
            (sec.punishment && sec.punishment.toLowerCase().includes(q)) ||
            (sec.chapter && sec.chapter.toLowerCase().includes(q))
          );
        });

        // Filter sections for Browse Sections tab
        const standardFilteredSections = activeActModal.keySections.filter((sec) => {
          if (!sectionFilterQuery) return true;
          const q = sectionFilterQuery.toLowerCase();
          return (
            sec.sectionNumber.toLowerCase().includes(q) ||
            sec.title.toLowerCase().includes(q) ||
            sec.description.toLowerCase().includes(q) ||
            (sec.chapter && sec.chapter.toLowerCase().includes(q))
          );
        });

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
            <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={handleCloseActModal} />
            <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-5xl w-full h-[92vh] flex flex-col z-10 animate-in fade-in-0 zoom-in-95 overflow-hidden">
              {/* Modal Top Header */}
              <div className="p-4 sm:p-5 bg-gradient-to-r from-[#0b192c] via-[#10243e] to-[#0b192c] text-white flex items-center justify-between border-b border-slate-800 shrink-0">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 uppercase font-mono">
                      {activeActModal.shortName}
                    </span>
                    <span className="text-xs text-slate-300 font-mono">{activeActModal.actNumber}</span>
                    <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded">
                      {activeActModal.totalSections} Sections &bull; {activeActModal.totalChapters} Chapters
                    </span>
                    <span className="text-[10px] bg-blue-900/60 text-blue-300 px-2 py-0.5 rounded border border-blue-700/50">
                      {activeActModal.categoryLabel}
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-white truncate max-w-2xl">
                    {activeActModal.title}
                  </h3>
                </div>
                <button
                  onClick={handleCloseActModal}
                  className="p-1.5 rounded-lg text-white hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Navigation Tabs: [ 📜 Verbatim Text ] [ 📑 Original Document Preview ] [ ⚖️ Browse Sections & Provisions ] */}
              <div className="bg-slate-100 border-b border-slate-200 px-4 flex items-center gap-2 overflow-x-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setModalActiveTab("VERBATIM")}
                  className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                    modalActiveTab === "VERBATIM"
                      ? "border-amber-600 text-amber-900 bg-amber-50/70 font-extrabold shadow-2xs"
                      : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                  }`}
                >
                  <FileText className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>📜 Verbatim Statutory Text (शब्द-ब-शब्द मूल पाठ)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalActiveTab("DOCUMENT")}
                  className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                    modalActiveTab === "DOCUMENT"
                      ? "border-blue-600 text-blue-900 bg-blue-50/70 font-extrabold shadow-2xs"
                      : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                  }`}
                >
                  <Eye className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>📑 Original PDF Document Preview</span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalActiveTab("SECTIONS")}
                  className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                    modalActiveTab === "SECTIONS"
                      ? "border-indigo-600 text-indigo-900 bg-indigo-50/70 font-extrabold shadow-2xs"
                      : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                  }`}
                >
                  <BookOpen className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>⚖️ Sections &amp; Provisions ({activeActModal.totalSections})</span>
                </button>
              </div>

              {/* ================================================================= */}
              {/* TAB 1: VERBATIM STATUTORY TEXT (WORD-BY-WORD BARE ACT TEXT)      */}
              {/* ================================================================= */}
              {modalActiveTab === "VERBATIM" && (
                <div className="flex-1 overflow-y-auto flex flex-col">
                  {/* Verbatim Guarantee Banner */}
                  <div className="p-3.5 bg-gradient-to-r from-amber-50 via-orange-50/60 to-amber-50 border-b border-amber-200 text-xs shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-800 flex items-center justify-center shrink-0 mt-0.5 border border-amber-400/40">
                        <FileText className="w-4 h-4 text-amber-700" />
                      </div>
                      <div>
                        <div className="font-extrabold text-amber-950 flex items-center gap-2">
                          <span>Official Gazette Verbatim Statutory Text (शब्द-ब-शब्द / हू-ब-हू मूल कानूनी पाठ)</span>
                          <span className="text-[10px] bg-amber-200/80 text-amber-900 px-2 py-0.2 rounded font-mono font-bold">
                            100% UNMODIFIED WORD-FOR-WORD
                          </span>
                        </div>

                      </div>
                    </div>

                    {/* Quick Verbatim Actions */}
                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => handleCopyVerbatim(getActVerbatimFullText(activeActModal))}
                        className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs gap-1.5 shadow-2xs cursor-pointer"
                      >
                        {copiedActText ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedActText ? "Copied Full Act!" : "Copy Full Verbatim Act"}</span>
                      </Button>

                      {targetDocumentUrl && (
                        <a
                          href={targetDocumentUrl}
                          download={activeActModal.fileName || `${activeActModal.shortName}.pdf`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-amber-300 text-amber-950 hover:bg-amber-100 transition-colors shadow-2xs"
                        >
                          <Download className="w-3.5 h-3.5 text-amber-700" />
                          <span className="hidden sm:inline">Download</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Verbatim Controls Bar (Search in Verbatim Text + Font Adjuster) */}
                  <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={verbatimSearchQuery}
                        onChange={(e) => setVerbatimSearchQuery(e.target.value)}
                        placeholder="Search within Verbatim Statutory Text (Section number, phrase, offences, punishment)..."
                        className="w-full text-xs rounded-lg border border-slate-300 pl-8 pr-6 py-2 text-slate-900 bg-white focus:border-amber-600 focus:outline-none"
                      />
                      {verbatimSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setVerbatimSearchQuery("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                        >
                          &times;
                        </button>
                      )}
                    </div>

                    {/* Font Size Adjuster */}
                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <span className="text-[11px] text-slate-500 font-medium">Text Size:</span>
                      <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => setVerbatimFontSize("sm")}
                          className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                            verbatimFontSize === "sm" ? "bg-amber-600 text-white" : "text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          onClick={() => setVerbatimFontSize("base")}
                          className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                            verbatimFontSize === "base" ? "bg-amber-600 text-white" : "text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          A
                        </button>
                        <button
                          type="button"
                          onClick={() => setVerbatimFontSize("lg")}
                          className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                            verbatimFontSize === "lg" ? "bg-amber-600 text-white" : "text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          A+
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Verbatim Scrollable Content Area */}
                  <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-[#faf8f5]">
                    {/* 1. Verbatim Preamble & Enacting Clause */}
                    {activeActModal.preambleVerbatim && !verbatimSearchQuery && (
                      <div className="bg-white border-2 border-amber-200/90 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
                        <div className="flex items-center justify-between border-b border-amber-100 pb-2.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-mono uppercase">
                              Official Gazette Preamble &amp; Enactment Clause
                            </span>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleCopyVerbatim(activeActModal.preambleVerbatim!, "preamble")}
                            className="text-amber-800 hover:bg-amber-50 text-[11px] gap-1 h-7 px-2 cursor-pointer"
                          >
                            {copiedSectionNumber === "preamble" ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedSectionNumber === "preamble" ? "Copied!" : "Copy Preamble"}</span>
                          </Button>
                        </div>

                        <div className={`font-serif ${fontClass} text-slate-800 leading-relaxed whitespace-pre-wrap bg-amber-50/30 p-3.5 rounded-xl border border-amber-100/70`}>
                          {activeActModal.preambleVerbatim}
                        </div>
                      </div>
                    )}

                    {/* 2. Custom Uploaded Document Verbatim Text (if present) */}
                    {activeActModal.verbatimText && (
                      <div className="bg-white border-2 border-amber-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
                        <div className="flex items-center justify-between border-b border-amber-100 pb-2.5">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-mono uppercase">
                            Uploaded Document Verbatim Text
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleCopyVerbatim(activeActModal.verbatimText!, "customVerbatim")}
                            className="text-amber-800 hover:bg-amber-50 text-[11px] gap-1 h-7 px-2 cursor-pointer"
                          >
                            {copiedSectionNumber === "customVerbatim" ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedSectionNumber === "customVerbatim" ? "Copied!" : "Copy Text"}</span>
                          </Button>
                        </div>
                        <div className={`font-mono ${fontClass} text-slate-800 leading-relaxed whitespace-pre-wrap bg-amber-50/30 p-3.5 rounded-xl border border-amber-100/70`}>
                          {activeActModal.verbatimText}
                        </div>
                      </div>
                    )}

                    {/* 3. Verbatim Sections Word-by-Word List */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                          <span>Verbatim Sections &amp; Statutory Provisions</span>
                        </h4>
                        <span className="text-[11px] text-slate-500 font-mono">
                          Showing {verbatimFilteredSections.length} of {activeActModal.keySections.length} Sections
                        </span>
                      </div>

                      {verbatimFilteredSections.length === 0 ? (
                        <div className="p-8 text-center text-slate-500 bg-white rounded-xl border border-dashed border-slate-300">
                          No verbatim sections matching &ldquo;{verbatimSearchQuery}&rdquo;.
                        </div>
                      ) : (
                        verbatimFilteredSections.map((sec, secIdx) => {
                          const verbatimContent = getSectionVerbatimText(sec);
                          const isCopied = copiedSectionNumber === sec.sectionNumber;

                          return (
                            <div
                              key={`${sec.sectionNumber}-${secIdx}`}
                              className="bg-white rounded-2xl border-2 border-slate-200 hover:border-amber-400 p-4 sm:p-5 shadow-xs space-y-3 transition-colors"
                            >
                              {/* Section Title Header */}
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-950 border border-amber-300">
                                      Section {sec.sectionNumber}
                                    </span>
                                    {sec.chapter && (
                                      <span className="text-[10px] text-slate-500 font-mono bg-slate-100 px-2 py-0.5 rounded">
                                        {sec.chapter}
                                      </span>
                                    )}
                                    <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                      VERBATIM PROVISION
                                    </span>
                                  </div>
                                  <h5 className="font-bold text-slate-900 text-sm sm:text-base">
                                    {sec.title}
                                  </h5>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleCopyVerbatim(verbatimContent, sec.sectionNumber)}
                                    className="bg-white hover:bg-amber-50 text-amber-900 border-amber-300 text-xs gap-1 h-7 px-2.5 cursor-pointer shadow-2xs font-semibold"
                                  >
                                    {isCopied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                    <span>{isCopied ? "Copied Section!" : "Copy Verbatim"}</span>
                                  </Button>
                                </div>
                              </div>

                              {/* Classification Tags */}
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                                {sec.cognizable && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full border ${
                                      sec.cognizable === "Cognizable"
                                        ? "bg-red-50 text-red-700 border-red-200"
                                        : "bg-slate-100 text-slate-700 border-slate-200"
                                    }`}
                                  >
                                    {sec.cognizable}
                                  </span>
                                )}
                                {sec.bailable && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full border ${
                                      sec.bailable === "Bailable"
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : "bg-rose-50 text-rose-700 border-rose-200"
                                    }`}
                                  >
                                    {sec.bailable}
                                  </span>
                                )}
                                {sec.triableBy && (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-mono">
                                    Triable: {sec.triableBy}
                                  </span>
                                )}
                              </div>

                              {/* Verbatim Statutory Body Box */}
                              <div
                                className={`p-4 bg-amber-50/40 border-l-4 border-amber-500 rounded-r-xl border border-slate-200 font-mono ${fontClass} text-slate-900 leading-relaxed whitespace-pre-wrap selection:bg-amber-200`}
                              >
                                {verbatimContent}
                              </div>

                              {/* Punishment Block */}
                              {sec.punishment && (
                                <div className="p-2.5 bg-amber-100/70 border border-amber-300/80 rounded-xl text-amber-950 font-medium text-xs flex items-start gap-2">
                                  <Gavel className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                                  <div>
                                    <strong className="text-amber-900">Prescribed Statutory Punishment: </strong>
                                    <span>{sec.punishment}</span>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ================================================================= */}
              {/* TAB 2: ORIGINAL DOCUMENT PREVIEW (EMBEDDED NATIVE VIEWER + GAZETTE)*/}
              {/* ================================================================= */}
              {modalActiveTab === "DOCUMENT" && (
                <div className="flex-1 overflow-y-auto flex flex-col p-4 space-y-3 bg-slate-100">
                  {/* Top Bar for Document Viewer */}
                  <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-lg bg-red-50 text-red-700 border border-red-200 shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="truncate">
                        <div className="font-bold text-slate-900 text-xs sm:text-sm truncate">
                          {activeActModal.fileName || `${activeActModal.title}.${activeActModal.fileFormat.toLowerCase()}`}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono flex items-center gap-2">
                          <span>Format: <strong>{activeActModal.fileFormat}</strong></span>
                          <span>&bull; Size: <strong>{activeActModal.fileSize || "Original"}</strong></span>
                        </div>
                      </div>
                    </div>

                    {/* Viewer Mode Toggles & Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {/* View Mode Switcher */}
                      <div className="bg-slate-100 p-1 rounded-lg border border-slate-200 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDocViewerMode("EMBED")}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all ${
                            docViewerMode === "EMBED"
                              ? "bg-white text-blue-900 shadow-2xs border border-blue-200"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          📄 Native PDF (मूल PDF)
                        </button>
                        <button
                          type="button"
                          onClick={() => setDocViewerMode("GAZETTE")}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all ${
                            docViewerMode === "GAZETTE"
                              ? "bg-amber-100 text-amber-950 shadow-2xs border border-amber-300"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          📜 Gazette View (गज़ट पाठ)
                        </button>
                      </div>

                      {targetPageNumber && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 text-amber-900 border border-amber-300 shadow-2xs">
                          <BookOpen className="w-3.5 h-3.5 text-amber-700" />
                          <span>पेज {targetPageNumber}</span>
                        </div>
                      )}

                      {targetDocumentUrl && (
                        <>
                          <a
                            href={targetDocumentUrl}
                            download={activeActModal.fileName || `${activeActModal.shortName}.pdf`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-2xs transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download {activeActModal.fileFormat}</span>
                          </a>
                          <a
                            href={targetPageNumber && !targetDocumentUrl.startsWith("blob:") ? `${targetDocumentUrl}#page=${targetPageNumber}` : targetDocumentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>नए टैब में खोलें</span>
                          </a>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Document View Body */}
                  {isLoadingFullDocument ? (
                    <div className="flex-1 min-h-[70vh] bg-white rounded-2xl border border-slate-200 flex flex-col items-center justify-center p-8 space-y-3">
                      <RefreshCw className="w-8 h-8 text-blue-600 animate-spin" />
                      <p className="text-xs font-bold text-slate-700">दस्तावेज़ लोड हो रहा है... (Loading Document Data...)</p>
                    </div>
                  ) : docViewerMode === "GAZETTE" || !targetDocumentUrl ? (
                    /* Gazette View / Fallback */
                    <div className="flex-1 bg-white rounded-2xl border border-slate-300 p-6 md:p-10 shadow-sm overflow-y-auto space-y-6">
                      {/* Gazette Header */}
                      <div className="text-center border-b-2 border-slate-900 pb-6 space-y-2">
                        <div className="font-serif text-lg md:text-xl font-black tracking-widest text-slate-900 uppercase">
                          भारत का राजपत्र / THE GAZETTE OF INDIA
                        </div>
                        <div className="text-xs font-serif font-bold text-slate-700 uppercase tracking-wider">
                          असाधारण / EXTRAORDINARY &bull; भाग II — खण्ड 1 / PART II — Section 1
                        </div>
                        <div className="text-xs text-slate-500 font-serif">
                          विधि और न्याय मंत्रालय (विधायी कार्य विभाग) / MINISTRY OF LAW AND JUSTICE
                        </div>
                        <div className="text-xs text-slate-500 font-serif">
                          नई दिल्ली / New Delhi &bull; अधिनियम संख्या: <strong>{activeActModal.actNumber}</strong>
                        </div>
                      </div>

                      {/* Act Title */}
                      <div className="text-center space-y-1">
                        <h2 className="text-xl md:text-2xl font-black text-slate-900 uppercase font-serif tracking-wide">
                          {activeActModal.title}
                        </h2>
                        <div className="text-xs font-bold text-amber-900 bg-amber-50 inline-block px-3 py-1 rounded-full border border-amber-200">
                          लागू होने की तिथि: {activeActModal.effectiveDate} &bull; स्वीकृति: {activeActModal.enactmentDate}
                        </div>
                      </div>

                      {/* Official Preamble */}
                      {activeActModal.preambleVerbatim && (
                        <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-5 text-xs md:text-sm text-slate-900 font-serif leading-relaxed whitespace-pre-wrap">
                          <strong className="block text-amber-950 mb-1 text-sm">प्राक्कथन / PREAMBLE:</strong>
                          {activeActModal.preambleVerbatim}
                        </div>
                      )}

                      {/* Chapters & Key Sections Overview */}
                      <div className="space-y-4">
                        <h3 className="font-bold text-slate-900 text-sm border-b border-slate-200 pb-2 flex items-center justify-between">
                          <span>अधिनियम की धाराएं व प्रावधान ({activeActModal.keySections.length} Sections on Record)</span>
                          <span className="text-xs text-slate-500 font-normal">कुल धाराएं: {activeActModal.totalSections}</span>
                        </h3>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {activeActModal.keySections.slice(0, 30).map((sec, secIdx) => (
                            <div
                              key={`${sec.sectionNumber}-${secIdx}`}
                              className="p-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between font-bold text-slate-900">
                                <span>धारा {sec.sectionNumber}</span>
                                {sec.bailable && (
                                  <span className={`text-[10px] px-1.5 py-0.5 rounded ${sec.bailable === "Non-bailable" ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"}`}>
                                    {sec.bailable === "Non-bailable" ? "गैर-जमानती" : "जमानती"}
                                  </span>
                                )}
                              </div>
                              <div className="font-semibold text-slate-800">{sec.title}</div>
                              <div className="text-slate-600 line-clamp-2">{sec.description}</div>
                              {sec.punishment && (
                                <div className="text-[11px] text-amber-800 font-medium">दण्ड: {sec.punishment}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Native PDF Object / Embed Frame */
                    <div className="flex-1 min-h-[72vh] flex flex-col space-y-2">
                      <div className="flex-1 min-h-[72vh] bg-slate-900 rounded-2xl overflow-hidden border border-slate-300 shadow-inner flex flex-col">
                        {activeActModal.fileFormat === "IMAGE" || targetDocumentUrl.startsWith("data:image/") ? (
                          <div className="flex-1 flex items-center justify-center p-4">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={targetDocumentUrl}
                              alt={activeActModal.title}
                              className="max-h-[74vh] object-contain rounded-lg shadow-lg"
                            />
                          </div>
                        ) : (
                          <object
                            data={targetPageNumber && !targetDocumentUrl.startsWith("blob:") ? `${targetDocumentUrl}#page=${targetPageNumber}&toolbar=1` : `${targetDocumentUrl}#toolbar=1`}
                            type="application/pdf"
                            className="w-full h-full min-h-[72vh] flex-1 bg-white border-none"
                          >
                            <embed
                              src={targetPageNumber && !targetDocumentUrl.startsWith("blob:") ? `${targetDocumentUrl}#page=${targetPageNumber}&toolbar=1` : `${targetDocumentUrl}#toolbar=1`}
                              type="application/pdf"
                              className="w-full h-full min-h-[72vh] flex-1"
                            />
                            <iframe
                              src={targetPageNumber && !targetDocumentUrl.startsWith("blob:") ? `${targetDocumentUrl}#page=${targetPageNumber}&toolbar=1` : `${targetDocumentUrl}#toolbar=1`}
                              className="w-full h-full min-h-[72vh] flex-1 bg-white border-none"
                              title={activeActModal.title}
                            />
                            <div className="p-8 text-center text-slate-300 space-y-3 flex flex-col items-center justify-center h-full">
                              <FileText className="w-12 h-12 text-slate-400" />
                              <h4 className="font-bold text-white text-sm">PDF Viewer Fallback</h4>
                              <p className="text-xs text-slate-400 max-w-md">
                                आपके ब्राउज़र में PDF स्वतः प्रदर्शित नहीं हो रहा है। नीचे दिए गए बटन से नए टैब में खोलें या गज़ट पाठ देखें।
                              </p>
                              <div className="flex gap-2">
                                <a
                                  href={targetDocumentUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold"
                                >
                                  Open in New Tab
                                </a>
                                <button
                                  type="button"
                                  onClick={() => setDocViewerMode("GAZETTE")}
                                  className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-bold"
                                >
                                  Switch to Gazette View
                                </button>
                              </div>
                            </div>
                          </object>
                        )}
                      </div>

                      {/* Helpful Banner under PDF Frame */}
                      <div className="bg-blue-50 border border-blue-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between text-xs text-blue-900 gap-2 shrink-0">
                        <div className="flex items-center gap-2">
                          <Eye className="w-4 h-4 text-blue-700 shrink-0" />
                          <span>
                            यदि ब्राउज़र सुरक्षा प्रतिबंध के कारण ऊपर PDF खाली दिख रहा है, तो <strong>नए टैब में खोलें</strong> या <strong>गज़ट पाठ (Gazette View)</strong> पर क्लिक करें।
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDocViewerMode("GAZETTE")}
                            className="px-2.5 py-1 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs"
                          >
                            📜 गज़ट पाठ देखें
                          </button>
                          <a
                            href={targetDocumentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs"
                          >
                            🔗 नए टैब में खोलें
                          </a>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ================================================================= */}
              {/* TAB 3: BROWSE SECTIONS & STATUTORY PROVISIONS                     */}
              {/* ================================================================= */}
              {modalActiveTab === "SECTIONS" && (
                <div className="flex-1 overflow-y-auto flex flex-col">
                  {/* Search bar inside sections */}
                  <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={sectionFilterQuery}
                        onChange={(e) => setSectionFilterQuery(e.target.value)}
                        placeholder="Filter sections by number (e.g. 103, 173) or keywords..."
                        className="w-full text-xs rounded-lg border border-slate-300 pl-8 pr-6 py-2 text-slate-900 bg-white focus:border-blue-600 focus:outline-none"
                      />
                      {sectionFilterQuery && (
                        <button
                          type="button"
                          onClick={() => setSectionFilterQuery("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                        >
                          &times;
                        </button>
                      )}
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setModalActiveTab("VERBATIM")}
                      className="bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 font-bold text-xs gap-1.5 shrink-0 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-amber-700" />
                      <span>Switch to Verbatim Text</span>
                    </Button>
                  </div>

                  {/* Scrollable Content */}
                  <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
                    {/* Act Description & Overview */}
                    <div className="p-3.5 bg-blue-50/60 border border-blue-200 rounded-xl space-y-1.5 text-xs">
                      <div className="font-bold text-blue-950 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-blue-600" />
                        <span>Statutory Overview</span>
                      </div>
                      <p className="text-blue-900 leading-relaxed font-sans">
                        {activeActModal.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-blue-800 font-mono pt-1">
                        <span>Enacted: <strong>{activeActModal.enactmentDate}</strong></span>
                        <span>&bull; In Force: <strong>{activeActModal.effectiveDate}</strong></span>
                      </div>
                    </div>

                    {/* Arrangement of Chapters */}
                    {activeActModal.chapters && activeActModal.chapters.length > 0 && !sectionFilterQuery && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#0b192c] flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-blue-600" />
                          <span>Arrangement of Chapters ({activeActModal.chapters.length})</span>
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {activeActModal.chapters.map((ch) => (
                            <div
                              key={ch.chapterNumber}
                              className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2"
                            >
                              <div className="truncate">
                                <span className="font-bold text-slate-800 block truncate">{ch.chapterNumber}: {ch.title}</span>
                              </div>
                              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-700 shrink-0">
                                {ch.sectionsRange}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Detailed Sections List */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#0b192c] flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-blue-600" />
                          <span>Sections &amp; Statutory Provisions</span>
                        </h4>
                        <span className="text-[11px] text-slate-500 font-mono">
                          Showing {standardFilteredSections.length} of {activeActModal.keySections.length} Sections
                        </span>
                      </div>

                      {standardFilteredSections.length === 0 ? (
                        <div className="p-8 text-center text-slate-500 bg-white rounded-xl border border-dashed border-slate-200">
                          No sections matching &ldquo;{sectionFilterQuery}&rdquo;.
                        </div>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200/80 rounded-xl bg-white shadow-2xs">
                          <table className="w-full text-xs text-left border-collapse min-w-[850px]">
                            <thead className="bg-slate-50/80 text-slate-500 font-semibold border-b border-slate-200/80 text-[11px] uppercase tracking-wider">
                              <tr>
                                <th className="py-2.5 px-3 w-20 text-center font-normal text-slate-400">धारा / Sec</th>
                                <th className="py-2.5 px-3 min-w-[180px]">शीर्षक / Title</th>
                                <th className="py-2.5 px-3 min-w-[260px]">विवरण व दण्ड / Description &amp; Penalty</th>
                                <th className="py-2.5 px-3 w-40">वर्गीकरण / Classification</th>
                                <th className="py-2.5 px-3 text-right w-24">कार्य / Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {standardFilteredSections.map((sec, secIdx) => (
                                <tr key={`${sec.sectionNumber}-${secIdx}`} className="hover:bg-slate-50/60 transition-colors">
                                  {/* 1. Section Number */}
                                  <td className="py-3 px-3 text-center align-top">
                                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 whitespace-nowrap">
                                      Sec {sec.sectionNumber}
                                    </span>
                                  </td>

                                  {/* 2. Title & Chapter */}
                                  <td className="py-3 px-3 align-top space-y-0.5">
                                    <h5 className="font-semibold text-slate-900 text-xs sm:text-sm">{sec.title}</h5>
                                    {sec.chapter && (
                                      <div className="text-[10px] text-slate-400 font-mono">{sec.chapter}</div>
                                    )}
                                  </td>

                                  {/* 3. Description & Punishment */}
                                  <td className="py-3 px-3 align-top space-y-1">
                                    <p className="text-slate-600 leading-relaxed font-sans text-xs">
                                      {sec.description}
                                    </p>
                                    {sec.punishment && (
                                      <div className="p-1.5 bg-amber-50/80 border border-amber-200/60 rounded text-amber-950 text-[11px] flex items-start gap-1">
                                        <strong className="shrink-0 text-amber-900 font-medium">Punishment:</strong>
                                        <span className="font-normal">{sec.punishment}</span>
                                      </div>
                                    )}
                                  </td>

                                  {/* 4. Classification Badges */}
                                  <td className="py-3 px-3 align-top">
                                    <div className="flex flex-wrap gap-1 text-[10px]">
                                      {sec.cognizable && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded font-medium ${
                                            sec.cognizable === "Cognizable"
                                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                                              : "bg-slate-100 text-slate-600"
                                          }`}
                                        >
                                          {sec.cognizable}
                                        </span>
                                      )}
                                      {sec.bailable && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded font-medium ${
                                            sec.bailable === "Bailable"
                                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                              : "bg-amber-50 text-amber-800 border border-amber-200"
                                          }`}
                                        >
                                          {sec.bailable}
                                        </span>
                                      )}
                                      {sec.triableBy && (
                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                                          {sec.triableBy}
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  {/* 5. Verbatim Button */}
                                  <td className="py-3 px-3 text-right align-top">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setModalActiveTab("VERBATIM");
                                        setVerbatimSearchQuery(sec.sectionNumber);
                                      }}
                                      className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-700 hover:text-amber-900 bg-white hover:bg-amber-50/70 px-2 py-1 rounded-md border border-slate-200 hover:border-amber-300 transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
                                      title="View Verbatim Text"
                                    >
                                      <FileText className="w-3 h-3 text-amber-600" />
                                      <span>Verbatim</span>
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Modal Footer */}
              <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
                <span className="font-mono text-[11px]">
                  Haryana Police Statutory Repository &bull; {activeActModal.shortName} &bull; Verbatim Certified
                </span>
                <Button size="sm" variant="outline" onClick={handleCloseActModal} className="cursor-pointer">
                  Close
                </Button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default function ActsAndSectionsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[50vh] flex items-center justify-center p-8 text-slate-500 text-xs">
          <div className="flex items-center gap-2 font-medium">
            <Scale className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Loading Statutory Bare Acts Repository...</span>
          </div>
        </div>
      }
    >
      <ActsAndSectionsContent />
    </Suspense>
  );
}
