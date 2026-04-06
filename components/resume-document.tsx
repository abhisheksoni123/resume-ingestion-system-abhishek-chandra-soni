import type { ResumeSection } from "@/lib/types";

type ResumeDocumentProps = {
  sections: ResumeSection[];
};

export function ResumeDocument({ sections }: ResumeDocumentProps) {
  return (
    <div className="space-y-6">
      {sections.map((section) => (
        <section
          key={section.id}
          className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4 shadow-inner shadow-black/20"
        >
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">{section.title}</h3>
          <div className="text-sm leading-relaxed text-zinc-200 whitespace-pre-wrap">{section.body}</div>
        </section>
      ))}
    </div>
  );
}
