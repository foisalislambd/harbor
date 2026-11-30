import { AdminEmptyState } from "@/components/admin/ui/admin-empty-state";
import { primaryButtonClass } from "@/lib/fields";
import { Compass } from "lucide-react";
import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <div className="admin-card">
      <AdminEmptyState
        icon={Compass}
        title="That page is not in Harbor"
        description="The address does not match a project, backup, or setting."
        action={
          <Link to="/" className={primaryButtonClass}>
            Back to the dashboard
          </Link>
        }
      />
    </div>
  );
}
