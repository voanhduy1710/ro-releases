/** One thing the importer could not carry over, or a fact about the reference worth a human look. */
export type ReportEntry = {
  /** Short machine-readable kind, for example `item-script-untranslated`. */
  kind: string
  /** Reference file the problem comes from (relative path). */
  file: string
  /** Id or name of the entry inside that file. */
  id: number | string | null
  /** The statement, line or explanation. */
  detail: string
}

export type ReportJson = {
  /** Number of entries per kind. */
  counts: Record<string, number>
  /** Named figures such as translation coverage. */
  figures: Record<string, number | string>
  entries: ReportEntry[]
}

/** Collects warnings during an import run; written out as `import-report.json`. */
export class Report {
  readonly entries: ReportEntry[] = []
  readonly figures: Record<string, number | string> = {}

  warn(kind: string, file: string, id: number | string | null, detail: string): void {
    this.entries.push({ kind, file, id, detail })
  }

  figure(name: string, value: number | string): void {
    this.figures[name] = value
  }

  ofKind(kind: string): ReportEntry[] {
    return this.entries.filter((e) => e.kind === kind)
  }

  counts(): Record<string, number> {
    const counts: Record<string, number> = {}
    for (const e of this.entries) counts[e.kind] = (counts[e.kind] ?? 0) + 1
    return counts
  }

  toJson(): ReportJson {
    return { counts: this.counts(), figures: this.figures, entries: this.entries }
  }
}
