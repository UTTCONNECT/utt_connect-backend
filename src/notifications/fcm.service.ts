import { Injectable, Logger } from '@nestjs/common';
import { getApps } from 'firebase-admin/app';
import { getMessaging, Messaging } from 'firebase-admin/messaging';

export interface PushResult {
  successCount: number;
  failureCount: number;
  invalidTokens: string[];
  skipped?: boolean;
}

@Injectable()
export class FcmService {
  private readonly logger = new Logger(FcmService.name);

  private messaging(): Messaging | null {
    const apps = getApps();
    if (apps.length === 0) {
      return null;
    }

    try {
      return getMessaging(apps[0]);
    } catch (error) {
      this.logger.warn(
        `FCM no disponible: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  async sendToTokens(
    tokens: string[],
    title: string,
    body: string,
    data: Record<string, string> = {},
  ): Promise<PushResult> {
    const unique = [...new Set(tokens.filter(Boolean))];
    const invalidTokens: string[] = [];

    if (unique.length === 0) {
      return { successCount: 0, failureCount: 0, invalidTokens };
    }

    const messaging = this.messaging();
    if (!messaging) {
      this.logger.warn(
        'FCM omitido: no hay una app de Firebase inicializada con credenciales.',
      );
      return {
        successCount: 0,
        failureCount: unique.length,
        invalidTokens,
        skipped: true,
      };
    }

    let successCount = 0;
    let failureCount = 0;

    for (let index = 0; index < unique.length; index += 500) {
      const chunk = unique.slice(index, index + 500);

      try {
        const response = await messaging.sendEachForMulticast({
          tokens: chunk,
          notification: { title, body },
          data,
        });

        successCount += response.successCount;
        failureCount += response.failureCount;

        response.responses.forEach((result, responseIndex) => {
          const code = result.error?.code ?? '';
          if (
            code === 'messaging/invalid-registration-token' ||
            code === 'messaging/registration-token-not-registered'
          ) {
            invalidTokens.push(chunk[responseIndex]);
          }
        });
      } catch (error) {
        failureCount += chunk.length;
        this.logger.error(
          'Error enviando notificaciones push',
          error instanceof Error ? error.stack : String(error),
        );
      }
    }

    return { successCount, failureCount, invalidTokens };
  }
}
