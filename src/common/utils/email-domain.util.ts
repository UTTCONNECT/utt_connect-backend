/**
 * Dominios permitidos para magic link / acceso.
 * Institucionales UTT + gmail (habilitado para demo).
 */
export const ALLOWED_EMAIL_DOMAINS = ['uttcampus.edu.mx', 'utt.edu.mx', 'gmail.com'] as const;

export function getAllowedEmailDomains(): string[] {
  return [...ALLOWED_EMAIL_DOMAINS];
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
  const domains = getAllowedEmailDomains().map((domain) => `@${domain}`);
  if (domains.length <= 1) return domains[0] ?? '';
  return `${domains.slice(0, -1).join(', ')} o ${domains[domains.length - 1]}`;
}
