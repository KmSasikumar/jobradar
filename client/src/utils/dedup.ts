export function getAppDupKey(item: {
  company?: string;
  role?: string;
  dateApplied?: string;
  date?: string;
}): string {
  const c = String(item.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const r = String(item.role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const d = String(item.dateApplied || item.date || '').trim();
  return `${c}||${r}||${d}`;
}

export function getRefDupKey(item: {
  name?: string;
  company?: string;
  role?: string;
}): string {
  const n = String(item.name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const c = String(item.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const r = String(item.role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return `${n}||${c}||${r}`;
}

export function getAsmtDupKey(item: {
  title?: string;
  company?: string;
  deadline?: string;
}): string {
  const t = String(item.title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const c = String(item.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const d = String(item.deadline || '').trim();
  return `${t}||${c}||${d}`;
}
