// Bulk IIF-1 FIR import pipeline for PS Chandni Bagh (Haryana Police CMS).
//
// Dry run (default): extract + parse only, print the records for review.
//   node scripts/fir-import/import-firs.mjs --start 1 --count 10
// Apply: copy PDFs into public/documents/fir_chb_<year>/ and insert FirRecord rows.
//   node scripts/fir-import/import-firs.mjs --start 1 --count 10 --apply
//
// English/numeric fields come from the PDF text layer; Hindi free text comes
// from Tesseract OCR (parse-ocr.mjs). Devanagari in the text layer is legacy-
// font garbage and is never trusted for values.
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { extractText, getDocumentProxy } from "unpdf";
import { ocrPdf } from "./ocr-pdf.mjs";
import { parseTextLayer } from "./parse-iif1.mjs";
import { parseOcrText } from "./parse-ocr.mjs";
import {
  loadActiveShoIndex,
  resolveStationSho,
  withSeedShoOwner,
} from "../fir-owner-defaults.mjs";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const full = path.resolve(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx <= 0) continue;
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[key]) process.env[key] = val;
    }
  }
}
loadEnv();

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const hasFlag = flag => process.argv.includes(flag);

const year = Number(argValue("--year") || 2025);
const start = Number(argValue("--start") || 1);
const count = Number(argValue("--count") || 10);
const apply = hasFlag("--apply");
const sourceDir = argValue("--src") || `D:\\PS CH BAGH\\ALL FIR ${year}`;
const ocrCacheRoot = path.resolve(process.cwd(), "tmp", "fir-ocr");

// ---------- source file index ----------
const sourceFiles = fs
  .readdirSync(sourceDir)
  .map(name => {
    const m = name.match(/^FIR NO\s*0*(\d+)\s*[-. ]+\s*(\d{2,4})\.pdf$/i);
    if (!m) return null;
    const num = Number(m[1]);
    const yearPart = Number(m[2]);
    const fileYear = yearPart < 100 ? 2000 + yearPart : yearPart;
    return { num, fileYear, name, fullPath: path.join(sourceDir, name) };
  })
  .filter(Boolean);
const byNumber = new Map(sourceFiles.filter(f => f.fileYear === year).map(f => [f.num, f]));

// ---------- helpers ----------
const nowIso = new Date().toISOString();
const pad4 = n => String(n).padStart(4, "0");

function shortAct(act) {
  if (/BHARATIYA NYAYA/i.test(act)) return "BNS";
  if (/NARCOTIC|NDPS/i.test(act)) return "NDPS ACT";
  if (/POCSO/i.test(act)) return "POCSO ACT";
  if (/ARMS/i.test(act)) return "ARMS ACT";
  if (/EXCISE/i.test(act)) return "EXCISE ACT";
  const m = act.match(/([A-Z][A-Z ]{2,})/);
  return m ? m[1].trim().split(/\s+/).slice(0, 2).join(" ") : act.trim().slice(0, 24);
}

function jsonSafe(value) {
  return JSON.parse(JSON.stringify(value, (_key, item) => {
    if (typeof item !== "string") return item;
    return item.replace(/\u0000/g, "");
  }));
}

