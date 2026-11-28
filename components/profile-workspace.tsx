"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CircleAlert, LoaderCircle, LockKeyhole, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AvatarPhotoEditor from "@/components/avatar-photo-editor";
import { getUserAvatarUrl, removeUserAvatar, uploadUserAvatar } from "@/lib/supabase/customer-assets";
import "./profile-workspace.css";

type Theme = "light" | "dark" | "system";
type ProfilePreferences = {
  language: "en" | "id";
  timezone: string;
  dateFormat: "YYYY-MM-DD" | "DD/MM/YYYY" | "MM/DD/YYYY";
  theme: Theme;
};
type ProfileFields = { displayName: string; phone: string; jobTitle: string; bio: string };

const defaultPreferences: ProfilePreferences = {
  language: "en",
  timezone: "Asia/Makassar",
  dateFormat: "YYYY-MM-DD",
  theme: "system",
};

function readPreferences(value: unknown, fallbackTimezone: string): ProfilePreferences {
  const saved = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const language = saved.language === "id" ? "id" : "en";
  const timezone = typeof saved.timezone === "string" && saved.timezone ? saved.timezone : fallbackTimezone;
  const dateFormat = saved.dateFormat === "DD/MM/YYYY" || saved.dateFormat === "MM/DD/YYYY" ? saved.dateFormat : "YYYY-MM-DD";
  const theme = saved.theme === "light" || saved.theme === "dark" ? saved.theme : "system";
  return { language, timezone, dateFormat, theme };
}

