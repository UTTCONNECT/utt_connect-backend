import { Injectable } from '@nestjs/common';

export interface ApiInfo {
  name: string;
  version: string;
  status: string;
}

@Injectable()
export class AppService {
  getInfo(): ApiInfo {
    return {
      name: 'UTT Connect API',
      version: '1.0.0',
      status: 'running',
    };
  }
}
