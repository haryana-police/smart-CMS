import type { FIRItem } from "@/types";

export type SummaryFIRItem = FIRItem & { _isSummary?: true };

/**
 * Strips heavy narrative/attachment payloads from an FIR record for fast list
 * hydration and server-side paginated responses while retaining every field
 * needed for jurisdiction filtering, status/Part-B routing, search, sorting,
 * and table display.
 */
export function toSummaryFir(fir: FIRItem): SummaryFIRItem {
  const {
    firContents: _fc,
    contentsOfFir: _cof,
    firContentText: _fct,
    incidentDetails: _id,
    caseDiaries: _cd,
    auditTrail: _at,
    timeline: _tl,
    crimeDetailsData: _cdd,
    legalAnalysis: _la,
    documents,
    reports,
    ...rest
  } = fir as FIRItem & Record<string, unknown>;

  const lightDocuments = Array.isArray(documents)
    ? documents.map((d) => {
        const { dataUrl: _du, htmlContent: _hc, content: _c, ...docRest } = d as typeof d & Record<string, unknown>;
        return docRest;
      })
    : undefined;

  const lightReports = Array.isArray(reports)
    ? reports.map((r) => {
        const {
          htmlContent: _hc,
          content: _c,
          dataUrl: _du,
          fileUrl: _fu,
          ...repRest
        } = r as typeof r & Record<string, unknown>;
        return repRest;
      })
    : undefined;

  return {
    ...(rest as unknown as FIRItem),
    incidentDetails: "",
    ...(lightDocuments ? { documents: lightDocuments as FIRItem["documents"] } : {}),
    ...(lightReports ? { reports: lightReports as FIRItem["reports"] } : {}),
    _isSummary: true,
  };
}
