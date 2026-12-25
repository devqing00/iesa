import { GearSpinner } from "@/components/ui/GearSpinner";

export default function AdminLoading() {
  return (
    <div className="min-h-[420px] bg-[#121215] border border-white/[0.1] text-white flex flex-col items-center justify-center gap-5 px-6">
      <GearSpinner size={48} tone="light" accentColor="#F02B42" label="Loading admin console" />
      <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-white/45">
        Loading admin console
      </p>
    </div>
  );
}
