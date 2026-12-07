import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  BadRequestException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { ALL_PERMISSIONS } from './admin.constants';
import { AdminGuard, CurrentAdmin, Permissions, RequireReauth } from './admin.guard';
import { type AdminPrincipal, type AdminRequest } from './admin.types';
import { AuditService } from './audit.service';
import { hashPassword, passwordProblem } from './password';

class CreateAdminDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(1) @MaxLength(64) displayName!: string;
  @IsString() @MaxLength(200) password!: string;
  @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) roleCodes!: string[];
}

class SetRolesDto {
  @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) roleCodes!: string[];
}

class SetStatusDto {
  @IsIn(['active', 'disabled']) status!: 'active' | 'disabled';
}

class RoleDto {
  @Matches(/^[a-z][a-z0-9_]{2,47}$/) code!: string;
  @IsString() @MinLength(1) @MaxLength(64) name!: string;
  @IsArray() @ArrayMaxSize(64) @IsIn(ALL_PERMISSIONS, { each: true }) permissions!: string[];
}

class RolePermissionsDto {
  @IsArray() @ArrayMaxSize(64) @IsIn(ALL_PERMISSIONS, { each: true }) permissions!: string[];
}

/** Staff accounts, roles and permissions (TZ 8.1). Granting roles needs a second confirmation. */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async rolesByCode(codes: string[]) {
    const roles = await this.prisma.role.findMany({ where: { code: { in: codes } } });
    if (roles.length !== new Set(codes).size) {
      throw new BadRequestException({ code: 'ROLE_UNKNOWN', message: 'Unknown role' });
    }
    return roles;
  }

  @Get('permissions')
  @Permissions('admins.read')
  permissions() {
    return this.prisma.permission.findMany({ orderBy: { code: 'asc' } });
  }

  @Get('roles')
  @Permissions('admins.read')
  async roles() {
    const roles = await this.prisma.role.findMany({
      include: { permissions: true, _count: { select: { admins: true } } },
      orderBy: { code: 'asc' },
    });
    return roles.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      isSystem: r.isSystem,
      admins: r._count.admins,
      permissions: r.permissions.map((p) => p.permissionCode).sort(),
    }));
  }

  @Post('roles')
  @HttpCode(201)
  @Permissions('roles.write')
  @RequireReauth()
  async createRole(@Body() dto: RoleDto, @Req() req: AdminRequest) {
    if (await this.prisma.role.findUnique({ where: { code: dto.code } })) {
      throw new ConflictException({ code: 'ROLE_EXISTS', message: 'Role code is taken' });
    }
    const role = await this.prisma.role.create({
      data: {
        code: dto.code,
        name: dto.name,
        permissions: {
          create: [...new Set(dto.permissions)].map((permissionCode) => ({ permissionCode })),
        },
      },
    });
    await this.audit.record(req, {
      action: 'role.create',
      targetType: 'role',
      targetId: role.id,
      after: dto,
    });
    return { id: role.id };
  }

  @Put('roles/:id/permissions')
  @Permissions('roles.write')
  @RequireReauth()
  async setRolePermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RolePermissionsDto,
    @Req() req: AdminRequest,
  ) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { permissions: true },
    });
    if (!role) throw new NotFoundException({ code: 'ROLE_NOT_FOUND', message: 'Role not found' });
    if (role.code === 'super_admin') {
      throw new BadRequestException({
        code: 'ROLE_LOCKED',
        message: 'Super Admin keeps all permissions',
      });
    }
    const next = [...new Set(dto.permissions)];
    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId: id } }),
      this.prisma.rolePermission.createMany({
        data: next.map((permissionCode) => ({ roleId: id, permissionCode })),
      }),
    ]);
    await this.audit.record(req, {
      action: 'role.permissions',
      targetType: 'role',
      targetId: id,
      before: role.permissions.map((p) => p.permissionCode).sort(),
      after: next.sort(),
    });
    return { ok: true };
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @Permissions('roles.write')
  @RequireReauth()
  async deleteRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AdminRequest,
  ): Promise<void> {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { _count: { select: { admins: true } } },
    });
    if (!role) throw new NotFoundException({ code: 'ROLE_NOT_FOUND', message: 'Role not found' });
    if (role.isSystem || role._count.admins > 0) {
      throw new BadRequestException({
        code: 'ROLE_IN_USE',
        message: 'Built-in or assigned roles cannot be deleted',
      });
    }
    await this.prisma.role.delete({ where: { id } });
    await this.audit.record(req, {
      action: 'role.delete',
      targetType: 'role',
      targetId: id,
      before: { code: role.code },
    });
  }

  @Get('admins')
  @Permissions('admins.read')
  async admins() {
    const admins = await this.prisma.adminUser.findMany({
      where: { sponsorId: null },
      include: { roles: { include: { role: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return admins.map((a) => ({
      id: a.id,
      email: a.email,
      displayName: a.displayName,
      status: a.status,
      totpEnabled: a.totpEnabledAt !== null,
      lastLoginAt: a.lastLoginAt,
      roles: a.roles.map((r) => r.role.code),
    }));
  }

  @Post('admins')
  @HttpCode(201)
  @Permissions('admins.write')
  @RequireReauth()
  async createAdmin(
    @Body() dto: CreateAdminDto,
    @CurrentAdmin() actor: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const email = dto.email.trim().toLowerCase();
    if (passwordProblem(dto.password)) {
      throw new BadRequestException({
        code: 'PASSWORD_WEAK',
        message: 'Choose a stronger password',
      });
    }
    if (await this.prisma.adminUser.findUnique({ where: { email } })) {
      throw new ConflictException({ code: 'ADMIN_EXISTS', message: 'E-mail is already used' });
    }
    const roles = await this.rolesByCode(dto.roleCodes);
    const admin = await this.prisma.adminUser.create({
      data: {
        email,
        displayName: dto.displayName,
        passwordHash: await hashPassword(dto.password),
        mustChangePassword: true,
        roles: { create: roles.map((r) => ({ roleId: r.id, grantedBy: actor.id })) },
      },
    });
    await this.audit.record(req, {
      action: 'admin.create',
      targetType: 'admin',
      targetId: admin.id,
      after: { email, roles: dto.roleCodes },
    });
    return { id: admin.id };
  }

  @Put('admins/:id/roles')
  @Permissions('admins.write')
  @RequireReauth()
  async setRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetRolesDto,
    @CurrentAdmin() actor: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const admin = await this.prisma.adminUser.findUnique({
      where: { id },
      include: { roles: { include: { role: true } } },
    });
    if (!admin)
      throw new NotFoundException({ code: 'ADMIN_NOT_FOUND', message: 'Staff member not found' });
    const roles = await this.rolesByCode(dto.roleCodes);
    const before = admin.roles.map((r) => r.role.code).sort();
    if (
      id === actor.id &&
      before.includes('super_admin') &&
      !dto.roleCodes.includes('super_admin')
    ) {
      throw new BadRequestException({
        code: 'ADMIN_SELF_DEMOTE',
        message: 'You cannot remove your own Super Admin role',
      });
    }
    await this.prisma.$transaction([
      this.prisma.adminUserRole.deleteMany({ where: { adminId: id } }),
      this.prisma.adminUserRole.createMany({
        data: roles.map((r) => ({ adminId: id, roleId: r.id, grantedBy: actor.id })),
      }),
      // Fresh permissions apply at once: other sessions are signed out.
      this.prisma.adminSession.updateMany({
        where: { adminId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.record(req, {
      action: 'admin.roles',
      targetType: 'admin',
      targetId: id,
      before,
      after: [...dto.roleCodes].sort(),
    });
    return { ok: true };
  }

  @Put('admins/:id/status')
  @Permissions('admins.write')
  @RequireReauth()
  async setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetStatusDto,
    @CurrentAdmin() actor: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    if (id === actor.id) {
      throw new BadRequestException({
        code: 'ADMIN_SELF_DISABLE',
        message: 'You cannot disable yourself',
      });
    }
    const admin = await this.prisma.adminUser.findUnique({ where: { id } });
    if (!admin)
      throw new NotFoundException({ code: 'ADMIN_NOT_FOUND', message: 'Staff member not found' });
    await this.prisma.$transaction([
      this.prisma.adminUser.update({ where: { id }, data: { status: dto.status } }),
      this.prisma.adminSession.updateMany({
        where: { adminId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.record(req, {
      action: 'admin.status',
      targetType: 'admin',
      targetId: id,
      before: { status: admin.status },
      after: { status: dto.status },
    });
    return { ok: true };
  }

  @Post('admins/:id/reset-2fa')
  @HttpCode(204)
  @Permissions('admins.write')
  @RequireReauth()
  async reset2fa(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest): Promise<void> {
    const admin = await this.prisma.adminUser.findUnique({ where: { id } });
    if (!admin)
      throw new NotFoundException({ code: 'ADMIN_NOT_FOUND', message: 'Staff member not found' });
    await this.prisma.$transaction([
      this.prisma.adminUser.update({
        where: { id },
        data: { totpSecretEnc: null, totpEnabledAt: null },
      }),
      this.prisma.adminSession.updateMany({
        where: { adminId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.record(req, {
      action: 'admin.reset_2fa',
      targetType: 'admin',
      targetId: id,
      before: { totp: true },
      after: { totp: false },
    });
  }
}
