import React, { useState } from "react";
import { Button } from "./ui/button";
import { Copy, Download, Check } from "lucide-react";
import { toast } from "sonner";

export function SqlBlock({ sql, title, filename = "query.sql", testid = "sql-block" }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sql);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = sql;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    toast.success("SQL copied to clipboard");
    setTimeout(() => setCopied(false), 1500);
  };

  const download = () => {
    const blob = new Blob([sql], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${filename}`);
  };

  return (
    <div data-testid={testid} className="rounded-lg border border-slate-800 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800">
        <span className="text-xs font-mono text-slate-300">{title}</span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-slate-300 hover:text-white hover:bg-slate-800" onClick={copy} data-testid={`${testid}-copy`}>
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span className="ml-1.5 text-xs">Copy</span>
          </Button>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-slate-300 hover:text-white hover:bg-slate-800" onClick={download} data-testid={`${testid}-download`}>
            <Download className="h-3.5 w-3.5" />
            <span className="ml-1.5 text-xs">.sql</span>
          </Button>
        </div>
      </div>
      <pre className="bg-slate-950 text-slate-100 text-xs p-4 overflow-x-auto leading-relaxed font-mono m-0 max-h-[460px]">
        <code>{sql}</code>
      </pre>
    </div>
  );
}
