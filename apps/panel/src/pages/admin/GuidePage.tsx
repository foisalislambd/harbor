import { CopyAgentButton } from "@/components/admin/ui/copy-agent-button";
import { CopyButton } from "@/components/admin/ui/copy-button";
import { AdminPageHeader } from "@/components/admin/layout/admin-page-header";
import { agentPrompt } from "@/lib/agent-prompt";
import { useExampleOrigin } from "@/lib/example-origin";

export default function GuidePage() {
  const origin = useExampleOrigin();
  const prompt = agentPrompt(origin);
  const curl = `curl -X POST ${origin}/api/v1/push \\
  -H "Authorization: Bearer hb_your_project_key" \\
  -F "file=@backup.tar.gz" \\
  -F "name=nightly" \\
  -F "kind=archive" \\
  -F "source=my-app"`;
  const cli = `harbor push -file backup.tar.gz -token hb_your_project_key -endpoint ${origin} -name nightly -kind archive -source my-app`;

  return (
    <div className="admin-content space-y-6">
      <AdminPageHeader
        title="API guide"
        actions={<CopyAgentButton prompt={prompt} />}
      />
      <div className="admin-card">
        <div className="admin-card-body space-y-4 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
          <p>
            This is the same panel that opens when you run the Harbor desktop app. Create a project, then create an API key. Any application that can send an HTTP request can store a backup here. The key only sees that one project. Backups stay on this machine unless the project is destination-only. On Destinations you can add object storage or a Telegram account, then choose one or more on a project. Each backup is uploaded to every selected destination. Telegram signs in with your api_id and api_hash and uploads each backup as a document. The examples below use this panel's address.
          </p>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">Push a file</h2>
            <CopyButton value={curl} label="curl command" />
          </div>
          <pre className="admin-code">{curl}</pre>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">Harbor CLI</h2>
            <CopyButton value={cli} label="CLI command" />
          </div>
          <pre className="admin-code">{cli}</pre>
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">Other calls with the same key</h2>
          <ul className="admin-break list-disc space-y-1 pl-5">
            <li>GET {origin}/api/v1/backups</li>
            <li>GET {origin}/api/v1/backups/:id</li>
            <li>GET {origin}/api/v1/backups/:id/download</li>
            <li>DELETE {origin}/api/v1/backups/:id</li>
          </ul>
          <p>Kinds are archive, database, files, or other. Identical file contents are stored once and can be referenced by more than one snapshot.</p>
        </div>
      </div>
    </div>
  );
}
