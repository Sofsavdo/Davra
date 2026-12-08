import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { InstagramController } from './instagram.controller';
import { InstagramService } from './instagram.service';

@Module({
  imports: [SettingsModule, UsersModule],
  controllers: [InstagramController],
  providers: [InstagramService, AuthGuard],
})
export class InstagramModule {}
