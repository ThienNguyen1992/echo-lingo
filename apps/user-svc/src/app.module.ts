import { CommonModule } from '@echo-lingo/nest-common';
import { Module } from '@nestjs/common';

export const SERVICE_NAME = 'user-svc';
export const DEFAULT_PORT = 4001;

@Module({
  imports: [CommonModule.forRoot({ service: SERVICE_NAME, defaultPort: DEFAULT_PORT })],
})
export class AppModule {}
