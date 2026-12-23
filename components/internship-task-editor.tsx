"use client";
import { useState } from "react";
import type { TaskRequirement } from "@/lib/internship-model";
export function InternshipTaskEditor({
  initial,
}: {
  initial: TaskRequirement[];
}) {
  const [tasks, setTasks] = useState(initial);
  function update(index: number, patch: Partial<TaskRequirement>) {
    setTasks((previous) =>
      previous.map((task, i) => (i === index ? { ...task, ...patch } : task)),
    );
  }
  return (
    <section aria-label="Task requirements editor">
      <input type="hidden" name="tasks_json" value={JSON.stringify(tasks)} />
      {tasks.map((task, index) => (
        <fieldset key={task.id}>
          <legend>
            Task {index + 1} · {task.id}
          </legend>
          <label>
            Task title
            <input
              required
              maxLength={160}
              value={task.title}
              onChange={(e) => update(index, { title: e.target.value })}
            />
          </label>
          <label>
            Instructions and expected deliverables
            <textarea
              required
              rows={5}
              maxLength={5000}
              value={task.instructions}
              onChange={(e) => update(index, { instructions: e.target.value })}
            />
          </label>
          <label className="internship-checkbox">
            <input
              type="checkbox"
              checked={task.required !== false}
              onChange={(e) => update(index, { required: e.target.checked })}
            />
            Required task
          </label>
          <label className="internship-checkbox">
            <input
              type="checkbox"
              checked={Boolean(task.evidence_required)}
              onChange={(e) =>
                update(index, { evidence_required: e.target.checked })
              }
            />
            Require an uploaded file or evidence link
          </label>
          <p>Additional mandatory fields</p>
          {[
            "explanation",
            "methodology",
            "results",
            "testing",
            "github",
            "demo",
            "linkedin",
            "drive",
            "video",
            "files",
          ].map((field) => (
            <label key={field} className="internship-checkbox">
              <input
                type="checkbox"
                checked={task.required_fields.includes(field)}
                onChange={(e) =>
                  update(index, {
                    required_fields: e.target.checked
                      ? [...task.required_fields, field]
                      : task.required_fields.filter((f) => f !== field),
                  })
                }
              />
              {field}
            </label>
          ))}
        </fieldset>
      ))}
      <button
        type="button"
        className="button button-outline"
        onClick={() =>
          setTasks((previous) => [
            ...previous,
            {
              id: "task-" + crypto.randomUUID(),
              title: "",
              instructions: "",
              required: true,
              required_fields: [],
              evidence_required: true,
              allowed_evidence: ["files", "github", "demo", "drive"],
            },
          ])
        }
      >
        Add task
      </button>
      <p>
        Task identifiers stay unchanged. Submitted work protects its original
        requirements; create a new cohort for material curriculum changes.
      </p>
    </section>
  );
}
