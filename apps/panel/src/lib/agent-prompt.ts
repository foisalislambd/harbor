// Text a person can copy into a coding agent so it adds Harbor backups
// to the application open in that chat. The panel fills the default URL
// from the address in the browser, or from HARBOR_PUBLIC_URL. The key is
// never included. The person running the app sets HARBOR_TOKEN themselves.
export function agentPrompt(origin: string, projectName?: string) {
  const base = origin.replace(/\/$/, "");
  const project = projectName?.trim() || "the project this key belongs to";
  return `Add Harbor backups to the application open in this chat. Change the application so it can build a backup file and send it to Harbor. Do not only explain the API.

Harbor project: ${project}
Default base URL: ${base}

Configuration:
- Read the base URL from config or the HARBOR_URL environment variable, defaulting to the URL above.
- Read the project API key from config or the HARBOR_TOKEN environment variable. The person running the app sets it themselves.
- Never commit, print, or log the key. Send it only to the base URL, as Authorization: Bearer <key>.
- A key belongs to one project and can only read, write, and delete that project's backups.

What to add:
- Decide what should be backed up from this codebase: a database dump, uploaded files, or an archive of the data directory. Skip .env files and other secrets.
- Add a run command in the way the project already runs things (an npm script, a Make target, or a small script). It builds the backup file and POSTs it to the push endpoint below.
- Set source to this application's name, and set kind to archive, database, files, or other.
- After a download, check the file's sha256 against X-Checksum-Sha256 or checksum_sha256 before trusting it.
- Document it in the README: HARBOR_URL, HARBOR_TOKEN, what gets backed up, and how to run the command. Never include a real key.

HTTP API (use only these paths):

GET ${base}/api/v1/health
No key needed. Returns 200 JSON with ok, version, needs_setup, and public_url.

POST ${base}/api/v1/push
Content-Type: multipart/form-data
  file    required. The file bytes; an empty file is rejected.
  name    optional, up to 200 characters. Defaults to the filename.
  kind    optional: archive, database, files, or other. Default archive.
  source  optional, up to 200 characters.
  note    optional, up to 2000 characters.
  tags    optional, up to 500 characters.
Returns 201 JSON with the backup: id, project_id, project_name, name, filename, kind, source, note, tags, size_bytes, checksum_sha256, content_type, destination_only, run_status (success, partial, or failed), created_at, and copies (one per destination, with status, size_bytes, and remote_path).
409: project paused. 413: over the upload limit or project quota. 502: a destination-only backup failed on every destination.

Example:
curl -X POST "$HARBOR_URL/api/v1/push" \\
  -H "Authorization: Bearer $HARBOR_TOKEN" \\
  -F "file=@backup.tar.gz" -F "name=nightly" -F "kind=archive" -F "source=my-app"

GET ${base}/api/v1/backups?q=&limit=50&offset=0   (limit max 200)
Returns 200 JSON {"items":[...],"total":number}.

GET ${base}/api/v1/backups/{id}
Returns one backup.

GET ${base}/api/v1/backups/{id}/download
The body is the file. Content-Disposition carries the filename, and X-Checksum-Sha256 is the sha256 hex.

DELETE ${base}/api/v1/backups/{id}
Returns 204. Needs the backup:delete scope.

Errors are JSON {"error":"message"}.
401: key missing or wrong.
403: key lacks backup:read, backup:write, or backup:delete.
404: backup not found or belongs to another project.`;
}
