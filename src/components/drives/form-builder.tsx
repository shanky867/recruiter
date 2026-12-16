"use client";

import { useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Trash2 } from "lucide-react";
import { saveFormFieldsAction } from "@/actions/drives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormFieldCondition, FormFieldType } from "@/db/schema/forms";

export interface EditableFormField {
  clientId: string;
  id?: string;
  positionId: string | null;
  fieldType: FormFieldType;
  label: string;
  helpText: string;
  isRequired: boolean;
  choicesText: string;
  scaleMin: number;
  scaleMax: number;
  minLength?: number;
  maxLength?: number;
  showWhenDependsOnId?: string;
  showWhenOperator?: FormFieldCondition["operator"];
  showWhenValue?: string;
}

const FIELD_PALETTE: Array<{ type: FormFieldType; label: string }> = [
  { type: "SHORT_TEXT", label: "Short Text" },
  { type: "PARAGRAPH", label: "Paragraph" },
  { type: "MCQ", label: "Multiple Choice" },
  { type: "CHECKBOXES", label: "Checkboxes" },
  { type: "DROPDOWN", label: "Dropdown" },
  { type: "URL", label: "URL / Link (https://)" },
  { type: "DATETIME", label: "Date / Time" },
  { type: "LINEAR_SCALE", label: "Linear Scale" },
];

