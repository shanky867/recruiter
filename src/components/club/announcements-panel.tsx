"use client";

import { useActionState, useState } from "react";
import {
  createAnnouncementAction,
  deleteAnnouncementAction,
  type ClubActionResult,
} from "@/actions/club";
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

interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  visibility: string;
  domainName: string | null;
  authorName: string;
  createdAt: string;
}

interface AnnouncementsPanelProps {
  clubId: string;
  canManage: boolean;
  domains: Array<{ id: string; name: string }>;
  announcements: AnnouncementItem[];
}

const INIT: ClubActionResult = { ok: false };

export function AnnouncementsPanel({
  clubId,
  canManage,
  domains,
  announcements,
}: AnnouncementsPanelProps) {
  const [state, formAction, pending] = useActionState(
    createAnnouncementAction,
    INIT,
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleDelete(id: string) {
    const res = await deleteAnnouncementAction(clubId, id);
    setStatusMsg(res.message ?? res.error ?? null);
  }

  return (
    <div className="space-y-6">
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle>Post Announcement</CardTitle>
            <CardDescription>
              Publish public updates on your club page or internal updates for
              club members only.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={formAction} className="space-y-3">
              <input type="hidden" name="clubId" value={clubId} />
              {state.error && (
                <p className="text-xs font-medium text-red-600">{state.error}</p>
              )}
              {state.message && (
                <p className="text-xs font-medium text-emerald-600">
                  {state.message}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="ann-title">Title</Label>
                  <Input
                    id="ann-title"
                    name="title"
                    required
                    placeholder="Spring Recruitment Briefing"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ann-vis">Visibility</Label>
                  <select
                    id="ann-vis"
                    name="visibility"
                    defaultValue="PUBLIC"
                    className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="PUBLIC">Public</option>
                    <option value="MEMBERS_ONLY">Members Only</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="ann-domain">Domain (optional)</Label>
                <select
                  id="ann-domain"
                  name="domainId"
                  defaultValue=""
                  className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="">All Club</option>
                  {domains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="ann-body">Message</Label>
                <textarea
                  id="ann-body"
                  name="body"
                  rows={3}
                  required
                  className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <Button type="submit" disabled={pending}>
                {pending ? "Publishing..." : "Publish Announcement"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {statusMsg && (
        <p className="text-xs font-medium text-blue-600">{statusMsg}</p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Club Announcements</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {announcements.length === 0 ? (
            <p className="text-sm text-slate-500">No announcements yet.</p>
          ) : (
            announcements.map((a) => (
              <div
                key={a.id}
                className="rounded-lg border border-slate-200 p-4 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">{a.title}</h3>
                    <Badge
                      variant={
                        a.visibility === "PUBLIC" ? "default" : "secondary"
                      }
                    >
                      {a.visibility === "PUBLIC" ? "Public" : "Members Only"}
                    </Badge>
                    {a.domainName && (
                      <Badge variant="outline">{a.domainName}</Badge>
                    )}
                  </div>
                  {canManage && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDelete(a.id)}
                    >
                      Delete
                    </Button>
                  )}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">
                  {a.body}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Posted by {a.authorName} ·{" "}
                  {new Date(a.createdAt).toLocaleDateString()}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
