import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuthGuard } from '../../common/auth/auth.guard';
import { AlertsModule } from '../alerts/alerts.module';
import { AdminContentController } from './admin-content.controller';
import { AdminModerationController } from './admin-moderation.controller';
import { AdminOpsController } from './admin-ops.controller';
import { AdminPlatformController, I18nController } from './admin-platform.controller';
import { AdminUsersController, MyDataRequestsController } from './admin-users.controller';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { AdminGuard, AuditInterceptor } from './admin.guard';
import { AdminsController } from './admins.controller';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';

@Global()
@Module({
  imports: [AlertsModule],
  controllers: [
    AdminAuthController,
    AdminsController,
    AuditController,
    AdminUsersController,
    MyDataRequestsController,
    AdminModerationController,
    AdminContentController,
    AdminPlatformController,
    AdminOpsController,
    I18nController,
  ],
  providers: [
    AdminAuthService,
    AuditService,
    AdminGuard,
    AuthGuard,
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [AdminAuthService, AuditService, AdminGuard],
})
export class AdminModule {}
