/**
 * Dominios institucionales permitidos.
 *
 * El anteproyecto menciona tanto `@utt.edu.mx` como `@uttcampus.edu.mx`, por
 * lo que la lista se controla con `ALLOWED_EMAIL_DOMAINS` (separada por comas)
 * para poder confirmar el dominio oficial sin tocar código.
 */
export const DEFAULT_ALLOWED_EMAIL_DOMAINS = [
  'uttcampus.edu.mx',
  'utt.edu.mx',
] as const;

export function getAllowedEmailDomains(): string[] {
  const raw = process.env.ALLOWED_EMAIL_DOMAINS;
  const source =
    raw && raw.trim() !== ''
      ? raw
      : DEFAULT_ALLOWED_EMAIL_DOMAINS.join(',');

  return source
    .split(',')
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
    .filter((domain) => domain.length > 0);
}

export function isInstitutionalEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf('@');

  if (atIndex <= 0 || atIndex === normalized.length - 1) {
    return false;
  }

  const domain = normalized.slice(atIndex + 1);
  return getAllowedEmailDomains().includes(domain);
}

export function describeAllowedEmailDomains(): string {
  return getAllowedEmailDomains()
    .map((domain) => `@${domain}`)
    .join(', ');
}
