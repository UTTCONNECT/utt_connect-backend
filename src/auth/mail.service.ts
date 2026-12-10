import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('mail.host');
    const user = this.config.get<string>('mail.user');
    const pass = this.config.get<string>('mail.pass');
    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port: this.config.get<number>('mail.port') ?? 587,
        secure: this.config.get<boolean>('mail.secure') ?? false,
        auth: { user, pass },
      });
    }
  }

  isConfigured(): boolean {
    return this.transporter !== null;
  }

  async sendMagicLink(email: string, link: string): Promise<boolean> {
    if (!this.transporter) return false;
    const from = this.config.get<string>('mail.from') ?? 'UTT Connect <no-reply@uttconnect.local>';
    await this.transporter.sendMail({
      from,
      to: email,
      subject: 'Tu enlace de acceso a UTT Connect',
      text: `Hola,\n\nUsa este enlace para iniciar sesión en UTT Connect:\n${link}\n\nSi no solicitaste este acceso, puedes ignorar este mensaje.\n`,
      html: `<p>Hola,</p><p>Usa este enlace para iniciar sesión en <strong>UTT Connect</strong>:</p><p><a href="${link}">Iniciar sesión</a></p><p>Si no solicitaste este acceso, puedes ignorar este mensaje.</p>`,
    });
    this.logger.log(`Magic link enviado a ${email}`);
    return true;
  }
}
