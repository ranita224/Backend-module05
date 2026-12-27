import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CampusEvent } from '../events/event.entity.js';
import { Registration } from '../registrations/registration.entity.js';
import { User } from '../users/user.entity.js';
import { InitialSchema1766000000000 } from './migrations/1766000000000-initial-schema.js';
import { SeedService } from './seed.service.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.getOrThrow<string>('DATABASE_URL'),
        ssl: config.get<boolean>('DATABASE_SSL')
          ? { rejectUnauthorized: false }
          : false,
        entities: [User, CampusEvent, Registration],
        migrations: [InitialSchema1766000000000],
        migrationsRun: true, // the schema is created/updated by migrations when the app starts
        synchronize: false, // never let the ORM change tables on its own
        logging: ['error' as const],
        retryAttempts: 3,
        retryDelay: 1000,
      }),
    }),
    TypeOrmModule.forFeature([User, CampusEvent]),
  ],
  providers: [SeedService],
})
export class DatabaseModule {}
