import { Module } from '@nestjs/common';
import { IngestController } from './ingest.controller';
import { SavingsModule } from '../savings/savings.module';
import { IngestService } from './ingest.service';

/** Payment messages from the Android companion. */
@Module({ imports: [SavingsModule], controllers: [IngestController], providers: [IngestService] })
export class IngestModule {}
