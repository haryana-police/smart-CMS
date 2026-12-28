import { processingAIAvailable, PROCESSING_MODEL, processWithAI } from "@/lib/geminiProcessing";
import { apiAccess } from "@/lib/apiSecurity";
import { NextRequest, NextResponse } from "next/server";


export async function POST(req: NextRequest) {
  const apiUser = await apiAccess(req); if (apiUser instanceof Response) return apiUser;

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const documentTitle = (formData.get("title") as string) || "";
    const fallbackText = (formData.get("text") as string) || "";

    if (!file && !fallbackText && !documentTitle) {
      return NextResponse.json(
        { error: "No document file or text was provided." },
        { status: 400 }
      );
    }

    const fileName = file?.name || documentTitle || "Legal_Document.pdf";
    const baseName = fileName.replace(/\.[^/.]+$/, "").replace(/_/g, " ");

    const prompt = `You are an elite Indian Legal Scholar, Legislative Drafter & Bare Act Analyzer for Haryana Police.
Your task is to analyze the uploaded legal document/Act/Notification/Order/Rules and extract ALL legal particulars, chapters, sections, and 100% exact word-by-word VERBATIM TEXT automatically.

The user's given title/filename: "${documentTitle || fileName}".

INSTRUCTIONS:
1. Determine the accurate official title of this Act or document (e.g. "The Protection of Children from Sexual Offences Act, 2012", "The Motor Vehicles Act, 1988", "Haryana Police Standing Order on Electronic FIR", etc.).
2. Extract the standard short name (e.g. "POCSO Act, 2012", "MV Act, 1988").
3. Extract or infer the Act / Gazette Number (e.g. "Act No. 32 of 2012", "Gazette Notification No. 12/2024").
4. Extract Enactment Date and Effective / In-force date.
5. Classify the Law Category into strictly one of:
   - "CRIMINAL_CODE" (Substantive Criminal Law)
   - "PROCEDURAL_CODE" (Criminal Procedure Code)
   - "EVIDENCE_CODE" (Evidence Law)
   - "SPECIAL_ACT" (Special & Local Laws, Arms, NDPS, POCSO, Traffic, etc.)
   - "ECONOMIC_PROPERTY" (Financial, Benami, Corruption, Cyber)
   - "POLICE_RULES" (Police Regulations, Standing Orders, Manuals)
   - "OTHER" (Government Notifications, Circulars)
6. Provide a user-friendly category label (e.g. "Child Protection & Special Law", "Road Safety & Motor Vehicles", etc.).
7. Extract the total number of sections and chapters found.
8. Provide a comprehensive legal description & statutory overview.
9. VERBATIM PREAMBLE (शब्द-ब-शब्द मूल प्रस्तावना): Extract the exact Gazette preamble, enacting clause ("BE it enacted by Parliament in the... Year of the Republic of India as follows:—"), and preliminary provisions.
10. VERBATIM TEXT (100% EXACT WORD-BY-WORD HU-BA-HU TEXT):
    Extract the complete word-by-word text of the document, sections, and rules without omitting words, summarizing, or shortening.
11. ARRANGEMENT OF CHAPTERS: Array of { "chapterNumber": "Chapter I", "title": "Preliminary", "sectionsRange": "Sec 1 - 5" }.
12. KEY SECTIONS & PROVISIONS: Extract detailed array of sections found in the document with:
    - sectionNumber: string (e.g. "3", "5(1)", "184")
    - title: string (e.g. "Punishment for aggravated sexual assault")
    - chapter?: string (e.g. "Chapter II")
    - description: string (summary explanation)
    - verbatimText: string (EXACT word-by-word statutory text of this section as enacted)
    - punishment?: string (e.g. "Rigorous imprisonment not less than 20 years to Life, and fine")
    - cognizable?: "Cognizable" | "Non-cognizable"
    - bailable?: "Bailable" | "Non-bailable"
    - triableBy?: string (e.g. "Special Court", "Court of Session", "Any Magistrate")

Return ONLY a valid, parseable JSON object matching this schema without markdown fences:
{
  "title": "Full Official Act Title",
  "shortName": "Short Name",
  "actNumber": "Act No. ...",
  "enactmentDate": "DD Month YYYY",
  "effectiveDate": "DD Month YYYY or In Force",
  "category": "SPECIAL_ACT",
  "categoryLabel": "Special & Local Law",
  "totalSections": 46,
  "totalChapters": 6,
  "description": "Comprehensive legal scope and overview...",
  "preambleVerbatim": "THE ... ACT ... BE it enacted by Parliament...",
  "verbatimText": "Full verbatim word-by-word text of document...",
  "chapters": [
    { "chapterNumber": "Chapter I", "title": "Preliminary", "sectionsRange": "Sec 1 - 2" }
  ],
  "keySections": [
    {
      "sectionNumber": "1",
      "title": "Short title, extent and commencement",
      "chapter": "Chapter I",
      "description": "Title and jurisdiction...",
      "verbatimText": "1. (1) This Act may be called...",
      "punishment": "",
      "cognizable": "Non-cognizable",
      "bailable": "Bailable",
      "triableBy": "Magistrate"
    }
  ]
}`;

    // If AI processing is configured, invoke AI document analysis
  if (await processingAIAvailable()) {
      let contents: any[] = [];

      if (file) {
        let mimeType = file.type || "";
        const lowerName = file.name.toLowerCase();
        if (!mimeType || mimeType === "application/octet-stream") {
          if (lowerName.endsWith(".pdf")) mimeType = "application/pdf";
          else if (lowerName.endsWith(".png")) mimeType = "image/png";
          else if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) mimeType = "image/jpeg";
          else if (lowerName.endsWith(".webp")) mimeType = "image/webp";
          else if (lowerName.endsWith(".txt")) mimeType = "text/plain";
          else mimeType = "application/pdf";
        }

        const buffer = Buffer.from(await file.arrayBuffer());
        const base64Data = buffer.toString("base64");

        contents = [
          {
            role: "user",
            parts: [
              { text: prompt },
              {
                inline_data: {
                  mime_type: mimeType,
                  data: base64Data,
                },
              },
              {
                text: `Document Name: "${fileName}". Extract all fields, sections, and word-by-word verbatim text into JSON.`,
              },
            ],
          },
        ];
      } else {
        contents = [
          {
            role: "user",
            parts: [
              { text: prompt },
              {
                text: `Document text content:\n${fallbackText}`,
              },
            ],
          },
        ];
      }

      try {
        const parsed = JSON.parse(await processWithAI(contents[0].parts, { json: true }));
        return NextResponse.json({ success: true, modelUsed: PROCESSING_MODEL, actData: parsed });
      } catch (error) {
        console.warn("AI document processing failed:", error instanceof Error ? error.message : "Unknown error");
      }
    }

    return NextResponse.json({success:false,error:"Document analysis is unavailable. No legal provisions were extracted. Retry or enter verified source text manually."}, {status:503});
  } catch (error: any) {
    console.error("Error processing document:", error);
    return NextResponse.json(
      { error: error?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