function parseAccusedRows(accusedRaw, accusedFatherRaw) {
  return accusedRaw.map((line, index) => {
    let text = line
      .replace(/^[\s|।]+\d{0,2}\.?\s*/, "")
      .replace(/\s+/g, " ")
      .trim();
    // Normalise OCR artefacts for the common "Unknown" pseudo-name.
    text = text.replace(/^Unknown\s*[iIl1]?\b/i, "Unknown1");
    const fatherMarker = text.search(/Father'?s Name/i);
    let name = text;
    let fatherName = accusedFatherRaw[index] || "";
    let address = "";
    if (fatherMarker >= 0) {
      name = text.slice(0, fatherMarker).trim();
      const rest = text.slice(fatherMarker).replace(/Father'?s Name\s*:?\s*/i, "").trim();
      // The father's value ends where the address begins (address marker or a
      // run of place words / a 4+ digit token).
      const addrMatch = rest.match(/(?:\d{1,2}\.\s|[A-Za-z]{4,}[,\s]*[A-Z]{3,}|गांव|मोहल्ला|निवासी|\d{4,})/);
      if (addrMatch && addrMatch.index > 0) {
        fatherName = cleanText(rest.slice(0, addrMatch.index)) || fatherName;
        address = cleanText(rest.slice(addrMatch.index));
      } else {
        fatherName = cleanText(rest) || fatherName;
      }
    } else {
      // No relative column: the address follows the "पता नामालुम" marker in
      // unknown-accused rows.
      const addrSplit = text.match(/^(.*?)\bपता\s*नामालुम\b(.*)$/s);
      if (addrSplit) {
        name = addrSplit[1].trim();
        address = cleanText(`पता नामालुम${addrSplit[2]}`);
      }
    }
    return {
      id: `acc_${index + 1}`,
      name: cleanText(name) || "Unknown",
      fatherName: cleanText(fatherName),
      address,
      isKnown: !/^Unknown/i.test(cleanText(name)),
    };
  });
}

function cleanText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/\s([।,.:,])/g, "$1")
    .trim();
}

function extractPropertyRows(tl, ocr) {
  const descriptions = (ocr.propertyDescriptions || []).join(" ").trim();
  const category = (ocr.propertyCategory || "").trim();
  if (!category && !descriptions) return [];
  const block = sliceText(tl.raw, /Propertty Category|Particulars of properties/, /Total value of property/);
  const amounts = [...block.matchAll(/([\d,]+\.\d{2})/g)].map(m => m[1]);
  const value = amounts.length
    ? Number(amounts[amounts.length - 1].replace(/,/g, ""))
    : (tl.totalPropertyEstimatedValue ?? null);
  return [{
    id: "prop_1",
    srNo: 1,
    propertyCategory: category,
    propertyType: "",
    description: descriptions,
    estimatedValue: value,
  }];
}

function sliceText(text, startRe, endRe) {
  const start = text.search(startRe);
  if (start < 0) return "";
  const rest = text.slice(start);
  const end = rest.slice(10).search(endRe);
  return end > 0 ? rest.slice(0, end + 10) : rest;
}

