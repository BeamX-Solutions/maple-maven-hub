import Link from "next/link";
import { FolderIcon } from "@/components/icons";

export default function ProjectNotFound() {
  return (
    <div className="card empty-state">
      <FolderIcon className="icon icon-lg mx-auto mb-3" />
      <h3>Project not found</h3>
      <p className="mb-4 text-sm">It may have been removed, or it isn&apos;t one of the projects you can see.</p>
      <Link href="/projects" className="btn btn-secondary btn-sm">
        Back to projects
      </Link>
    </div>
  );
}
