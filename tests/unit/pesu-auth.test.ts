import { describe, expect, it } from "vitest";
import {
  isSuperAdminSrn,
  mapPesuBranch,
  mapPesuCampus,
  parsePesuAuthResponse,
  parsePesuSemester,
} from "@/lib/auth/pesu-auth";

describe("PESU Auth (pesu-dev/auth) Integration Helpers", () => {
  it("identifies Super-Admin SRN PES1UG25CS527 and custom allowlists case-insensitively", () => {
    expect(isSuperAdminSrn("PES1UG25CS527")).toBe(true);
    expect(isSuperAdminSrn("  pes1ug25cs527 ")).toBe(true);
    expect(isSuperAdminSrn("PES1UG25CS528")).toBe(false);
    expect(isSuperAdminSrn("PES2UG24EC100", "PES1UG25CS527, pes2ug24ec100")).toBe(
      true,
    );
  });

  it("maps campus codes, academic branches, and semesters accurately", () => {
    expect(mapPesuCampus("RR", 1, "PES1UG25CS527")).toBe("RR");
    expect(mapPesuCampus("Electronic City", 2, "PES2UG24EC001")).toBe("EC");
    expect(mapPesuCampus(null, 2, null)).toBe("EC");
    expect(mapPesuCampus(null, null, "PES2UG25CS010")).toBe("EC");

    expect(mapPesuBranch("CS", "Computer Science and Engineering")).toBe("CSE");
    expect(mapPesuBranch("AIML", null)).toBe("CSE (AI & ML)");
    expect(mapPesuBranch("EC", "Electronics and Communication")).toBe("ECE");
    expect(mapPesuBranch("UNKNOWN", "Aerospace")).toBe("Other");

    expect(parsePesuSemester(3)).toBe(3);
    expect(parsePesuSemester("Sem-5")).toBe(5);
    expect(parsePesuSemester(null)).toBe(1);
  });

  it("parses both snake_case and camelCase PESU Auth responses and grants Super-Admin on PES1UG25CS527", () => {
    const adminRes = parsePesuAuthResponse(
      {
        status: true,
        profile: {
          name: "Soham",
          prn: "PES1202500527",
          srn: "pes1ug25cs527",
          email: "Soham@pesu.edu",
          mobile: "+91 98765-43210",
          campus_code: 1,
          branch_short_code: "CSE",
          semester: 3,
        },
      },
      "PES1UG25CS527",
    );

    expect(adminRes).toEqual({
      srn: "PES1UG25CS527",
      prn: "PES1202500527",
      fullName: "Soham",
      email: "soham@pesu.edu",
      phone: "+919876543210",
      campus: "RR",
      branch: "CSE",
      semester: 3,
      isSuperAdmin: true,
    });

    const studentRes = parsePesuAuthResponse(
      {
        success: true,
        profile: {
          name: "Ananya",
          srn: "PES2UG24EC019",
          campus: "EC",
          branchShortCode: "EC",
          semester: "Sem-5",
        },
      },
      "PES2UG24EC019",
    );

    expect(studentRes?.isSuperAdmin).toBe(false);
    expect(studentRes?.campus).toBe("EC");
    expect(studentRes?.branch).toBe("ECE");
    expect(studentRes?.email).toBe("pes2ug24ec019@pesu.clubs.local");

    expect(parsePesuAuthResponse({ status: false }, "PES1UG25CS527")).toBeNull();
  });
});
