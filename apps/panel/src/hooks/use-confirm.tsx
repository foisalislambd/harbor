import { AdminConfirmDialog } from "@/components/admin/ui/admin-dialog";
import { useCallback, useState, type ReactNode } from "react";

type Ask = {
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  tone?: "danger" | "default";
  onConfirm: () => void;
};

export function useConfirm() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const confirm = useCallback((next: Ask) => setAsk(next), []);
  const dialog = (
    <AdminConfirmDialog
      open={ask !== null}
      title={ask?.title ?? ""}
      description={ask?.description ?? ""}
      confirmLabel={ask?.confirmLabel}
      tone={ask?.tone ?? "danger"}
      onCancel={() => setAsk(null)}
      onConfirm={() => {
        const run = ask?.onConfirm;
        setAsk(null);
        run?.();
      }}
    />
  );
  return { confirm, dialog };
}
