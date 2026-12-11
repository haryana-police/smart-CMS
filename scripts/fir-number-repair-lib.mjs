// Pure planning logic for repairing FIR numbers that were allocated outside
// their station's register (the pre-numbering-fix bug gave a complaint-derived
// FIR FIR/0001/2026 at a station whose register already stood at FIR/0561/2026).
//
// The planner never renumbers an official register entry. It only touches a
// record whose number is *below* the station's highest number while its own
// date/time is *after* that highest entry, plus exact duplicate numbers (the
// later one keeps its date but is moved to the end of the series).
//
// No imports on purpose: this file runs from a plain `node scripts/...` CLI and
// from node:test without a TypeScript/bundler step.

const STOP_WORDS = new Set(['ps', 'p', 'police', 'station', 'stn', 'thana', 'the', 'of', 'distt', 'district', 'haryana']);

export function yearFromDateText(value) {
  const text = String(value || '').trim();
  const iso = /^(\d{4})[-/.]\d{1,2}[-/.]\d{1,2}/.exec(text);
  if (iso) return Number(iso[1]);
  const indian = /^\d{1,2}[-/.]\d{1,2}[-/.](\d{4})/.exec(text);
  if (indian) return Number(indian[1]);
  return NaN;
}

export function parseFirSequence(firNumber, year) {
  const text = String(firNumber || '').trim();
  if (!text) return NaN;
  const wanted = Number.isInteger(Number(year)) && Number(year) >= 1900 ? Number(year) : NaN;
  let fallback = NaN;
  for (const match of text.matchAll(/(\d+)\s*[-/]\s*(\d{4})(?!\d)/g)) {
    const sequence = Number(match[1]);
    const matchYear = Number(match[2]);
    if (matchYear < 1900 || matchYear > 2200) continue;
    if (Number.isFinite(wanted) && matchYear === wanted) return sequence;
    if (!Number.isFinite(fallback)) fallback = sequence;
  }
  return fallback;
}

export function firYearOfRecord(record) {
  const direct = Number(record?.firYear);
  if (Number.isInteger(direct) && direct >= 1900 && direct <= 2200) return direct;
  const fromDate = yearFromDateText(record?.firDate);
  if (Number.isInteger(fromDate)) return fromDate;
  const fromNumber = /[-/](\d{4})\s*$/.exec(String(record?.firNumber || ''));
  return fromNumber ? Number(fromNumber[1]) : NaN;
}

/** Registration instant (UTC ms) from the Indian date/time the register stores. */
export function firDateTimeMs(record) {
  const raw = String(record?.firDate || '').trim();
  let year = NaN;
  let month = NaN;
  let day = NaN;
  let iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(raw);
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else {
    const indian = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(raw);
    if (indian) {
      day = Number(indian[1]);
      month = Number(indian[2]);
      year = Number(indian[3]);
    }
  }
  if (![year, month, day].every(Number.isFinite)) {
    const created = Date.parse(String(record?.createdAt || ''));
    return Number.isFinite(created) ? created : NaN;
  }
  const clock = /^(\d{1,2}):(\d{2})/.exec(String(record?.firTime || '').trim());
  const hours = clock ? Number(clock[1]) : 0;
  const minutes = clock ? Number(clock[2]) : 0;
  return Date.UTC(year, month - 1, day, hours, minutes);
}

