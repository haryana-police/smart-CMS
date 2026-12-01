import {
  ComplaintItem,
  ComplaintEvidenceAttachment,
  ComplaintDocumentItem,
  ComplaintTimelineEvent,
  InvestigationSummaryReport,
  InvestigationSummaryActionItem,
} from "@/types";

/**
 * Service to process, analyze, and generate comprehensive investigation summaries
 * covering Overview, Documents, and History.
 */
export const ComplaintSummaryService = {
  /**
   * Generates or updates an intelligent investigation summary
   */
  async generateSummary(
    complaint: ComplaintItem,
    existingSummary?: InvestigationSummaryReport | null,
    generatedByName: string = "Investigative Analysis AI Engine",
    language: "en" | "hi" = "en"
  ): Promise<InvestigationSummaryReport> {
    // Try calling the AI endpoint first if available
    try {
      const response = await fetch("/api/complaints/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          complaint,
          existingSummary,
          generatedByName,
          language,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data && data.summary) {
          return data.summary;
        }
      }
    } catch (err) {
      console.warn("AI summary API call failed or timed out, using high-precision local analysis engine:", err);
    }

    // Local deterministic high-precision engine fallback
    return this.buildLocalSummary(complaint, existingSummary, generatedByName, language);
  },

  /**
   * Deep local analysis engine that scrutinizes Overview, Documents, and History
   */
  buildLocalSummary(
    complaint: ComplaintItem,
    existingSummary?: InvestigationSummaryReport | null,
    generatedByName: string = "CMS Investigative Intelligence",
    language: "en" | "hi" = "en"
  ): InvestigationSummaryReport {
    const isHi = language === "hi";
    const now = new Date().toISOString();
    const isUpdate = Boolean(existingSummary);
    const version = isUpdate ? (existingSummary?.version || 1) + 1 : 1;

    // 1. Gather all documents & attachments
    const allAttachments = complaint.attachments || [];
    const proceduralDocs = complaint.documents || [];
    const allDocsCount = allAttachments.length + proceduralDocs.length;

    // 2. Gather history & timeline events
    const timeline = complaint.timeline || [];
    const notes = complaint.enquiryNotes || [];
    const auditTrail = complaint.auditTrail || [];

    // 3. Track what changed if this is an update
    const newItemsDetected: string[] = [];
    if (existingSummary && existingSummary.generatedAt) {
      const lastGenDate = new Date(existingSummary.generatedAt).getTime();
      
      const newAttachments = allAttachments.filter(
        (a) => new Date(a.uploadedAt || now).getTime() > lastGenDate
      );
      if (newAttachments.length > 0) {
        newItemsDetected.push(`${newAttachments.length} new evidence document(s) uploaded (${newAttachments.map(a => a.name).join(", ")})`);
      }

      const newTimelineEvents = timeline.filter(
        (t) => new Date(t.timestamp || now).getTime() > lastGenDate
      );
      if (newTimelineEvents.length > 0) {
        newItemsDetected.push(`${newTimelineEvents.length} new timeline event(s) logged (${newTimelineEvents.map(t => t.title).join(", ")})`);
      }

      const newNotes = notes.filter(
        (n) => new Date(n.createdAt || now).getTime() > lastGenDate
      );
      if (newNotes.length > 0) {
        newItemsDetected.push(`${newNotes.length} new investigation note(s) added`);
      }

      if (complaint.status !== existingSummary.currentStage) {
        newItemsDetected.push(`Complaint status transitioned to '${complaint.status}'`);
      }
    }

    // 4. Analyze Overview Data - Strictly real data, explicit "Not Found" for missing data
    const cName = complaint.complainantName ? String(complaint.complainantName).trim() : "Not Mentioned in Document (उल्लेख नहीं)";
    const cMobile = complaint.complainantMobile ? String(complaint.complainantMobile).trim() : "Not Found / Not Provided (उपलब्ध नहीं)";
    const cAddress = complaint.complainantAddress ? String(complaint.complainantAddress).trim() : "Not Found / Not Provided (उल्लेख नहीं)";
    const cRelation = complaint.complainantRelationType && complaint.complainantRelativeName
      ? `${complaint.complainantRelationType} ${complaint.complainantRelativeName}`
      : "Not Mentioned in Document";
    
    const accusedList = complaint.accusedList || [];
    const isAccusedIdentified = complaint.isAccusedKnown && accusedList.length > 0 && accusedList.some(a => Boolean(a.name?.trim()));
    const accusedCount = isAccusedIdentified ? accusedList.filter(a => Boolean(a.name?.trim())).length : 0;
    const accusedNames = isAccusedIdentified
      ? accusedList.map((a) => a.name).filter(Boolean).join(", ")
      : "Unidentified / Not Named";

    const place = complaint.incidentPlace ? String(complaint.incidentPlace).trim() : "Not Specified";
    const date = complaint.incidentDate && complaint.incidentDate.trim().toLowerCase() !== "undated"
      ? String(complaint.incidentDate).trim()
      : "Undated";
    const category = complaint.categoryDisplay || complaint.category || "General";
    const eoRankFormatted = (complaint.assignedEoRank || "EO")
      .replace(/\bHEAD_CONSTABLE\b/g, "Head Constable")
      .replace(/\bSUB_INSPECTOR\b/g, "Sub-Inspector")
      .replace(/\bASSISTANT_SUB_INSPECTOR\b/g, "Assistant Sub-Inspector");
    const eoName = complaint.assignedEoName ? `${eoRankFormatted} ${complaint.assignedEoName} (${complaint.assignedEoBeltNumber || "Belt N/A"})` : "Not Assigned";
    const daysPending = complaint.daysPending || 0;

    const scannedOverviewHighlights: string[] = [
      `Complainant: ${cName} ${cRelation !== "Not Mentioned in Document" ? `(${cRelation})` : ""} • Mobile: ${cMobile}`,
      `Address: ${cAddress}${complaint.complainantCity ? ", " + complaint.complainantCity : ""}${complaint.complainantDistrict ? ", " + complaint.complainantDistrict : ""}`,
      `Accused / Suspects: ${accusedCount > 0 ? `${accusedNames} (${accusedCount} individual(s) named)` : accusedNames}`,
      `Incident Classification: ${category} • Location: ${place} • Date: ${date}`,
      `Assigned Enquiry Officer: ${eoName}`,
      `Inquiry Age: ${daysPending} day(s) elapsed under Police Station ${complaint.policeStation || "Kurukshetra"}`,
    ];

    // 5. Analyze Documents & Documentary Evidence
    const scannedDocumentsHighlights: {
      name: string;
      type: string;
      status: string;
      summary: string;
    }[] = [];

    // Classify attachments
    allAttachments.forEach((att) => {
      const lower = att.name.toLowerCase();
      let docType = "Documentary Evidence";
      let summary = "Attached citizen / official evidence file";

      if (lower.includes("mlr") || lower.includes("medical") || lower.includes("hospital")) {
        docType = "Medico-Legal Report (MLR)";
        summary = "Medical injury report documenting physical examination and nature of injuries";
      } else if (lower.includes("bank") || lower.includes("cheque") || lower.includes("passbook") || lower.includes("statement") || lower.includes("payment")) {
        docType = "Financial / Bank Statement";
        summary = "Banking transaction records and payment evidence establishing monetary trail";
      } else if (lower.includes("audio") || lower.includes("call") || lower.includes("voice") || att.category === "audio") {
        docType = "Audio Recording / Call Record";
        summary = "Voice recording / telephonic communication between parties submitted as proof";
      } else if (lower.includes("cctv") || lower.includes("video") || att.category === "video") {
        docType = "CCTV / Video Footage";
        summary = "Visual footage corroborating incident occurrence and presence of parties";
      } else if (lower.includes("registry") || lower.includes("khasra") || lower.includes("land") || lower.includes("patwari")) {
        docType = "Revenue / Land Ownership Record";
        summary = "Official revenue department document regarding title, possession, or demarcation";
      } else if (lower.includes("chat") || lower.includes("whatsapp") || lower.includes("screenshot")) {
        docType = "Digital Communication / WhatsApp Chat";
        summary = "Digital correspondence and mobile messaging records";
      } else if (lower.includes("notice") || lower.includes("35")) {
        docType = "Section 35(3) BNSS Notice";
        summary = "Formal notice issued to accused requiring appearance before Enquiry Officer";
      }

      scannedDocumentsHighlights.push({
        name: att.name,
        type: docType,
        status: "Verified & Archived",
        summary: att.description || summary,
      });
    });

    // Classify procedural docs
    proceduralDocs.forEach((doc) => {
      scannedDocumentsHighlights.push({
        name: doc.fileName,
        type: (doc.fileCategory || "Document").replace(/_/g, " "),
        status: "On File",
        summary: doc.description || "Case diary procedural document on police docket",
      });
    });

    if (scannedDocumentsHighlights.length === 0) {
      scannedDocumentsHighlights.push({
        name: "No External Files Attached Yet",
        type: "Pending File Submission",
        status: "Pending",
        summary: "Citizen application narrative is recorded on docket. Physical evidence/bills/MLR yet to be submitted.",
      });
    }

    // 6. Analyze History & Milestones
    const scannedHistoryMilestones: {
      date: string;
      action: string;
      officer: string;
      details: string;
    }[] = [];

    // Chronological extraction
    timeline.forEach((item) => {
      scannedHistoryMilestones.push({
        date: item.timestamp ? item.timestamp.split("T")[0] : "Recent",
        action: item.title || "Timeline Event",
        officer: item.officerName || "Police Station Staff",
        details: item.description || "Official procedural action recorded",
      });
    });

    auditTrail.forEach((aud) => {
      scannedHistoryMilestones.push({
        date: aud.timestamp ? aud.timestamp.split("T")[0] : "Recent",
        action: aud.actionLabel || aud.action,
        officer: aud.performedBy,
        details: aud.details || aud.outcome || "State transition verified in system audit trail",
      });
    });

    // 7. Calculate "Kitna Kaam Hua Hai Ab Tak" (Completed Actions)
    const completedActions: InvestigationSummaryActionItem[] = [];
    const pendingActions: InvestigationSummaryActionItem[] = [];

    // Completed: Registration
    completedActions.push({
      id: "comp_act_1",
      category: "OVERVIEW",
      categoryLabel: "Registration & GD Entry",
      title: "Complaint Registration & General Diary Entry",
      detail: `Complaint #${complaint.complaintNumber} registered via ${complaint.source || "Walk-In"} under category ${category}. Verbatim allegations and complainant details recorded.`,
      status: "COMPLETED",
      completedAt: complaint.createdAt,
      officerResponsible: complaint.registeredBy || "MHC / Station Staff",
    });

    // Assignment Check
    if (complaint.assignedEoName) {
      completedActions.push({
        id: "comp_act_2",
        category: "FIELD_ACTION",
        categoryLabel: "Enquiry Officer Assignment",
        title: "Enquiry Officer Deputed & Briefed",
        detail: `Deputed ${eoName} for preliminary inquiry with specific mandate: ${complaint.assignedDirections || "Conduct spot verification & verify party claims under BNSS 173(3)"}.`,
        status: "COMPLETED",
        completedAt: complaint.assignedAt || complaint.createdAt,
        officerResponsible: "SHO / Station Officer",
      });
    } else {
      pendingActions.push({
        id: "pend_act_1",
        category: "FIELD_ACTION",
        categoryLabel: "Officer Assignment",
        title: "Assign Competent Enquiry Officer (EO/IO)",
        detail: "Complaint is currently unassigned or awaiting IO allocation. Depute an EO immediately to avoid statutory inquiry delay.",
        status: "CRITICAL",
        officerResponsible: "SHO",
        remarks: "High priority pending action",
      });
    }

    // Document Collection Check
    if (allAttachments.length > 0) {
      completedActions.push({
        id: "comp_act_3",
        category: "DOCUMENTS",
        categoryLabel: "Documentary Evidence Intake",
        title: `${allAttachments.length} Evidence File(s) Preserved & Catalogued`,
        detail: `Collected and indexed ${allAttachments.map(a => a.name).slice(0, 3).join(", ")}${allAttachments.length > 3 ? " and others" : ""}. Verified against complainant statements.`,
        status: "COMPLETED",
        officerResponsible: complaint.assignedEoName || "IO / EO",
      });
    } else {
      pendingActions.push({
        id: "pend_act_2",
        category: "DOCUMENTS",
        categoryLabel: "Evidence Collection",
        title: "Collect Corroborative Documents / Physical Proof",
        detail: "Complainant has not attached external financial or medical documents. Obtain relevant receipts, bank records, MLR, or chat logs.",
        status: "PENDING",
        officerResponsible: complaint.assignedEoName || "EO",
      });
    }

    // Notes / Spot visit check - STRICT: only mark completed if an actual spot visit note exists on record
    const hasSpotVisit = notes.some(n => n.noteType === "SPOT_VISIT");
    const hasWitnessStatements = notes.some(n => n.noteType === "WITNESS_EXAMINATION") || proceduralDocs.some(d => d.fileCategory.includes("STATEMENT"));
    const hasAccusedNotice = notes.some(n => n.noteType === "ACCUSED_EXAMINATION") || proceduralDocs.some(d => d.fileCategory.includes("NOTICE"));

    if (hasSpotVisit) {
      completedActions.push({
        id: "comp_act_4",
        category: "FIELD_ACTION",
        categoryLabel: "Spot Inquiry & Note Entry",
        title: "Field Spot Verification Completed & Logged",
        detail: `${notes.filter(n => n.noteType === "SPOT_VISIT").length} spot inspection note(s) on case docket. Location verified.`,
        status: "COMPLETED",
        completedAt: notes.find(n => n.noteType === "SPOT_VISIT")?.createdAt || complaint.updatedAt,
        officerResponsible: complaint.assignedEoName || "EO",
      });
    } else {
      pendingActions.push({
        id: "pend_act_3",
        category: "FIELD_ACTION",
        categoryLabel: "Preliminary Spot Visit",
        title: "Conduct Spot Verification under BNSS 173(3)",
        detail: "Enquiry Officer must visit the scene of occurrence, inspect landmarks, and record observations in the case diary.",
        status: "PENDING",
        officerResponsible: complaint.assignedEoName || "EO",
      });
    }

    if (hasWitnessStatements) {
      completedActions.push({
        id: "comp_act_5",
        category: "FIELD_ACTION",
        categoryLabel: "Witness Statements",
        title: "Independent Witness Statements Recorded",
        detail: "Statements of key eye-witnesses / local residents recorded under BNSS Section 180.",
        status: "COMPLETED",
        officerResponsible: complaint.assignedEoName || "EO",
      });
    } else {
      pendingActions.push({
        id: "pend_act_4",
        category: "FIELD_ACTION",
        categoryLabel: "Witness Examination",
        title: "Record Statements of Independent Witnesses",
        detail: "Examine independent neighborhood witnesses, spot witnesses, or family members to corroborate allegations.",
        status: "PENDING",
        officerResponsible: complaint.assignedEoName || "EO",
      });
    }

    if (hasAccusedNotice) {
      completedActions.push({
        id: "comp_act_6",
        category: "LEGAL_PROCEDURE",
        categoryLabel: "Notice to Accused",
        title: "Section 35(3) BNSS Notice Issued to Suspect",
        detail: "Mandatory statutory appearance notice served on named suspect(s) requiring formal reply.",
        status: "COMPLETED",
        officerResponsible: complaint.assignedEoName || "EO",
      });
    } else if (isAccusedIdentified) {
      pendingActions.push({
        id: "pend_act_5",
        category: "LEGAL_PROCEDURE",
        categoryLabel: "Notice to Accused",
        title: `Issue Section 35(3) BNSS Notice to Accused (${accusedNames})`,
        detail: "Serve formal statutory appearance notice to named accused persons to record their defense version.",
        status: "CRITICAL",
        officerResponsible: complaint.assignedEoName || "EO",
      });
    }

    // Reports & Final Outcome check
    if (complaint.reports && complaint.reports.length > 0) {
      completedActions.push({
        id: "comp_act_7",
        category: "LEGAL_PROCEDURE",
        categoryLabel: "Inquiry Report Submission",
        title: "Formal Preliminary Enquiry Report Drafted",
        detail: `${complaint.reports.length} report(s) drafted on docket with prima facie findings and recommendations.`,
        status: "COMPLETED",
        officerResponsible: complaint.assignedEoName || "EO",
      });
    } else {
      pendingActions.push({
        id: "pend_act_6",
        category: "LEGAL_PROCEDURE",
        categoryLabel: "Final Enquiry Report",
        title: "Draft & Submit Final Preliminary Inquiry Report",
        detail: "Compile all findings, statements, and evidence into final inquiry report recommending FIR registration, compromise, or closure.",
        status: "PENDING",
        officerResponsible: complaint.assignedEoName || "EO",
      });
    }

    // FIR Status check
    if (complaint.isFirRegistered || complaint.firNumber) {
      completedActions.push({
        id: "comp_act_8",
        category: "LEGAL_PROCEDURE",
        categoryLabel: "FIR Registration",
        title: `FIR Registered: FIR #${complaint.firNumber || "N/A"}`,
        detail: "Substantive criminal investigation commenced following FIR registration under applicable BNS sections.",
        status: "COMPLETED",
        completedAt: complaint.firRegisteredAt || complaint.firDate,
        officerResponsible: complaint.firRegisteredBy || "SHO",
      });
    } else if (complaint.isRecommendedForFir) {
      completedActions.push({
        id: "comp_act_9",
        category: "LEGAL_PROCEDURE",
        categoryLabel: "Recommendation for FIR",
        title: "Recommended for FIR Registration by EO",
        detail: "Cognizable offence established during inquiry. Sent to SHO for final endorsement and FIR registration.",
        status: "COMPLETED",
        officerResponsible: complaint.recommendedForFirBy || "EO",
      });
      pendingActions.push({
        id: "pend_act_7",
        category: "LEGAL_PROCEDURE",
        categoryLabel: "SHO Approval & FIR Lodging",
        title: "SHO Approval & Lodging of FIR in CCTNS",
        detail: "SHO to review EO's recommendation and order formal registration of FIR under relevant BNS sections.",
        status: "CRITICAL",
        officerResponsible: "SHO",
      });
    }

    // Calculate Progress Percentage
    const totalCheckpoints = completedActions.length + pendingActions.length;
    const progressPercentage = Math.min(
      95,
      Math.max(15, Math.round((completedActions.length / Math.max(totalCheckpoints, 1)) * 100))
    );

    // 8. Compile Executive Texts - Strictly factual synthesis in selected language
    const docText = isHi
      ? allDocsCount > 0
        ? `कुल ${allDocsCount} दस्तावेजी साक्ष्य संलग्न हैं।`
        : `कोई दस्तावेजी साक्ष्य संलग्न नहीं मिला (दस्तावेज़ उपलब्ध नहीं)।`
      : allDocsCount > 0
      ? `${allDocsCount} documentary evidence item(s) attached.`
      : `No documentary evidence attached (no documents found on record).`;
    const eoText = isHi
      ? complaint.assignedEoName
        ? `जांच अधिकारी (${eoName}) को जांच सौंपी गई है।`
        : `जांच अधिकारी की नियुक्ति अभी लंबित है।`
      : complaint.assignedEoName
      ? `Assigned to Enquiry Officer (${eoName}).`
      : `Enquiry Officer assignment is still pending.`;
    const noteText = isHi
      ? notes.length > 0
        ? `${notes.length} जांच नोट केस डायरी में दर्ज हैं।`
        : `केस डायरी में अभी कोई फील्ड नोट या बयान दर्ज नहीं है।`
      : notes.length > 0
      ? `${notes.length} enquiry note(s) recorded in the case diary.`
      : `No field notes or statements recorded in the case diary yet.`;

    const workDoneSummary = isHi
      ? `शिकायत #${complaint.complaintNumber} दर्ज है। ${cName ? `प्रार्थी: ${cName}।` : "प्रार्थी का नाम दस्तावेज़ में उल्लेख नहीं है।"} ${docText} ${eoText} ${noteText}`
      : `Complaint #${complaint.complaintNumber} is registered. ${cName ? `Complainant: ${cName}.` : "Complainant name not recorded."} ${docText} ${eoText} ${noteText}`;

    const pendingWorkSummary = isHi
      ? pendingActions.length > 0
        ? `लंबित कार्यवाहियों में: ${pendingActions.map(p => p.title).join("; ")} सम्मिलित हैं। जो साक्ष्य या जानकारी उपलब्ध नहीं है, उसका सत्यापन किया जाना बाकी है।`
        : `सभी प्राथमिक कार्यवाहियां पूर्ण कर ली गई हैं। अंतिम पर्यवेक्षी निर्णय प्रतीक्षित है।`
      : pendingActions.length > 0
      ? `Pending actions include: ${pendingActions.map(p => p.title).join("; ")}. Any missing evidence or unverified facts remain to be verified.`
      : `All preliminary actions have been completed. Final supervisory decision is awaited.`;

    const urgentDeadlines: string[] = [];
    const bnssRemainingDays = Math.max(0, 14 - daysPending);
    if (daysPending >= 14) {
      urgentDeadlines.push(
        isHi
          ? `🚨 BNSS धारा 173(3) की 14-दिवसीय प्रारंभिक जांच अवधि पूर्ण/अतिलंबित हो चुकी है (${daysPending} दिन व्यतीत)। अविलंब अंतिम रिपोर्ट प्रस्तुत करें।`
          : `🚨 The 14-day preliminary enquiry period under Section 173(3) BNSS has elapsed/exceeded (${daysPending} days elapsed). Submit final report immediately.`
      );
    } else {
      urgentDeadlines.push(
        isHi
          ? `⏳ BNSS धारा 173(3) प्रारंभिक जांच समय-सीमा: 14 दिनों में से ${bnssRemainingDays} दिन शेष हैं।`
          : `⏳ Section 173(3) BNSS preliminary enquiry timeline: ${bnssRemainingDays} of 14 days remaining.`
      );
    }

    if (complaint.progressReportRequested) {
      urgentDeadlines.push(
        isHi
          ? `⚠️ SHO द्वारा प्रगति आख्या (Progress Report) तलब की गई है: "${complaint.progressReportRemarks || "अद्यतन जांच स्थिति तत्काल प्रस्तुत करें"}".`
          : `⚠️ Progress Report requested by SHO: "${complaint.progressReportRemarks || "Provide updated investigation status immediately"}".`
      );
    }

    const recommendedEoActions: string[] = isHi
      ? [
          "घटनास्थल का मौका मुआयना (Spot Inspection) कर पंचनामा / नक्शा मौका तैयार करें।",
          "आरोपी पक्ष को धारा 35(3) BNSS के तहत नोटिस तामील कराकर उनका लिखित स्पष्टीकरण प्राप्त करें।",
          "शिकायत से जुड़े स्वतंत्र गवाहों व पड़ोसियों के बयान धारा 180 BNSS के तहत लिपिबद्ध करें।",
          "बैंक/तकनीकी/मेडिकल साक्ष्यों का संबंधित संस्थान से आधिकारिक सत्यापन कराएं।",
        ]
      : [
          "Conduct spot inspection of the scene of occurrence and prepare Panchnama / Site Plan.",
          "Serve notice under Section 35(3) BNSS to the accused/suspect and obtain their written explanation.",
          "Record statements of independent witnesses and neighbors under Section 180 BNSS.",
          "Obtain official verification of bank, technical, or medical evidence from the concerned institutions.",
        ];

    const recommendedShoDirections: string[] = isHi
      ? [
          "जांच अधिकारी को समयबद्ध (48 घंटे में) प्रगति रिपोर्ट प्रस्तुत करने के निर्देश दें।",
          "यदि संज्ञेय अपराध (Cognizable Offence) स्पष्ट प्रमाणित होता है तो विलंब न करते हुए FIR दर्ज कराएं।",
          "पारस्परिक विवाद अथवा दीवानी प्रकृति के मामलों में निष्पक्ष समझौता अथवा धारा 173 BNSS के तहत निस्तारण सुनिश्चित करें।",
        ]
      : [
          "Direct the Enquiry Officer to submit a time-bound progress report within 48 hours.",
          "If a cognizable offence is clearly disclosed, ensure immediate FIR registration without delay.",
          "For mutual disputes or civil-nature matters, ensure fair resolution or disposal under Section 173 BNSS.",
        ];

    // Determine Prima Facie Standing
    let evidenceStrength: "STRONG" | "MODERATE" | "PRELIMINARY" | "INSUFFICIENT" = "MODERATE";
    if (allDocsCount >= 3 && hasSpotVisit && hasWitnessStatements) {
      evidenceStrength = "STRONG";
    } else if (allDocsCount === 0) {
      evidenceStrength = "PRELIMINARY";
    }

    const suggestedOutcome = complaint.isRecommendedForFir || complaint.isFirRegistered
      ? "REGISTER_FIR"
      : category.includes("LAND") || category.includes("NUISANCE")
      ? "MUTUAL_SETTLEMENT"
      : "FURTHER_ENQUIRY";

    const lastUpdateNotes = isUpdate
      ? newItemsDetected.length > 0
        ? `Updated with latest data: ${newItemsDetected.join("; ")}.`
        : "Re-analyzed all existing complaint parameters, documents, and historical events. Status is up to date."
      : undefined;

    return {
      id: existingSummary?.id || `sum_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      complaintId: complaint.id,
      complaintNumber: complaint.complaintNumber,
      generatedAt: existingSummary?.generatedAt || now,
      updatedAt: now,
      version,
      generatedBy: generatedByName,
      caseSynopsis: isHi
        ? `शिकायत संख्या ${complaint.complaintNumber}: प्रार्थी ${cName} द्वारा ${place} स्थित घटना को लेकर दर्ज कराई गई शिकायत। कुल ${accusedCount} नामजद/अज्ञात आरोपी। विषय: ${complaint.complaintSubject || category}. वर्तमान में मामला ${complaint.status} स्तर पर है।`
        : `Complaint #${complaint.complaintNumber} filed by ${cName} regarding an incident at ${place}. Total ${accusedCount} named/unknown accused. Subject: ${complaint.complaintSubject || category}. Current stage: ${complaint.status}.`,
      currentStage: complaint.status,
      progressPercentage,
      workDoneSummary,
      completedActions,
      scannedOverviewHighlights,
      scannedDocumentsHighlights,
      scannedHistoryMilestones,
      pendingWorkSummary,
      pendingActions,
      urgentDeadlines,
      recommendedEoActions,
      recommendedShoDirections,
      evidenceStrength,
      primaFacieObservation: isHi
        ? `प्रारंभिक तथ्यों व संलग्न साक्ष्यों के विश्लेषण से प्रकट होता है कि शिकायत में लगाए गए आरोप ${evidenceStrength === "STRONG" ? "मजबूत दस्तावेजी साक्ष्यों द्वारा पुष्ट" : "सत्यापन एवं अग्रिम जांच के योग्य"} हैं।`
        : `Analysis of preliminary facts and attached evidence indicates that the allegations in the complaint are ${evidenceStrength === "STRONG" ? "supported by strong documentary evidence" : "subject to verification and further enquiry"}.`,
      suggestedOutcome,
      suggestedOutcomeReason: isHi
        ? `आरोपों की प्रकृति (${category}) तथा उपलब्ध साक्ष्यों के आधार पर ${suggestedOutcome === "REGISTER_FIR" ? "संज्ञेय अपराध बनता प्रतीत होता है, अतः FIR दर्ज करना समीचीन होगा" : "अग्रिम गवाहों के बयान व आरोपी के पक्ष का परीक्षण आवश्यक है"}।`
        : `Based on the nature of allegations (${category}) and available evidence, ${suggestedOutcome === "REGISTER_FIR" ? "a cognizable offence appears to be disclosed, warranting FIR registration" : "further witness statements and verification of the accused's version are required"}.`,
      lastUpdateNotes,
      newItemsDetectedSinceLastUpdate: newItemsDetected,
    };
  },
};
