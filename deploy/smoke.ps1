$ErrorActionPreference = 'Stop'
$base = 'http://127.0.0.1:8016'
$path = Join-Path $PSScriptRoot 'S001R04.edf'
$submitted = curl.exe -fsS -F "file=@$path" "$base/demo/live-jobs"
if ($LASTEXITCODE -ne 0) { throw 'Upload failed. Check docker compose logs api n8n.' }
$id = ($submitted | ConvertFrom-Json).job_id
if (!$id) { throw 'Missing job ID.' }
$deadline = (Get-Date).AddMinutes(5)
do {
    $live = Invoke-RestMethod "$base/live-jobs/$id"
    if ($live.status -ne 'processing') { break }
    Start-Sleep -Seconds 2
} while ((Get-Date) -lt $deadline)
if ($live.status -ne 'completed' -or $live.report.classification.status -ne 'classified' -or !$live.report.decision) {
    throw "Job $id did not complete classification. Status: $($live.status). Check the n8n execution."
}
[pscustomobject]@{ Job = $id; Model = $live.report.classification.model; Trials = $live.report.classification.trial_count; Verdict = $live.report.decision }
