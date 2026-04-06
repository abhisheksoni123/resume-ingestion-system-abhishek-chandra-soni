import type { CandidateProfile } from "@/lib/types";

type CandidateSummaryCardProps = {
  profile: CandidateProfile | null;
  loading: boolean;
  error: string | null;
};

export function CandidateSummaryCard({ profile, loading, error }: CandidateSummaryCardProps) {
  if (loading) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
        <div className="h-4 w-40 animate-pulse rounded bg-zinc-800" />
        <div className="mt-3 h-3 w-full max-w-md animate-pulse rounded bg-zinc-800/80" />
        <div className="mt-2 h-3 w-32 animate-pulse rounded bg-zinc-800/80" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-amber-900/50 bg-amber-950/30 p-4 text-sm text-amber-200/90" role="alert">
        {error}
      </div>
    );
  }

  if (!profile) {
    return null;
  }

  return (
    <div className="rounded-xl border border-zinc-800 bg-gradient-to-br from-zinc-900/80 to-zinc-950/90 p-4">
      <p className="text-lg font-semibold tracking-tight text-zinc-50">{profile.fullName ?? "Name not detected"}</p>
      {profile.headline ? <p className="mt-1 text-sm text-zinc-400">{profile.headline}</p> : null}
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-zinc-500">Experience (estimate)</dt>
          <dd className="font-medium text-zinc-200">{profile.yearsExperienceEstimate ?? "—"}</dd>
        </div>
        <div className="sm:text-right">
          <dt className="text-zinc-500 sm:hidden">Top skills</dt>
          <dd className="font-medium text-zinc-200">
            {profile.topSkills.length > 0 ? profile.topSkills.join(" · ") : "—"}
          </dd>
        </div>
      </dl>
    </div>
  );
}
