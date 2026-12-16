"use client";

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/actions/applications";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export function NotificationsCard({
  notifications,
}: {
  notifications: NotificationItem[];
}) {
  const unreadCount = notifications.filter((n) => !n.readAt).length;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            Notifications
            {unreadCount > 0 && <Badge>{unreadCount} unread</Badge>}
          </CardTitle>
          <CardDescription>
            In-app stage alerts, slot updates, and offers.
          </CardDescription>
        </div>
        {unreadCount > 0 && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => markAllNotificationsReadAction()}
          >
            Mark all read
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-2.5">
        {notifications.length === 0 ? (
          <p className="text-sm text-slate-500">No notifications yet.</p>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`rounded-lg border p-3 text-sm ${
                n.readAt
                  ? "border-slate-200 dark:border-slate-800"
                  : "border-blue-200 bg-blue-50/40 dark:border-blue-900 dark:bg-blue-950/30"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">{n.title}</p>
                {!n.readAt && (
                  <button
                    type="button"
                    onClick={() => markNotificationReadAction(n.id)}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    Mark read
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {n.body}
              </p>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
