// Parse IIF-1 (First Information Report) form content.
// parseTextLayer(): English/numeric fields from the PDF text layer — these are
//   authoritative because the CCTNS generator writes them as real text.
// parseOcrText(): Hindi fields recovered by Tesseract OCR from page images.
// Devanagari in the text layer is corrupted (legacy non-Unicode font), so it is
// never trusted for values — only its labels/anchors are used for slicing.
export function ddmmYYYYToISO(value) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(value || "").trim());
  if (!m) return "";
  const [, d, mo, y] = m;
  return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

export function parseAmountINR(value) {
  const m = String(value ?? "").replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

function sliceBetween(text, startRe, endRe) {
  const start = text.search(startRe);
  if (start < 0) return "";
  const rest = text.slice(start);
  const end = rest.search(endRe);
  return end > 0 ? rest.slice(0, end) : rest;
}

const DATE = /\d{1,2}\/\d{1,2}\/\d{4}/;
const TIME = /\d{1,2}:\d{2}/;

export function parseTextLayer(rawText) {
  const text = rawText.replace(/\r/g, "");
  const out = { raw: text, warnings: [] };
  const grab = (re, label) => {
    const m = text.match(re);
    if (!m) out.warnings.push(`text-layer: ${label} not found`);
    return m ? m[1]?.trim() : "";
  };

  out.firNumber = grab(/FIR No\.[^\n]*?\)\s*:\s*(\d{1,5})/, "FIR number");
  out.district = grab(/District [^\n]*?\):\s*([A-Z][A-Z\- ]*?)(?=\s+(?:Year|P\.S\.|FIR\b)|\n|$)/, "district");
  out.policeStationRaw = grab(/P\.S\. [^\n]*?\):\s*([A-Z][A-Z\- ]*)/, "P.S.");
  out.year = grab(/Year [^\n]*?\):\s*(\d{4})/, "year");

  const firDateTime = text.match(/Date and Time of FIR[^\n]*\n\s*(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d{2})/);
  if (firDateTime) {
    out.firDate = ddmmYYYYToISO(firDateTime[1]);
    out.firTime = firDateTime[2];
  } else out.warnings.push("text-layer: FIR date/time not found");

  // Acts & sections table: between the item-2 header and the form title block.
  const actsBlock = sliceBetween(text, /2\.\s*S\.No\./, /FIRST INFORMATION REPORT/);
  out.actsAndSectionsList = [];
  if (actsBlock) {
    const lines = actsBlock.split("\n").map(l => l.trim()).filter(Boolean);
    let current = null;
    for (const line of lines) {
      if (/Acts/.test(line) || /Sections/.test(line) || /^S\.No/.test(line) || /^Đ\.सं/.test(line)) continue;
      const rowStart = line.match(/^(\d{1,2})\s+(.+)$/);
      const pureNumber = line.match(/^(\d{1,4}(?:\s*\([^)]{1,12}\))?(?:\s*,\s*\d{1,4}(?:\s*\([^)]{1,12}\))?)*)$/);
      if (pureNumber && current) {
        current.sections = pureNumber[1].replace(/\s+/g, "").replace(/,/g, ", ");
        out.actsAndSectionsList.push(current);
        current = null;
      } else if (rowStart && !pureNumber) {
        if (current) out.actsAndSectionsList.push(current); // row without sections
        current = { id: "", srNo: Number(rowStart[1]), act: rowStart[2], sections: "" };
      } else if (current) {
        current.act = `${current.act} ${line}`.trim();
      }
    }
    if (current) out.actsAndSectionsList.push(current);
    // When the section token was glued onto the act name (e.g. "ARMS ACT, 1959
    // 25"), split it off — unless the remainder still ends in a comma, which
    // means the trailing number is the act's year, not a section.
    for (const entry of out.actsAndSectionsList) {
      if (entry.sections || !entry.act) continue;
      const m = entry.act.match(/\s(\d{1,4}(?:\s*\([^)]{1,12}\))?(?:\s*,\s*\d{1,4}(?:\s*\([^)]{1,12}\))?)*)$/);
      if (!m) continue;
      const remainder = entry.act.slice(0, m.index).trim();
      if (!remainder || /,\s*$/.test(remainder)) continue;
      if (!/(ACT|SANHITA|ADHINIYAM)/i.test(remainder)) continue;
      entry.act = remainder;
      entry.sections = m[1].replace(/\s+/g, "").replace(/,/g, ", ");
    }
    out.actsAndSectionsList.forEach((entry, index) => { entry.id = `act_${index + 1}`; });
  } else out.warnings.push("text-layer: acts table not found");

  // Occurrence block (item 3a) — anchors tolerate garbled Hindi labels.
  const occBlock = sliceBetween(text, /3\.\s*\(a\)\s*Occurrence/, /4\.\s*Type of Information/);
  out.incidentDay = occBlock.match(/Day [^:\n]*\)\s*:\s*([A-Za-z]+)/)?.[1]?.trim() || "";
  out.incidentDateFrom = ddmmYYYYToISO(occBlock.match(/Date from[^:]*:\s*\n?\s*(\d{1,2}\/\d{1,2}\/\d{4})/)?.[1] || "");
  out.incidentDateTo = ddmmYYYYToISO(occBlock.match(/Date To[^:]*:\s*\n?\s*(\d{1,2}\/\d{1,2}\/\d{4})/)?.[1] || "");
  const period = occBlock.match(/Time Period[^:\n]*\)\s*:\s*\n?\s*([A-Za-z]+)\s*\n?\s*(\d{0,2})/);
  out.incidentTimePeriod = period ? `${period[1]}${period[2] ? ` ${period[2]}` : ""}` : "";
  out.incidentTimeFrom = occBlock.match(/Time From[^:\n]*\)\s*:\s*\n?\s*(\d{1,2}:\d{2})/)?.[1] || "";
  out.incidentTimeTo = occBlock.match(/Time To[^:\n]*\)\s*:\s*\n?\s*(\d{1,2}:\d{2})/)?.[1] || "";

  // Information received at P.S. (item 3b)
  const infoBlock = sliceBetween(text, /Information received at P\.S\./, /General Diary Reference/);
  out.infoReceivedDate = ddmmYYYYToISO(infoBlock.match(/Date [^:\n]*\)\s*:\s*(\d{1,2}\/\d{1,2}\/\d{4})/)?.[1] || "");
  out.infoReceivedTime = infoBlock.match(/Time [^:\n]*\)\s*:\s*(\d{1,2}:\d{2})/)?.[1] || "";

  // General Diary reference (item 3c)
  const gdBlock = sliceBetween(text, /General Diary Reference/, /4\.\s*Type of Information/);
  out.gdEntryNumber = gdBlock.match(/Entry No\.[^:\n]*\)\s*:\s*(\d{1,6})/)?.[1] || "";
  const gdDateTime = gdBlock.match(/(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d{2})/);
  out.gdEntryDateTime = gdDateTime ? `${ddmmYYYYToISO(gdDateTime[1])} ${gdDateTime[2]}` : "";

  out.typeOfInformationRaw = grab(/Type of Information[^:\n]*\)\s*:\s*([A-Za-z]+)/, "type of information");
  out.typeOfInformation = /oral/i.test(out.typeOfInformationRaw) ? "ORAL"
    : /e[\s-]?complaint/i.test(out.typeOfInformationRaw) ? "E_COMPLAINT" : "WRITTEN";

  // Place of occurrence (item 5)
  const placeBlock = sliceBetween(text, /Place of Occurrence/, /6\.\s*(a\)|Complainant)/);
  const dirDist = placeBlock.match(/Direction and distance from P\.S\.[^:\n]*\)\s*:\s*([A-Z\- ]+?)\s*,\s*([\d.]+)/);
  out.incidentDirectionFromPs = dirDist ? dirDist[1].trim() : "";
  out.incidentDistanceFromPsKm = dirDist ? dirDist[2] : "";
  out.beatNumber = placeBlock.match(/Beat No\.[^:\n]*\)\s*:\s*([\w\/\-]*)/)?.[1] || "";
  const addrLine = placeBlock.match(/\(b\)\s*Address[^:\n]*\)\s*:?\s*\n?([^\n]+)/);
  out.incidentPlaceRaw = addrLine ? addrLine[1].trim() : "";
  out.isPlaceOutsidePs = /outside the limit of this Police Station[^:\n]*\)\s*:\s*\S/.test(placeBlock)
    && !/^\s*$/m.test(placeBlock.match(/Name of P\.S\.[^:\n]*\)\s*:?\s*\n?([^\n]*)/)?.[1] || "");

  // Complainant (item 6) — Hindi values come from OCR; numbers here.
  const compBlock = sliceBetween(text, /6\.\s*(?:\(a\)\s*)?Complainant/, /7\.\s*Details of known/);
  out.complainantYearOfBirth = compBlock.match(/Date\/Year of Birth[^:\n]*\)\s*:\s*([0-9\/]{4,10})/)?.[1] || "";
  out.complainantNationality = compBlock.match(/Nationality[^:\n]*\)\s*:\s*([A-Za-z]+)/)?.[1] || "";
  out.complainantUid = compBlock.match(/UID No\.[^:\n]*\)\s*:\s*([\dXx]{0,16})/)?.[1] || "";
  out.complainantPassport = compBlock.match(/Passport No\.[^:\n]*\)\s*:\s*(\w{0,16})/)?.[1] || "";

  // Addresses + mobile (items i, j) — Hindi parts via OCR.
  out.presentAddressRaw = text.match(/1\s+Present Address[^\n]*\n?\s*([^\n]+)/)?.[1]?.trim() || "";
  out.permanentAddressRaw = text.match(/2\s+Permanent Address[^\n]*\n?\s*([^\n]+)/)?.[1]?.trim() || "";
  out.complainantMobile = text.match(/Mobile[^:\n]*\)\s*:\s*([0-9\-]{6,17})/)?.[1] || "";

  // Property (item 9/10) — numeric value is reliable; description via OCR.
  out.totalPropertyEstimatedValue = parseAmountINR(
    text.match(/Total value of property[^:\n]*\)\s*:\s*([\d,]+(?:\.\d{1,2})?)/)?.[1] || "",
  );

  // Action taken (item 13) — IO direction details. Names and ranks wrap across
  // lines in the extraction, so allow newlines inside the captures.
  const actionBlock = sliceBetween(text, /13\.\s*Action taken|Action taken:\s*Since/, /F\.I\.R\. read over/);
  const ioSlice = sliceBetween(actionBlock, /Directed \(Name of I\.O\.\)/, /Refused investigation|Transferred to/);
  out.ioName = (ioSlice.match(/\)\s*:\s*([A-Za-z][A-Za-z .\n]{1,80}?)(?=\s*\n?\s*Rank|\s*\n\s*No\.)/)?.[1] || "")
    .replace(/\s+/g, " ").trim();
  out.ioRank = (ioSlice.match(/Rank [^:\n]*\)\s*:\s*([A-Za-z ().\- \n]+)/)?.[1] || "").replace(/\s+/g, " ").trim();
  out.ioNumber = ioSlice.match(/No\.[^:\n]*\)\s*:\s*([\w\/\-]+)/)?.[1] || "";
  out.ioDirected = ioSlice.length > 0 && Boolean(out.ioName);
  out.transferredToPs = actionBlock.match(/Transferred to P\.S\.[^:\n]*\)\s*:\s*([^\n]*)/)?.[1]?.trim() || "";

  // Signature of the officer in charge (item 14/15 area).
  const signatureBlock = sliceBetween(text, /Signature of Officer in charge/, /Date and time of dispatch/);
  // In some exports the name/rank block precedes the signature label; fall back
  // to the last Name/Rank/No triple on the final pages.
  const fallbackBlock = sliceBetween(text, /14\.\s*Signature/, /Date and time of dispatch/);
  const sigSource = signatureBlock.includes("Name") ? signatureBlock : fallbackBlock;
  out.signingOfficerName = sigSource.match(/Name [^:\n]*\)\s*:\s*([^\n]+)/)?.[1]?.trim() || "";
  out.signingOfficerRank = sigSource.match(/Rank [^:\n]*\)\s*:\s*([^\n]+)/)?.[1]?.trim() || "";
  out.signingOfficerNumber = sigSource.match(/No\.[^:\n]*\)\s*:\s*([\w\/\-]+)/)?.[1] || "";
  out.courtDispatch = text.match(/Date and time of dispatch[^\n]*\)\s*:\s*([^\n]*)/)?.[1]?.trim() || "";

  // Sanitise
  out.firNumber = out.firNumber.replace(/^0+(?=\d)/, "") || "";
  return out;
}
