import {
  normalizeSrn,
  PESU_BRANCHES,
  type PesuCampus,
} from "@/lib/security/validators";

export const DEFAULT_PESU_AUTH_URL =
  "https://pesu-auth.onrender.com/authenticate";
export const DEFAULT_SUPER_ADMIN_SRN = "PES1UG25CS527";

export interface PesuAuthenticatedProfile {
  srn: string;
  prn: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  campus: PesuCampus;
  branch: (typeof PESU_BRANCHES)[number];
  semester: number;
  isSuperAdmin: boolean;
}

export function isSuperAdminSrn(srn: string, envOverride?: string): boolean {
  const rawList =
    envOverride ?? process.env.SUPER_ADMIN_SRNS ?? DEFAULT_SUPER_ADMIN_SRN;
  const allowSet = new Set(
    rawList
      .split(",")
      .map((s) => normalizeSrn(s))
      .filter(Boolean),
  );
  if (allowSet.size === 0) {
    allowSet.add(DEFAULT_SUPER_ADMIN_SRN);
  }
  return allowSet.has(normalizeSrn(srn));
}

export function mapPesuCampus(
  campus?: string | null,
  campusCode?: number | string | null,
  srn?: string | null,
): PesuCampus {
  const norm = (campus ?? "").trim().toUpperCase();
  if (norm === "EC" || norm.includes("ELECTRONIC")) return "EC";
  if (norm === "RR" || norm.includes("RING")) return "RR";

  const code = Number(campusCode);
  if (code === 2) return "EC";
  if (code === 1) return "RR";

  const upperSrn = normalizeSrn(srn ?? "");
  if (upperSrn.startsWith("PES2")) return "EC";
  return "RR";
}

export function mapPesuBranch(
  shortCode?: string | null,
  fullName?: string | null,
): (typeof PESU_BRANCHES)[number] {
  const code = (shortCode ?? "").trim().toUpperCase();
  const full = (fullName ?? "").trim().toUpperCase();

  if (code === "AIML" || full.includes("AI & ML") || full.includes("ARTIFICIAL INTELLIGENCE")) {
    return "CSE (AI & ML)";
  }
  if (code === "CS" || code === "CSE" || full.includes("COMPUTER SCIENCE")) {
    return "CSE";
  }
  if (code === "EC" || code === "ECE" || full.includes("ELECTRONICS AND COMMUNICATION")) {
    return "ECE";
  }
  if (code === "EE" || code === "EEE" || full.includes("ELECTRICAL")) {
    return "EEE";
  }
  if (code === "ME" || full.includes("MECHANICAL")) {
    return "ME";
  }
  if (code === "BT" || full.includes("BIOTECHNOLOGY")) {
    return "BT";
  }
  if (code === "BD" || code === "DESIGN" || full.includes("DESIGN")) {
    return "Design";
  }
  if (code === "BBA" || full.includes("BUSINESS ADMINISTRATION")) {
    return "BBA";
  }
  if (code === "MBA" || full.includes("MASTER OF BUSINESS")) {
    return "MBA";
  }
  if (code === "MCA" || full.includes("COMPUTER APPLICATIONS")) {
    return "MCA";
  }
  return "Other";
}

export function parsePesuSemester(raw: unknown): number {
  if (typeof raw === "number" && Number.isInteger(raw)) {
    return Math.min(8, Math.max(1, raw));
  }
  if (typeof raw === "string") {
    const match = raw.match(/([1-8])/);
    if (match) {
      return Number(match[1]);
    }
  }
  return 1;
}

export function parsePesuAuthResponse(
  payload: unknown,
  fallbackUsername: string,
): PesuAuthenticatedProfile | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;

  const succeeded = record.status === true || record.success === true;
  if (!succeeded) return null;

  const profileObj =
    record.profile && typeof record.profile === "object"
      ? (record.profile as Record<string, unknown>)
      : {};

  const rawSrn =
    (typeof profileObj.srn === "string" && profileObj.srn.trim()) ||
    (typeof profileObj.prn === "string" && profileObj.prn.trim()) ||
    fallbackUsername;
  const srn = normalizeSrn(rawSrn);
  if (!srn) return null;

  const prn =
    typeof profileObj.prn === "string" && profileObj.prn.trim()
      ? normalizeSrn(profileObj.prn)
      : null;

  const fullName =
    (typeof profileObj.name === "string" && profileObj.name.trim()) || srn;

  const rawEmail =
    typeof profileObj.email === "string" && profileObj.email.includes("@")
      ? profileObj.email.trim().toLowerCase()
      : `${srn.toLowerCase()}@pesu.clubs.local`;

  const rawPhone =
    typeof profileObj.mobile === "string"
      ? profileObj.mobile.trim()
      : typeof profileObj.phone === "string"
        ? profileObj.phone.trim()
        : "";
  const phone = rawPhone ? rawPhone.replace(/[\s\-()]/g, "") : null;

  const campus = mapPesuCampus(
    typeof profileObj.campus === "string" ? profileObj.campus : null,
    (profileObj.campus_code ?? profileObj.campusCode) as
      | number
      | string
      | null
      | undefined,
    srn,
  );

  const branch = mapPesuBranch(
    (profileObj.branch_short_code ?? profileObj.branchShortCode) as
      | string
      | null
      | undefined,
    typeof profileObj.branch === "string" ? profileObj.branch : null,
  );

  const semester = parsePesuSemester(profileObj.semester);

  return {
    srn,
    prn,
    fullName,
    email: rawEmail,
    phone,
    campus,
    branch,
    semester,
    isSuperAdmin: isSuperAdminSrn(srn),
  };
}

export type PesuAuthResult =
  | { ok: true; profile: PesuAuthenticatedProfile }
  | { ok: false; error: string };

export async function authenticateWithPesuAuth(input: {
  username: string;
  password: string;
}): Promise<PesuAuthResult> {
  const endpoint = process.env.PESU_AUTH_URL?.trim() || DEFAULT_PESU_AUTH_URL;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: input.username.trim(),
        password: input.password,
        profile: true,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });

    const data: unknown = await res.json().catch(() => null);

    if (res.status === 401) {
      return {
        ok: false,
        error: "Invalid PESU Academy SRN/PRN or password.",
      };
    }

    if (!res.ok) {
      const msg =
        data && typeof data === "object" && "message" in data
          ? String((data as { message: unknown }).message)
          : `PESU Auth returned status ${res.status}.`;
      return { ok: false, error: msg };
    }

    const parsed = parsePesuAuthResponse(data, input.username);
    if (!parsed) {
      const msg =
        data && typeof data === "object" && "message" in data
          ? String((data as { message: unknown }).message)
          : "PESU Academy authentication failed.";
      return { ok: false, error: msg };
    }

    return { ok: true, profile: parsed };
  } catch {
    return {
      ok: false,
      error:
        "Unable to reach PESU Auth service right now. Please try again in a few seconds.",
    };
  }
}
