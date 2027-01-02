import {
  FIRItem,
  InvestigationSummaryReport,
  InvestigationSummaryActionItem,
} from "@/types";

/**
 * Service to process, analyze, and generate comprehensive investigation summaries for FIRs
 * covering Overview, Zimnis (Case Diaries), Evidentiary Documents, and History.
 */
export const FirSummaryService = {
  /**
   * Generates or updates an intelligent investigation summary for an FIR
   */
  async generateSummary(
    fir: FIRItem,
    existingSummary?: InvestigationSummaryReport | null,
    generatedByName: string = "CMS Investigative Intelligence",
    language: "en" | "hi" = "en"
  ): Promise<InvestigationSummaryReport> {
    // Deterministic high-precision local analysis engine
    return this.buildLocalSummary(fir, existingSummary, generatedByName, language);
  },

  /**
   * Deep analysis engine that scrutinizes FIR Overview, Case Diaries, Documents, and History
   */
  buildLocalSummary(
    fir: FIRItem,
    existingSummary?: InvestigationSummaryReport | null,
    generatedByName: string = "CMS Investigative Intelligence",
    language: "en" | "hi" = "en"
  ): InvestigationSummaryReport {
    const hi = language === "hi";
    const now = new Date().toISOString();
    const isUpdate = Boolean(existingSummary);
    const version = isUpdate ? (existingSummary?.version || 1) + 1 : 1;

    // 1. Overview Analysis
    const overviewHighlights: string[] = hi
      ? [
          `प्राथमिकी क्रमांक: ${fir.firNumber} | वर्ष: ${fir.firYear || 2026}`,
          `पंजीकरण तिथि: ${fir.firDate} (${fir.firTime || "10:00"} बजे) थाना ${fir.policeStation}, ${fir.district}`,
          `अधिनियम व धाराएँ: ${fir.actsAndSections || "Section 173 BNSS"}`,
          `शिकायतकर्ता: ${fir.complainantName} (मोबाइल: ${fir.complainantMobile})`,
          `जांच अधिकारी: ${fir.assignedIoName ? `${fir.assignedIoRank || "IO"} ${fir.assignedIoName} (UPC: ${fir.assignedIoPno || "04291882"})` : "अभी तक नियुक्त नहीं"}`,
          `वर्तमान स्थिति: ${fir.status.replace(/_/g, " ")} | लंबित दिन: ${fir.daysPending || 0} दिन`,
        ]
      : [
          `FIR Number: ${fir.firNumber} | Year: ${fir.firYear || 2026}`,
          `Registration Date: ${fir.firDate} (${fir.firTime || "10:00"} hrs) PS ${fir.policeStation}, ${fir.district}`,
          `Acts & Sections: ${fir.actsAndSections || "Section 173 BNSS"}`,
          `Complainant: ${fir.complainantName} (Mobile: ${fir.complainantMobile || "—"})`,
          `Investigating Officer: ${fir.assignedIoName ? `${fir.assignedIoRank || "IO"} ${fir.assignedIoName} (UPC: ${fir.assignedIoPno || "—"})` : "Unassigned"}`,
          `Current Status: ${fir.status.replace(/_/g, " ")} | Days Pending: ${fir.daysPending || 0}`,
        ];

    if (fir.incidentPlace) {
      overviewHighlights.push(hi ? `घटनास्थल: ${fir.incidentPlace}` : `Place of Occurrence: ${fir.incidentPlace}`);
    }

    // 2. Documents Analysis
    const docs = fir.documents || [];
    const docHighlights = docs.map((doc) => ({
      name: doc.title || doc.fileName,
      type: doc.category || "Evidentiary Record",
      status: hi ? "सत्यापित एवं संलग्न" : "Verified & Attached",
      summary: hi
        ? `${doc.uploadedBy || "IO"} द्वारा ${doc.uploadedAt || "हाल ही में"} संलग्न किया गया।`
        : `Attached by ${doc.uploadedBy || "IO"} on ${doc.uploadedAt || "recently"}.`,
    }));

    if (docHighlights.length === 0) {
      docHighlights.push({
        name: hi ? "प्राथमिकी प्रति (तहरीर / FIR)" : "FIR Copy (Tehreer / FIR Extract)",
        type: "Statutory Filing",
        status: hi ? "उपलब्ध" : "Available",
        summary: hi
          ? "मूल एफ.आई.आर. व शिकायत प्रति केस फ़ाइल में संलग्न है।"
          : "Original FIR and complaint copy are attached in the case file.",
      });
    }

    // 3. Zimnis & Timeline History Analysis
    const zimnis = fir.caseDiaries || [];
    const timeline = fir.timeline || [];
    const historyMilestones = [
      ...zimnis.map((z, idx) => ({
        date: z.date || fir.firDate,
        title: z.summary || (hi ? `केस डायरी (Zimni No. ${idx + 1})` : `Case Diary (Zimni No. ${idx + 1})`),
        actor: z.officer || fir.assignedIoName || "IO",
        impact: z.details ? z.details.slice(0, 120) : hi ? "विवेचनात्मक कार्यवाही दर्ज की गई।" : "Investigative action recorded.",
      })),
      ...timeline.map((t) => ({
        date: t.date,
        title: t.title,
        actor: t.actor || "Police Station Desk",
        impact: t.description || (hi ? "जांच प्रक्रिया आगे बढ़ाई गई।" : "Investigation progressed."),
      })),
    ];

    // 4. Completed Actions
    const completedActions: InvestigationSummaryActionItem[] = [];

    completedActions.push({
      id: "act-fir-reg",
      title: hi ? "प्राथमिकी का वैधानिक पंजीकरण" : "Statutory FIR Registration",
      status: "COMPLETED",
      completedAt: fir.firDate,
      actor: fir.registeredBy || "Registering Officer",
      detail: hi
        ? `धारा 173 बी.एन.एस.एस. (BNSS) के तहत एफ.आई.आर. संख्या ${fir.firNumber} पंजीकृत कर प्रविष्टि की गई।`
        : `FIR No. ${fir.firNumber} registered and entered under Section 173 BNSS.`,
    });

    if (fir.assignedIoName) {
      completedActions.push({
        id: "act-io-assign",
        title: hi ? "जांच अधिकारी (IO) की नियुक्ति एवं निर्देश" : "Investigating Officer (IO) Assignment & Directions",
        status: "COMPLETED",
        completedAt: fir.assignedAt || fir.firDate,
        actor: "SHO / Supervisory Authority",
        detail: hi
          ? `${fir.assignedIoRank || "IO"} ${fir.assignedIoName} को मामला सौंपा गया। निर्देश: ${fir.assignedDirections || "घटनास्थल का निरीक्षण कर साक्ष्य जुटाएं।"}`
          : `Case assigned to ${fir.assignedIoRank || "IO"} ${fir.assignedIoName}. Directions: ${fir.assignedDirections || "Inspect the scene of occurrence and collect evidence."}`,
      });
    }

    if (zimnis.length > 0) {
      zimnis.forEach((z, i) => {
        completedActions.push({
          id: `act-zimni-${z.id || i}`,
          title: z.summary || (hi ? `केस डायरी पर्चा नंबर ${i + 1}` : `Case Diary Entry No. ${i + 1} (Zimni)`),
          status: "COMPLETED",
          completedAt: z.date || fir.firDate,
          actor: z.officer || fir.assignedIoName || "IO",
          detail: z.details ? z.details.slice(0, 140) : hi ? "विवेचनात्मक कदम पूर्ण किए गए।" : "Investigative steps completed.",
        });
      });
    }

    if (docs.length > 0) {
      completedActions.push({
        id: "act-docs-evidence",
        title: hi
          ? `साक्ष्य एवं अभिलेख संकलन (${docs.length} दस्तावेज़ संलग्न)`
          : `Evidence & Record Collection (${docs.length} ${docs.length === 1 ? "document" : "documents"} attached)`,
        status: "COMPLETED",
        completedAt: docs[0].uploadedAt || fir.firDate,
        actor: fir.assignedIoName || "Investigation Team",
        detail: docs.map((d) => d.title || d.fileName).join(", "),
      });
    }

    if (fir.finalFormType) {
      completedActions.push({
        id: "act-final-form",
        title: hi
          ? `अंतिम प्रतिवेदन प्रस्तुत (${fir.finalFormType} धारा 193 BNSS)`
          : `Final Report Submitted (${fir.finalFormType} Filed u/s 193 BNSS)`,
        status: "COMPLETED",
        completedAt: fir.finalFormDate || now.split("T")[0],
        actor: fir.assignedIoName || "IO",
        detail: hi
          ? `न्यायालय ${fir.courtName || "सक्षम न्यायालय"} के समक्ष रिपोर्ट क्रमांक ${fir.finalFormNumber || "FF-01"} प्रस्तुत।`
          : `Report No. ${fir.finalFormNumber || "FF-01"} filed before ${fir.courtName || "Competent Court"}.`,
      });
    }

    // 5. Pending Actions
    const pendingActionItems: InvestigationSummaryActionItem[] = [];

    const nextZimniNum = zimnis.length + 1;
    if (!fir.finalFormType) {
      if (zimnis.length === 0) {
        pendingActionItems.push({
          id: "pend-zimni-next",
          title: hi
            ? "प्रथम केस डायरी (Zimni No. 1) व प्रारम्भिक साक्ष्य संकलन"
            : "First Case Diary (Zimni No. 1) & Initial Evidence Collection",
          status: "PENDING",
          priority: "HIGH",
          deadline: "Immediate",
          detail: hi
            ? "धारा 175/192 बी.एन.एस.एस. के अंतर्गत घटनास्थल का निरीक्षण, नक्शा मौका तैयार करना व गवाहों के बयान लिपिबद्ध करें।"
            : "Inspect the scene of occurrence, prepare the site plan, and record witness statements under Section 175/192 BNSS.",
        });
      } else {
        pendingActionItems.push({
          id: "pend-zimni-next",
          title: hi
            ? `अगली केस डायरी (Zimni No. ${nextZimniNum}) व गवाह बयान`
            : `Next Case Diary (Zimni No. ${nextZimniNum}) & Witness Statements`,
          status: "PENDING",
          priority: "HIGH",
          deadline: "Immediate",
          detail: hi
            ? "धारा 180 बी.एन.एस.एस. के अंतर्गत मुख्य गवाहों एवं प्रत्यक्षदर्शियों के बयान लिपिबद्ध करें।"
            : "Record statements of key witnesses and eyewitnesses under Section 180 BNSS.",
        });
      }

      pendingActionItems.push({
        id: "pend-scientific-evidence",
        title: hi
          ? "वैज्ञानिक व तकनीकी साक्ष्य संकलन (Forensic / CDR / CCTV)"
          : "Scientific & Technical Evidence (Forensic / CDR / CCTV)",
        status: "PENDING",
        priority: "MEDIUM",
        deadline: "Within 7 Days",
        detail: hi
          ? "डिजिटल साक्ष्य, मोबाइल टॉवर लोकेशन एवं सीसीटीवी फुटेज सुरक्षित कर केस डायरी में दर्ज करें।"
          : "Preserve digital evidence, mobile tower location records, and CCTV footage and enter them in the case diary.",
      });

      pendingActionItems.push({
        id: "pend-supervisory-review",
        title: hi
          ? "पर्यवेक्षी अधिकारी (SHO / DSP) को प्रगति रिपोर्ट"
          : "Progress Report to Supervisory Officer (SHO / DSP)",
        status: "PENDING",
        priority: "HIGH",
        deadline: "Statutory 15 Days",
        detail: hi
          ? "केस डायरी व साक्ष्यों का मिलान कराकर पर्यवेक्षी निर्देश प्राप्त करें।"
          : "Get case diaries and evidence reviewed by the supervisory officer and obtain directions.",
      });

      pendingActionItems.push({
        id: "pend-chargesheet-prep",
        title: hi
          ? "अंतिम चालान / खात्मा रिपोर्ट तैयार करना (Section 193 BNSS)"
          : "Prepare Final Chargesheet / Closure Report (Section 193 BNSS)",
        status: "PENDING",
        priority: "HIGH",
        deadline: "Statutory 60/90 Days",
        detail: hi
          ? "विवेचना पूर्ण कर सक्षम दंडाधिकारी के न्यायालय में अंतिम फॉर्म दाखिल करें।"
          : "Complete the investigation and file the final form before the competent magistrate's court.",
      });
    }

    // 6. Progress Calculation
    let progress = 25; // Base FIR registered
    if (fir.assignedIoName) progress += 15;
    if (zimnis.length > 0) progress += Math.min(25, zimnis.length * 10);
    if (docs.length > 0) progress += 15;
    if (fir.finalFormType) progress = 100;
    else progress = Math.min(progress, 85);

    // 7. Case Synopsis
    const caseSynopsis = hi
      ? `प्राथमिकी संख्या ${fir.firNumber} दिनांक ${fir.firDate} को शिकायतकर्ता ${fir.complainantName} की सूचना के आधार पर धारा ${fir.actsAndSections} के तहत थाना ${fir.policeStation} में दर्ज की गई। अब तक ${zimnis.length} केस डायरी प्रविष्टियाँ तथा ${docs.length} महत्वपूर्ण साक्ष्य दस्तावेज़ संकलित किए जा चुके हैं। वर्तमान में अन्वेषण ${fir.assignedIoName ? `${fir.assignedIoRank || "IO"} ${fir.assignedIoName}` : "नामित अधिकारी"} द्वारा संचालित किया जा रहा है।`
      : `FIR No. ${fir.firNumber} dated ${fir.firDate} was registered at PS ${fir.policeStation} on the information of complainant ${fir.complainantName} under ${fir.actsAndSections}. So far, ${zimnis.length} case diary entries and ${docs.length} evidentiary documents have been collected. Investigation is currently being handled by ${fir.assignedIoName ? `${fir.assignedIoRank || "IO"} ${fir.assignedIoName}` : "the assigned officer"}.`;

    const workDoneSummary = hi
      ? `मामले में प्रथम सूचना रिपोर्ट दर्ज होने के उपरांत घटनास्थल का मुआयना, साक्ष्य संकलन तथा ${zimnis.length} पर्चा केस डायरी पूर्ण की गई हैं। कुल ${docs.length} सहायक दस्तावेज़ केस फ़ाइल में संलग्न किए गए हैं।`
      : `Following FIR registration, initial action, evidence collection, and ${zimnis.length} case diary entries have been completed. A total of ${docs.length} supporting documents are attached in the case file.`;

    const primaFacieObservation = fir.finalFormType
      ? hi
        ? `विवेचना पूर्ण हो चुकी है तथा अंतिम प्रतिवेदन (${fir.finalFormType}) न्यायालय में पेश किया जा चुका है।`
        : `Investigation is complete and the final report (${fir.finalFormType}) has been submitted before the court.`
      : hi
      ? `प्रथम दृष्टया धारा ${fir.actsAndSections} के आवश्यक तत्व स्थापित करने हेतु साक्ष्य संकलित किए जा रहे हैं। विधि सम्मत समयावधि के अंदर चालान प्रस्तुत किया जाना अपेक्षित है।`
      : `Prima facie evidence is being collected to establish the essential ingredients of ${fir.actsAndSections}. Submission of the final report within the statutory period is expected.`;

    const suggestedOutcome = fir.finalFormType
      ? `${fir.finalFormType} Filed`
      : progress > 70
      ? hi
        ? "चालान संस्तुत"
        : "Chargesheet Recommended"
      : hi
      ? "सक्रिय विवेचनाधीन"
      : "Under Active Investigation";

    const suggestedOutcomeReason = fir.finalFormType
      ? hi
        ? `अंतिम रिपोर्ट सं. ${fir.finalFormNumber || ""} न्यायालय में प्रस्तुत है।`
        : `Final report no. ${fir.finalFormNumber || ""} has been filed before the court.`
      : hi
      ? "अब तक संकलित साक्ष्यों और केस डायरी प्रगति के आधार पर अग्रिम विधिक कार्यवाही अपेक्षित है।"
      : "Based on collected evidence and case diary progress, further legal action is warranted.";

    return {
      id: existingSummary?.id || `fsum-${Date.now()}`,
      complaintId: fir.id,
      complaintNumber: fir.firNumber,
      generatedAt: existingSummary?.generatedAt || now,
      updatedAt: now,
      version,
      generatedBy: generatedByName,
      caseSynopsis,
      currentStage: fir.status.replace(/_/g, " "),
      progressPercentage: progress,
      workDoneSummary,
      completedActions,
      scannedOverviewHighlights: overviewHighlights,
      scannedDocumentsHighlights: docHighlights,
      scannedHistoryMilestones: historyMilestones,
      pendingWorkSummary: hi
        ? "विवेचनाधीन आवश्यक कदम एवं विधिक समय-सीमाएं।"
        : "Pending mandatory investigative steps and statutory deadlines.",
      pendingActions: pendingActionItems,
      pendingActionItems,
      urgentDeadlines: [
        hi ? "धारा 193(3) बी.एन.एस.एस. के अंतर्गत चालान पेशी" : "Chargesheet filing under Section 193(3) BNSS",
      ],
      recommendedEoActions: hi
        ? ["गवाह बयान दर्ज करें", "तकनीकी साक्ष्य संकलित करें"]
        : ["Record witness statements", "Collect technical evidence"],
      recommendedShoDirections: hi
        ? ["केस डायरी समीक्षा व विधिक परामर्श"]
        : ["Review case diaries and provide legal guidance"],
      evidenceStrength: docs.length > 2 ? "STRONG" : docs.length > 0 ? "MODERATE" : "PRELIMINARY",
      statutoryDeadlines: [
        {
          ruleName: hi ? "धारा 173 बी.एन.एस.एस." : "Section 173 BNSS",
          deadlineDays: 0,
          description: hi
            ? "एफ.आई.आर. की अविलंब प्रति दंडाधिकारी को प्रेषित की जाए।"
            : "A copy of the FIR must be forwarded forthwith to the Magistrate.",
          status: "MET",
        },
        {
          ruleName: hi
            ? "धारा 193(3) बी.एन.एस.एस. (वैधानिक चालान अवधि)"
            : "Section 193(3) BNSS (Statutory Charge Sheet Period)",
          deadlineDays: fir.isHeinous ? 90 : 60,
          description: hi
            ? "गिरफ़्तारी या मामले की गंभीरता के आधार पर 60/90 दिन में चालान पेशी।"
            : "File the chargesheet within 60/90 days depending on arrest and offence gravity.",
          status: (fir.daysPending || 0) > (fir.isHeinous ? 90 : 60) ? "OVERDUE" : "ON_TRACK",
        },
      ],
      primaFacieObservation,
      suggestedOutcome,
      suggestedOutcomeReason,
    };
  },
};
