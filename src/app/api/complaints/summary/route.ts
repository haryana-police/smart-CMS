import { processingAIAvailable, PROCESSING_MODEL, processWithAI } from "@/lib/geminiProcessing";
import { apiAccess } from "@/lib/apiSecurity";
import { NextRequest, NextResponse } from "next/server";
import { ComplaintItem, InvestigationSummaryReport } from "@/types";
import { ComplaintSummaryService } from "@/services/complaintSummaryService";
import { readComplaints } from "@/services/complaintRepository";
import { savedCaseEvidence } from "@/services/savedCaseEvidence";
import { canViewComplaint } from "@/utils/complaintPermissions";


export async function POST(req: NextRequest) {
  const apiUser = await apiAccess(req); if (apiUser instanceof Response) return apiUser;

  try {
    const body = await req.json();
    const { complaint: input, existingSummary, generatedByName, language: reqLang } = body as {
      complaint: ComplaintItem;
      existingSummary?: InvestigationSummaryReport;
      generatedByName?: string;
      language?: "en" | "hi";
    };
    const language: "en" | "hi" = reqLang === "hi" ? "hi" : "en";

    if (!input?.id) {
      return NextResponse.json({ error: "Complaint data is required" }, { status: 400 });
    }
    const complaint = (await readComplaints()).find(record => record.id === input.id && canViewComplaint(apiUser, record).allowed);
    if (!complaint) return NextResponse.json({ error: "Saved complaint not found or access denied." }, { status: 404 });

    // Baseline structured summary
    const baseSummary = ComplaintSummaryService.buildLocalSummary(
      complaint,
      existingSummary,
      generatedByName || "CMS Intelligence Engine",
      language
    );

  if (await processingAIAvailable()) {
      const evidence = JSON.stringify(await savedCaseEvidence([complaint.id], apiUser));
      const langRule =
        language === "hi"
          ? "MANDATORY LANGUAGE RULE: Write EVERY value in the JSON output EXCLUSIVELY in formal official police Hindi (देवनागरी लिपि). Do NOT write English sentences, do NOT write Hinglish, and do NOT add English translations in brackets. Keep only FIR/Complaint numbers, dates, phone numbers, proper names, and statutory section codes (e.g. 318(4) BNS) as-is."
          : "MANDATORY LANGUAGE RULE: Write EVERY value in the JSON output EXCLUSIVELY in formal official police English. Do NOT include any Hindi/Devanagari words, Hinglish phrases, or Hindi translations in brackets. Keep proper names, addresses, and statutory section codes as-is.";
      const missingPhrase =
        language === "hi" ? "दस्तावेज़ / रिकॉर्ड में उल्लेख नहीं" : "Not Found on Record";
      const prompt = `${langRule}

This is a criminal case file of Haryana Police. Read it thoroughly and considering the law (BNS 2023 / BNSS 2023 & relevant Acts), produce the following:

1. Brief facts and modus operandi (core story, not minute facts) -> put in "executiveSynopsis"
2. Investigation already done by police -> put in "kitnaKaamHuaHai"
3. Investigation required to be done by police -> put in "kyaBaakiHai"
4. Interrogation questions to be asked from complainant and accused -> put in "interrogationQuestionsComplainant" (array) and "interrogationQuestionsAccused" (array)
5. Proofs to be taken from complainant and accused -> put in "proofsFromComplainant" (array) and "proofsFromAccused" (array)

Also provide a brief legal assessment in "primaFacieObservation".

STRICT ANTI-FABRICATION RULE:
- Base factual claims (sections 1 and 2) strictly on the verified facts, documents, and timeline events provided below; separate allegations from confirmed records.
- If any detail is missing (e.g. mobile number not in document, no documents attached, no spot visit, no EO assigned), explicitly write "${missingPhrase}".
- For sections 3, 4 and 5, give practical, law-compliant investigative steps, targeted interrogation questions, and relevant proofs tailored strictly to this case's facts.

COMPLAINT OVERVIEW:
- Complaint Number: ${complaint.complaintNumber}
- Complainant: ${complaint.complainantName} (${complaint.complainantRelationType || ""} ${complaint.complainantRelativeName || ""})
- Complainant Mobile: ${complaint.complainantMobile}
- Complainant Address: ${complaint.complainantAddress}, ${complaint.complainantCity}, ${complaint.complainantDistrict}
- Accused: ${complaint.accusedList?.map(a => a.name).join(", ") || "Unknown"}
- Category: ${complaint.categoryDisplay || complaint.category}
- Incident Place: ${complaint.incidentPlace}
- Incident Date: ${complaint.incidentDate}
- Description & Allegations: ${complaint.complaintDescription || complaint.incidentDetails}
- Assigned Officer: ${complaint.assignedEoName || "Unassigned"}
- Current Status: ${complaint.status}
- Days Pending: ${complaint.daysPending || 0} days

DOCUMENTS & EVIDENCE ATTACHMENTS:
${complaint.attachments?.map((a, i) => `${i + 1}. ${a.name} (${a.category}) - ${a.description || "Uploaded evidence"}`).join("\n") || "No external attachments"}

SAVED PROCESSED EVIDENCE:
${evidence}

HISTORY & TIMELINE:
${complaint.timeline?.map((t, i) => `${i + 1}. [${t.timestamp}] ${t.title} by ${t.officerName}: ${t.description || ""}`).join("\n") || "Registration on record"}

${langRule}

Return ONLY a valid JSON object matching this schema:
{
  "executiveSynopsis": "...",
  "kitnaKaamHuaHai": "...",
  "kyaBaakiHai": "...",
  "primaFacieObservation": "...",
  "interrogationQuestionsComplainant": ["..."],
  "interrogationQuestionsAccused": ["..."],
  "proofsFromComplainant": ["..."],
  "proofsFromAccused": ["..."]
}`;

      try {
        if (prompt.length > 600000) throw new Error("Summary source too large");
        const parsed = JSON.parse(await processWithAI([{ text: prompt }], { json: true }));
        if (typeof parsed.executiveSynopsis === "string" && parsed.executiveSynopsis.trim()) baseSummary.caseSynopsis = parsed.executiveSynopsis;
        if (typeof parsed.kitnaKaamHuaHai === "string" && parsed.kitnaKaamHuaHai.trim()) baseSummary.workDoneSummary = parsed.kitnaKaamHuaHai;
        if (typeof parsed.kyaBaakiHai === "string" && parsed.kyaBaakiHai.trim()) baseSummary.pendingWorkSummary = parsed.kyaBaakiHai;
        if (typeof parsed.primaFacieObservation === "string" && parsed.primaFacieObservation.trim()) baseSummary.primaFacieObservation = parsed.primaFacieObservation;
        const asList = (v: unknown) => Array.isArray(v) ? v.map(x => String(x || "").trim()).filter(Boolean) : [];
        const qComp = asList(parsed.interrogationQuestionsComplainant);
        const qAcc = asList(parsed.interrogationQuestionsAccused);
        const pComp = asList(parsed.proofsFromComplainant);
        const pAcc = asList(parsed.proofsFromAccused);
        if (qComp.length) baseSummary.interrogationQuestionsComplainant = qComp;
        if (qAcc.length) baseSummary.interrogationQuestionsAccused = qAcc;
        if (pComp.length) baseSummary.proofsFromComplainant = pComp;
        if (pAcc.length) baseSummary.proofsFromAccused = pAcc;
        baseSummary.generatedBy = `OpenRouter (${PROCESSING_MODEL}) & CMS Intelligence`;
      } catch {
        // The locally generated summary remains available if the provider fails.
      }
    }

    return NextResponse.json({ summary: baseSummary });
  } catch (err: any) {
    console.error("Error generating investigation summary:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to generate investigation summary" },
      { status: 500 }
    );
  }
}
