import React from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "./ui/button";
import { DatabaseZap } from "lucide-react";

export function EmptyState({ title = "No dataset selected", message, actionLabel = "Go to Data Ingestion", to = "/ingestion", icon: Icon = DatabaseZap }) {
  const navigate = useNavigate();
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center" data-testid="empty-state">
      <div className="mx-auto h-14 w-14 rounded-full bg-blue-50 flex items-center justify-center mb-4">
        <Icon className="h-7 w-7 text-blue-600" />
      </div>
      <h3 className="font-display text-lg font-semibold text-slate-900">{title}</h3>
      {message && <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">{message}</p>}
      {to && (
        <Button className="mt-5 bg-blue-600 hover:bg-blue-700" onClick={() => navigate(to)} data-testid="empty-state-action">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
