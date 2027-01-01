'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch, switchPortal } from '@/services/apiClient';
import { calculateStudentProfileCompletion } from '@/features/profile/profileUtils.mjs';
import { detectHumanFaceInImage } from '@/features/profile/humanAvatarCheck.mjs';

function getStudentProfileCompletion(user) {
  if (!user) return 0;
  const hasFullProfileFields = Boolean(
    'college' in user ||
      'course' in user ||
      'branch' in user ||
      'headline' in user ||
      'resumeUrl' in user
  );
  const raw = hasFullProfileFields
    ? calculateStudentProfileCompletion(user)
    : typeof user.completionPercentage === 'number'
    ? user.completionPercentage
    : calculateStudentProfileCompletion(user);
  return Math.max(0, Math.min(100, Math.round(raw)));
}

const labels = { ambassador:'Campus Ambassador', admin:'Admin' };
const messages = {
  pending:'Your application is currently under review. You have already submitted an application for this role.',
  approved:'Your application has been approved. Log in to this portal with your existing credentials.',
  rejected:'Your application was rejected. You can only apply once for this role.',
  revoked:'Your access has been revoked. You can no longer access this portal or reapply.',
};
const button = 'inline-block rounded-full bg-[#009689] px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50';
function useAccess() {
  const [state,set] = useState({});
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const user = await apiFetch('/auth/me');
        const rows = user.role === 'student' ? await apiFetch('/role-applications/me') : [];
        if (live) set({ user, rows });
      } catch (e) {
        if (live) set({ error:e.status === 401 ? 'Please log in as a Student.' : e.message });
      }
    }
    load();
    return () => { live = false; };
  },[]);
  return state;
}
function findRole({ user,rows },role) {
  return rows.find(row => row.requestedRole === role) || (user.roles.includes(role) ? {status:'approved'} : null);
}
export function RoleApplication({role}) {
  const access = useAccess();
  const [reason,setReason] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [sent,setSent] = useState(null);
  const [isHumanAvatar, setIsHumanAvatar] = useState(false);
  const label = labels[role];
  const {user} = access;
  const avatarSource = user?.role === 'student' ? String(user?.profileIcon || user?.avatarUrl || '').trim() : '';

  useEffect(() => {
    let active = true;
    if (!avatarSource) {
      setIsHumanAvatar(false);
      return () => { active = false; };
    }
    detectHumanFaceInImage(avatarSource).then(({ isHuman }) => {
      if (active) setIsHumanAvatar(isHuman);
    });
    return () => { active = false; };
  }, [avatarSource]);

  if (!user && !access.error) return <p role="status">Loading portal access…</p>;
  if (user?.role !== 'student') return <div className="space-y-5 py-8 text-center">
    <p>{access.error || (user.role === 'company' ? 'Company accounts cannot apply for individual roles.' : 'Use your Student session to apply.')}</p>
    <Link className={button} href={'/login?role=student&apply=' + role}>Log in as Student</Link>
  </div>;
  const row = sent || findRole(access,role);
  const completionPercentage = getStudentProfileCompletion(user);
  const isProfileComplete = completionPercentage >= 100;
  const hasProfilePicture = Boolean(avatarSource);

  const canApplyRole = isProfileComplete && hasProfilePicture && isHumanAvatar;
  async function submit(event) {
    event.preventDefault();
    if (!canApplyRole) return;
    setBusy(true);
    setError('');
    try { setSent(await apiFetch('/role-applications/' + role,'POST',{reason})); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <form className="space-y-5 py-5 text-sm text-gray-800" onSubmit={submit}>
    <h2 className="text-2xl text-center font-bold">{label} Access Application</h2>
    <p>You must have a verified Student account and completed profile to apply. You can apply only once.</p>
    <label className="block font-semibold">Email Address
      <input className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 p-3" readOnly value={user.email}/>
    </label>
    {row ? <div role="status" className="rounded-xl bg-teal-50 p-4 break-words">
      <strong className="capitalize">{sent ? 'Application submitted successfully' : row.status}</strong>
      <p>{messages[row.status]}</p><p>{row.rejectionReason || row.revocationReason}</p>
    </div> : <>
      {!canApplyRole && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
          <span>
            {!hasProfilePicture || !isHumanAvatar
              ? `Upload a clear human profile picture and complete 100% of your profile (currently ${completionPercentage}%) before applying for ${label}.`
              : `Complete 100% of your profile (currently ${completionPercentage}%) before applying for ${label}.`}
          </span>
          <Link href="/settings" className="font-bold text-[#0F4C45] hover:underline">
            Update in Settings →
          </Link>
        </div>
      )}
      <label className="block font-semibold">Why do you want to become {role === 'admin' ? 'an' : 'a'} {label}?
        <textarea className="mt-2 w-full rounded-xl border border-gray-200 p-3 font-normal" required minLength={10}
          maxLength={1000} rows={4} value={reason} onChange={e => setReason(e.target.value)} disabled={!canApplyRole}/>
      </label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <Link href="/profile" className="block text-teal-700">View Student profile</Link>
      <button className={button + ' w-full'} disabled={busy || !canApplyRole || reason.trim().length < 10}>{busy ? 'Submitting…' : 'Submit Application'}</button>
    </>}
  </form>;
}

const roleDescriptions = {
  ambassador: 'Represent ShowMySkills on campus and manage Launchpad opportunities.',
  admin: 'Review role applications, verifications, and platform operations.',
};

const statusBadgeStyles = {
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  revoked: 'bg-red-50 text-red-700 border-red-200',
};

export function MyRoles() {
  const access = useAccess();
  const [error, setError] = useState('');
  const [applyingRole, setApplyingRole] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [submittedRows, setSubmittedRows] = useState({});
  const [isHumanAvatar, setIsHumanAvatar] = useState(false);
  const avatarSource = access.user?.role === 'student'
    ? String(access.user?.profileIcon || access.user?.avatarUrl || '').trim()
    : '';

  useEffect(() => {
    let active = true;
    if (!avatarSource) {
      setIsHumanAvatar(false);
      return () => { active = false; };
    }
    detectHumanFaceInImage(avatarSource).then(({ isHuman }) => {
      if (active) setIsHumanAvatar(isHuman);
    });
    return () => { active = false; };
  }, [avatarSource]);

  if (!access.user && !access.error) {
    return (
      <section className="rounded-2xl border border-gray-100 bg-white px-6 py-4 shadow-sm">
        <p className="text-sm text-gray-500">Loading your portal roles…</p>
      </section>
    );
  }
  if (access.user?.role !== 'student') {
    return (
      <section className="rounded-2xl border border-gray-100 bg-white px-6 py-4 shadow-sm">
        <p className="text-sm text-gray-600">{access.error || 'Student login required.'}</p>
      </section>
    );
  }

  const completionPercentage = getStudentProfileCompletion(access.user);
  const isProfileComplete = completionPercentage >= 100;
  const hasProfilePicture = Boolean(avatarSource);

  const canApplyRole = isProfileComplete && hasProfilePicture && isHumanAvatar;

  async function submitInlineApplication(event, role) {
    event.preventDefault();
    if (!canApplyRole) return;
    setBusy(true);
    setError('');
    try {
      const created = await apiFetch('/role-applications/' + role, 'POST', { reason });
      setSubmittedRows((prev) => ({ ...prev, [role]: created }));
      setApplyingRole(null);
      setReason('');
    } catch (e) {
      setError(e.message || 'Failed to submit application.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-gray-100 bg-white px-6 py-5 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-gray-900">My Roles &amp; Portal Access</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Use your verified Student account to apply for Campus Ambassador or Admin access.
          </p>
        </div>
        <Link className="text-xs font-semibold text-teal-700 hover:underline" href="/forgot-password">
          Set or reset shared password
        </Link>
      </div>

      {/* Base Student Role */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-50/80 px-4 py-3 border border-gray-100">
        <div>
          <p className="text-sm font-bold text-gray-900">Student</p>
          <p className="text-xs text-gray-500">Foundational account for internships, portfolio, and community.</p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          Active
        </span>
      </div>

      {!canApplyRole && (
        <div
          role="status"
          data-testid="roles-profile-incomplete-notice"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950"
        >
          <span>
            {(!hasProfilePicture || !isHumanAvatar) && !isProfileComplete ? (
              <>Upload a clear human profile picture and complete 100% of your profile (currently <strong>{completionPercentage}%</strong>) to apply for Campus Ambassador or Admin roles.</>
            ) : !hasProfilePicture || !isHumanAvatar ? (
              <>Upload a clear human profile picture in Settings to apply for Campus Ambassador or Admin roles.</>
            ) : (
              <>Complete 100% of your profile (currently <strong>{completionPercentage}%</strong>) to apply for Campus Ambassador or Admin roles.</>
            )}
          </span>
          <Link
            href="/settings"
            className="inline-flex items-center rounded-full bg-[#0F4C45] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#135D54] transition-colors shrink-0"
          >
            Update in Settings →
          </Link>
        </div>
      )}

      {/* Additional Roles: Campus Ambassador & Admin */}
      {Object.entries(labels).map(([role, label]) => {
        const row = submittedRows[role] || findRole(access, role);
        const status = row?.status;
        const isApplying = applyingRole === role;

        return (
          <div key={role} className="rounded-xl border border-gray-100 px-4 py-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-gray-900">{label}</p>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border capitalize ${
                      statusBadgeStyles[status] || 'bg-gray-100 text-gray-600 border-gray-200'
                    }`}
                  >
                    {status || 'Not Applied'}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">{roleDescriptions[role]}</p>
              </div>

              {status === 'approved' ? (
                <button
                  type="button"
                  className={button + ' cursor-pointer'}
                  onClick={() => switchPortal(role).catch((e) => setError(e.message))}
                >
                  Access Portal
                </button>
              ) : !status ? (
                <button
                  type="button"
                  disabled={!canApplyRole}
                  title={
                    !hasProfilePicture || !isHumanAvatar
                      ? 'Upload a clear human profile picture in Settings first'
                      : !isProfileComplete
                      ? 'Complete 100% of your profile to apply'
                      : undefined
                  }
                  onClick={() => {
                    if (!canApplyRole) return;
                    setError('');
                    setReason('');
                    setApplyingRole(isApplying ? null : role);
                  }}
                  className={
                    canApplyRole
                      ? 'inline-flex items-center rounded-full bg-[#E6F7F3] border border-[#4B9C93]/30 px-4 py-2 text-xs font-bold text-[#0D9488] hover:bg-[#d2f2ea] cursor-pointer transition-colors'
                      : 'inline-flex items-center rounded-full bg-gray-100 border border-gray-200 px-4 py-2 text-xs font-bold text-gray-400 cursor-not-allowed'
                  }
                >
                  {isApplying ? 'Cancel' : `Apply for ${label}`}
                </button>
              ) : null}
            </div>

            {status && status !== 'approved' && (
              <div className="rounded-xl bg-gray-50 px-3.5 py-2.5 text-xs text-gray-700 border border-gray-100">
                <p>{messages[status]}</p>
                {(row?.rejectionReason || row?.revocationReason) && (
                  <p className="mt-1 font-medium text-red-700">
                    Reason: {row.rejectionReason || row.revocationReason}
                  </p>
                )}
              </div>
            )}

            {isApplying && !status && (
              <form onSubmit={(e) => submitInlineApplication(e, role)} className="space-y-3 pt-2 border-t border-gray-100">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Verified Student Email
                  </label>
                  <input
                    readOnly
                    value={access.user.email}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Why do you want to become {role === 'admin' ? 'an' : 'a'} {label}? *
                  </label>
                  <textarea
                    required
                    minLength={10}
                    maxLength={1000}
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={`Share your experience and why you'd like ${label} access (at least 10 characters)...`}
                    className="w-full rounded-xl border border-gray-200 bg-white p-3 text-xs text-gray-800 focus:outline-none focus:border-[#4B9C93]"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setApplyingRole(null)}
                    className="px-4 py-2 rounded-full border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy || reason.trim().length < 10}
                    className={button + ' text-xs cursor-pointer'}
                  >
                    {busy ? 'Submitting…' : 'Submit Application'}
                  </button>
                </div>
              </form>
            )}
          </div>
        );
      })}

      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
