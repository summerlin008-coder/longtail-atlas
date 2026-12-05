function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(params: {
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
  provenanceComment?: string;
}): string {
  const lines: string[] = [];
  if (params.provenanceComment) {
    lines.push(`# ${params.provenanceComment.replace(/[\r\n]+/g, ' ')}`);
  }
  lines.push(params.headers.map(escapeCsvCell).join(','));
  for (const row of params.rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\n') + '\n';
}
