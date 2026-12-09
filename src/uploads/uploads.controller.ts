import {
  BadRequestException,
  Controller,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { existsSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { extname, join } from 'node:path';
import { diskStorage } from 'multer';

export const MAX_UPLOAD_SIZE = 10 * 1024 * 1024;
export const UPLOADS_DIRECTORY = join(process.cwd(), 'uploads');

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'text/plain',
  'text/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

interface UploadedAttachment {
  url: string;
  name: string;
  mimeType: string;
  size: number;
}

@Controller('uploads')
export class UploadsController {
  constructor() {
    if (!existsSync(UPLOADS_DIRECTORY)) {
      mkdirSync(UPLOADS_DIRECTORY, { recursive: true });
    }
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: UPLOADS_DIRECTORY,
        filename: (_request, file, callback) => {
          const extension = extname(file.originalname).toLowerCase();
          callback(null, `${randomUUID()}${extension}`);
        },
      }),
      limits: { fileSize: MAX_UPLOAD_SIZE },
      fileFilter: (_request, file, callback) => {
        if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
          callback(
            new BadRequestException(
              'Tipo de archivo no permitido. Usa PDF, Office, texto o imágenes.',
            ),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: Request,
  ): UploadedAttachment {
    if (!file) {
      throw new BadRequestException(
        'Adjunta un archivo en el campo "file" (máximo 10 MB).',
      );
    }

    const host = request.get('host') ?? 'localhost:3000';

    return {
      url: `${request.protocol}://${host}/uploads/${file.filename}`,
      name: Buffer.from(file.originalname, 'latin1').toString('utf8'),
      mimeType: file.mimetype,
      size: file.size,
    };
  }
}
