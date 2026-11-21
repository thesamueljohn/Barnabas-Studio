"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, FilePlus, GalleryHorizontal, LayoutTemplate, MoreHorizontal, Image as ImageIcon, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { timeAgo } from "@/lib/format";
import { getProjectRepository, getThumbnailRepository, type ProjectListItem } from "@/lib/persistence";
import { designFromTemplate } from "@/lib/templates/use";

const KIND_ICON = { design: ImageIcon, template: LayoutTemplate, carousel: GalleryHorizontal } as const;
const KIND_LABEL = { design: "Design", template: "Template", carousel: "Carousel" } as const;

export function ProjectCard({ project, thumbnail, onChanged }: { project: ProjectListItem; thumbnail?: string; onChanged: () => void }) {
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const Icon = KIND_ICON[project.kind];
  const repo = getProjectRepository();

  async function run(action: () => Promise<unknown>, success?: string) {
    try {
      await action();
      if (success) toast.success(success);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  /** Start a new design from this template; the template itself is left untouched. */
  async function createFromTemplate() {
    try {
      const template = await repo.get(project.id);
      if (!template) throw new Error("This template no longer exists.");
      const design = await repo.create(designFromTemplate(template));
      const thumb = (await getThumbnailRepository().getMany([project.id])).get(project.id);
      if (thumb) await getThumbnailRepository().put(design.id, thumb);
      router.push(`/design/${design.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create the design.");
    }
  }

  function commitRename(value: string) {
    setRenaming(false);
    const name = value.trim();
    if (name && name !== project.name) void run(() => repo.rename(project.id, name));
  }

  return (
    <article className="group relative" data-testid="project-card">
      <Link
        href={`/design/${project.id}`}
        aria-label={`Open ${project.name}`}
        className="block rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <div className="flex aspect-[4/3] items-center justify-center rounded-xl border bg-pasteboard transition group-hover:border-primary/40 group-hover:shadow-sm">
          <div
            className="flex items-center justify-center bg-white shadow-sm ring-1 ring-black/5"
            style={{
              aspectRatio: `${project.width} / ${project.height}`,
              height: project.width >= project.height ? undefined : "72%",
              width: project.width >= project.height ? "62%" : undefined,
              maxHeight: "78%",
              maxWidth: "80%",
            }}
          >
            {thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element -- data: URL preview generated locally
              <img src={thumbnail} alt="" className="size-full object-cover" draggable={false} />
            ) : (
              <Icon className="size-5 text-muted-foreground/40" aria-hidden />
            )}
          </div>
        </div>
      </Link>
      <div className="mt-2 flex items-start justify-between gap-2 px-0.5">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <Input
              ref={inputRef}
              autoFocus
              defaultValue={project.name}
              aria-label="Project name"
              className="h-7 px-1.5 text-sm"
              maxLength={200}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={(e) => commitRename(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename(e.currentTarget.value);
                if (e.key === "Escape") setRenaming(false);
              }}
            />
          ) : (
            <div className="truncate text-sm font-medium" title={project.name}>
              {project.name}
            </div>
          )}
          <div className="mt-0.5 text-xs text-muted-foreground">
            {KIND_LABEL[project.kind]} · {project.width}×{project.height}
            {project.pageCount > 1 ? ` · ${project.pageCount} pages` : ""} · {timeAgo(project.updatedAt)}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Actions for ${project.name}`}
            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onClick={() => setRenaming(true)}>
              <Pencil /> Rename
            </DropdownMenuItem>
            {project.kind === "template" && (
              <DropdownMenuItem onClick={() => void createFromTemplate()}>
                <FilePlus /> Use as new design
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => void run(() => repo.duplicate(project.id), "Duplicated")}>
              <Copy /> Duplicate
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete “{project.name}”?</DialogTitle>
            <DialogDescription>This permanently removes the design from this browser. It can’t be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                await run(() => repo.remove(project.id), "Deleted");
                setDeleting(false);
                setConfirmDelete(false);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  );
}