export default function ProfileWorkspace() {
  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarPath, setAvatarPath] = useState("");
  const [avatarCleanupPaths, setAvatarCleanupPaths] = useState<string[]>([]);
  const [profile, setProfile] = useState<ProfileFields>({ displayName: "", phone: "", jobTitle: "", bio: "" });
  const [preferences, setPreferences] = useState<ProfilePreferences>(defaultPreferences);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");

  useEffect(() => {
    let active = true;
    void createClient().auth.getUser().then(async ({ data: { user }, error: userError }) => {
      if (userError) throw new Error(`Could not load your Supabase profile: ${userError.message}`);
      if (!user) throw new Error("Sign in to view your profile.");
      if (!active) return;
      const metadata = user.user_metadata ?? {};
      setUserId(user.id);
      setEmail(user.email ?? "");
      const savedAvatarPath = typeof metadata.avatar_path === "string" ? metadata.avatar_path : "";
      setAvatarPath(savedAvatarPath);
      const savedCleanupPaths = Array.isArray(metadata.avatar_cleanup_paths)
        ? metadata.avatar_cleanup_paths.filter((path): path is string => typeof path === "string"
          && new RegExp(`^users/${user.id}/[0-9a-fA-F-]{36}\\.(jpg|jpeg|png|webp)$`).test(path))
        : [];
      setAvatarCleanupPaths(Array.from(new Set(savedCleanupPaths)));
      setProfile({
        displayName: String(metadata.display_name ?? metadata.full_name ?? ""),
        phone: String(metadata.phone ?? ""),
        jobTitle: String(metadata.job_title ?? ""),
        bio: String(metadata.bio ?? ""),
      });
      setPreferences(readPreferences(metadata.mycrm_preferences, defaultPreferences.timezone));
      if (savedAvatarPath) {
        try {
          setAvatarUrl(await getUserAvatarUrl(user.id, savedAvatarPath));
        } catch (reason) {
          if (active) setError(reason instanceof Error ? reason.message : "Could not load your profile photo.");
        }
      }
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load your Supabase profile.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function retryAvatarCleanup(paths = avatarCleanupPaths): Promise<boolean> {
    let remaining = Array.from(new Set(paths));
    const supabase = createClient();
    for (const path of remaining) {
      try {
        await removeUserAvatar(userId, path);
      } catch (reason) {
        setError(reason instanceof Error ? `A previous profile photo could not be removed: ${reason.message}` : "A previous profile photo could not be removed.");
        return false;
      }

      remaining = remaining.filter(item => item !== path);
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user || user.id !== userId) {
        setError(userError ? `The file was removed, but your cleanup status could not be verified: ${userError.message}` : "The file was removed, but your signed-in account changed.");
        return false;
      }
      const metadata = { ...user.user_metadata, avatar_cleanup_paths: remaining };
      const { error: updateError } = await supabase.auth.updateUser({ data: metadata });
      if (updateError) {
        setError(`The file was removed, but its cleanup status could not be saved: ${updateError.message}`);
        return false;
      }
      setAvatarCleanupPaths(remaining);
      window.dispatchEvent(new CustomEvent("mycrm-profile-updated", { detail: metadata }));
    }
    return true;
  }

  async function saveAvatar(file: File) {
    if (!userId) throw new Error("Sign in again before changing your profile photo.");
    const uploaded = await uploadUserAvatar(file);
    if (uploaded.userId !== userId) {
      await removeUserAvatar(uploaded.userId, uploaded.path);
      throw new Error("Your signed-in account changed. Reload the page before saving.");
    }

    const supabase = createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user || user.id !== userId) {
      await removeUserAvatar(uploaded.userId, uploaded.path);
      throw new Error(userError ? `Could not verify your account: ${userError.message}` : "Your signed-in account changed. Reload the page before saving.");
    }
    const cleanupPaths = Array.from(new Set([
      ...avatarCleanupPaths,
      ...(avatarPath ? [avatarPath] : []),
    ]));
    const metadata = { ...user.user_metadata, avatar_path: uploaded.path, avatar_cleanup_paths: cleanupPaths };
    const { error: updateError } = await supabase.auth.updateUser({ data: metadata });
    if (updateError) {
      try {
        await removeUserAvatar(userId, uploaded.path);
      } catch (cleanupError) {
        throw new Error(`Could not save your profile photo (${updateError.message}), and its uploaded file could not be cleaned up (${cleanupError instanceof Error ? cleanupError.message : "unknown error"}).`);
      }
      throw new Error(`Could not save your profile photo: ${updateError.message}`);
    }

    const newAvatarUrl = await getUserAvatarUrl(userId, uploaded.path);
    setAvatarPath(uploaded.path);
    setAvatarUrl(newAvatarUrl);
    setAvatarCleanupPaths(cleanupPaths);
    window.dispatchEvent(new CustomEvent("mycrm-profile-updated", { detail: metadata }));
    const cleanupSucceeded = cleanupPaths.length === 0 || await retryAvatarCleanup(cleanupPaths);
    setNotice(cleanupSucceeded
      ? "Profile photo saved to your private Supabase Storage."
      : "Profile photo saved. Previous-photo cleanup is pending; retry it below.");
  }

  async function removeAvatar() {
    if (!userId || !avatarPath) return;
    const supabase = createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError) throw new Error(`Could not verify your account: ${userError.message}`);
    if (!user || user.id !== userId) throw new Error("Your signed-in account changed. Reload the page before removing this photo.");
    const cleanupPaths = Array.from(new Set([...avatarCleanupPaths, avatarPath]));
    const metadata = { ...user.user_metadata, avatar_path: null, avatar_cleanup_paths: cleanupPaths };
    const { error: updateError } = await supabase.auth.updateUser({ data: metadata });
    if (updateError) throw new Error(`Could not remove your profile photo: ${updateError.message}`);
    setAvatarPath("");
    setAvatarUrl("");
    setAvatarCleanupPaths(cleanupPaths);
    window.dispatchEvent(new CustomEvent("mycrm-profile-updated", { detail: metadata }));
    const cleanupSucceeded = await retryAvatarCleanup(cleanupPaths);
    setNotice(cleanupSucceeded
      ? "Profile photo removed."
      : "Profile photo removed from your profile. File cleanup is pending; retry it below.");
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId) {
      setError("Sign in again before saving your profile.");
      return;
    }
    try {
      new Intl.DateTimeFormat("en", { timeZone: preferences.timezone });
    } catch {
      setError("Enter a valid IANA timezone, such as Asia/Jakarta.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw new Error(`Could not verify your account: ${userError.message}`);
      if (!user || user.id !== userId) throw new Error("Your signed-in account changed. Reload the page before saving.");
      const metadata = {
        ...user.user_metadata,
        display_name: profile.displayName.trim(),
        phone: profile.phone.trim(),
        job_title: profile.jobTitle.trim(),
        bio: profile.bio.trim(),
        mycrm_preferences: { ...preferences, timezone: preferences.timezone.trim() },
      };
      const { error: updateError } = await supabase.auth.updateUser({ data: metadata });
      if (updateError) throw new Error(`Could not save your profile: ${updateError.message}`);
      window.dispatchEvent(new CustomEvent("mycrm-profile-updated", { detail: metadata }));
      window.dispatchEvent(new CustomEvent("mycrm-preferences-updated", { detail: { ...preferences, timezone: preferences.timezone.trim() } }));
      setNotice("Profile and personal preferences saved to your Supabase account.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const password = String(form.get("newPassword") ?? "");
    const confirmation = String(form.get("confirmPassword") ?? "");
    setPasswordError("");
    setPasswordNotice("");
    if (password !== confirmation) {
      setPasswordError("The password confirmation does not match.");
      return;
    }
    setPasswordSaving(true);
    try {
      const { error: updateError } = await createClient().auth.updateUser({ password });
      if (updateError) throw new Error(`Could not update your password: ${updateError.message}`);
      formElement.reset();
      setPasswordNotice("Password updated through Supabase Auth.");
    } catch (reason) {
      setPasswordError(reason instanceof Error ? reason.message : "Could not update your password.");
    } finally {
      setPasswordSaving(false);
    }
  }

  const initials = profile.displayName.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("");

  return <section className="profile-workspace" aria-label="Profile and personal preferences">
    {error && <div className="module-alert error-alert" role="alert"><CircleAlert size={16} />{error}</div>}
    {notice && <div className="module-alert success-alert" role="status">{notice}</div>}
    {loading ? <div className="reports-loading" role="status"><LoaderCircle size={18} className="lead-search-spinner" /> Loading profile from Supabase Auth…</div> : <>
      <form className="profile-form" onSubmit={event => void saveProfile(event)}>
        <section className="settings-panel profile-identity-panel">
          <div className="profile-identity">
            <AvatarPhotoEditor photoUrl={avatarUrl} initials={initials} label="profile" onSave={saveAvatar} onRemove={removeAvatar} />
            <div><h2>{profile.displayName || "Your profile"}</h2><p>{email}</p></div>
          </div>
          {avatarCleanupPaths.length > 0 && <div className="module-alert error-alert" role="status">
            <span>{avatarCleanupPaths.length} previous profile photo{avatarCleanupPaths.length === 1 ? "" : "s"} still need Storage cleanup.</span>
            <button type="button" className="secondary-action" onClick={() => void retryAvatarCleanup()} disabled={saving}>Retry cleanup</button>
          </div>}
          <div className="settings-grid">
            <label className="form-field">Display name<input autoComplete="name" value={profile.displayName} onChange={event => setProfile(current => ({ ...current, displayName: event.target.value }))} maxLength={120} required /></label>
            <label className="form-field">Account email<input type="email" value={email} readOnly aria-readonly="true" /><small>Email changes must be confirmed through Supabase Auth.</small></label>
            <label className="form-field">Phone<input type="tel" autoComplete="tel" value={profile.phone} onChange={event => setProfile(current => ({ ...current, phone: event.target.value }))} maxLength={40} /></label>
            <label className="form-field">Job title<input autoComplete="organization-title" value={profile.jobTitle} onChange={event => setProfile(current => ({ ...current, jobTitle: event.target.value }))} maxLength={120} /></label>
            <label className="form-field full-field">About<textarea rows={3} value={profile.bio} onChange={event => setProfile(current => ({ ...current, bio: event.target.value }))} maxLength={1000} /></label>
          </div>
        </section>
        <section className="settings-panel">
          <div className="settings-panel-heading"><h2>Personal Preferences</h2><p>Stored in your own Supabase Auth profile, separately from global application settings.</p></div>
          <div className="settings-grid">
            <label className="form-field">Language<select value={preferences.language} onChange={event => setPreferences(current => ({ ...current, language: event.target.value as ProfilePreferences["language"] }))}><option value="en">English</option><option value="id">Bahasa Indonesia</option></select></label>
            <label className="form-field">Timezone<input value={preferences.timezone} onChange={event => setPreferences(current => ({ ...current, timezone: event.target.value }))} placeholder="Asia/Jakarta" list="profile-timezones" /><datalist id="profile-timezones"><option value="Asia/Jakarta" /><option value="Asia/Makassar" /><option value="Asia/Jayapura" /><option value="Asia/Singapore" /><option value="UTC" /><option value="America/Los_Angeles" /><option value="Europe/London" /></datalist></label>
            <label className="form-field">Date format<select value={preferences.dateFormat} onChange={event => setPreferences(current => ({ ...current, dateFormat: event.target.value as ProfilePreferences["dateFormat"] }))}><option value="YYYY-MM-DD">YYYY-MM-DD</option><option value="DD/MM/YYYY">DD/MM/YYYY</option><option value="MM/DD/YYYY">MM/DD/YYYY</option></select></label>
            <label className="form-field">Theme preference<select value={preferences.theme} onChange={event => setPreferences(current => ({ ...current, theme: event.target.value as Theme }))}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
          </div>
        </section>
        <div className="settings-save-row"><button type="submit" className="primary-action" disabled={saving}><Save size={15} />{saving ? "Saving…" : "Save Profile & Preferences"}</button></div>
      </form>

      <section className="settings-panel profile-password-panel">
        <div className="settings-panel-heading"><h2>Change Password</h2><p>Password updates are handled by Supabase Auth. Your password is never stored in profile metadata.</p></div>
        {passwordError && <div className="module-alert error-alert" role="alert"><CircleAlert size={16} />{passwordError}</div>}
        {passwordNotice && <div className="module-alert success-alert" role="status">{passwordNotice}</div>}
        <form className="profile-password-form" onSubmit={event => void changePassword(event)}>
          <label className="form-field">New password<input name="newPassword" type="password" autoComplete="new-password" minLength={6} required disabled={passwordSaving} /></label>
          <label className="form-field">Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={6} required disabled={passwordSaving} /></label>
          <button type="submit" className="secondary-action" disabled={passwordSaving}><LockKeyhole size={15} />{passwordSaving ? "Updating…" : "Update Password"}</button>
        </form>
      </section>
    </>}
  </section>;
}
