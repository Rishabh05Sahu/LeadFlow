"use client";

import { Loader2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  importLeadsAction,
  previewImportAction,
} from "@/features/lead/server/lead.actions";
import type { ImportPreview } from "@/features/lead/server/lead-import.service";

const UNASSIGNED = "__unassigned__";

interface ImportLeadsDialogProps {
  members: { id: string; label: string }[];
  canAssign: boolean;
}

/**
 * Brings a spreadsheet of leads into the pipeline.
 *
 * Two steps on purpose: read the file, say what would happen, and only then
 * write anything. A hundred rows of somebody's list is a lot to get wrong
 * silently, and "84 new, 12 already here, 4 with no number" before committing
 * is what makes the feature safe to use on real data.
 */
export function ImportLeadsDialog({
  members,
  canAssign,
}: ImportLeadsDialogProps) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [assignee, setAssignee] = useState(UNASSIGNED);
  const [isWorking, setIsWorking] = useState(false);

  function reset(): void {
    setFileName("");
    setText("");
    setPreview(null);
    setAssignee(UNASSIGNED);
    if (fileInput.current !== null) {
      fileInput.current.value = "";
    }
  }

  function choose(file: File): void {
    setIsWorking(true);

    void (async () => {
      try {
        const contents = await file.text();
        setFileName(file.name);
        setText(contents);

        const result = await previewImportAction({ text: contents });

        if (!result.success) {
          toast.error(result.error);
          setPreview(null);
          return;
        }

        setPreview(result.data);
      } finally {
        setIsWorking(false);
      }
    })();
  }

  function confirm(): void {
    setIsWorking(true);

    void (async () => {
      try {
        const result = await importLeadsAction({
          text,
          ...(assignee === UNASSIGNED ? {} : { assignedUserId: assignee }),
        });

        if (!result.success) {
          toast.error(result.error);
          return;
        }

        const { imported, duplicates, rejected } = result.data;

        toast.success(
          `Imported ${String(imported)} ${imported === 1 ? "lead" : "leads"}.`,
          {
            description:
              duplicates + rejected.length === 0
                ? "Select them and start a campaign when you want them called."
                : `${String(duplicates)} already in your pipeline, ${String(rejected.length)} skipped.`,
          },
        );

        setOpen(false);
        reset();
        router.refresh();
      } finally {
        setIsWorking(false);
      }
    })();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <Upload className="size-4" aria-hidden />
          Import
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import leads from a spreadsheet</DialogTitle>
          <DialogDescription>
            A CSV with a header row. From Excel, use File → Save As → CSV. Name,
            phone, email, city, area, configuration, budget and notes are all
            picked up automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <Label htmlFor="import-file">Your file</Label>
          <input
            id="import-file"
            ref={fileInput}
            type="file"
            accept=".csv,text/csv,text/plain"
            disabled={isWorking}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file !== undefined) {
                choose(file);
              }
            }}
            className="file:bg-muted file:text-foreground hover:file:bg-muted/80 w-full cursor-pointer rounded-md border px-3 py-2 text-sm file:mr-3 file:cursor-pointer file:rounded file:border-0 file:px-3 file:py-1 file:text-sm"
          />
          {fileName !== "" && (
            <p className="text-muted-foreground text-xs">{fileName}</p>
          )}
        </div>

        {isWorking && preview === null && (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Reading the file…
          </p>
        )}

        {preview !== null && (
          <div className="grid gap-4">
            <div className="grid grid-cols-3 gap-3">
              <Count label="Ready to import" value={preview.ready} strong />
              <Count label="Already here" value={preview.duplicates} />
              <Count label="Skipped" value={preview.rejected.length} />
            </div>

            {/* What was understood, so a wrong mapping is caught before it
                becomes a thousand mis-filed leads. */}
            <div className="text-xs">
              <p className="mb-1 font-medium">Columns understood</p>
              <p className="text-muted-foreground">
                {Object.entries(preview.columns)
                  .map(([field, header]) => `${header} → ${field}`)
                  .join(" · ")}
              </p>
              {preview.unmappedHeaders.length > 0 && (
                <p className="text-muted-foreground mt-1">
                  Ignored: {preview.unmappedHeaders.join(", ")}
                </p>
              )}
            </div>

            {preview.sample.length > 0 && (
              <div className="text-xs">
                <p className="mb-1 font-medium">First few</p>
                <ul className="text-muted-foreground grid gap-1">
                  {preview.sample.map((lead, index) => (
                    <li key={index}>
                      {lead.name} · {lead.phone}
                      {lead.preferredLocation !== undefined &&
                        ` · ${lead.preferredLocation}`}
                      {lead.budgetMax !== undefined &&
                        ` · up to ₹${String(Math.round(lead.budgetMax / 100000))} L`}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.rejected.length > 0 && (
              <div className="text-xs">
                <p className="mb-1 font-medium">
                  Skipped rows — fix these in the sheet and import again
                </p>
                <ul className="text-muted-foreground grid gap-1">
                  {preview.rejected.slice(0, 6).map((row) => (
                    <li key={row.row}>
                      Row {row.row}: {row.error}
                    </li>
                  ))}
                  {preview.rejected.length > 6 && (
                    <li>… and {preview.rejected.length - 6} more</li>
                  )}
                </ul>
              </div>
            )}

            {preview.repeatedInFile > 0 && (
              <p className="text-muted-foreground text-xs">
                {preview.repeatedInFile} row
                {preview.repeatedInFile === 1 ? "" : "s"} repeated the same
                number and {preview.repeatedInFile === 1 ? "was" : "were"}{" "}
                counted once.
              </p>
            )}

            {canAssign && members.length > 0 && (
              <div className="grid gap-2">
                <Label htmlFor="import-assignee">Assign these to</Label>
                <Select value={assignee} onValueChange={setAssignee}>
                  <SelectTrigger id="import-assignee">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNASSIGNED}>Nobody yet</SelectItem>
                    {members.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <p className="text-muted-foreground text-xs">
              Importing files them in your pipeline. Nobody is called — to call
              them, select the list and start a campaign.
            </p>
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setOpen(false);
              reset();
            }}
            disabled={isWorking}
          >
            Cancel
          </Button>
          <Button
            onClick={confirm}
            disabled={isWorking || preview === null || preview.ready === 0}
          >
            {isWorking && preview !== null && (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            )}
            {preview === null
              ? "Import"
              : `Import ${String(preview.ready)} ${preview.ready === 1 ? "lead" : "leads"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Count({
  label,
  value,
  strong,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div className="rounded-lg border p-3">
      <p
        className={
          strong
            ? "text-2xl font-semibold tabular-nums"
            : "text-2xl font-semibold tabular-nums text-muted-foreground"
        }
      >
        {value}
      </p>
      <p className="text-muted-foreground text-xs">{label}</p>
    </div>
  );
}
