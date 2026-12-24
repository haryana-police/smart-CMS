// Import the Chandni Bagh 2024 FIRs that are still missing from the register.
//
// The source is the official station folder "ALL FIR 2024" (extracted to
// tmp/fir-2024-gap). The register already holds 1-167 and 202-932; this script
// targets whatever numbers are absent from "FirRecord" for PS Chandni Bagh in
// 2024 (currently 14 and 168-201) plus the ZERO FIR of 17.07.2024.
//
//   node scripts/fir-import/import-missing-2024.mjs            # dry run
//   node scripts/fir-import/import-missing-2024.mjs --apply    # copy PDFs + insert rows
//
// Text layer (unpdf) supplies the English/numeric fields; the Hindi free text
// comes from Tesseract OCR of the page images (tesseract.js, rendered by
// scripts/fir-import/render-pages.py at 300 dpi). Records keep the same shape as
// the earlier Chandni Bagh 2024 import so the register, UI and documents behave
// identically.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { extractText, getDocumentProxy } from "unpdf";
import { createWorker } from "tesseract.js";
import { parseTextLayer, ddmmYYYYToISO } from "./parse-iif1.mjs";
import { parseOcrText } from "./parse-ocr.mjs";
import {
  loadActiveShoIndex,
  loadUserIdSet,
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
      const value = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[key]) process.env[key] = value;
    }
  }
}
loadEnv();

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const hasFlag = (flag) => process.argv.includes(flag);

const year = Number(argValue("--year") || 2024);
const apply = hasFlag("--apply");
const fresh = hasFlag("--fresh");
const srcDir = path.resolve(argValue("--src") || path.join(process.cwd(), "tmp", "fir-2024-gap"));
const ocrRoot = path.resolve(process.cwd(), "tmp", "fir-ocr-2024");
const publicDir = path.resolve(process.cwd(), "public", "uploads", "fir");
// New rows are appended to the shared DB-only FIR seed so a fresh install gets
// them through `npm run db:load-missing-firs`.
const seedFile = path.resolve(process.cwd(), "prisma", "firs-missing-cbg-cyber-ind29-seed.json");
const onlyNumbers = argValue("--only")
  ? new Set(argValue("--only").split(",").map((n) => Number(n.trim())).filter(Number.isFinite))
  : null;

const pad4 = (n) => String(n).padStart(4, "0");
const nowIso = new Date().toISOString();
const STATION_NAME = "PS Chandni Bagh Panipat";
const STATION_CODE = "HAR-PNP-CBG";
const STATION_KEY = "ps_pnp_chandni_bagh";
const DISTRICT_KEY = "dst_pnp_01";
const DISTRICT_COLUMN = "PANIPAT";

function clean(value) {
  return String(value || "").replace(/\s+/g, " ").replace(/\s([।,.:,])/g, "$1").trim();
}

/** OCR artifacts specific to the address/place fields. */
function cleanPlace(value) {
  return clean(value)
    .replace(/\s*\(?[cC2]\)?\s*In case[\s\S]*$/i, "")
    .replace(/[,\s]*\(?[cC2]\)?\s*$/, "")
    .replace(/[,\s]+$/, "");
}
function cleanAddress(value) {
  return clean(value)
    .replace(/\s+\d\s*[A-Za-z]?$/, "")
    .replace(/\s*\([^)]*$/, "")
    .replace(/[,\s]+$/, "");
}

