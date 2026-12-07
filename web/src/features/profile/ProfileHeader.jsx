
"use client";

import { useRef } from "react";
import { BadgeCheck, Pencil, Download, Camera, Upload } from "lucide-react";
import StudentRoleTag from "@/components/StudentRoleTag";

export default function ProfileHeader({
  data,
  onEdit,
  onUploadResume,
  onDownloadResume,
  downloadingResume = false,
  onAvatarFile,
  uploadingAvatar = false,
  avatarFeedback = "",
}) {
  const avatarInput = useRef(null);

  const primarySkills = (data.primarySkills || [])
    .map((skill) => (typeof skill === "string" ? skill : skill?.name))
    .filter(Boolean);

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        {/* Profile Avatar */}
        <div className="relative h-24 w-24 shrink-0">
          {data.profileIcon ? (
            <img
              src={data.profileIcon}
              alt={data.name || "Profile"}
              className="h-24 w-24 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-gray-100 text-3xl font-semibold text-gray-600">
              {data.name?.charAt(0)?.toUpperCase() || "U"}
            </div>
          )}

          <input
            ref={avatarInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onAvatarFile?.(file);
              event.target.value = "";
            }}
          />

          <button
            type="button"
            onClick={() => avatarInput.current?.click()}
            disabled={uploadingAvatar}
            aria-label="Change profile picture"
            className="absolute bottom-0 right-0 rounded-full bg-blue-600 p-2 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploadingAvatar ? (
              <span className="text-xs">...</span>
            ) : (
              <Camera size={16} />
            )}
          </button>
        </div>

        {/* Profile Information */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">
              {data.name || "Your Name"}
            </h1>

            {data.isVerified && (
              <BadgeCheck
                size={20}
                className="text-blue-600"
                aria-label="Verified"
              />
            )}
          </div>

          {data.email && (
            <p className="mt-1 text-sm text-gray-600">{data.email}</p>
          )}

          {data.headline && (
            <p className="mt-2 text-sm text-gray-700">{data.headline}</p>
          )}

          {data.college && (
            <p className="mt-1 text-sm text-gray-600">
              🎓 {data.college}
            </p>
          )}

          {data.location && (
            <p className="mt-1 text-sm text-gray-600">
              📍 {data.location}
            </p>
          )}

          {data.openToWorkMessage && (
            <p className="mt-2 text-sm font-medium text-green-700">
              {data.openToWorkMessage}
            </p>
          )}

          {data.role && (
            <div className="mt-3">
              <StudentRoleTag tag={data.role} />
            </div>
          )}

          {primarySkills.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {primarySkills.slice(0, 5).map((skill, index) => (
                <span
                  key={`${skill}-${index}`}
                  className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}

          {avatarFeedback && (
            <p className="mt-2 text-sm text-gray-600" role="status">
              {avatarFeedback}
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            <Pencil size={16} />
            Edit Profile
          </button>

          {data.resumeUrl ? (
            <button
              type="button"
              onClick={onDownloadResume}
              disabled={downloadingResume}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={16} />
              {downloadingResume ? "Downloading..." : "Download Resume"}
            </button>
          ) : (
            <button
              type="button"
              onClick={onUploadResume || onEdit}
              className="inline-flex items-center gap-2 rounded-lg border border-blue-600 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50"
            >
              <Upload size={16} />
              Upload Resume
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
