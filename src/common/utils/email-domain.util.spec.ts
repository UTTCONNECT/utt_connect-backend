import {
  ALLOWED_EMAIL_DOMAINS,
  describeAllowedEmailDomains,
  getAllowedEmailDomains,
  isInstitutionalEmail,
} from './email-domain.util';

describe('email-domain.util', () => {
  const originalValue = process.env.ALLOWED_EMAIL_DOMAINS;

  afterEach(() => {
    if (originalValue === undefined) {
      delete process.env.ALLOWED_EMAIL_DOMAINS;
    } else {
      process.env.ALLOWED_EMAIL_DOMAINS = originalValue;
    }
  });

  it('usa solo los dominios institucionales permitidos (fijos)', () => {
    delete process.env.ALLOWED_EMAIL_DOMAINS;

    expect(getAllowedEmailDomains()).toEqual([...ALLOWED_EMAIL_DOMAINS]);
    expect(getAllowedEmailDomains()).toEqual(['uttcampus.edu.mx', 'utt.edu.mx']);
  });

  it('acepta correos de ambos dominios institucionales', () => {
    expect(isInstitutionalEmail('alumno@uttcampus.edu.mx')).toBe(true);
    expect(isInstitutionalEmail('docente@utt.edu.mx')).toBe(true);
  });

  it('ignora overrides por ALLOWED_EMAIL_DOMAINS (dominios bloqueados en código)', () => {
    process.env.ALLOWED_EMAIL_DOMAINS = 'gmail.com,hotmail.com';

    expect(getAllowedEmailDomains()).toEqual(['uttcampus.edu.mx', 'utt.edu.mx']);
    expect(isInstitutionalEmail('alguien@gmail.com')).toBe(false);
    expect(isInstitutionalEmail('alumno@utt.edu.mx')).toBe(true);
  });

  it('rechaza correos de dominios ajenos, vacíos o mal formados', () => {
    expect(isInstitutionalEmail('alguien@gmail.com')).toBe(false);
    expect(isInstitutionalEmail('alguien@hotmail.com')).toBe(false);
    expect(isInstitutionalEmail('alguien@otro.edu.mx')).toBe(false);
    expect(isInstitutionalEmail('sin-arroba')).toBe(false);
    expect(isInstitutionalEmail('@uttcampus.edu.mx')).toBe(false);
    expect(isInstitutionalEmail('alguien@')).toBe(false);
  });

  it('describe los dominios para los mensajes de error', () => {
    expect(describeAllowedEmailDomains()).toBe(
      '@uttcampus.edu.mx y @utt.edu.mx',
    );
  });
});
