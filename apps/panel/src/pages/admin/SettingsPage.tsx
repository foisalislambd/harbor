import { AdminPageHeader, AdminSectionTitle } from "@/components/admin/layout/admin-page-header";
import { useAdminToast } from "@/components/admin/ui/admin-toast-provider";
import { SettingsSkeleton, SettingsTeamSkeleton } from "@/components/admin/ui/page-skeletons";
import { useConfirm } from "@/hooks/use-confirm";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { AdminPagination } from "@/components/admin/ui/admin-pagination";
import { useAdminAuth } from "@/components/admin/auth/admin-auth-provider";
import { dangerButtonClass, fieldClass, labelClass, primaryButtonClass } from "@/lib/fields";
import { api, formatBytes, type SessionUser, type Settings } from "@/lib/harbor-api";
import { SECTION_PAGE_SIZE, slicePage } from "@/lib/page-slice";
import { useSkeletonGate } from "@/lib/skeleton-gate";
import { KeyRound, Server, Users } from "lucide-react";
import { useEffect, useState } from "react";

export default function SettingsPage() {
  const { toast } = useAdminToast();
  const { confirm, dialog } = useConfirm();
  const { admin } = useAdminAuth();
  const isOwner = admin?.role === "owner";
  const [settings, setSettings] = useState<Settings | null>(null);
  const [users, setUsers] = useState<SessionUser[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [userPage, setUserPage] = useState(1);
  const [savedInstance, setSavedInstance] = useState("");
  const [savedDestinationOnly, setSavedDestinationOnly] = useState(false);
  const settingsDirty = Boolean(settings && (settings.instance_name !== savedInstance || settings.destination_only_default !== savedDestinationOnly));
  useUnsavedChanges(settingsDirty);

  async function load() {
    const [settingsRes, usersRes] = await Promise.all([
      api<Settings>("/api/v1/settings"),
      api<{ items: SessionUser[] }>("/api/v1/users"),
    ]);
    setSettings(settingsRes);
    setSavedInstance(settingsRes.instance_name);
    setSavedDestinationOnly(settingsRes.destination_only_default);
    setUsers(usersRes.items);
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<Settings>("/api/v1/settings"),
      api<{ items: SessionUser[] }>("/api/v1/users"),
    ])
      .then(([settingsRes, usersRes]) => {
        if (cancelled) return;
        setSettings(settingsRes);
        setSavedInstance(settingsRes.instance_name);
        setSavedDestinationOnly(settingsRes.destination_only_default);
        setUsers(usersRes.items);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load settings");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const showSkeleton = useSkeletonGate(!settings && !error);

  return (
    <div className="admin-content space-y-6">
      {dialog}
      <AdminPageHeader
        title="Settings"
      />
      {error && <p className="text-sm text-error-500">{error}</p>}
      {message && <p className="text-sm text-success-600">{message}</p>}

      {showSkeleton ? <SettingsSkeleton /> : settings && (
        <form
          className="admin-card"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isOwner) return;
            setError(null);
            void api("/api/v1/settings", {
              method: "PUT",
              body: JSON.stringify({
                instance_name: settings.instance_name,
                destination_only_default: settings.destination_only_default,
              }),
            })
              .then(() => {
                setSavedInstance(settings.instance_name);
                setSavedDestinationOnly(settings.destination_only_default);
                setMessage("Instance name saved");
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save settings"));
          }}
        >
          <div className="admin-card-body space-y-4">
            <AdminSectionTitle icon={Server} title="Instance" description="Shown in the panel and API responses." />
            <label className="block max-w-md">
              <span className={labelClass}>Name</span>
              <input className={fieldClass} value={settings.instance_name} onChange={(e) => setSettings({ ...settings, instance_name: e.target.value })} readOnly={!isOwner} />
            </label>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5 accent-brand-500"
                checked={settings.destination_only_default}
                disabled={!isOwner}
                onChange={(e) => setSettings({ ...settings, destination_only_default: e.target.checked })}
              />
              <span>
                <span className={labelClass}>New projects are destination-only</span>
                <span className="block text-xs text-gray-500">
                  A new project starts without a local copy. It still needs at least one destination before it can be saved that way.
                </span>
              </span>
            </label>
            <p className="admin-break text-sm text-gray-500">
              Version {settings.version} · data directory {settings.data_dir} · max upload {formatBytes(settings.max_upload_bytes)}
            </p>
            {isOwner && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                {settingsDirty && <p className="text-sm text-gray-500">Unsaved changes</p>}
                <button className={`${primaryButtonClass} w-full sm:w-auto`} type="submit" disabled={!settingsDirty}>Save</button>
              </div>
            )}
          </div>
        </form>
      )}

      <form
        className="admin-card"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          void api("/api/v1/auth/password", {
            method: "POST",
            body: JSON.stringify({ current_password: currentPassword, new_password: nextPassword }),
          })
            .then(() => {
              setCurrentPassword("");
              setNextPassword("");
              setMessage("Password updated");
              toast({ title: "Password updated" });
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not update password"));
        }}
      >
        <div className="admin-card-body space-y-4">
          <AdminSectionTitle icon={KeyRound} title="Your password" description="Use at least 8 characters." />
          <div className="grid max-w-xl gap-3 md:grid-cols-2">
            <label className="block">
              <span className={labelClass}>Current password</span>
              <input className={fieldClass} type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
            </label>
            <label className="block">
              <span className={labelClass}>New password</span>
              <input className={fieldClass} type="password" autoComplete="new-password" minLength={8} value={nextPassword} onChange={(e) => setNextPassword(e.target.value)} required />
            </label>
          </div>
          <button className={`${primaryButtonClass} w-full sm:w-auto`} type="submit">Update password</button>
        </div>
      </form>

      <section className="admin-card">
        <div className="admin-card-body space-y-4">
          <AdminSectionTitle icon={Users} title="Team" description="Owners can add and remove panel users." />
          {isOwner && (
          <form
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              void api("/api/v1/users", {
                method: "POST",
                body: JSON.stringify({ name, email, password }),
              }).then(() => {
                setName("");
                setEmail("");
                setPassword("");
                return load();
              }).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not add user"));
            }}
          >
            <label className="block">
              <span className={labelClass}>Name</span>
              <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label className="block">
              <span className={labelClass}>Email</span>
              <input className={fieldClass} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="block">
              <span className={labelClass}>Password</span>
              <input className={fieldClass} type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            <button className={`${primaryButtonClass} w-full sm:col-span-2 xl:col-span-1 xl:w-auto xl:self-end`} type="submit">Add user</button>
          </form>
          )}
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {showSkeleton ? <li><SettingsTeamSkeleton /></li> : slicePage(users, userPage, SECTION_PAGE_SIZE).rows.map((user) => (
              <li key={user.id} className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0">
                  <span className="block font-medium text-gray-900 dark:text-white">{user.name}</span>
                  <span className="admin-break block text-gray-500">{user.email} · {user.role}</span>
                </span>
                {isOwner && user.id !== admin?.id && (
                  <button
                    type="button"
                    className={dangerButtonClass}
                    onClick={() => {
                      confirm({
                        title: `Remove ${user.name}?`,
                        description: `${user.email} will no longer be able to sign in.`,
                        confirmLabel: "Remove",
                        onConfirm: () => {
                          setError(null);
                          void api(`/api/v1/users/${user.id}`, { method: "DELETE" })
                            .then(() => {
                              toast({ title: "User removed", description: user.email });
                              return load();
                            })
                            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not remove user"));
                        },
                      });
                    }}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
          <AdminPagination
            page={slicePage(users, userPage, SECTION_PAGE_SIZE).page}
            pageCount={slicePage(users, userPage, SECTION_PAGE_SIZE).pageCount}
            total={users.length}
            pageSize={SECTION_PAGE_SIZE}
            onPageChange={setUserPage}
          />
        </div>
      </section>
    </div>
  );
}
