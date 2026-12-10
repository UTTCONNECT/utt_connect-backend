/**
 * Dominios institucionales permitidos para magic link / acceso.
 *
 * Bloqueado intencionalmente a solo estos dos dominios.
 */
export const ALLOWED_EMAIL_DOMAINS = ['uttcampus.edu.mx', 'utt.edu.mx'] as const;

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
  return getAllowedEmailDomains()
    .map((domain) => `@${domain}`)
    .join(' y ');
}