function SortableFieldCard({
  field,
  sectionLabel,
  parentCandidates,
  onChange,
  onDelete,
}: {
  field: EditableFormField;
  sectionLabel: string;
  parentCandidates: Array<{ id: string; label: string }>;
  onChange: (patch: Partial<EditableFormField>) => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id: field.clientId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const needsChoices =
    field.fieldType === "MCQ" ||
    field.fieldType === "CHECKBOXES" ||
    field.fieldType === "DROPDOWN";

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label="Drag to reorder"
          className="mt-1 cursor-grab rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        <div className="flex-1 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Badge variant="outline">{field.fieldType}</Badge>
              <Badge variant="secondary">{sectionLabel}</Badge>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={field.isRequired}
                  onChange={(e) => onChange({ isRequired: e.target.checked })}
                />
                Required
              </label>
              <button
                type="button"
                onClick={onDelete}
                className="text-slate-400 hover:text-red-600"
                aria-label="Delete field"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <Input
            value={field.label}
            onChange={(e) => onChange({ label: e.target.value })}
            placeholder="Question prompt..."
          />
          <Input
            value={field.helpText}
            onChange={(e) => onChange({ helpText: e.target.value })}
            placeholder="Help text (optional)..."
            className="text-xs"
          />

          {needsChoices && (
            <div className="space-y-1">
              <Label className="text-xs">Options (one per line)</Label>
              <textarea
                rows={3}
                value={field.choicesText}
                onChange={(e) => onChange({ choicesText: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                placeholder={"Option A\nOption B"}
              />
            </div>
          )}

          {field.fieldType === "LINEAR_SCALE" && (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Scale Min</Label>
                <Input
                  type="number"
                  min={0}
                  max={5}
                  value={field.scaleMin}
                  onChange={(e) =>
                    onChange({ scaleMin: Number(e.target.value) || 1 })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Scale Max</Label>
                <Input
                  type="number"
                  min={2}
                  max={10}
                  value={field.scaleMax}
                  onChange={(e) =>
                    onChange({ scaleMax: Number(e.target.value) || 5 })
                  }
                />
              </div>
            </div>
          )}

          {(field.fieldType === "SHORT_TEXT" ||
            field.fieldType === "PARAGRAPH") && (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Min Length (opt)</Label>
                <Input
                  type="number"
                  min={0}
                  value={field.minLength ?? ""}
                  onChange={(e) =>
                    onChange({
                      minLength: e.target.value
                        ? Number(e.target.value)
                        : undefined,
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Length (opt)</Label>
                <Input
                  type="number"
                  min={1}
                  value={field.maxLength ?? ""}
                  onChange={(e) =>
                    onChange({
                      maxLength: e.target.value
                        ? Number(e.target.value)
                        : undefined,
                    })
                  }
                />
              </div>
            </div>
          )}

          {parentCandidates.length > 0 && (
            <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/50">
              <Label className="text-[11px] uppercase text-slate-500">
                Conditional Visibility (Show only when)
              </Label>
              <div className="grid gap-2 sm:grid-cols-3">
                <select
                  value={field.showWhenDependsOnId ?? ""}
                  onChange={(e) =>
                    onChange({
                      showWhenDependsOnId: e.target.value || undefined,
                      showWhenOperator: field.showWhenOperator ?? "EQUALS",
                    })
                  }
                  className="h-8 rounded border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="">Always visible</option>
                  {parentCandidates.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label.slice(0, 40)}
                    </option>
                  ))}
                </select>

                {field.showWhenDependsOnId && (
                  <>
                    <select
                      value={field.showWhenOperator ?? "EQUALS"}
                      onChange={(e) =>
                        onChange({
                          showWhenOperator: e.target
                            .value as FormFieldCondition["operator"],
                        })
                      }
                      className="h-8 rounded border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="EQUALS">Equals</option>
                      <option value="NOT_EQUALS">Not Equals</option>
                      <option value="INCLUDES">Includes</option>
                      <option value="NOT_EMPTY">Is Not Empty</option>
                    </select>

                    {field.showWhenOperator !== "NOT_EMPTY" && (
                      <Input
                        value={field.showWhenValue ?? ""}
                        onChange={(e) =>
                          onChange({ showWhenValue: e.target.value })
                        }
                        placeholder="Match value..."
                        className="h-8 text-xs"
                      />
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface FormBuilderProps {
  clubId: string;
  driveId?: string;
  formId: string;
  positions: Array<{ id: string; title: string }>;
  initialFields: EditableFormField[];
  onSaveFields?: (
    fields: unknown[],
  ) => Promise<{ ok: boolean; error?: string; message?: string }>;
}

export function FormBuilder({
  clubId,
  driveId,
  formId,
  positions,
  initialFields,
  onSaveFields,
}: FormBuilderProps) {
  const [fields, setFields] = useState<EditableFormField[]>(initialFields);
  const [activeScope, setActiveScope] = useState<string>("COMMON");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const positionTitleMap = new Map(positions.map((p) => [p.id, p.title]));

  function addField(type: FormFieldType) {
    const posId = activeScope === "COMMON" ? null : activeScope;
    const generatedId = globalThis.crypto.randomUUID();
    setFields((prev) => [
      ...prev,
      {
        clientId: generatedId,
        id: generatedId,
        positionId: posId,
        fieldType: type,
        label: `New ${type.toLowerCase().replace("_", " ")} question`,
        helpText: "",
        isRequired: false,
        choicesText:
          type === "MCQ" || type === "CHECKBOXES" || type === "DROPDOWN"
            ? "Option 1\nOption 2"
            : "",
        scaleMin: 1,
        scaleMax: 5,
      },
    ]);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setFields((items) => {
      const oldIndex = items.findIndex((i) => i.clientId === active.id);
      const newIndex = items.findIndex((i) => i.clientId === over.id);
      return arrayMove(items, oldIndex, newIndex);
    });
  }

  async function handleSave() {
    setSaving(true);
    setStatus(null);
    const payload = fields.map((f, idx) => ({
      id: f.id,
      positionId: f.positionId,
      fieldType: f.fieldType,
      label: f.label,
      helpText: f.helpText,
      isRequired: f.isRequired,
      optionsJson:
        f.fieldType === "MCQ" ||
        f.fieldType === "CHECKBOXES" ||
        f.fieldType === "DROPDOWN"
          ? {
              choices: f.choicesText
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean),
            }
          : f.fieldType === "LINEAR_SCALE"
            ? { scaleMin: f.scaleMin, scaleMax: f.scaleMax }
            : null,
      validationJson: (() => {
        const v: Record<string, unknown> = {};
        if (f.fieldType === "SHORT_TEXT" || f.fieldType === "PARAGRAPH") {
          if (f.minLength !== undefined) v.minLength = f.minLength;
          if (f.maxLength !== undefined) v.maxLength = f.maxLength;
        }
        if (f.showWhenDependsOnId) {
          v.showWhen = {
            dependsOnFieldId: f.showWhenDependsOnId,
            operator: f.showWhenOperator ?? "EQUALS",
            ...(f.showWhenOperator !== "NOT_EMPTY" && f.showWhenValue
              ? { value: f.showWhenValue }
              : {}),
          };
        }
        return Object.keys(v).length > 0 ? v : null;
      })(),
      sortOrder: idx,
    }));

    const res = onSaveFields
      ? await onSaveFields(payload)
      : await saveFormFieldsAction({
          clubId,
          driveId: driveId ?? "",
          formId,
          fields: payload,
        });
    setSaving(false);
    setStatus(res.message ?? res.error ?? null);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-base">Section &amp; Field Palette</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-1.5">
            <Label className="text-xs uppercase text-slate-500">
              Target Section
            </Label>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveScope("COMMON")}
                className={`w-full rounded-md px-3 py-1.5 text-left text-xs font-medium ${
                  activeScope === "COMMON"
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                Common Questions (All Applicants)
              </button>
              {positions.map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => setActiveScope(pos.id)}
                  className={`w-full rounded-md px-3 py-1.5 text-left text-xs font-medium ${
                    activeScope === pos.id
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  }`}
                >
                  Role: {pos.title}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs uppercase text-slate-500">
              Add Field (8 Types)
            </Label>
            <div className="grid grid-cols-2 gap-1.5">
              {FIELD_PALETTE.map((item) => (
                <Button
                  key={item.type}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => addField(item.type)}
                  className="justify-start text-[11px]"
                >
                  + {item.label}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Drag cards to reorder. Role-specific fields appear automatically
            when an applicant selects that role.
          </p>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? "Saving Form..." : "Save Form"}
          </Button>
        </div>

        {status && (
          <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-200">
            {status}
          </div>
        )}

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={fields.map((f) => f.clientId)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-3">
              {fields.length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center text-sm text-slate-500">
                    No form fields yet. Use the palette on the left to add
                    questions.
                  </CardContent>
                </Card>
              ) : (
                fields.map((field) => (
                  <SortableFieldCard
                    key={field.clientId}
                    field={field}
                    sectionLabel={
                      field.positionId
                        ? `Role: ${positionTitleMap.get(field.positionId) ?? "Unknown"}`
                        : "Common"
                    }
                    parentCandidates={fields
                      .filter(
                        (other) =>
                          other.clientId !== field.clientId &&
                          Boolean(other.id) &&
                          (other.positionId === null ||
                            other.positionId === field.positionId),
                      )
                      .map((other) => ({
                        id: other.id ?? other.clientId,
                        label: other.label,
                      }))}
                    onChange={(patch) =>
                      setFields((prev) =>
                        prev.map((item) =>
                          item.clientId === field.clientId
                            ? { ...item, ...patch }
                            : item,
                        ),
                      )
                    }
                    onDelete={() =>
                      setFields((prev) =>
                        prev.filter((item) => item.clientId !== field.clientId),
                      )
                    }
                  />
                ))
              )}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </div>
  );
}
