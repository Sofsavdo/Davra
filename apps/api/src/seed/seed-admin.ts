import { ALL_PERMISSIONS, PERMISSIONS, SYSTEM_ROLES } from '../modules/admin/admin.constants';
import { hashPassword, passwordProblem } from '../modules/admin/password';
import { type PrismaClient } from '../generated/prisma/client';

/**
 * Permissions, the 5 built-in roles and (optionally) the first Super Admin. Idempotent.
 * The bootstrap account must change its password at first sign-in and enrol 2FA.
 */
export async function seedAdmin(
  prisma: PrismaClient,
  bootstrap: { email?: string; password?: string } = {},
): Promise<{ createdBootstrap: boolean }> {
  for (const code of ALL_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code },
      create: { code, description: PERMISSIONS[code] },
      update: { description: PERMISSIONS[code] },
    });
  }
  for (const [code, def] of Object.entries(SYSTEM_ROLES)) {
    const role = await prisma.role.upsert({
      where: { code },
      create: { code, name: def.name, isSystem: true },
      update: { isSystem: true },
    });
    // Built-in roles gain new permissions on upgrade; permissions an admin removed by hand stay removed
    // only for custom roles, so for built-ins we add what is missing and never delete.
    await prisma.rolePermission.createMany({
      data: def.permissions.map((permissionCode) => ({ roleId: role.id, permissionCode })),
      skipDuplicates: true,
    });
  }

  const email = bootstrap.email?.trim().toLowerCase();
  if (!email || !bootstrap.password) return { createdBootstrap: false };
  if ((await prisma.adminUser.count()) > 0) return { createdBootstrap: false };
  if (passwordProblem(bootstrap.password)) {
    throw new Error('ADMIN_BOOTSTRAP_PASSWORD is too weak (12+ chars, 3 character classes)');
  }
  const superRole = await prisma.role.findUniqueOrThrow({ where: { code: 'super_admin' } });
  await prisma.adminUser.create({
    data: {
      email,
      displayName: 'Super Admin',
      passwordHash: await hashPassword(bootstrap.password),
      mustChangePassword: true,
      roles: { create: [{ roleId: superRole.id }] },
    },
  });
  return { createdBootstrap: true };
}
