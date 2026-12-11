"use client";

import { useEffect, useState } from "react";
import DashboardHeader from "@/components/DashboardHeader";
import DashboardSidebar from "@/components/DashboardSidebar";
import { NotificationList } from "@/features/notifications/NotificationList.mjs";
import {
  markNotificationRead,
  markNotificationsRead,
  uniqueNotifications,
} from "@/features/notifications/notificationUtils.mjs";
import { notificationService } from "@/services/apiClient";

export default function ActivityPage() {
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    let mounted = true;
    notificationService.list().then((result) => {
      if (mounted) setNotifications(uniqueNotifications(result));
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  const markRead = (notificationId) => {
    setNotifications((previous) => markNotificationRead(previous, notificationId));
    notificationService.markRead(notificationId).catch(() => {});
  };

  const markAllRead = () => {
    setNotifications((previous) => markNotificationsRead(previous));
    notificationService.markRead().catch(() => {});
  };

  const unreadCount = notifications.filter((notification) => notification.unread).length;

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />
      <main className="flex-1 min-w-0">
        <DashboardHeader title="Activity" subtitle="Your latest updates and notifications" />
        <section className="max-w-3xl mx-auto px-4 sm:px-8 py-8">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-gray-100">
              <div>
                <h2 className="text-base font-bold text-gray-900">All activity</h2>
                <p className="text-xs text-gray-500 mt-1">Notifications from your account and applications.</p>
              </div>
              {unreadCount > 0 && (
                <button type="button" onClick={markAllRead} className="text-xs font-semibold text-[#4B9C93] hover:underline">
                  Mark all as read
                </button>
              )}
            </div>
            <div className="divide-y divide-gray-100">
              {notifications.length > 0 ? (
                <NotificationList notifications={notifications} variant="activity" onMarkRead={markRead} />
              ) : (
                <p className="py-10 text-center text-sm text-gray-500">You are all caught up.</p>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
