import {
  DEFAULT_ALLOWED_EMAIL_DOMAINS,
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

  it('usa los dominios por defecto cuando la variable no está definida', () => {
    delete process.env.ALLOWED_EMAIL_DOMAINS;

    expect(getAllowedEmailDomains()).toEqual([
      ...DEFAULT_ALLOWED_EMAIL_DOMAINS,
    ]);
  });

  it('acepta correos de ambos dominios institucionales por defecto', () => {
    delete process.env.ALLOWED_EMAIL_DOMAINS;

    expect(isInstitutionalEmail('alumno@uttcampus.edu.mx')).toBe(true);
    expect(isInstitutionalEmail('docente@utt.edu.mx')).toBe(true);
  });

  it('normaliza la lista configurada (mayúsculas, espacios y @)', () => {
    process.env.ALLOWED_EMAIL_DOMAINS = ' UTT.edu.mx , @Otro.Edu.MX ';

    expect(getAllowedEmailDomains()).toEqual(['utt.edu.mx', 'otro.edu.mx']);
  });

  it('rechaza correos de dominios ajenos, vacíos o mal formados', () => {
    process.env.ALLOWED_EMAIL_DOMAINS = 'uttcampus.edu.mx';

    expect(isInstitutionalEmail('alguien@gmail.com')).toBe(false);
    expect(isInstitutionalEmail('alguien@utt.edu.mx')).toBe(false);
    expect(isInstitutionalEmail('sin-arroba')).toBe(false);
    expect(isInstitutionalEmail('@uttcampus.edu.mx')).toBe(false);
    expect(isInstitutionalEmail('alguien@')).toBe(false);
  });

  it('describe los dominios para los mensajes de error', () => {
    process.env.ALLOWED_EMAIL_DOMAINS = 'uttcampus.edu.mx,utt.edu.mx';

    expect(describeAllowedEmailDomains()).toBe(
      '@uttcampus.edu.mx, @utt.edu.mx',
    );
  });
});
