/** 422s: Pydantic `loc` after "body"/"query" joined with dots, or `details.field`. */
export function apiFieldErrors(err: any): Record<string, string> {
  const out: Record<string, string> = {};
  if (err && Array.isArray(err.details)) {
    for (const d of err.details) {
      const loc = (Array.isArray(d.loc) ? d.loc : []).filter((p: unknown) => p !== 'body' && p !== 'query');
      const key = loc.join('.');
      if (key && !out[key]) out[key] = d.msg || 'Invalid value.';
    }
  } else if (err?.details && typeof err.details.field === 'string') {
    out[err.details.field] = err.message;
  }
  return out;
}
