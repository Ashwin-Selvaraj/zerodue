'use client';

import { useProjects } from '@/lib/projects';
import { ui } from './ui';

/** Choose the project (a car, a home build, a trip) a payment belongs to, and the stage within it. */
export function ProjectPicker({
  projectId,
  stage,
  onChange,
}: {
  projectId: string;
  stage: string;
  onChange: (projectId: string, stage: string) => void;
}) {
  const projects = useProjects();
  const active = (projects ?? []).filter((p) => p.status === 'ACTIVE' || p.id === projectId);
  const current = active.find((p) => p.id === projectId);
  if (!projects || active.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <label className={ui.label}>
        Project
        <select
          className={ui.input}
          value={projectId}
          onChange={(e) => onChange(e.target.value, '')}
        >
          <option value="">None</option>
          {active.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {current && current.stages.length > 0 && (
        <label className={ui.label}>
          Stage
          <select
            className={ui.input}
            value={stage}
            onChange={(e) => onChange(projectId, e.target.value)}
          >
            <option value="">No stage</option>
            {current.stages.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