// ---------- record builder ----------
function buildRecord(num, tl, ocr, sourceFile) {
  const num4 = pad4(num);
  const firId = `fir_pnp_cb_${year}_${num4}`;
  const firNumber = `FIR/${num4}/${year}`;
  const firDate = tl.firDate;
  const firTime = tl.firTime || "";
  const actsList = tl.actsAndSectionsList || [];
  // The form repeats the same act across rows; merge their sections so the
  // summary reads "BNS: 109(1), 115, 190" instead of repeating the act.
  const mergedActs = [];
  for (const entry of actsList) {
    const prev = mergedActs.find(x => x.act.toUpperCase() === entry.act.toUpperCase());
    if (prev) {
      prev.sections = [prev.sections, entry.sections].filter(Boolean).join(", ");
    } else {
      mergedActs.push({ ...entry });
    }
  }
  const actsAndSections = mergedActs
    .map(e => (e.sections ? `${shortAct(e.act)}: ${e.sections}` : shortAct(e.act)))
    .join("; ");
  const categoryDisplay = mergedActs
    .map(e => `${shortAct(e.act)}${e.sections ? ` ${e.sections}` : ""}`)
    .join(", ");
  const bnsSections = mergedActs
    .filter(e => /BNS|BHARATIYA NYAYA/i.test(e.act))
    .flatMap(e => e.sections.split(/\s*,\s*/))
    .filter(Boolean);

  const accused = parseAccusedRows(ocr.accusedRaw || [], ocr.accusedFatherRaw || []);
  // No parsed accused rows means the form listed unknown persons only.
  const unknownAccused = accused.length === 0 || accused.every(a => !a.isKnown);

  const properties = extractPropertyRows(tl, ocr);
  const totalPropertyEstimatedValue = properties.length
    ? (tl.totalPropertyEstimatedValue ?? null)
    : null;

  const gdDate = (tl.gdEntryDateTime || "").split(" ")[0] || "";
  const gdTime = (tl.gdEntryDateTime || "").split(" ")[1] || "";
  const daysPending = firDate
    ? Math.max(0, Math.floor((Date.now() - new Date(firDate).getTime()) / 86400000))
    : 0;

  const timeline = [];
  if (tl.incidentDateFrom) {
    timeline.push({
      id: `tl_${firId}_01`,
      firId,
      date: [tl.incidentDateFrom, tl.incidentTimeFrom].filter(Boolean).join(" "),
      stage: "OCCURRENCE",
      title: "Incident occurrence (as recorded in IIF-1)",
      description: [
        ocr.incidentPlace || "",
        tl.incidentDirectionFromPs ? `Direction from P.S.: ${tl.incidentDirectionFromPs}` : "",
        tl.incidentDistanceFromPsKm ? `Distance: ${tl.incidentDistanceFromPsKm} Km` : "",
      ].filter(Boolean).join(" — "),
      actor: "",
    });
  }
  if (tl.infoReceivedDate) {
    timeline.push({
      id: `tl_${firId}_02`,
      firId,
      date: [tl.infoReceivedDate, tl.infoReceivedTime].filter(Boolean).join(" "),
      stage: "INFORMATION_RECEIVED",
      title: "Information received at police station",
      description: "As per item 3(b) of the IIF-1 form.",
      actor: "PS Chandni Bagh Panipat",
    });
  }
  if (firDate) {
    timeline.push({
      id: `tl_${firId}_03`,
      firId,
      date: [firDate, firTime].filter(Boolean).join(" "),
      stage: "FIR_REGISTERED",
      title: `FIR ${firNumber} registered`,
      description: tl.gdEntryNumber
        ? `Registered on the GD (Roznamcha) entry no. ${tl.gdEntryNumber}.`
        : "Registered at PS Chandni Bagh.",
      actor: "PS Chandni Bagh Panipat",
    });
  }
  if (tl.ioDirected && tl.ioName) {
    timeline.push({
      id: `tl_${firId}_04`,
      firId,
      date: [firDate, firTime].filter(Boolean).join(" "),
      stage: "ASSIGNMENT",
      title: `IO directed in IIF-1: ${tl.ioName}${tl.ioRank ? ` (${tl.ioRank})` : ""}${tl.ioNumber ? `, No. ${tl.ioNumber}` : ""}`,
      description: "Recorded from the FIR form's action-taken section. IO assignment in CMS is pending and to be done by the police station.",
      actor: tl.ioName,
    });
  }

  const fileName = `FIR_${num4}_${year}.pdf`;
  const fileUrl = `/documents/fir_chb_${year}/${fileName}`;
  const payload = jsonSafe({
    id: firId,
    firNumber,
    firYear: year,
    firDate,
    firTime,
    policeStation: "PS Chandni Bagh Panipat",
    district: "Panipat",
    state: "Haryana",
    status: "UNDER_INVESTIGATION",
    mainStatus: "Not Assigned",
    trackingState: "PART_A_FRESH",
    category: "OTHER_GENERAL",
    categoryDisplay: categoryDisplay || "IIF-1 import",
    priority: "NORMAL",
    typeOfInformation: tl.typeOfInformation || "WRITTEN",
    actsAndSections: actsAndSections || "",
    actsAndSectionsList: actsList,
    bnsSections,
    occurrencesList: [{
      id: `occ_${firId}_1`,
      srNo: 1,
      day: tl.incidentDay || "",
      dateFrom: tl.incidentDateFrom || "",
      dateTo: tl.incidentDateTo || "",
      timePeriod: tl.incidentTimePeriod || "",
      timeFrom: tl.incidentTimeFrom || "",
      timeTo: tl.incidentTimeTo || "",
      directionFromPs: tl.incidentDirectionFromPs || "",
      distanceFromPsKm: tl.incidentDistanceFromPsKm || "",
      address: ocr.incidentPlace || "",
      beatNumber: tl.beatNumber || "",
    }],
    infoReceivedDate: tl.infoReceivedDate || "",
    infoReceivedTime: tl.infoReceivedTime || "",
    gdNumber: tl.gdEntryNumber || "",
    gdDate,
    gdTime,
    gdEntryNumber: tl.gdEntryNumber || "",
    gdEntryDateTime: tl.gdEntryDateTime || "",
    incidentDateFrom: tl.incidentDateFrom || firDate || "",
    incidentDateTo: tl.incidentDateTo || "",
    incidentTimeFrom: tl.incidentTimeFrom || "",
    incidentTimeTo: tl.incidentTimeTo || "",
    incidentDay: tl.incidentDay || "",
    incidentTimePeriod: tl.incidentTimePeriod || "",
    incidentPlace: ocr.incidentPlace || "",
    incidentLandmark: "",
    distanceFromPs: tl.incidentDistanceFromPsKm ? `${tl.incidentDistanceFromPsKm} Km` : "",
    beatNumber: tl.beatNumber || "",
    isPlaceOutsidePs: Boolean(tl.isPlaceOutsidePs),

    complainantName: ocr.complainantName || "",
    complainantFatherSpouse: ocr.complainantFatherSpouse || "",
    complainantGender: "",
    complainantMobile: tl.complainantMobile || "",
    complainantUid: tl.complainantUid || "",
    complainantYearOfBirth: tl.complainantYearOfBirth || ocr.complainantYearOfBirth || "",
    complainantNationality: tl.complainantNationality || ocr.complainantNationality || "INDIA",
    complainantPresentAddress: ocr.presentAddress || "",
    complainantPermanentAddress: ocr.permanentAddress || "",
    complainantAddress: ocr.presentAddress || "",
    complainantCity: "",
    complainantDistrict: "Panipat",
    complainantState: "Haryana",
    complainantCountry: "India",

    incidentDetails: ocr.incidentDetails || "",
    firContentText: ocr.incidentDetails || "",
    delayReason: ocr.delayReason || "",
    reasonsForDelay: ocr.delayReason || "",

    accusedTypeSelected: unknownAccused ? "Unknown / Seen" : "Known",
    isAccusedKnown: !unknownAccused,
    accusedList: accused,

    propertiesList: properties,
    totalPropertyEstimatedValue,

    registeredBy: tl.signingOfficerName || "PS Chandni Bagh Panipat",
    daysPending,
    timeline,
    documents: [{
      id: `doc_${firId}_iif1`,
      firId,
      title: `FIR ${firNumber} — IIF-1 original`,
      fileName,
      category: "FIR",
      uploadedBy: "IIF-1 Import",
      uploadedAt: nowIso,
      fileUrl,
      fileSize: `${Math.max(1, Math.round(sourceFile.size / 1024))} KB`,
    }],
    reports: [],
    caseDiaries: [],
    auditTrail: [{
      id: `audit_${firId}_import`,
      firId,
      timestamp: nowIso,
      action: "IMPORTED_IIF1",
      officerName: "System Import",
      role: "SYSTEM",
      details: `Imported from ${sourceFile.name} via the fir-import pipeline (text layer + OCR).`,
    }],
    persistenceVersion: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
    _sourceFile: sourceFile.name,
    _ocr: {
      complainantName: ocr.complainantName || "",
      father: ocr.complainantFatherSpouse || "",
    },
  });
  return payload;
}

