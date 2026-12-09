import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RequestMagicLinkDto } from './request-magic-link.dto';

describe('RequestMagicLinkDto', () => {
  async function validateEmail(email: string) {
    const dto = plainToInstance(RequestMagicLinkDto, { email });
    return validate(dto);
  }

  it('acepta un correo @uttcampus.edu.mx y lo normaliza', async () => {
    const dto = plainToInstance(RequestMagicLinkDto, {
      email: '  Alumno@UTTCampus.edu.mx ',
    });
    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
    expect(dto.email).toBe('alumno@uttcampus.edu.mx');
  });

  it('acepta un correo @utt.edu.mx', async () => {
    const errors = await validateEmail('docente@utt.edu.mx');

    expect(errors).toHaveLength(0);
  });

  it('rechaza correos de dominios ajenos', async () => {
    const errors = await validateEmail('alguien@gmail.com');

    expect(errors).toHaveLength(1);
    expect(errors[0].constraints?.isInstitutionalEmail).toContain(
      'correos institucionales',
    );
  });

  it('rechaza correos con formato inválido', async () => {
    const errors = await validateEmail('no-es-un-correo');

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].constraints).toHaveProperty('isEmail');
  });
});
