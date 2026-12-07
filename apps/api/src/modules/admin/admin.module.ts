import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { AdminGuard, AuditInterceptor } from './admin.guard';
import { AdminsController } from './admins.controller';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';

@Global()
@Module({
  controllers: [AdminAuthController, AdminsController, AuditController],
  providers: [
    AdminAuthService,
    AuditService,
    AdminGuard,
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [AdminAuthService, AuditService, AdminGuard],
})
export class AdminModule {}
