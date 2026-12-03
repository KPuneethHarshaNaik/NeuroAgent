# Run the team demo with Docker

Use Docker Desktop in Linux-container mode or Docker Engine with the Compose plugin. From the project root:

```sh
docker compose up -d --build --wait
docker compose ps
```

The first build downloads CPU PyTorch and other Python dependencies. The image uses the committed frontend build and trained binary FBCNet; no GPU, Node installation, local Python environment or training dataset is needed to run it.

1. Open [NeuroAgent](http://127.0.0.1:8016/app/). Choose the included `deploy/S001R04.edf` and click **Start analysis**.
2. Open [the n8n editor](http://localhost:6061/) on the same machine. On first use, create your local owner account when prompted. Under **NeuroAgent Compose Demo → Executions**, open the most recent execution to inspect its stages.
3. Check that the console shows a verdict once the packet reaches Report. To run the same integration check from PowerShell use `./deploy/smoke.ps1`.

The API calls `http://n8n:5678/webhook/neuroagent-demo`; workflow nodes call `http://api:8015/internal/...`. Compose imports and publishes the workflow once on a fresh n8n volume. Subsequent starts preserve editor changes. After editing the packaged workflow, import and publish the updated copy explicitly to apply it to an existing installation.

Both host ports bind to loopback. The n8n database and credentials, runtime uploads/feedback and audit logs live in Compose-managed volumes. API live-job lookup is in memory; a restart can invalidate old job links. Use `docker compose stop` to pause, or `docker compose down` to remove the containers while keeping volumes. Use `docker compose logs --tail=80 n8n api` to diagnose startup or callback errors. Avoid deleting volumes you want to keep.

For private team access via Tailscale, the console target for **this stack** is `http://127.0.0.1:8016`. The host must remain online. Sharing and public deployment are separate from local container setup.

## Sample attribution

`S001R04.edf` is an unchanged sample from the [PhysioNet EEG Motor Movement/Imagery Dataset v1.0.0](https://physionet.org/content/eegmmidb/1.0.0/), contributed by the BCI2000 team. The dataset is available under the [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/). [Original recording](https://physionet.org/files/eegmmidb/1.0.0/S001/S001R04.edf).
