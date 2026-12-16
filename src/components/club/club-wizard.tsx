"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveClubWizardAction } from "@/actions/club";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CLUB_CATEGORIES } from "@/lib/security/club-validators";
import { compressClubImage } from "@/lib/security/image-compress";
import { CLUB_CAMPUSES } from "@/lib/security/validators";
import {
  getAccessibleTextColor,
  getContrastRatio,
  isValidHexColor,
} from "@/lib/utils/contrast";

const ACCENT_PRESETS = [
  "#2563EB",
  "#0F766E",
  "#7C3AED",
  "#DC2626",
  "#D97706",
  "#0F172A",
];

interface ClubWizardProps {
  club: {
    id: string;
    slug: string;
    name: string;
    category: string;
    campus: string;
    tagline: string;
    description: string;
    vision: string;
    logoUrl: string;
    bannerUrl: string;
    accentColor: string;
    socialLinks: Record<string, string>;
  };
  existingDomains: Array<{ id: string; name: string; description: string | null }>;
}

export function ClubWizard({ club, existingDomains }: ClubWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Step 1
  const [name, setName] = useState(club.name);
  const [category, setCategory] = useState(club.category);
  const [campus, setCampus] = useState(club.campus);
  const [tagline, setTagline] = useState(club.tagline);

  // Step 2
  const [description, setDescription] = useState(club.description);
  const [vision, setVision] = useState(club.vision);

  // Step 3 (Media)
  const [logoUrl, setLogoUrl] = useState(club.logoUrl);
  const [bannerUrl, setBannerUrl] = useState(club.bannerUrl);
  const [mediaStatus, setMediaStatus] = useState<string | null>(null);

  // Step 4 (Domains & Socials)
  const [newDomains, setNewDomains] = useState<
    Array<{ name: string; description: string }>
  >([]);
  const [domainInput, setDomainInput] = useState("");
  const [website, setWebsite] = useState(club.socialLinks.website ?? "");
  const [instagram, setInstagram] = useState(club.socialLinks.instagram ?? "");
  const [github, setGithub] = useState(club.socialLinks.github ?? "");
  const [linkedin, setLinkedin] = useState(club.socialLinks.linkedin ?? "");

  // Step 5 (Theme)
  const [accentColor, setAccentColor] = useState(club.accentColor || "#2563EB");

  const validHex = isValidHexColor(accentColor) ? accentColor : "#2563EB";
  const fgColor = getAccessibleTextColor(validHex);
  const contrastRatio = getContrastRatio(validHex, fgColor);

  async function handleMediaUpload(
    file: File | undefined,
    kind: "logo" | "banner",
  ) {
    if (!file) return;
    setError(null);
    setMediaStatus(`Compressing ${kind}...`);
    try {
      const { blob, kb } = await compressClubImage(file, kind);
      setMediaStatus(`Uploading ${kind} (${kb} KB WebP)...`);
      const fd = new FormData();
      fd.set("kind", kind);
      fd.set("file", new File([blob], `${kind}.webp`, { type: "image/webp" }));

      const res = await fetch(`/api/clubs/${club.slug}/media`, {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.error ?? "Upload failed");
      }
      if (kind === "logo") setLogoUrl(json.url);
      else setBannerUrl(json.url);
      setMediaStatus(
        `Uploaded compressed ${kind} (${kb} KB) to Supabase Storage.`,
      );
    } catch (e) {
      setMediaStatus(null);
      setError((e as Error).message);
    }
  }

  function addDomain() {
    const clean = domainInput.trim();
    if (clean.length < 2) return;
    setNewDomains((prev) => [...prev, { name: clean, description: "" }]);
    setDomainInput("");
  }

  async function handleFinish() {
    setSaving(true);
    setError(null);
    setNotice(null);

    const res = await saveClubWizardAction({
      clubId: club.id,
      name,
      category: category as (typeof CLUB_CATEGORIES)[number],
      campus: campus as (typeof CLUB_CAMPUSES)[number],
      tagline,
      description,
      vision,
      accentColor: validHex,
      socialLinks: { website, instagram, github, linkedin },
      newDomains,
    });

    setSaving(false);
    if (!res.ok) {
      setError(res.error ?? "Failed to save club setup.");
      return;
    }

    setNewDomains([]);
    setNotice(res.message ?? "Saved!");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            5-Step Club Setup Wizard
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Configure your public identity, compressed media, domains, and
            brand theme.
          </p>
        </div>
        <div className="flex gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setStep(n)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                step === n
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              Step {n}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
          {notice}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader>
            <CardTitle>
              {step === 1 && "Step 1: Basics & Campus"}
              {step === 2 && "Step 2: Story & Vision"}
              {step === 3 && "Step 3: Compressed Logo & Banner"}
              {step === 4 && "Step 4: Domains & Social Links"}
              {step === 5 && "Step 5: Brand Accent Theme"}
            </CardTitle>
            <CardDescription>
              {step === 3
                ? "Images auto-compress to WebP in your browser (Logo <=500 KB, Banner <=800 KB)."
                : "Changes apply immediately when you complete setup."}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {step === 1 && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="wiz-name">Club Name</Label>
                  <Input
                    id="wiz-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-cat">Category</Label>
                    <select
                      id="wiz-cat"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      {CLUB_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-campus">Campus</Label>
                    <select
                      id="wiz-campus"
                      value={campus}
                      onChange={(e) => setCampus(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      {CLUB_CAMPUSES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wiz-tagline">One-line Tagline</Label>
                  <Input
                    id="wiz-tagline"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="Building open-source systems at PESU"
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="wiz-desc">About the Club</Label>
                  <textarea
                    id="wiz-desc"
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                    placeholder="What does your club build, host, and stand for?"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wiz-vision">Vision &amp; Mission</Label>
                  <textarea
                    id="wiz-vision"
                    rows={3}
                    value={vision}
                    onChange={(e) => setVision(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                    placeholder="Your semester vision for incoming recruits..."
                  />
                </div>
              </>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="wiz-logo">Club Logo (max 500 KB)</Label>
                  <Input
                    id="wiz-logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) =>
                      handleMediaUpload(e.target.files?.[0], "logo")
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wiz-banner">Club Banner (max 800 KB)</Label>
                  <Input
                    id="wiz-banner"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) =>
                      handleMediaUpload(e.target.files?.[0], "banner")
                    }
                  />
                </div>
                {mediaStatus && (
                  <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                    {mediaStatus}
                  </p>
                )}
              </div>
            )}

            {step === 4 && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label>Club Domains / Departments</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {existingDomains.map((d) => (
                      <Badge key={d.id} variant="secondary">
                        {d.name}
                      </Badge>
                    ))}
                    {newDomains.map((d, idx) => (
                      <Badge key={`${d.name}-${idx}`}>+ {d.name}</Badge>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={domainInput}
                      onChange={(e) => setDomainInput(e.target.value)}
                      placeholder="Add domain (e.g. AI/ML, Design)"
                    />
                    <Button type="button" variant="outline" onClick={addDomain}>
                      Add
                    </Button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="soc-web">Website (https://)</Label>
                    <Input
                      id="soc-web"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://acm.pes.edu"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="soc-ig">Instagram (https://)</Label>
                    <Input
                      id="soc-ig"
                      value={instagram}
                      onChange={(e) => setInstagram(e.target.value)}
                      placeholder="https://instagram.com/..."
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="soc-gh">GitHub (https://)</Label>
                    <Input
                      id="soc-gh"
                      value={github}
                      onChange={(e) => setGithub(e.target.value)}
                      placeholder="https://github.com/..."
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="soc-li">LinkedIn (https://)</Label>
                    <Input
                      id="soc-li"
                      value={linkedin}
                      onChange={(e) => setLinkedin(e.target.value)}
                      placeholder="https://linkedin.com/company/..."
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="wiz-color">Primary Accent Color (#RRGGBB)</Label>
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      aria-label="Color picker"
                      value={validHex}
                      onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                      className="h-9 w-12 cursor-pointer rounded border border-slate-300"
                    />
                    <Input
                      id="wiz-color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="max-w-[140px] font-mono uppercase"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {ACCENT_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAccentColor(preset)}
                        className="h-7 w-7 rounded-full border border-slate-300"
                        style={{ backgroundColor: preset }}
                        aria-label={`Preset ${preset}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 p-3 text-xs dark:border-slate-800">
                  <strong>WCAG Contrast Check:</strong> {contrastRatio.toFixed(2)}
                  :1 using{" "}
                  <code>{fgColor === "#FFFFFF" ? "White" : "Dark Slate"}</code>{" "}
                  button text ({contrastRatio >= 4.5 ? "AA Pass" : "Auto-Adjusted"}).
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
              >
                Back
              </Button>
              {step < 5 ? (
                <Button
                  type="button"
                  onClick={() => setStep((s) => Math.min(5, s + 1))}
                >
                  Next Step
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={handleFinish}
                  disabled={saving}
                  style={{ backgroundColor: validHex, color: fgColor }}
                >
                  {saving ? "Saving..." : "Complete & Save Setup"}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="h-fit overflow-hidden">
          <div
            className="h-24 w-full bg-slate-200 bg-cover bg-center dark:bg-slate-800"
            style={
              bannerUrl
                ? { backgroundImage: `url(${bannerUrl})` }
                : { backgroundColor: validHex }
            }
          />
          <CardHeader>
            <div className="flex items-center gap-3">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoUrl}
                  alt={name}
                  className="h-12 w-12 rounded-lg object-cover"
                />
              ) : (
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-lg font-bold"
                  style={{ backgroundColor: validHex, color: fgColor }}
                >
                  {name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <CardTitle className="text-base">{name || "Club Name"}</CardTitle>
                <CardDescription>
                  {campus} · {category}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-slate-600 dark:text-slate-400">
            <p>{tagline || "Your tagline will appear on the public directory."}</p>
            <span
              className="inline-flex rounded-md px-3 py-1.5 text-xs font-semibold"
              style={{ backgroundColor: validHex, color: fgColor }}
            >
              Preview CTA Button
            </span>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
