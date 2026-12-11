"use client";

import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  HelpCircle,
  CheckSquare,
  ListChecks,
  AlignLeft,
  Type,
  RotateCcw,
} from "lucide-react";
import {
  QUESTION_TYPE_OPTIONS,
  createEmptyQuestion,
  reorderQuestionItem,
} from "@/features/applications/applicationQuestionsHelper.mjs";

const TYPE_ICONS = {
  short_text: Type,
  long_text: AlignLeft,
  yes_no: CheckSquare,
  multiple_choice: ListChecks,
};

export default function CompanyQuestionBuilder({
  questions = [],
  onChange,
  errors = {},
  title = "Application Questions",
  description = "Configure screening questions candidates answer when applying.",
  showLoadDefaults = false,
  onLoadDefaults = null,
  defaultsCount = 0,
}) {
  const handleAddQuestion = (type = "short_text") => {
    const next = [...questions, createEmptyQuestion(type, questions.length)];
    onChange(next);
  };

  const handleUpdateQuestion = (index, patch) => {
    const next = questions.map((q, idx) => {
      if (idx !== index) return q;
      const updated = { ...q, ...patch };
      if (patch.type === "multiple_choice" && (!Array.isArray(updated.options) || updated.options.length < 2)) {
        updated.options = ["Option 1", "Option 2"];
      }
      if (patch.type && patch.type !== "multiple_choice") {
        updated.options = [];
      }
      return updated;
    });
    onChange(next);
  };

  const handleRemoveQuestion = (index) => {
    const next = questions
      .filter((_, idx) => idx !== index)
      .map((q, idx) => ({ ...q, order: idx }));
    onChange(next);
  };

  const handleMove = (index, delta) => {
    const next = reorderQuestionItem(questions, index, index + delta);
    onChange(next);
  };

  const handleOptionChange = (qIndex, optIndex, value) => {
    const q = questions[qIndex];
    const nextOpts = [...(q.options || [])];
    nextOpts[optIndex] = value;
    handleUpdateQuestion(qIndex, { options: nextOpts });
  };

  const handleAddOption = (qIndex) => {
    const q = questions[qIndex];
    const nextOpts = [...(q.options || []), `Option ${(q.options?.length || 0) + 1}`];
    handleUpdateQuestion(qIndex, { options: nextOpts });
  };

  const handleRemoveOption = (qIndex, optIndex) => {
    const q = questions[qIndex];
    if ((q.options || []).length <= 2) return;
    const nextOpts = q.options.filter((_, i) => i !== optIndex);
    handleUpdateQuestion(qIndex, { options: nextOpts });
  };

  return (
    <div className="space-y-3 p-3.5 sm:p-4 rounded-2xl border border-slate-200 bg-slate-50/70">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <HelpCircle className="w-4 h-4 text-[#4B9C93]" />
            <span>{title}</span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
              {questions.length}
            </span>
          </h4>
          {description && (
            <p className="text-[11px] text-slate-500 mt-0.5">{description}</p>
          )}
        </div>

        {showLoadDefaults && typeof onLoadDefaults === "function" && (
          <button
            type="button"
            onClick={onLoadDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#4B9C93]/40 bg-white hover:bg-[#E6F7F3] text-[#2b8a78] text-[11px] font-semibold transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Load Company Defaults ({defaultsCount})</span>
          </button>
        )}
      </div>

      {questions.length === 0 ? (
        <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-white text-center space-y-2">
          <p className="text-xs text-slate-500">
            No custom questions configured yet. Students will still submit their basic details and resume.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {questions.map((q, idx) => {
            const qKey = q.id || `idx_${idx}`;
            const errMsg = errors[qKey];
            const TypeIcon = TYPE_ICONS[q.type] || Type;

            return (
              <div
                key={qKey}
                className={`p-3 rounded-xl bg-white border ${
                  errMsg ? "border-rose-300 ring-1 ring-rose-100" : "border-slate-200"
                } space-y-2.5`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                    <TypeIcon className="w-3.5 h-3.5 text-[#4B9C93]" />
                    <span>Question {idx + 1}</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(q.required)}
                        onChange={(e) =>
                          handleUpdateQuestion(idx, { required: e.target.checked })
                        }
                        className="accent-[#4B9C93] rounded"
                      />
                      <span>Required</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => handleMove(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move question ${idx + 1} up`}
                      title="Move Up"
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(idx, 1)}
                      disabled={idx === questions.length - 1}
                      aria-label={`Move question ${idx + 1} down`}
                      title="Move Down"
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuestion(idx)}
                      aria-label={`Remove question ${idx + 1}`}
                      title="Remove Question"
                      className="p-1.5 rounded-lg border border-rose-200 text-rose-500 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      value={q.prompt}
                      maxLength={300}
                      placeholder="Enter question prompt (e.g. Why are you interested in this role?)"
                      onChange={(e) =>
                        handleUpdateQuestion(idx, { prompt: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#4B9C93]"
                    />
                  </div>
                  <div>
                    <select
                      value={q.type}
                      aria-label={`Question ${idx + 1} type`}
                      onChange={(e) =>
                        handleUpdateQuestion(idx, { type: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#4B9C93]"
                    >
                      {QUESTION_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {q.type === "multiple_choice" && (
                  <div className="pl-2 border-l-2 border-[#4B9C93]/30 space-y-1.5 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-600">
                        Multiple Choice Options
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAddOption(idx)}
                        className="text-[11px] font-semibold text-[#4B9C93] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Add Option
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {(q.options || []).map((optVal, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={optVal}
                            maxLength={150}
                            placeholder={`Option ${optIdx + 1}`}
                            onChange={(e) =>
                              handleOptionChange(idx, optIdx, e.target.value)
                            }
                            className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#4B9C93]"
                          />
                          {(q.options || []).length > 2 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveOption(idx, optIdx)}
                              aria-label={`Remove option ${optIdx + 1}`}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {errMsg && (
                  <p role="alert" className="text-[11px] font-medium text-rose-600">
                    {errMsg}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => handleAddQuestion("short_text")}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#4B9C93] text-xs font-semibold text-slate-700 hover:text-[#2b8a78] transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Question</span>
        </button>
      </div>
    </div>
  );
}
