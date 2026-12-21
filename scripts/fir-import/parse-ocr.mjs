// Parse Hindi free-text fields out of Tesseract OCR output of IIF-1 forms.
// Anchors are the printed labels, which OCR reads reliably (Latin + Devanagari).
// Digits are unreliable in OCR — every numeric field must come from the text
// layer instead (see parse-iif1.mjs).
function stripPageChrome(pageText) {
  return pageText
    .split("\n")
    .filter(line => {
      const t = line.trim();
      if (!t) return false;
      if (/^Haryana Police/.test(t)) return false;
      if (/^(I\.?I\.?F\.?-I|LLF\.?-I|IIF\.?-I)/.test(t)) return false;
      if (/^\d{1,2}$/.test(t)) return false; // bare page numbers
      return true;
    })
    .join("\n");
}

export function parseOcrText(rawOcr) {
  const pages = rawOcr.split(/===== OCR page \d+ =====/).map(stripPageChrome).join("\n");
  const text = pages.replace(/\r/g, "");
  const out = { warnings: [] };

  const slice = (startRe, endRe) => {
    const start = text.search(startRe);
    if (start < 0) return "";
    const rest = text.slice(start);
    const end = rest.slice(10).search(endRe);
    return end > 0 ? rest.slice(0, end + 10) : rest;
  };
  const clean = s => String(s || "")
    .split("\n")
    .map(l => l.replace(/\s+/g, " ").trim())
    .filter(l => l && !/^(S\.?\s?No|क्र\.?सं|#\.4\.|\|+|_{3,})/.test(l))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const dropSectionNumber = s => clean(String(s || "").replace(/\s*\d{1,2}\.\s*$/, ""));

  // Complainant block: everything before the accused section (item 7) so that
  // the accused table's own "Name (नाम)" header can never match here.
  const complainantBlock = slice(/^[\s\S]{0,4000}/, /Details of known/);
  out.complainantName = clean(
    complainantBlock.match(/\(a\)\s*Name\s*\([^)]*\)\s*[:：]\s*([^\n]+)/)?.[1]
    || complainantBlock.match(/Name\s*\(\s*नाम\s*\)\s*[:：]\s*([^\n]+)/)?.[1]
    || "",
  );
  out.complainantFatherSpouse = clean(
    complainantBlock.match(/Father'?s\s*Name\s*\([^)]*\)\s*[:：]\s*([^\n]+)/)?.[1]
    || complainantBlock.match(/Father'?s\s*Name\s*[:：]\s*([^\n]+)/)?.[1]
    || "",
  );
  out.complainantYearOfBirth = clean(
    complainantBlock.match(/Date\/Year of Birth[^:\n]*\)\s*[:：]\s*([\d/]{4,10})/)?.[1] || "",
  );
  out.complainantNationality = clean(
    complainantBlock.match(/Nationality[^:\n]*\)\s*[:：]\s*([A-Za-z]+)/)?.[1] || "",
  );
  out.complainantOccupation = clean(complainantBlock.match(/Occupation\s*\([^)]*\)\s*[:：]\s*([^\n]+)/)?.[1] || "");

  // Addresses (item i table): text between the row labels.
  const addrBlock = slice(/\(i\)\s*Address|Address\s*\(\s*पता/, /Phone number|Mobile\s*\(/);
  const presentIdx = addrBlock.search(/Present Address/i);
  const permanentIdx = addrBlock.search(/Permanent Address/i);
  if (presentIdx >= 0 && permanentIdx > presentIdx) {
    out.presentAddress = clean(addrBlock.slice(presentIdx + "Present Address".length, permanentIdx));
    const mobileIdx = addrBlock.search(/Mobile\s*\(|Phone number/i);
    out.permanentAddress = clean(
      addrBlock.slice(permanentIdx + "Permanent Address".length, mobileIdx > permanentIdx ? mobileIdx : undefined),
    );
  } else {
    out.presentAddress = "";
    out.permanentAddress = "";
    if (presentIdx < 0) out.warnings.push("ocr: address table not found");
  }

  // Occurrence place address (item 5b on page 1)
  // OCR reads the "(c)" marker as "(2" on several forms, so the end anchor also
  // accepts the printed sentence itself.
  const placeSlice = slice(
    /\(b\)\s*Address\s*\(/,
    /\([cC2]\)\s*In case|In case,?\s*outside the limit|District \(State\)/,
  );
  out.incidentPlace = clean(placeSlice.replace(/^\(b\)\s*Address[^:]*[:：]?/, ""));

  // Accused (item 7): keep every non-header line, group into rows that start
  // with a row number, then strip the table-header fragments OCR scatters
  // through the row content ("(क्र.सं.)", "(रिश्तेदार का नाम)", "Name (नाम)",
  // "Present Address(वर्तमान पता)" and their garbled variants).
  const accusedBlock = slice(/Details of known/, /Reasons for delay|Particulars of properties/);
  const accusedHeader = /^(S\.?\s?No|क्र\.?सं|Name\s*\(|Alias\s*\(|Relative|Present Address|वर्णन|Details of known)/;
  const bodyLines = accusedBlock
    .split("\n")
    .map(l => l.replace(/^[|_]+/, "").trim())
    .filter(l => l && !accusedHeader.test(l));
  const stripAccusedHeaders = s => String(s || "")
    .replace(/Present\s*[^()\n]{0,16}\(?\s*(?:वर्तमान|@daiel|@daiet|@aaiet|&0ता)?[^()\n]{0,10}पता\s*\)?/g, "")
    .replace(/Present\s+Address/g, "")
    .replace(/\(\s*क्र\.?\s*स?ं?\.?\s*\)/g, "")
    .replace(/\(\s*रिश्तेदार का नाम\s*\)/g, "")
    .replace(/(?:S\.?\s*)?No\.?\s*Name/g, "")
    .replace(/Name\s*\(\s*नाम\s*\)/g, "")
    .replace(/Alias\s*\(\s*उपनाम\s*\)/g, "")
    .replace(/Relative'?s\s*Name/g, "")
    .replace(/\s*\d{1,2}\.\s*$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^No\.?\s*/, "")
    .replace(/^\(?नाम\)?\s*/, "")
    .trim();
  out.accusedRaw = [];
  let current = null;
  for (const line of bodyLines) {
    const rowStart = line.match(/^(\d{1,2})[\s.)]+(.+)$/);
    if (rowStart) {
      if (current) out.accusedRaw.push(current);
      current = rowStart[2].trim();
    } else if (current) {
      current = `${current} ${line}`.trim();
    } else if (line && !/^(Father'?s Name|Unkown|Unknown)/i.test(line)) {
      current = line;
    }
  }
  if (current) out.accusedRaw.push(current);
  out.accusedRaw = out.accusedRaw
    .map(stripAccusedHeaders)
    .filter(row => /[A-Za-z\u0900-\u097F]/.test(row));
  out.accusedFatherRaw = out.accusedRaw
    .map(r => r.match(/Father'?s Name\s*:?\s*([^\n]+)/i)?.[1]?.trim() || "")
    .map(clean);
  out.accusedNamesRaw = out.accusedRaw.map(r => r.replace(/Father'?s Name\s*:?/i, "").trim());

  // Delay reason (item 8): drop a leaked next-section marker like "9.".
  out.delayReason = dropSectionNumber(
    slice(/Reasons for delay in reporting/, /Particulars of properties/)
      .replace(/^Reasons for delay[\s\S]*?कारण\)?\s*[:：]?/, "")
      .replace(/^[^\nअ-ह]*[:：]\s*/, ""),
  );

  // FIR narrative (item 12).
  // OCR sometimes drops the leading "First"; the "Information contents" label
  // alone is enough to find the narrative.
  out.incidentDetails = clean(
    slice(/First\s+Information\s+contents|Information\s+contents/i, /Action taken:\s*Since/)
      .replace(/^(?:First\s+)?Information\s+contents[^:]*[:：]?/i, ""),
  );

  // Fallback: when OCR lost the "Name (नाम)" label row, the narrative usually
  // opens with "मै <name> पुत्र <father>" — recover the name from there.
  if (!out.complainantName) {
    const narrMatch = out.incidentDetails.match(/(?:मैं?|मै)\s+([^\s,।]{2,40}?)\s+(?:पुत्र|पुत्री|पत्नी|डीलर)\s+/);
    if (narrMatch) out.complainantName = narrMatch[1];
  }

  // Property (item 9): category = Latin-only content lines; description =
  // Devanagari content lines. Header phrases are dropped wherever they appear
  // (OCR scatters them), engine/chassis numbers and stray amounts are excluded
  // from the category.
  const propBlock = slice(/Particulars of properties/, /Total value of property/);
  const propLabel = /(S\.?\s?No|क्र\.?\s?स?ं?\.?|Property Type|Description \(विवरण\)|Value\(In|Propert?ty Category|सम्पत्ति के प्रकार|मूल्य \(रु|Particulars of properties|संबन्धित सम्पत्ति|विवरण\)|श्रेणी\))/;
  const propLines = propBlock
    .split("\n")
    .map(l => l.replace(/^[|_]+/, "").trim())
    .filter(l => l && !propLabel.test(l) && !/^\d{0,2}[.)]$/.test(l));
  const categoryLines = propLines
    .filter(l => /[A-Za-z]{3,}/.test(l) && !/[\u0900-\u097F]/.test(l) && !/^[\d.,\s/-]+$/.test(l))
    .filter(l => !/\d{4,}|NGINE|HASSIS|CHESI|CHESY/i.test(l))
    .map(l => l.replace(/[\d,]+(?:\.\d+)?\s*$/, "").trim());
  out.propertyCategory = clean(categoryLines.join(" "));
  out.propertyDescriptions = [clean(propLines.filter(l => /[\u0900-\u097F]/.test(l)).join(" "))].filter(Boolean);

  // Transferred-to station (item 13(4)) — only relevant for zero FIRs.
  out.transferredToPs = clean(
    slice(/Transferred to P\.S\./, /on point of jurisdiction/).replace(/Transferred to P\.S\.[^:]*[:：]?/, ""),
  );
  out.transferredToDistrict = clean(
    slice(/District \(ज़िला\)|District \(जिला\)/, /on point of jurisdiction/).replace(/District[^:]*[:：]?/, ""),
  );

  return out;
}