// ---------- main ----------
const prisma = new PrismaClient();
// Imported FIRs default to the station SHO as owner (normal creator edit flow).
const shoIndex = await loadActiveShoIndex(prisma);
const results = [];
try {
  for (let num = start; num < start + count; num += 1) {
    const sourceFile = byNumber.get(num);
    if (!sourceFile) {
      results.push({ num, state: "MISSING" });
      console.log(`[${num}] MISSING — no PDF for FIR ${pad4(num)}/${year}`);
      continue;
    }
    const stat = fs.statSync(sourceFile.fullPath);
    sourceFile.size = stat.size;

    const buffer = fs.readFileSync(sourceFile.fullPath);
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    const tl = parseTextLayer(text);

    const ocrOut = await ocrPdf(
      sourceFile.fullPath,
      path.join(ocrCacheRoot, `${year}_${pad4(num)}`),
      { quiet: true, reuse: !hasFlag("--fresh") },
    );
    const ocr = parseOcrText(ocrOut.ocrText);

    // Cross-checks against the filename expectation.
    if (tl.firNumber && Number(tl.firNumber) !== num) {
      tl.warnings.push(`PDF FIR number ${tl.firNumber} != expected ${num}`);
    }
    if (tl.year && Number(tl.year) !== year) {
      tl.warnings.push(`PDF year ${tl.year} != expected ${year}`);
    }

    const record = buildRecord(num, tl, ocr, { ...sourceFile, size: stat.size });
    if (tl.raw) delete tl.raw;
    const warnings = [...tl.warnings, ...ocr.warnings];
    results.push({ num, state: "PARSED", record, warnings });
    if (!apply) {
      console.log(`\n===== FIR ${pad4(num)}/${year} (${sourceFile.name}) =====`);
      console.log(JSON.stringify({ ...record, warnings }, null, 2));
    } else {
      // Duplicate check by payload identity (flag, never overwrite).
      const existing = await prisma.$queryRaw`
        SELECT id FROM "FirRecord"
        WHERE payload->>'firNumber' = ${record.firNumber}
          AND payload->>'firYear' = ${String(year)}
          AND payload->>'policeStation' = ${record.policeStation}
        LIMIT 1`;
      if (existing.length > 0) {
        results[results.length - 1].state = "DUPLICATE";
        console.log(`[${num}] DUPLICATE — already stored as ${existing[0].id}; skipped.`);
        continue;
      }
      const docDir = path.resolve(process.cwd(), "public", "documents", `fir_chb_${year}`);
      fs.mkdirSync(docDir, { recursive: true });
      const destPdf = path.join(docDir, `FIR_${pad4(num)}_${year}.pdf`);
      fs.copyFileSync(sourceFile.fullPath, destPdf);

      const posRows = await prisma.$queryRaw`
        SELECT COALESCE(MAX(position), 0)::bigint AS max_pos FROM "FirRecord"`;
      const nextPos = BigInt(posRows[0]?.max_pos ?? 0) + 1n;
      const owned = withSeedShoOwner(record, resolveStationSho(shoIndex, record.policeStation), {
        recordId: record.id,
        force: true,
      }).payload;
      try {
        await prisma.$executeRaw`
          INSERT INTO "FirRecord" (id, position, payload, district, "policeStation", "registrationNumber", "registrationYear", "registrationDate", status)
          VALUES (${record.id}, ${nextPos}, ${JSON.stringify(owned)}::jsonb, ${record.district}, ${record.policeStation}, ${pad4(num)}, ${String(year)}, ${record.firDate}, ${record.status})`;
        console.log(`[${num}] IMPORTED → ${record.id} (${record.firNumber})`);
      } catch (error) {
        results[results.length - 1].state = "ERROR";
        results[results.length - 1].error = String(error?.message || error).slice(0, 300);
        console.log(`[${num}] INSERT FAILED: ${String(error?.message || error).split("\n")[0]}`);
        continue;
      }
    }
  }

  if (apply) {
    const summary = results.reduce((acc, r) => { acc[r.state] = (acc[r.state] || 0) + 1; return acc; }, {});
    console.log("\n=== SUMMARY ===");
    console.log(JSON.stringify(summary));
  } else {
    console.log("\n=== DRY RUN COMPLETE (no DB writes, no files copied) ===");
    console.log(`parsed: ${results.filter(r => r.state === "PARSED").length}, missing: ${results.filter(r => r.state === "MISSING").length}`);
    const flagged = results.filter(r => r.warnings?.length);
    if (flagged.length) {
      console.log("warnings:");
      for (const r of flagged) console.log(`  FIR ${pad4(r.num)}: ${r.warnings.join(" | ")}`);
    }
  }
} finally {
  await prisma.$disconnect();
}
