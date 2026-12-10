import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { UploadedFile as StoredFile } from './entities/uploaded-file.entity';

export const MAX_UPLOAD_SIZE = 10 * 1024 * 1024;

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
  id: string;
  url: string;
  name: string;
  mimeType: string;
  size: number;
}

@Controller('uploads')
export class UploadsController {
  constructor(
    @InjectRepository(StoredFile)
    private readonly files: Repository<StoredFile>,
  ) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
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
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: Request,
    @CurrentUser('sub') userId: string,
  ): Promise<UploadedAttachment> {
    if (!file) {
      throw new BadRequestException(
        'Adjunta un archivo en el campo "file" (máximo 10 MB).',
      );
    }

    const stored = await this.files.save(
      this.files.create({
        id: randomUUID(),
        name: Buffer.from(file.originalname, 'latin1').toString('utf8'),
        mimeType: file.mimetype,
        size: file.size,
        data: file.buffer,
        createdBy: userId ?? null,
      }),
    );

    const host = request.get('host') ?? 'localhost:3000';

    return {
      id: stored.id,
      url: `${request.protocol}://${host}/uploads/${stored.id}`,
      name: stored.name,
      mimeType: stored.mimeType,
      size: stored.size,
    };
  }

  @Public()
  @Get(':id')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.files.findOneBy({ id });
    if (!file) {
      throw new NotFoundException('Archivo no encontrado');
    }

    response.setHeader('Content-Type', file.mimeType);
    response.setHeader('Content-Length', String(file.size));
    response.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    );
    response.setHeader(
      'Cache-Control',
      'public, max-age=31536000, immutable',
    );
    response.send(file.data);
  }
}
