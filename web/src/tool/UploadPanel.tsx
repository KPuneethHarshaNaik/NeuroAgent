import { useRef, useState } from "react";

type Props = {
  busy: boolean;
  status: string;
  onSubmit: (file: File) => void;
};

/** Same contract as the vanilla form: multipart POST to /live-jobs, field name "file". */
export function UploadPanel({ busy, status, onSubmit }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);

  const accept = (file: File | undefined) => {
    if (file && !busy) setSelected(file);
  };

  return (
    <section className="glass rounded-[1.4rem]" aria-labelledby="upload-title">
      <div className="border-b border-white/8 px-5 py-4">
        <p className="label-micro">Start a review</p>
        <h2 id="upload-title" className="mt-1 text-[17px] font-medium tracking-tight">
          Open an EEG recording
        </h2>
      </div>
      <div className="px-5 py-5">
        <p className="text-[13px] leading-relaxed text-muted">
          An event-marked <span className="num">.edf</span>, <span className="num">.fif</span> or{" "}
          <span className="num">.bdf</span> recording. Choose a file, then start analysis to follow its progress.
        </p>

        <label
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            accept(event.dataTransfer.files[0]);
          }}
          className={`mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-dashed px-4 py-4 transition-colors duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
            dragging ? "border-cyan bg-cyan/8" : "border-white/12 hover:border-white/25"
          }`}
          data-testid="upload-drop"
        >
          <input
            ref={inputRef}
            type="file"
            name="file"
            accept=".fif,.edf,.bdf"
            className="sr-only"
            disabled={busy}
            data-testid="upload-input"
            onChange={(event) => accept(event.target.files?.[0])}
          />
          <span className="truncate text-[13px]">{selected?.name ?? "Choose recording or drop it here"}</span>
          <span className="num shrink-0 text-[11px] text-muted">{busy ? "working…" : ".edf / .fif / .bdf"}</span>
        </label>

        <button
          type="button"
          disabled={busy || !selected}
          onClick={() => selected && onSubmit(selected)}
          className="pill-primary mt-4 w-full justify-center !px-5 !py-3 disabled:cursor-not-allowed disabled:opacity-50"
          data-testid="upload-submit"
        >
          {busy ? "Analysing…" : "Start analysis"}
        </button>

        <p className="mt-3 min-h-[18px] text-[12px] text-muted" role="status" data-testid="upload-status">
          {status || (selected ? "Ready to analyze." : "No recording loaded.")}
        </p>
      </div>
    </section>
  );
}
