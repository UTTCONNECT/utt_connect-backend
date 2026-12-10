import {
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { App, cert, getApps, initializeApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth } from 'firebase-admin/auth';

@Injectable()
export class FirebaseService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseService.name);
  private app: App | null = null;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    this.ensureApp();
  }

  private ensureApp(): App | null {
    if (this.app) {
      return this.app;
    }

    const projectId = this.config.get<string>('firebase.projectId');
    if (!projectId) {
      this.logger.warn(
        'FIREBASE_PROJECT_ID no está configurado: el flujo de autenticación no podrá validar tokens.',
      );
      return null;
    }

    const emulatorHost = this.config.get<string>('firebase.authEmulatorHost');
    if (emulatorHost) {
      // El SDK de Firebase Admin lee esta variable al inicializar.
      process.env.FIREBASE_AUTH_EMULATOR_HOST = emulatorHost;
      this.logger.log(`Firebase Auth usando emulador en ${emulatorHost}`);
    }

    const existing = getApps();
    if (existing.length > 0) {
      this.app = existing[0];
      return this.app;
    }

    const serviceAccountJson = this.config.get<string>('firebase.serviceAccountJson');
    if (serviceAccountJson) {
      const credentials = JSON.parse(serviceAccountJson) as Parameters<typeof cert>[0];
      this.app = initializeApp({ projectId, credential: cert(credentials) });
      return this.app;
    }

    // Sin emulador ni JSON: usa ADC (GOOGLE_APPLICATION_CREDENTIALS / entorno GCP).
    this.app = initializeApp({ projectId });
    return this.app;
  }

  private auth() {
    const app = this.ensureApp();
    if (!app) {
      throw new ServiceUnavailableException(
        'Firebase Authentication no está configurado',
      );
    }
    return getAuth(app);
  }

  generateSignInLink(email: string, continueUrl: string): Promise<string> {
    return this.auth().generateSignInWithEmailLink(email, {
      url: continueUrl,
      handleCodeInApp: true,
    });
  }

  /**
   * Envía el correo con el enlace usando la API REST de Identity Toolkit.
   * Requiere FIREBASE_WEB_API_KEY; si no está configurada, el enlace se
   * genera pero no se envía (modo desarrollo con `devLink`).
   */
  async sendSignInEmail(email: string, continueUrl: string): Promise<boolean> {
    const apiKey = this.config.get<string>('firebase.webApiKey');
    if (!apiKey) {
      return false;
    }

    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestType: 'EMAIL_SIGNIN',
          email,
          continueUrl,
          canHandleCodeInApp: true,
        }),
      },
    );

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(
        `Firebase sendOobCode falló (${response.status}): ${detail.slice(0, 300)}`,
      );
    }

    return true;
  }

  verifyIdToken(idToken: string): Promise<DecodedIdToken> {
    return this.auth().verifyIdToken(idToken);
  }
}
