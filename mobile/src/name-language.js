// Set an Arabic speech language only for names without Latin letters.
export function nameLanguage(value) {
  return /[\u0620-\u063f\u0641-\u064a\u066e-\u06d3\u0750-\u077f\u0870-\u08ff\ufb50-\ufdff\ufe70-\ufefc]/.test(value ?? '') &&
    !/[A-Za-z\u00c0-\u024f]/.test(value) ? 'ar' : undefined;
}
