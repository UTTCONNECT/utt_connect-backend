import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UploadedFile } from './entities/uploaded-file.entity';
import { UploadsController } from './uploads.controller';

@Module({
  imports: [TypeOrmModule.forFeature([UploadedFile])],
  controllers: [UploadsController],
})
export class UploadsModule {}