function normalizePhone(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

/** OCR of the "Name (नाम)" cell often carries a leading row marker or belt no. */
function cleanPersonName(value) {
  return clean(value)
    .replace(/^[\d\]\[().\s]+/, "")
    .replace(/\s+\d{1,3}$/, "")
    .trim();
}

function isoToDMY(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}
function dateTimeDisplay(iso, time) {
  const dmy = isoToDMY(iso);
  return dmy ? `${dmy} ${time || ""}`.trim() : "";
}
function gdDateTimeDisplay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}:\d{2})$/.exec(String(value || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : "";
}

/**
 * The form's item-2 table arrives as [{ act: "IPC 1860 148", sections: "" }] or
 * already split ({ act: "IPC 1860", sections: "148, 149" }). Normalise to
 * { act, sections[] } so the register shows "148, 149 IPC 1860" like the rest
 * of the Chandni Bagh import.
 */
function normalizeActs(actsList) {
  const groups = new Map();
  for (const entry of actsList || []) {
    let act = clean(entry.act || "");
    let rawSections = clean(entry.sections || "");
    if (!rawSections) {
      // Act years include 1860 (IPC) and 1800s acts, so accept any 4-digit year.
      const byYear = act.match(/^(.+?\b\d{4})\s+([0-9][0-9A-Za-z()\-,\s/.]*)$/);
      const byAct = byYear ? null : act.match(/^(.+?\b(?:ACT|SANHITA|ADHINIYAM))\s+([0-9].*)$/i);
      const split = byYear || byAct;
      if (split) {
        act = clean(split[1]);
        rawSections = clean(split[2]);
      }
    }
    if (!act) continue;
    const sections = rawSections
      .split(/\s*,\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!sections.length) {
      if (!groups.has(act)) groups.set(act, []);
      continue;
    }
    if (!groups.has(act)) groups.set(act, []);
    for (const section of sections) {
      if (!groups.get(act).includes(section)) groups.get(act).push(section);
    }
  }
  return [...groups.entries()].map(([act, sections]) => ({
    act,
    sections,
    label: sections.length ? `${sections.join(", ")} ${act}` : act,
  }));
}

function buildActs(actsList) {
  const groups = normalizeActs(actsList);
  const list = groups.flatMap((group) =>
    group.sections.length ? group.sections.map((section) => `${section} ${group.act}`) : [group.act]
  );
  const actsAndSections = groups
    .map((group) => (group.sections.length ? `${group.sections.join(", ")} ${group.act}` : group.act))
    .join(", ");
  const majorAct = groups[0]?.act || "";
  const bnsSections = groups
    .filter((group) => /BNS|BHARATIYA NYAYA/i.test(group.act))
    .flatMap((group) => group.sections);
  return { actsAndSections, actsAndSectionsList: list, majorAct, bnsSections };
}

function accusedFromOcr(ocr, num) {
  const names = [];
  for (const raw of [...(ocr.accusedNamesRaw || []), ...(ocr.accusedRaw || [])]) {
    let name = clean(String(raw || "").replace(/Father'?s Name\s*:?\s*.*$/i, ""));
    name = name.split(/(?:\bपता\b|Address|Father'?s Name)/i)[0].trim();
    name = name.replace(/^[\s|।]+\d{0,2}\.?\s*/, "").replace(/^Unknown\s*[iIl1]?\b/i, "Unknown");
    if (!name || name.length > 60) continue;
    if (/अज्ञात|नामलुम|नामालुम|unknown|पता|लड़के|CHANDNIBAGH|PANIPAT|HARYANA/i.test(name)) continue;
    if (!/[A-Za-z\u0900-\u097F]{2,}/.test(name)) continue;
    if (!names.includes(name)) names.push(name);
  }
  return names.map((name, index) => ({
    id: `acc_${num}_${index + 1}`,
    age: null,
    name,
    status: "UNKNOWN",
    address: "",
  }));
}

/** Build the row in the same 55-key shape as the earlier Chandni Bagh 2024 import. */
function buildPayload(num, tl, ocr, sourceFile, size, year) {
  const num4 = pad4(num);
  const id = `FIR-HAR-PNP-CBG-${year}-${num4}`;
  const firNumber = `FIR/${num4}/${year}`;
  const acts = buildActs(tl.actsAndSectionsList);
  const accused = accusedFromOcr(ocr, num);
  const narrative = clean(ocr.incidentDetails || "");
  const firDate = tl.firDate || "";
  const firTime = tl.firTime || "";
  const incidentPlace = cleanPlace(ocr.incidentPlace || "");
  const complaintAddress = cleanAddress(ocr.presentAddress || "");
  const fileName = `FIR_${num4}_${year}.pdf`;
  const url = `/uploads/fir/${id}.pdf`;
  const mobile = normalizePhone(tl.complainantMobile || "");
  const incidentDateFrom = tl.incidentDateFrom || firDate;
  const incidentDateTo = tl.incidentDateTo || incidentDateFrom;
  const occurrenceFrom = incidentDateFrom;
  const occurrenceTo = incidentDateTo;

  return {
    id,
    state: "Haryana",
    status: "UNDER_INVESTIGATION",
    unitId: STATION_CODE,
    firDate,
    firTime,
    firYear: year,
    reports: [],
    category: "OTHER_GENERAL",
    district: DISTRICT_KEY,
    gdNumber: tl.gdEntryNumber || "",
    majorAct: acts.majorAct,
    priority: "NORMAL",
    timeline: [],
    createdAt: nowIso,
    updatedAt: nowIso,
    documents: [{
      id: `doc-iif1-${year}-${num}`,
      url,
      type: "IIF-I",
      title: `I.I.F.-I (First Information Report) - ${firNumber}`,
      status: "VERIFIED",
      dataUrl: url,
      fileUrl: url,
      category: "CMS_IIF1",
      fileName: sourceFile.name,
      fileSize: `${Math.max(1, Math.round(size / 1024))} KB`,
      fileType: "application/pdf",
      mimeType: "application/pdf",
      uploadedAt: nowIso,
      uploadedBy: "Chandni Bagh 2024 import",
    }],
    firNumber,
    auditTrail: [{
      id: `audit_${Date.now()}_${num}`,
      role: "SYSTEM",
      firId: id,
      action: "FIR_IMPORTED",
      details: `Imported from the official Chandni Bagh 2024 FIR PDF (${sourceFile.name}).`,
      timestamp: nowIso,
      officerName: "CMS Import",
    }],
    briefFacts: narrative,
    gdDateTime: gdDateTimeDisplay(tl.gdEntryDateTime || ""),
    accusedList: accused,
    bnsSections: acts.bnsSections,
    caseDiaries: [],
    firContents: narrative,
    firDateTime: dateTimeDisplay(firDate, firTime),
    accusedNames: accused.map((a) => a.name),
    contentsOfFir: narrative,
    incidentPlace,
    policeStation: STATION_KEY,
    trackingState: "UNDER_INVESTIGATION",
    firContentText: narrative,
    isHeinousCrime: false,
    isSensitiveFIR: false,
    actsAndSections: acts.actsAndSections,
    categoryDisplay: "Other / General",
    complainantName: cleanPersonName(ocr.complainantName || ""),
    incidentDetails: narrative,
    occurrencesList: [],
    complainantPhone: mobile,
    incidentDateFrom,
    occurrenceDateTo: occurrenceTo,
    registrationDate: firDate,
    registrationYear: String(year),
    placeOfOccurrence: incidentPlace,
    typeOfInformation: tl.typeOfInformation === "ORAL" ? "Oral"
      : tl.typeOfInformation === "E_COMPLAINT" ? "E-Complaint" : "Written",
    complainantAddress: complaintAddress,
    dateOfRegistration: firDate,
    occurrenceDateFrom: occurrenceFrom,
    persistenceVersion: 1,
    registrationNumber: `${num4}/${year}`,
    actsAndSectionsList: acts.actsAndSectionsList,
    ioAssignmentPending: true,
    majorMinorHeadsList: [],
    complainantFatherName: cleanPersonName(ocr.complainantFatherSpouse || ""),
  };
}

function buildZeroPayload(tl, ocr, sourceFile, size, year) {
  const zeroNumber = String(tl.zeroFirNumber || "0001").padStart(4, "0");
  const id = `FIR-HAR-PNP-CBG-${year}-ZERO-${zeroNumber}`;
  const firNumber = `ZERO FIR/${zeroNumber}/${year}`;
  const acts = buildActs(tl.actsAndSectionsList);
  const narrative = clean(ocr.incidentDetails || "");
  const firDate = tl.firDate || "";
  const firTime = tl.firTime || "";
  const incidentPlace = cleanPlace(ocr.incidentPlace || "");
  const url = `/uploads/fir/${id}.pdf`;
  return {
    id,
    state: "Haryana",
    status: "UNDER_INVESTIGATION",
    unitId: STATION_CODE,
    firDate,
    firTime,
    firYear: year,
    reports: [],
    category: "OTHER_GENERAL",
    district: DISTRICT_KEY,
    gdNumber: tl.gdEntryNumber || "",
    majorAct: acts.majorAct,
    priority: "NORMAL",
    timeline: [],
    createdAt: nowIso,
    updatedAt: nowIso,
    zeroFir: true,
    transferredToPs: clean(tl.transferredToPs || ""),
    documents: [{
      id: `doc-iif1-${year}-zero-${zeroNumber}`,
      url,
      type: "IIF-I",
      title: `I.I.F.-I (First Information Report) - ${firNumber}`,
      status: "VERIFIED",
      dataUrl: url,
      fileUrl: url,
      category: "CMS_IIF1",
      fileName: sourceFile.name,
      fileSize: `${Math.max(1, Math.round(size / 1024))} KB`,
      fileType: "application/pdf",
      mimeType: "application/pdf",
      uploadedAt: nowIso,
      uploadedBy: "Chandni Bagh 2024 import",
    }],
    firNumber,
    auditTrail: [{
      id: `audit_${Date.now()}_zero_${zeroNumber}`,
      role: "SYSTEM",
      firId: id,
      action: "FIR_IMPORTED",
      details: `Imported from the official Chandni Bagh 2024 ZERO FIR PDF (${sourceFile.name}).`,
      timestamp: nowIso,
      officerName: "CMS Import",
    }],
    briefFacts: narrative,
    gdDateTime: gdDateTimeDisplay(tl.gdEntryDateTime || ""),
    accusedList: [],
    bnsSections: acts.bnsSections,
    caseDiaries: [],
    firContents: narrative,
    firDateTime: dateTimeDisplay(firDate, firTime),
    accusedNames: [],
    contentsOfFir: narrative,
    incidentPlace,
    policeStation: STATION_KEY,
    trackingState: "UNDER_INVESTIGATION",
    firContentText: narrative,
    isHeinousCrime: false,
    isSensitiveFIR: false,
    actsAndSections: acts.actsAndSections,
    categoryDisplay: "Other / General",
    complainantName: cleanPersonName(ocr.complainantName || ""),
    incidentDetails: narrative,
    occurrencesList: [],
    complainantPhone: normalizePhone(tl.complainantMobile || ""),
    incidentDateFrom: tl.incidentDateFrom || firDate,
    occurrenceDateTo: tl.incidentDateTo || tl.incidentDateFrom || firDate,
    registrationDate: firDate,
    registrationYear: String(year),
    placeOfOccurrence: incidentPlace,
    typeOfInformation: "Written",
    complainantAddress: cleanAddress(ocr.presentAddress || ""),
    dateOfRegistration: firDate,
    occurrenceDateFrom: tl.incidentDateFrom || firDate,
    persistenceVersion: 1,
    registrationNumber: firNumber,
    actsAndSectionsList: acts.actsAndSectionsList,
    ioAssignmentPending: true,
    majorMinorHeadsList: [],
    complainantFatherName: cleanPersonName(ocr.complainantFatherSpouse || ""),
  };
}

async function readPdf(file) {
  const buffer = fs.readFileSync(file);
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: true });
  return { text, size: buffer.length };
}

function indexSourceFiles() {
  const files = fs.readdirSync(srcDir).map((name) => {
    const m = name.match(/^FIR NO\s*0*(\d+)\s*[.\-]+\s*(24|2024)[.\s]*pdf$/i);
    if (!m) return null;
    return { num: Number(m[1]), name, fullPath: path.join(srcDir, name) };
  }).filter(Boolean);
  const byNumber = new Map(files.map((f) => [f.num, f]));
  const zeroFile = fs.readdirSync(srcDir).find((name) => /^ZERO FIR/i.test(name));
  return { byNumber, zeroFile: zeroFile ? path.join(srcDir, zeroFile) : null };
}

async function ocrPdf(file, cacheKey, worker) {
  const outDir = path.join(ocrRoot, cacheKey);
  const cacheFile = path.join(outDir, "ocr.txt");
  if (!fresh && fs.existsSync(cacheFile)) {
    const cached = fs.readFileSync(cacheFile, "utf8");
    if (cached.trim()) return { ocrText: cached, reused: true };
  }
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const raw = execFileSync(
    "python",
    [path.join(process.cwd(), "scripts", "fir-import", "render-pages.py"), file, outDir],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { ...process.env, PYTHONIOENCODING: "utf-8" } },
  );
  const rendered = JSON.parse(raw);
  let ocrText = "";
  for (let page = 1; page <= rendered.pages; page += 1) {
    const { data } = await worker.recognize(path.join(outDir, `page-${page}.png`));
    ocrText += `\n===== OCR page ${page} =====\n${data.text}`;
  }
  fs.writeFileSync(cacheFile, ocrText, "utf8");
  return { ocrText, reused: false, pages: rendered.pages };
}

async function main() {
  const prisma = new PrismaClient();
  // Seed/import rows default to the station SHO as owner, so the normal
  // creator edit flow works for imported FIRs too.
  const shoIndex = await loadActiveShoIndex(prisma);
  const validUserIds = await loadUserIdSet(prisma);
  const stationSho = resolveStationSho(shoIndex, STATION_NAME);
  const worker = await createWorker(["hin", "eng"], 1, { logger: () => {} });
  try {
    const existing = await prisma.$queryRawUnsafe(`
      SELECT id, payload->>'firNumber' AS number FROM "FirRecord"
      WHERE payload->>'policeStation' IN ('ps_pnp_chandni_bagh', 'PS Chandni Bagh Panipat')
        AND payload->>'firYear' = $1`, String(year));
    const existingNumbers = new Set(existing.map((r) => r.number).filter(Boolean));
    const { byNumber, zeroFile } = indexSourceFiles();

    const missing = [];
    for (let num = 1; num <= 932; num += 1) {
      if (onlyNumbers && !onlyNumbers.has(num)) continue;
      if (existingNumbers.has(`FIR/${pad4(num)}/${year}`)) continue;
      const file = byNumber.get(num);
      if (file) missing.push({ num, file });
      else console.log(`[${num}] no PDF in source folder — skipped`);
    }

    const seed = fs.existsSync(seedFile) ? JSON.parse(fs.readFileSync(seedFile, "utf8")) : [];
    const seedIds = new Set(seed.map((r) => r.id));
    let maxPosRow = await prisma.$queryRawUnsafe(`SELECT COALESCE(MAX(position), 0)::text AS pos FROM "FirRecord"`);
    let nextPos = BigInt(maxPosRow[0].pos) + 1n;
    const inserted = [];

    for (const { num, file } of missing) {
      const { text, size } = await readPdf(file.fullPath);
      const tl = parseTextLayer(text);
      if (tl.policeStationRaw && !/CHANDNI/i.test(tl.policeStationRaw)) {
        console.log(`[${num}] skip — PDF belongs to ${tl.policeStationRaw}, not Chandni Bagh`);
        continue;
      }
      if (tl.year && Number(tl.year) !== year) {
        console.log(`[${num}] skip — PDF year ${tl.year} != ${year}`);
        continue;
      }
      const ocrResult = await ocrPdf(file.fullPath, `${year}_${pad4(num)}`, worker);
      const ocr = parseOcrText(ocrResult.ocrText);
      const payload = buildPayload(num, tl, ocr, file, size, year);
      const insertPayload = withSeedShoOwner(payload, stationSho, {
        recordId: payload.id,
        force: true,
        validUserIds,
      }).payload;
      const warnings = [...(tl.warnings || []), ...(ocr.warnings || [])];
      if (!payload.firDate) warnings.push("firDate missing");
      if (!payload.complainantName) warnings.push("complainantName missing");
      if (!payload.incidentDetails) warnings.push("incidentDetails missing");
      if (warnings.length) console.log(`[${num}] warnings: ${warnings.join(" | ")}`);

      if (!apply) {
        console.log(`[${num}] PARSED ${payload.firNumber} | ${payload.firDate} | ${payload.complainantName} | ${payload.actsAndSections}`);
        if (hasFlag("--print")) console.log(JSON.stringify(insertPayload, null, 2));
        continue;
      }

      // Copy the official PDF next to the existing Chandni Bagh documents.
      fs.mkdirSync(publicDir, { recursive: true });
      fs.copyFileSync(file.fullPath, path.join(publicDir, `${payload.id}.pdf`));
      try {
        await prisma.$executeRawUnsafe(
          `INSERT INTO "FirRecord" (id, position, payload, district, "policeStation", "registrationNumber", "registrationDate", "registrationYear", status)
           VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9)`,
          payload.id, nextPos, JSON.stringify(insertPayload), DISTRICT_COLUMN,
          STATION_NAME, payload.registrationNumber, payload.firDate, String(year), payload.status,
        );
      } catch (error) {
        console.log(`[${num}] INSERT FAILED: ${String(error?.message || error).split("\n")[0]}`);
        continue;
      }
      console.log(`[${num}] IMPORTED → ${payload.id} (${payload.firNumber})`);
      if (!seedIds.has(payload.id)) {
        seed.push({ id: payload.id, position: String(nextPos), payload: insertPayload });
        seedIds.add(payload.id);
      }
      inserted.push(payload);
      nextPos += 1n;
    }

    // The ZERO FIR of 17.07.2024 is part of the same folder and is also missing.
    if (zeroFile && (!onlyNumbers || onlyNumbers.has(0))) {
      const zeroId = `FIR-HAR-PNP-CBG-${year}-ZERO-0001`;
      const zeroExisting = await prisma.$queryRawUnsafe(
        `SELECT id FROM "FirRecord" WHERE id = $1 OR payload->>'firNumber' = $2 LIMIT 1`,
        zeroId, `ZERO FIR/0001/${year}`,
      );
      if (!zeroExisting.length) {
        const { text, size } = await readPdf(zeroFile);
        const tl = parseTextLayer(text);
        const zeroDate = text.match(/Date and Time of ZERO FIR[^\n]*\n?\s*(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d{2})/);
        if (zeroDate) {
          tl.firDate = ddmmYYYYToISO(zeroDate[1]);
          tl.firTime = zeroDate[2];
        }
        const zeroNo = text.match(/ZERO FIR No\.[^\n]*?:\s*(\d{1,5})/);
        tl.zeroFirNumber = zeroNo?.[1] || "0001";
        const ocrResult = await ocrPdf(zeroFile, `${year}_ZERO`, worker);
        const ocr = parseOcrText(ocrResult.ocrText);
        const payload = buildZeroPayload(tl, ocr, { name: path.basename(zeroFile) }, size, year);
        const insertPayload = withSeedShoOwner(payload, stationSho, {
          recordId: payload.id,
          force: true,
          validUserIds,
        }).payload;
        if (!apply) {
          console.log(`[ZERO] PARSED ${insertPayload.firNumber} | ${insertPayload.firDate} | ${insertPayload.complainantName} | ${insertPayload.actsAndSections}`);
        } else {
          fs.mkdirSync(publicDir, { recursive: true });
          fs.copyFileSync(zeroFile, path.join(publicDir, `${payload.id}.pdf`));
          await prisma.$executeRawUnsafe(
            `INSERT INTO "FirRecord" (id, position, payload, district, "policeStation", "registrationNumber", "registrationDate", "registrationYear", status)
             VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9)`,
            payload.id, nextPos, JSON.stringify(insertPayload), DISTRICT_COLUMN,
            STATION_NAME, payload.registrationNumber, payload.firDate, String(year), payload.status,
          );
          console.log(`[ZERO] IMPORTED → ${payload.id} (${payload.firNumber})`);
          if (!seedIds.has(payload.id)) {
            seed.push({ id: payload.id, position: String(nextPos), payload: insertPayload });
            seedIds.add(payload.id);
          }
          nextPos += 1n;
        }
      }
    }

    if (apply) {
      fs.writeFileSync(seedFile, JSON.stringify(seed), "utf8");
      console.log(`\n=== SUMMARY ===\ninserted: ${inserted.length}\nseed file records: ${seed.length}`);
    } else {
      console.log(`\n=== DRY RUN (no DB writes, no files copied) ===\ntargets: ${missing.length}`);
    }
  } finally {
    await worker.terminate();
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("Import failed:", error);
  process.exitCode = 1;
});