export function stationKeyOf(record) {
  const tokens = String(record?.policeStation || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((token) => token && !STOP_WORDS.has(token));
  if (!tokens.length) return '';
  return [...new Set(tokens)].sort().join('');
}

export function formatFirNumber(sequence, year) {
  return `FIR/${String(sequence).padStart(4, '0')}/${year}`;
}

/**
 * @param records array of FIR payloads ({id, firNumber, firYear, firDate, firTime, policeStation})
 * @returns {{changes: Array, groups: Array, warnings: string[]}}
 */
export function planRenumbering(records, options = {}) {
  const stationFilter = String(options.station || '').trim().toLowerCase();
  const yearFilter = Number.isInteger(Number(options.year)) ? Number(options.year) : NaN;
  const groups = new Map();
  const warnings = [];

  for (const record of records) {
    if (!record || !record.id) continue;
    const year = firYearOfRecord(record);
    const key = `${stationKeyOf(record)}|${Number.isFinite(year) ? year : 'na'}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ record, year, dateTime: firDateTimeMs(record), sequence: parseFirSequence(record.firNumber, year) });
  }

  const changes = [];
  const groupSummaries = [];

  for (const [key, entries] of groups) {
    const station = entries[0]?.record?.policeStation || '';
    const year = entries[0]?.year;
    if (stationFilter && !station.toLowerCase().includes(stationFilter)) continue;
    if (Number.isFinite(yearFilter) && year !== yearFilter) continue;

    const readable = entries.filter((entry) => Number.isFinite(entry.sequence));
    if (!readable.length) continue;

    // A register is sequential: the highest number is normally one step above
    // the one below it. A single record far above the rest (a stray import such
    // as FIR/0694/2024 at a station that stood at 0268) would otherwise drag the
    // whole series forward and make the genuine entries look out of order.
    const distinct = [...new Set(readable.map((entry) => entry.sequence))].sort((a, b) => b - a);
    let maxSequence = distinct[0] || 0;
    // Only a group with an established series can tell a stray number from a
    // sparse register, so the check needs a few dozen records behind it.
    if (readable.length >= 10 && distinct.length >= 3 && maxSequence - distinct[1] > 25) {
      const stray = readable.find((entry) => entry.sequence === maxSequence)?.record?.firNumber || formatFirNumber(maxSequence, year);
      warnings.push(`${station} · ${year}: highest number ${stray} is far above the next one (${formatFirNumber(distinct[1], year)}); treated as a stray entry and left out of the frontier.`);
      distinct.shift();
      maxSequence = distinct[0] || 0;
    }

    const frontierTimes = readable.filter((entry) => entry.sequence === maxSequence && Number.isFinite(entry.dateTime)).map((entry) => entry.dateTime);
    const frontier = frontierTimes.length ? Math.max(...frontierTimes) : NaN;

    const candidates = new Map();
    const bySequence = new Map();
    for (const entry of readable) {
      if (!bySequence.has(entry.sequence)) bySequence.set(entry.sequence, []);
      bySequence.get(entry.sequence).push(entry);
    }
    for (const [sequence, same] of bySequence) {
      if (same.length < 2) continue;
      // Keep the earliest registration under the official number; a later
      // record that reused the number is the one that must move. An early-year
      // duplicate is not resolved automatically — its correct slot depends on
      // the physical register, so it is reported for a human instead.
      const ordered = [...same].sort((a, b) => (a.dateTime || 0) - (b.dateTime || 0) || String(a.record.id).localeCompare(String(b.record.id)));
      for (const duplicate of ordered.slice(1)) {
        // A duplicate could be an early-year pair where the right slot is the
        // next number of that day, or a late reuse where the next number of the
        // series is right. The tool cannot tell them apart, so it reports and
        // leaves the decision to the operator. A late duplicate is still caught
        // by the out-of-series rule below when its number is behind the register.
        warnings.push(`${duplicate.record.firNumber} (${duplicate.record.id}) reuses a number already taken by an earlier case; review it manually (not renumbered).`);
      }
    }
    if (Number.isFinite(frontier)) {
      for (const entry of readable) {
        if (entry.sequence >= maxSequence) continue;
        if (!Number.isFinite(entry.dateTime) || entry.dateTime <= frontier) continue;
        if (!candidates.has(entry.record.id)) candidates.set(entry.record.id, { entry, reason: `registered after ${formatFirNumber(maxSequence, year)}` });
      }
    }

    const unreadable = entries.filter((entry) => !Number.isFinite(entry.sequence));
    for (const entry of unreadable) {
      warnings.push(`${entry.record.firNumber || '(blank number)'} (${entry.record.id}) has no readable sequence; skipped.`);
    }

    if (candidates.size) {
      const ordered = [...candidates.values()].sort((a, b) => {
        const left = Number.isFinite(a.entry.dateTime) ? a.entry.dateTime : 0;
        const right = Number.isFinite(b.entry.dateTime) ? b.entry.dateTime : 0;
        return left - right || String(a.entry.record.id).localeCompare(String(b.entry.record.id));
      });
      ordered.forEach(({ entry, reason }, index) => {
        changes.push({
          id: entry.record.id,
          station,
          year,
          oldNumber: entry.record.firNumber,
          newNumber: formatFirNumber(maxSequence + index + 1, year),
          firDate: entry.record.firDate,
          firTime: entry.record.firTime,
          complainantName: entry.record.complainantName,
          reason,
        });
      });
    }

    groupSummaries.push({ key, station, year, total: entries.length, maxNumber: formatFirNumber(maxSequence, year), candidates: candidates.size });
  }

  changes.sort((a, b) => a.station.localeCompare(b.station) || a.year - b.year || a.newNumber.localeCompare(b.newNumber));
  return { changes, groups: groupSummaries, warnings };
}

/**
 * Writes a plan through an open Prisma transaction. Every linked docket that
 * quotes the old number is carried over in the same transaction, so the
 * register, the complaint chip, the report snapshots and the Roznamcha never
 * disagree about a case number.
 */
export async function applyRenumbering(tx, changes, options = {}) {
  const log = options.log || (() => {});
  const { randomUUID } = await import("node:crypto");
  const stamp = () => new Date().toISOString();
  const results = [];
  let numberColumnGenerated = null;

  for (const change of changes) {
    const stored = await tx.$queryRaw`SELECT payload FROM "FirRecord" WHERE id = ${change.id} FOR UPDATE`;
    if (!stored.length) {
      log(`  ! ${change.id}: FIR disappeared; skipped.`);
      continue;
    }
    const current = stored[0].payload;
    if (current.firNumber !== change.oldNumber) {
      log(`  ! ${change.id}: expected ${change.oldNumber}, found ${current.firNumber}; skipped (concurrent change).`);
      continue;
    }

    // Replace every mention inside this record (documents, timeline, reports),
    // then append the audit/timeline entry that explains the correction.
    const payload = JSON.parse(JSON.stringify(current).split(change.oldNumber).join(change.newNumber));
    const detail = `FIR number corrected from ${change.oldNumber} to ${change.newNumber}. Reason: ${change.reason}; the station register already stood at that number when this case was registered.`;
    payload.auditTrail = [
      ...(Array.isArray(payload.auditTrail) ? payload.auditTrail : []),
      { id: `audit_renumber_${randomUUID()}`, action: "FIR_NUMBER_CORRECTED", timestamp: stamp(), officerName: "System (register repair)", role: "SUPER_ADMIN", details: detail },
    ];
    payload.timeline = [
      { id: `tl_renumber_${randomUUID()}`, firId: change.id, date: stamp(), title: `FIR number corrected: ${change.oldNumber} → ${change.newNumber}`, description: detail, actor: "System (register repair)", stage: "REGISTRATION" },
      ...(Array.isArray(payload.timeline) ? payload.timeline : []),
    ];
    if (payload.cmsFirNumber === change.oldNumber) payload.cmsFirNumber = change.newNumber;

    // registrationNumber is GENERATED ALWAYS from payload->>'firNumber' on the
    // schema the restore dump creates, so assigning it aborts the whole repair
    // with PostgresError 428C9. A `prisma db push` database keeps it a plain
    // column instead, where it does have to be written.
    if (numberColumnGenerated === null) {
      const info = await tx.$queryRaw`SELECT is_generated AS "generated" FROM information_schema.columns WHERE table_name = 'FirRecord' AND column_name = 'registrationNumber'`;
      numberColumnGenerated = info[0]?.generated === "ALWAYS";
    }
    const setNumber = numberColumnGenerated
      ? ""
      : `, "registrationNumber" = CASE WHEN "registrationNumber" = $2 THEN $3 ELSE "registrationNumber" END`;
    await tx.$executeRawUnsafe(
      `UPDATE "FirRecord" SET payload = $1::jsonb${setNumber} WHERE id = $4`,
      JSON.stringify(payload),
      change.oldNumber,
      change.newNumber,
      change.id,
    );

    const params = [change.oldNumber, change.newNumber, change.id, change.station];
    const exec = (sql, ...values) => tx.$executeRawUnsafe(sql, ...values);

    const linked = {
      // Other FIR dockets that quote this case (linked FIRs, transfers).
      linkedFirs: await exec(
        `UPDATE "FirRecord" SET payload = replace(payload::text, $1, $2)::jsonb
          WHERE id <> $3 AND payload::text LIKE '%' || $3 || '%' AND payload::text LIKE '%' || $1 || '%'`,
        ...params,
      ),
      // The complaint this FIR came from (chip, timeline, audit trail).
      complaints: await exec(
        `UPDATE "ComplaintRecord" SET payload = replace(payload::text, $1, $2)::jsonb
          WHERE payload::text LIKE '%' || $1 || '%'
            AND (payload->>'sourceComplaintId' = $3
                 OR (payload->>'firNumber' = $1 AND lower(trim(payload->>'policeStation')) = lower(trim($4))))`,
        ...params,
      ),
      // Investigation paperwork that carries its own copy of the number.
      reports: await exec(
        `UPDATE "FirFinalReport"
            SET "firNumber" = CASE WHEN "firNumber" = $1 THEN $2 ELSE "firNumber" END,
                "firSnapshotJson" = replace("firSnapshotJson", $1, $2),
                "formDataJson" = replace("formDataJson", $1, $2),
                "reportJson" = replace("reportJson", $1, $2)
          WHERE "firId" = $3 OR "firNumber" = $1`,
        ...params,
      ),
      bail: await exec(
        `UPDATE "FirBailDetail" SET "firSnapshotJson" = replace("firSnapshotJson", $1, $2), "dataJson" = replace("dataJson", $1, $2) WHERE "firId" = $3`,
        ...params,
      ),
      scrutiny: await exec(`UPDATE "ScrutinyRecord" SET payload = replace(payload::text, $1, $2)::jsonb WHERE "firId" = $3`, ...params),
      kalandra: await exec(
        `UPDATE "KalandraRecord" SET payload = replace(payload::text, $1, $2)::jsonb
          WHERE payload::text LIKE '%' || $1 || '%' AND lower(trim("policeStation")) = lower(trim($4))`,
        ...params,
      ),
      tada: await exec(
        `UPDATE "TaDaBill" SET payload = replace(payload, $1, $2)
          WHERE payload LIKE '%' || $1 || '%'
            AND (payload LIKE '%' || $3 || '%' OR lower(trim("policeStation")) = lower(trim($4)))`,
        ...params,
      ),
      weekly: await exec(
        `UPDATE "WeeklyDiaryRecord" SET payload = replace(payload::text, $1, $2)::jsonb
          WHERE payload::text LIKE '%' || $1 || '%'
            AND (payload::text LIKE '%' || $3 || '%' OR lower(trim(station)) = lower(trim($4)))`,
        ...params,
      ),
      // Roznamcha entries quoting the FIR number.
      diary: await exec(
        `UPDATE "GDRecord"
            SET subject = replace(subject, $1, $2),
                narrative = replace(narrative, $1, $2),
                "relatedRecordsJson" = replace("relatedRecordsJson", $1, $2),
                "typeDisplay" = replace("typeDisplay", $1, $2),
                "typeDisplayHi" = replace("typeDisplayHi", $1, $2)
          WHERE ("relatedRecordsJson" LIKE '%' || $1 || '%' OR narrative LIKE '%' || $1 || '%')
            AND ("relatedRecordsJson" LIKE '%' || $3 || '%' OR lower(trim("policeStation")) = lower(trim($4)))`,
        ...params,
      ),
      // Whole-store snapshots that reference this FIR by id.
      stores: await exec(
        `UPDATE "ImportedJsonDocument" SET payload = replace(payload::text, $1, $2)::jsonb
          WHERE payload::text LIKE '%' || $3 || '%' AND payload::text LIKE '%' || $1 || '%'`,
        ...params,
      ),
    };

    results.push({ change, linked });
  }

  return results;
}
