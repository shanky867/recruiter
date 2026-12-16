import { eq } from "drizzle-orm";
import { dbAdmin, getPoolClient } from "./index";
import {
  clubDomains,
  clubMembers,
  clubRolePermissions,
  clubRoles,
  clubs,
  memberRoleAssignments,
  profiles,
} from "./schema";
import { createAdminSupabaseClient } from "@/lib/auth/supabase-server";
import { PRESET_CLUB_ROLES } from "@/lib/rbac/constants";

interface SeedUserSpec {
  email: string;
  password: string;
  fullName: string;
  srn: string;
  campus: "RR" | "EC";
  branch: string;
  semester: number;
  isSuperAdmin: boolean;
}

const SEED_USERS: readonly SeedUserSpec[] = [
  {
    email: "admin@pesuclubs.local",
    password: "SeedPassword!2026",
    fullName: "Platform Super Admin",
    srn: "PES1UG25CS527",
    campus: "RR",
    branch: "CSE",
    semester: 3,
    isSuperAdmin: true,
  },
  {
    email: "head.acm@pesuclubs.local",
    password: "SeedPassword!2026",
    fullName: "Aditi Rao",
    srn: "PES1UG23CS042",
    campus: "RR",
    branch: "CSE",
    semester: 6,
    isSuperAdmin: false,
  },
  {
    email: "head.ieee@pesuclubs.local",
    password: "SeedPassword!2026",
    fullName: "Rohan Kulkarni",
    srn: "PES2UG23EC118",
    campus: "EC",
    branch: "ECE",
    semester: 6,
    isSuperAdmin: false,
  },
  {
    email: "student1@pesuclubs.local",
    password: "SeedPassword!2026",
    fullName: "Sneha Nair",
    srn: "PES1UG24CS029",
    campus: "RR",
    branch: "CSE",
    semester: 4,
    isSuperAdmin: false,
  },
  {
    email: "student2@pesuclubs.local",
    password: "SeedPassword!2026",
    fullName: "Kabir Verma",
    srn: "PES2UG24CS201",
    campus: "EC",
    branch: "CSE (AI & ML)",
    semester: 4,
    isSuperAdmin: false,
  },
];

async function ensureUser(spec: SeedUserSpec): Promise<string> {
  const existing = await dbAdmin
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.srn, spec.srn))
    .limit(1);

  if (existing[0]) return existing[0].id;

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: spec.email,
    password: spec.password,
    email_confirm: true,
  });

  if (error || !data.user) {
    throw new Error(`Failed seeding user ${spec.email}: ${error?.message}`);
  }

  await dbAdmin.insert(profiles).values({
    id: data.user.id,
    srn: spec.srn,
    fullName: spec.fullName,
    email: spec.email,
    campus: spec.campus,
    branch: spec.branch,
    semester: spec.semester,
    isSuperAdmin: spec.isSuperAdmin,
    dpdpConsentAt: new Date(),
  });

  return data.user.id;
}

async function ensureClub(input: {
  slug: string;
  name: string;
  tagline: string;
  category: string;
  campus: "RR" | "EC" | "BOTH";
  accentColor: string;
  headUserId: string;
  createdBy: string;
  domains: Array<{ name: string; slug: string }>;
}) {
  const existing = await dbAdmin
    .select({ id: clubs.id })
    .from(clubs)
    .where(eq(clubs.slug, input.slug))
    .limit(1);

  if (existing[0]) return;

  const [club] = await dbAdmin
    .insert(clubs)
    .values({
      slug: input.slug,
      name: input.name,
      tagline: input.tagline,
      category: input.category,
      campus: input.campus,
      accentColor: input.accentColor,
      createdBy: input.createdBy,
    })
    .returning({ id: clubs.id });

  await dbAdmin.insert(clubDomains).values(
    input.domains.map((d, idx) => ({
      clubId: club.id,
      name: d.name,
      slug: d.slug,
      sortOrder: idx,
    })),
  );

  let headRoleId: string | undefined;

  for (const preset of PRESET_CLUB_ROLES) {
    const [role] = await dbAdmin
      .insert(clubRoles)
      .values({
        clubId: club.id,
        name: preset.name,
        slug: preset.slug,
        rank: preset.rank,
        isSystem: preset.isSystem,
      })
      .returning({ id: clubRoles.id });

    if (preset.slug === "head") headRoleId = role.id;

    if (preset.permissions.length > 0) {
      await dbAdmin.insert(clubRolePermissions).values(
        preset.permissions.map((perm) => ({
          roleId: role.id,
          permissionKey: perm,
        })),
      );
    }
  }

  if (!headRoleId) throw new Error("Head role missing after seed");

  const [member] = await dbAdmin
    .insert(clubMembers)
    .values({
      clubId: club.id,
      userId: input.headUserId,
      status: "ACTIVE",
    })
    .returning({ id: clubMembers.id });

  await dbAdmin.insert(memberRoleAssignments).values({
    clubMemberId: member.id,
    clubRoleId: headRoleId,
    assignedBy: input.createdBy,
  });
}

async function main() {
  const userIds = new Map<string, string>();
  for (const spec of SEED_USERS) {
    userIds.set(spec.email, await ensureUser(spec));
  }

  const adminId = userIds.get("admin@pesuclubs.local")!;
  const acmHeadId = userIds.get("head.acm@pesuclubs.local")!;
  const ieeeHeadId = userIds.get("head.ieee@pesuclubs.local")!;

  await ensureClub({
    slug: "acm-pesu",
    name: "ACM PESU",
    tagline: "Association for Computing Machinery — RR Campus Student Chapter",
    category: "Technical",
    campus: "RR",
    accentColor: "#2563EB",
    headUserId: acmHeadId,
    createdBy: adminId,
    domains: [
      { name: "Web & Systems", slug: "web-systems" },
      { name: "AI & ML", slug: "ai-ml" },
      { name: "Design & Media", slug: "design-media" },
    ],
  });

  await ensureClub({
    slug: "ieee-ec",
    name: "IEEE PESU EC",
    tagline: "Advancing Technology for Humanity — EC Campus",
    category: "Engineering",
    campus: "EC",
    accentColor: "#0F766E",
    headUserId: ieeeHeadId,
    createdBy: adminId,
    domains: [
      { name: "Robotics & Embedded", slug: "robotics" },
      { name: "Software", slug: "software" },
    ],
  });

  console.log("Milestone 1 seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getPoolClient().end();
  });
