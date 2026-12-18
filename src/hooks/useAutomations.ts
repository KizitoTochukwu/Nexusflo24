import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export type Automation = {
  id: string;
  user_id: string;
  workspace_id: string;
  name: string;
  description: string;
  trigger_type: string;
  trigger_config: Record<string, unknown>;
  exit_criteria: unknown[];
  status: string;
  last_run_at: string | null;
  run_count: number;
  created_at: string;
  updated_at: string;
  // Enrollment/trigger structure (mirrors workflows) — all optional/back-compat
  enrollment_object_type?: string | null | undefined;
  enrollment_method?: string | null | undefined;
  trigger_source?: string | null | undefined;
  trigger_event?: string | null | undefined;
  filter_groups?: unknown[] | null | undefined;
  reenrollment_config?: { mode?: string | undefined; wait_amount?: number | undefined; wait_unit?: string | undefined } | null | undefined;
  deduplication_key?: string | null | undefined;
  trigger_summary?: string | null | undefined;
  last_tested_at?: string | null | undefined;
  folder_id?: string | null | undefined;
};

export type AutomationEnrollmentPatch = {
  enrollment_object_type?: string | null | undefined;
  enrollment_method?: string | null | undefined;
  trigger_source?: string | null | undefined;
  trigger_event?: string | null | undefined;
  trigger_config?: Record<string, unknown> | undefined;
  filter_groups?: unknown[] | undefined;
  reenrollment_config?: { mode?: string | undefined; wait_amount?: number | undefined; wait_unit?: string | undefined } | undefined;
  deduplication_key?: string | null | undefined;
  trigger_summary?: string | null | undefined;
};

export type AutomationStep = {
  id: string;
  automation_id: string;
  workspace_id: string;
  step_order: number;
  step_type: "trigger" | "condition" | "action" | "delay" | "branch_yes_start" | "branch_yes_end" | "branch_no_start" | "branch_no_end";
  config: Record<string, unknown>;
  created_at: string;
};

export type AutomationLog = {
  id: string;
  automation_id: string;
  workspace_id: string;
  lead_id: string | null;
  event_type: string;
  status: string;
  details: Record<string, unknown>;
  created_at: string;
};

export const TRIGGER_OPTIONS = [
  { value: "new_lead", label: "New lead created" },
  { value: "form_submitted", label: "Form submitted (any form / specific form)" },
  { value: "lead_added_to_folder", label: "Lead added to folder (great for CSV imports)" },
  { value: "lead_tagged", label: "Lead tagged" },
  { value: "tag_added", label: "Tag added (any tag)" },
  { value: "score_threshold", label: "Lead score threshold reached" },
  { value: "email_opened", label: "Email opened" },
  { value: "link_clicked", label: "Link clicked" },
  { value: "whatsapp_replied", label: "WhatsApp replied" },
  { value: "campaign_completed", label: "Campaign completed" },
  { value: "purchase_event", label: "Purchase event (placeholder)" },
  { value: "book_appointment", label: "Appointment booked" },
  { value: "roi_calculator_submitted", label: "ROI Calculator submitted" },
  { value: "cold_lead_14d", label: "Lead has not replied for 14 days (checked automatically)" },
] as const;

export type ConditionInputType = "none" | "text" | "number" | "select" | "field";

/** Where a `select` input pulls its choices from (workspace data). */
export type ConditionOptionsSource =
  | "tags" | "stages" | "pipelines" | "dealStatus" | "dealPriority" | "lifecycle" | "channels";

export type ConditionOperator =
  | "equals" | "not_equals" | "contains" | "not_contains"
  | "greater_than" | "less_than" | "between"
  | "happened" | "not_happened" | "is_known" | "is_unknown"
  | "is_true" | "is_false";

export type ConditionOption = {
  value: string;
  label: string;
  input: ConditionInputType;
  placeholder?: string | undefined;
  /** Operators offered for this condition. First one is the default. */
  operators: ConditionOperator[];
  /** If true, the UI exposes the "in the last X days" time window selector. */
  timeWindow?: boolean | undefined;
  /** Suggested follow-up actions (curated mappings) shown as one-click chips. */
  suggestedActions?: { action: string; label: string; defaults?: Record<string, unknown> | undefined }[] | undefined;
  /** For `select` inputs — which workspace list to offer. */
  optionsSource?: ConditionOptionsSource | undefined;
  /** Static choices for `select` inputs that don't come from workspace data. */
  choices?: string[] | undefined;
  /** Short helper shown under the row. */
  hint?: string | undefined;
};

const OPERATOR_LABELS: Record<ConditionOperator, string> = {
  equals: "is",
  not_equals: "is not",
  contains: "contains",
  not_contains: "does not contain",
  greater_than: "greater than",
  less_than: "less than",
  between: "between",
  happened: "has happened",
  not_happened: "has not happened",
  is_known: "is known",
  is_unknown: "is unknown",
  is_true: "is yes",
  is_false: "is no",
};

export function operatorLabel(op: ConditionOperator): string {
  return OPERATOR_LABELS[op] ?? op;
}

export const CONDITION_GROUPS: { label: string; options: ConditionOption[] }[] = [
  {
    label: "Identity / Data",
    options: [
      {
        value: "email_known", label: "Email", input: "none",
        operators: ["is_known", "is_unknown"],
        suggestedActions: [
          { action: "send_email", label: "Send Welcome Email", defaults: { subject: "Welcome aboard 👋" } },
          { action: "add_tag", label: "Tag: email-verified", defaults: { tag: "email-verified" } },
        ],
      },
      {
        value: "phone_known", label: "Phone", input: "none",
        operators: ["is_known", "is_unknown"],
        suggestedActions: [
          { action: "send_whatsapp", label: "Send WhatsApp", defaults: { message: "Hi {{first_name}}, thanks for connecting!" } },
          { action: "send_sms", label: "Send SMS", defaults: { message: "Hi {{first_name}}, quick note from our team." } },
        ],
      },
      {
        value: "source_equals", label: "Source", input: "text", placeholder: "e.g. facebook",
        operators: ["equals", "not_equals", "contains"],
        suggestedActions: [
          { action: "add_tag", label: "Tag by source", defaults: { tag: "source-match" } },
          { action: "update_status", label: "Move to Engaged", defaults: { new_status: "Engaged" } },
          { action: "notify_sales", label: "Notify Sales" },
        ],
      },
      {
        value: "tag_contains", label: "Tag", input: "text", placeholder: "e.g. webinar",
        operators: ["contains", "not_contains", "equals"],
        suggestedActions: [
          { action: "send_email", label: "Send targeted email", defaults: { subject: "Something for you" } },
          { action: "notify_sales", label: "Notify Sales" },
          { action: "update_status", label: "Move to Warm", defaults: { new_status: "Warm" } },
        ],
      },
    ],
  },
  {
    label: "Email behaviour",
    options: [
      {
        value: "email_opened", label: "Email opened", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
        suggestedActions: [
          { action: "send_whatsapp", label: "Follow up on WhatsApp", defaults: { message: "Hey {{first_name}}, saw you opened our email — any questions?" } },
          { action: "add_tag", label: "Tag: engaged", defaults: { tag: "engaged" } },
          { action: "adjust_score", label: "+5 score", defaults: { score_delta: 5 } },
          { action: "send_sms", label: "Send SMS nudge", defaults: { message: "Quick reminder from our team 👋" } },
        ],
      },
      {
        value: "link_clicked", label: "Link clicked", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
        suggestedActions: [
          { action: "notify_sales", label: "Notify Sales", defaults: { message: "Lead clicked a link — high intent" } },
          { action: "send_email", label: "Send follow-up email", defaults: { subject: "Thanks for checking that out" } },
          { action: "adjust_score", label: "+10 score", defaults: { score_delta: 10 } },
          { action: "update_status", label: "Move to Warm", defaults: { new_status: "Warm" } },
        ],
      },
    ],
  },
  {
    label: "Funnel behaviour",
    options: [
      {
        value: "form_submitted", label: "Form submitted", input: "text", placeholder: "Funnel slug (blank = any)",
        operators: ["happened", "not_happened"], timeWindow: true,
        suggestedActions: [
          { action: "add_tag", label: "Add to nurture flow", defaults: { tag: "nurture" } },
          { action: "send_email", label: "Send welcome email", defaults: { subject: "Thanks for signing up 🎉" } },
          { action: "adjust_score", label: "+10 score", defaults: { score_delta: 10 } },
          { action: "notify_sales", label: "Notify Sales" },
        ],
      },
      {
        value: "checkout_visited", label: "Checkout visited", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
        suggestedActions: [
          { action: "send_email", label: "Send discount email", defaults: { subject: "Your 10% off is inside 🎁", message: "Hi {{first_name}},\n\nWe noticed you were checking us out — here's 10% off to help you decide.\n\nUse code: SAVE10" } },
          { action: "send_whatsapp", label: "Send WhatsApp reminder", defaults: { message: "Hi {{first_name}}, your cart is still waiting — need help completing your order?" } },
          { action: "adjust_score", label: "+20 score", defaults: { score_delta: 20 } },
          { action: "add_tag", label: "Tag: cart-abandoner", defaults: { tag: "cart-abandoner" } },
        ],
      },
      {
        value: "pricing_visited", label: "Pricing page visited / clicked", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
        suggestedActions: [
          { action: "notify_sales", label: "Notify Sales", defaults: { message: "Lead viewed pricing — high intent" } },
          { action: "send_email", label: "Send pricing follow-up", defaults: { subject: "Questions about pricing?" } },
          { action: "adjust_score", label: "+20 score", defaults: { score_delta: 20 } },
          { action: "update_status", label: "Mark Hot", defaults: { new_status: "Hot" } },
        ],
      },
    ],
  },
  {
    label: "Messaging behaviour",
    options: [
      {
        value: "whatsapp_replied", label: "WhatsApp replied", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
        suggestedActions: [
          { action: "update_status", label: "Move to Engaged", defaults: { new_status: "Engaged" } },
          { action: "notify_sales", label: "Notify Sales" },
          { action: "adjust_score", label: "+10 score", defaults: { score_delta: 10 } },
          { action: "send_whatsapp", label: "Reply on WhatsApp", defaults: { message: "Thanks for getting back, {{first_name}}!" } },
        ],
      },
    ],
  },
  {
    label: "Lead scoring",
    options: [
      {
        value: "score_gt", label: "Lead score", input: "number", placeholder: "e.g. 50",
        operators: ["greater_than", "less_than", "equals", "between"],
        suggestedActions: [
          { action: "update_status", label: "Mark Hot", defaults: { new_status: "Hot" } },
          { action: "notify_sales", label: "Notify Sales", defaults: { message: "High-score lead — please reach out" } },
          { action: "adjust_score", label: "+5 score", defaults: { score_delta: 5 } },
          { action: "adjust_score", label: "+10 score", defaults: { score_delta: 10 } },
          { action: "adjust_score", label: "+20 score", defaults: { score_delta: 20 } },
          { action: "adjust_score", label: "+30 score", defaults: { score_delta: 30 } },
          { action: "send_email", label: "Send VIP email", defaults: { subject: "A personal note from our team" } },
        ],
      },
    ],
  },
  {
    label: "Purchase / Conversion",
    options: [
      {
        value: "appointment_booked", label: "Appointment booked", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
        suggestedActions: [
          { action: "send_email", label: "Send confirmation email", defaults: { subject: "Your appointment is confirmed ✅" } },
          { action: "send_whatsapp", label: "Send WhatsApp reminder", defaults: { message: "Hi {{first_name}}, looking forward to our meeting!" } },
          { action: "adjust_score", label: "+20 score", defaults: { score_delta: 20 } },
          { action: "update_status", label: "Move to Qualified", defaults: { new_status: "Qualified" } },
        ],
      },
      {
        value: "purchase_happened", label: "Purchase happened", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
        suggestedActions: [
          { action: "add_tag", label: "Tag: customer", defaults: { tag: "customer" } },
          { action: "send_email", label: "Send thank-you email", defaults: { subject: "Thank you for your purchase 🙌" } },
          { action: "adjust_score", label: "+30 score", defaults: { score_delta: 30 } },
          { action: "update_status", label: "Mark Won", defaults: { new_status: "Won" } },
          { action: "remove_tag", label: "Remove cart-abandoner tag", defaults: { tag: "cart-abandoner" } },
        ],
      },
    ],
  },
  {
    label: "Contact details",
    options: [
      {
        value: "contact_field", label: "Contact field", input: "field",
        placeholder: "Value",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_known", "is_unknown"],
        hint: "Any standard or custom field on the contact record.",
      },
      {
        value: "lead_status", label: "Lead status", input: "text", placeholder: "e.g. Qualified",
        operators: ["equals", "not_equals"],
      },
      {
        value: "pipeline_stage", label: "Pipeline stage (lead)", input: "select", optionsSource: "stages",
        operators: ["equals", "not_equals"],
      },
      {
        value: "lifecycle_stage", label: "Lifecycle stage", input: "select", optionsSource: "lifecycle",
        operators: ["equals", "not_equals"],
      },
      {
        value: "owner_assigned", label: "Owner", input: "none",
        operators: ["is_known", "is_unknown"],
        suggestedActions: [{ action: "assign_owner", label: "Assign an owner" }],
      },
    ],
  },
  {
    label: "Tags",
    options: [
      {
        value: "has_tag", label: "Has tag (exact)", input: "select", optionsSource: "tags",
        operators: ["equals", "not_equals"],
      },
    ],
  },
  {
    label: "Replies & consent",
    options: [
      {
        value: "replied_any", label: "Replied (any channel)", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
        suggestedActions: [
          { action: "notify_sales", label: "Notify Sales" },
          { action: "update_status", label: "Move to Engaged", defaults: { new_status: "Engaged" } },
        ],
      },
      {
        value: "sms_replied", label: "SMS replied", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
      },
      {
        value: "email_replied", label: "Email replied", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
      },
      {
        value: "email_bounced", label: "Email bounced or failed", input: "none",
        operators: ["happened", "not_happened"], timeWindow: true,
        suggestedActions: [{ action: "add_tag", label: "Tag: bad-email", defaults: { tag: "bad-email" } }],
      },
      {
        value: "unsubscribed", label: "Unsubscribed / opted out", input: "none",
        operators: ["is_true", "is_false"],
      },
      {
        value: "marketing_consent", label: "Marketing consent", input: "none",
        operators: ["is_true", "is_false"],
        hint: "Use before any promotional or nurture message.",
      },
    ],
  },
  {
    label: "Opportunity",
    options: [
      {
        value: "opportunity_exists", label: "Has an open opportunity", input: "none",
        operators: ["happened", "not_happened"],
      },
      {
        value: "opportunity_stage", label: "Opportunity stage", input: "select", optionsSource: "stages",
        operators: ["equals", "not_equals"],
      },
      {
        value: "opportunity_pipeline", label: "Opportunity pipeline", input: "select", optionsSource: "pipelines",
        operators: ["equals", "not_equals"],
      },
      {
        value: "opportunity_status", label: "Opportunity status", input: "select", optionsSource: "dealStatus",
        operators: ["equals", "not_equals"],
      },
      {
        value: "opportunity_priority", label: "Opportunity priority", input: "select", optionsSource: "dealPriority",
        operators: ["equals", "not_equals"],
      },
      {
        value: "opportunity_value", label: "Opportunity value", input: "number", placeholder: "e.g. 500",
        operators: ["greater_than", "less_than", "equals", "between"],
      },
    ],
  },
  {
    label: "Timing",
    options: [
      {
        value: "days_since_created", label: "Days since created", input: "number", placeholder: "e.g. 7",
        operators: ["greater_than", "less_than", "equals"],
      },
      {
        value: "days_since_last_activity", label: "Days since last activity", input: "number", placeholder: "e.g. 14",
        operators: ["greater_than", "less_than", "equals"],
      },
      {
        value: "days_since_last_message", label: "Days since last message", input: "number", placeholder: "e.g. 3",
        operators: ["greater_than", "less_than", "equals"],
      },
    ],
  },
];

/** Static choice lists for `select` conditions that don't come from workspace data. */
export const CONDITION_STATIC_CHOICES: Record<string, string[]> = {
  dealStatus: ["open", "won", "lost"],
  dealPriority: ["low", "medium", "high", "urgent"],
  lifecycle: ["subscriber", "lead", "marketing_qualified", "sales_qualified", "opportunity", "customer", "evangelist", "other"],
  channels: ["email", "sms", "whatsapp"],
};

/** Standard contact fields offered by the "Contact field" condition. */
export const CONTACT_FIELD_CHOICES: { value: string; label: string }[] = [
  { value: "first_name", label: "First name" },
  { value: "last_name", label: "Last name" },
  { value: "full_name", label: "Full name" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "whatsapp_number", label: "WhatsApp number" },
  { value: "company", label: "Company" },
  { value: "job_title", label: "Job title" },
  { value: "source", label: "Source" },
  { value: "status", label: "Status" },
  { value: "lifecycle_stage", label: "Lifecycle stage" },
  { value: "temperature", label: "Temperature" },
];

// Flat list for backward compatibility + reply_status (handled separately in UI)
export const CONDITION_OPTIONS = [
  ...CONDITION_GROUPS.flatMap((g) => g.options),
  { value: "reply_status", label: "Reply status", input: "none" as ConditionInputType },
] as const;

export const REPLY_STATUS_OPTIONS = [
  { value: "has_replied", label: "Lead has replied" },
  { value: "no_reply", label: "Lead has not replied" },
] as const;

export type ConditionRow = {
  condition: string;
  operator?: ConditionOperator | undefined;
  value?: string | undefined;
  value_to?: string | undefined;
  time_window_days?: number | undefined;
  reply_check?: string | undefined;
  /** Field key for the "Contact field" condition. */
  field?: string | undefined;
};

export type ConditionLogic = "AND" | "OR";

export const ALL_CONDITION_OPTIONS: ConditionOption[] = CONDITION_GROUPS.flatMap((g) => g.options);

export function findConditionOption(value?: string): ConditionOption | undefined {
  return ALL_CONDITION_OPTIONS.find((o) => o.value === value);
}

/** Operators that never need a typed value. */
export const OPERATORS_WITHOUT_VALUE: ConditionOperator[] = [
  "is_known", "is_unknown", "happened", "not_happened", "is_true", "is_false",
];

/** Is this row fully configured (so it can actually be evaluated)? */
export function isConditionRowComplete(row: ConditionRow | undefined): boolean {
  if (!row?.condition) return false;
  if (row.condition === "reply_status") return true;
  const opt = findConditionOption(row.condition);
  if (!opt) return false;
  if (opt.input === "field" && !row.field) return false;
  const op = row.operator || opt.operators[0];
  if (OPERATORS_WITHOUT_VALUE.includes(op!)) return true;
  if (opt.input === "none") return true;
  if (!String(row.value ?? "").trim()) return false;
  if (op === "between" && !String(row.value_to ?? "").trim()) return false;
  return true;
}

export function conditionRowsFromConfig(config: Record<string, any> | undefined): ConditionRow[] {
  const cfg = config ?? {};
  const rows = Array.isArray(cfg["conditions"]) ? (cfg["conditions"] as ConditionRow[]) : [];
  if (rows.length) return rows.filter(Boolean);
  if (cfg["condition"]) {
    return [{
      condition: cfg["condition"],
      operator: cfg["operator"],
      value: cfg["value"] ?? "",
      value_to: cfg["value_to"] ?? "",
      time_window_days: cfg["time_window_days"],
      reply_check: cfg["reply_check"],
      field: cfg["field"],
    }];
  }
  return [];
}

/** Returns the 1-based step numbers of condition steps that are not usable yet. */
export function findIncompleteConditionSteps(
  steps: { step_type: string; config?: Record<string, any> | undefined }[] | undefined,
): { index: number; stepNumber: number; reason: string }[] {
  const out: { index: number; stepNumber: number; reason: string }[] = [];
  let n = 0;
  (steps ?? []).forEach((s, index) => {
    const isMarker = s.step_type.startsWith("branch_");
    if (!isMarker) n++;
    if (s.step_type !== "condition") return;
    const rows = conditionRowsFromConfig(s.config);
    if (rows.length === 0) {
      out.push({ index, stepNumber: n, reason: "No condition chosen" });
      return;
    }
    if (!rows.every(isConditionRowComplete)) {
      out.push({ index, stepNumber: n, reason: "A condition is missing its value" });
    }
  });
  return out;
}

/** Turn a single condition row into friction-free natural language. */
export function phraseCondition(row: ConditionRow): string {
  if (!row?.condition) return "Select condition";
  const opt = CONDITION_GROUPS.flatMap((g) => g.options).find((o) => o.value === row.condition);
  const label = opt?.label ?? row.condition;
  const op = row.operator;
  const val = row.value ?? "";
  const valTo = row.value_to ?? "";
  const tw = row.time_window_days ? ` (last ${row.time_window_days}d)` : "";

  // Event-style booleans
  const eventMap: Record<string, string> = {
    email_opened: "Email Opened",
    link_clicked: "Link Clicked",
    form_submitted: "Form Submitted",
    checkout_visited: "Visited Checkout",
    pricing_visited: "Visited Pricing Page",
    whatsapp_replied: "WhatsApp Replied",
    appointment_booked: "Appointment Booked",
    purchase_happened: "Purchase Made",
  };
  if (eventMap[row.condition]) {
    const base = eventMap[row.condition];
    if (op === "not_happened") return `${base!.replace(/^(\w+)/, "$1 Not").replace("Visited Not", "Did Not Visit").replace("Email Not Opened", "Email Not Opened")}${tw}`;
    return `${base}${tw}`;
  }

  // Identity checks
  if (row.condition === "email_known") return op === "is_unknown" ? "Email Unknown" : "Email Known";
  if (row.condition === "phone_known") return op === "is_unknown" ? "Phone Unknown" : "Phone Known";

  // Score
  if (row.condition === "score_gt") {
    if (op === "between") return `Lead Score between ${val} and ${valTo}`;
    const sym = op === "less_than" ? "<" : op === "equals" ? "=" : ">";
    return `Lead Score ${sym} ${val || "?"}`;
  }

  // Tag / source / generic text
  if (row.condition === "tag_contains") {
    if (op === "not_contains") return `Does not have tag "${val}"`;
    if (op === "equals") return `Tag = "${val}"`;
    return `Has tag "${val}"`;
  }
  if (row.condition === "source_equals") {
    if (op === "not_equals") return `Source ≠ "${val}"`;
    if (op === "contains") return `Source contains "${val}"`;
    return `Source = "${val}"`;
  }

  // Reply status
  if (row.condition === "reply_status") return "Reply status";

  // Contact field picker
  if (row.condition === "contact_field") {
    const fieldLabel =
      CONTACT_FIELD_CHOICES.find((f) => f.value === row.field)?.label ||
      (row.field ? row.field.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "Field");
    if (op === "is_known") return `${fieldLabel} is known`;
    if (op === "is_unknown") return `${fieldLabel} is unknown`;
    return `${fieldLabel} ${operatorLabel(op || "equals")} "${val}"`;
  }

  // Yes/no style checks
  if (op === "is_true" || op === "is_false") {
    return `${label} ${op === "is_true" ? "yes" : "no"}`;
  }

  // Timing
  if (row.condition.startsWith("days_since_")) {
    const sym = op === "less_than" ? "<" : op === "equals" ? "=" : ">";
    return `${label} ${sym} ${val || "?"}`;
  }

  // Fallback
  const opTxt = op ? ` ${operatorLabel(op)}` : "";
  const valTxt = val ? ` "${val}"` : "";
  return `${label}${opTxt}${valTxt}${tw}`;
}

/** Phrase a multi-row condition group as a natural sentence. */
export function phraseConditionGroup(rows: ConditionRow[], logic: ConditionLogic = "AND"): string {
  const parts = (rows || []).filter((r) => r?.condition).map(phraseCondition);
  if (parts.length === 0) return "No condition set";
  if (parts.length === 1) return parts[0]!;
  return parts.join(` ${logic} `);
}


export const ACTION_OPTIONS = [
  { value: "send_email", label: "Send Email", icon: "Mail" },
  { value: "send_whatsapp", label: "Send WhatsApp", icon: "MessageCircle" },
  { value: "send_sms", label: "Send SMS", icon: "Smartphone" },
  { value: "add_tag", label: "Add Tag", icon: "Tag" },
  { value: "remove_tag", label: "Remove Tag", icon: "XCircle" },
  { value: "update_status", label: "Update Lead Status", icon: "RefreshCw" },
  { value: "update_pipeline_stage", label: "Update Pipeline Stage", icon: "GitBranch" },
  { value: "adjust_score", label: "Adjust Lead Score", icon: "TrendingUp" },
  { value: "notify_sales", label: "Notify Sales", icon: "Bell" },
  { value: "assign_owner", label: "Assign Owner", icon: "UserPlus" },
  { value: "enroll_in_automation", label: "Enroll in Automation", icon: "Zap" },
  { value: "delay", label: "Wait / Delay", icon: "Clock" },
  { value: "end_automation", label: "End Automation (stop here)", icon: "DoorOpen" },
] as const;

export function useAutomations(workspaceId: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["automations", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("automations")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Automation[];
    },
    enabled: !!user && !!workspaceId,
  });
}

export function useAutomationSteps(automationId: string | null) {
  return useQuery({
    queryKey: ["automation-steps", automationId],
    queryFn: async () => {
      if (!automationId) return [];
      const { data, error } = await supabase
        .from("automation_steps")
        .select("*")
        .eq("automation_id", automationId)
        .order("step_order", { ascending: true });
      if (error) throw error;
      return (data ?? []) as AutomationStep[];
    },
    enabled: !!automationId,
  });
}

export function useAutomationLogs(automationId: string | null) {
  return useQuery({
    queryKey: ["automation-logs", automationId],
    queryFn: async () => {
      if (!automationId) return [];
      const { data, error } = await supabase
        .from("automation_logs")
        .select("*")
        .eq("automation_id", automationId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as AutomationLog[];
    },
    enabled: !!automationId,
  });
}

export type EmailDelivery = {
  id: string;
  lead_id: string | null;
  to_email: string;
  status: string;
  error: string | null;
  provider_message_id: string | null;
  subject: string | null;
  created_at: string;
};

/**
 * Fetch recent outbound email_logs rows for the leads that have run through
 * this automation. Returned as a Map<lead_id, latest EmailDelivery> so the
 * Logs UI can correlate each `action:send_email` row with the actual provider
 * delivery status (sent / failed / queued) without N+1 queries.
 */
export function useAutomationEmailDeliveries(
  automationId: string | null,
  workspaceId: string | null,
) {
  return useQuery({
    queryKey: ["automation-email-deliveries", automationId, workspaceId],
    queryFn: async () => {
      const map = new Map<string, EmailDelivery>();
      if (!automationId || !workspaceId) return map;
      // Look at automation_logs first to figure out which leads are relevant.
      const { data: leadRows, error: leadErr } = await supabase
        .from("automation_logs")
        .select("lead_id")
        .eq("automation_id", automationId)
        .not("lead_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(200);
      if (leadErr) throw leadErr;
      const leadIds = Array.from(
        new Set((leadRows ?? []).map((r: any) => r.lead_id).filter(Boolean)),
      );
      if (leadIds.length === 0) return map;

      const { data, error } = await supabase
        .from("email_logs")
        .select("id, lead_id, to_email, status, error, provider_message_id, subject, created_at")
        .eq("workspace_id", workspaceId)
        .eq("direction", "outbound")
        .in("lead_id", leadIds)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;

      // Keep newest row per lead.
      for (const row of (data ?? []) as any[]) {
        if (!row.lead_id) continue;
        if (!map.has(row.lead_id)) {
          map.set(row.lead_id, row as EmailDelivery);
        }
      }
      return map;
    },
    enabled: !!automationId && !!workspaceId,
  });
}

export function useCreateAutomation() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (input: { workspace_id: string; name: string; description?: string | undefined; trigger_type: string; trigger_config?: Record<string, unknown> | undefined; exit_criteria?: unknown[] | undefined; steps: { step_type: string; config: Record<string, unknown> }[] } & AutomationEnrollmentPatch) => {
      const { steps, ...automationData } = input;
      const { data, error } = await supabase
        .from("automations")
        .insert({ ...automationData, user_id: user!.id } as any)
        .select()
        .single();
      if (error) throw error;
      if (steps.length > 0) {
        const stepsToInsert = steps.map((s, i) => ({
          automation_id: data.id,
          workspace_id: input.workspace_id,
          step_order: i,
          step_type: s.step_type,
          config: s.config,
        }));
        const { error: stepErr } = await supabase.from("automation_steps").insert(stepsToInsert as any);
        if (stepErr) throw stepErr;
      }
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["automations"] });
      toast.success("Automation created");
    },
    onError: (e: any) => toast.error(e.message || "Failed to create automation"),
  });
}

export function useUpdateAutomation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, steps, workspace_id, ...updates }: Partial<Automation> & { id: string; steps?: { step_type: string; config: Record<string, unknown> }[]; workspace_id: string; exit_criteria?: unknown[] | undefined }) => {
      const { data, error } = await supabase
        .from("automations")
        .update(updates as any)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      if (steps !== undefined) {
        await supabase.from("automation_steps").delete().eq("automation_id", id);
        if (steps.length > 0) {
          const stepsToInsert = steps.map((s, i) => ({
            automation_id: id,
            workspace_id,
            step_order: i,
            step_type: s.step_type,
            config: s.config,
          }));
          const { error: stepErr } = await supabase.from("automation_steps").insert(stepsToInsert as any);
          if (stepErr) throw stepErr;
        }
      }
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["automations"] });
      qc.invalidateQueries({ queryKey: ["automation-steps"] });
      toast.success("Automation updated");
    },
    onError: (e: any) => toast.error(e.message || "Failed to update automation"),
  });
}

export function useDeleteAutomation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("automations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["automations"] });
      toast.success("Automation deleted");
    },
    onError: (e: any) => toast.error(e.message || "Failed to delete automation"),
  });
}

/**
 * Returns the count of `exit_criteria:*` events logged for an automation —
 * i.e. how many lead enrolments have been short-circuited by exit rules.
 */
export function useExitedCount(automationId: string | null) {
  return useQuery({
    queryKey: ["automation-exited-count", automationId],
    queryFn: async () => {
      if (!automationId) return 0;
      const { count, error } = await supabase
        .from("automation_logs")
        .select("id", { count: "exact", head: true })
        .eq("automation_id", automationId)
        .like("event_type", "exit_criteria:%");
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!automationId,
  });
}

/**
 * Workspace-level: returns a map of automation_id -> exited count for ALL
 * automations in the workspace. Used to render the "Exited" column on the
 * Automations list without N+1 queries.
 */
export function useWorkspaceExitedCounts(workspaceId: string) {
  return useQuery({
    queryKey: ["workspace-exited-counts", workspaceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("automation_logs")
        .select("automation_id")
        .eq("workspace_id", workspaceId)
        .like("event_type", "exit_criteria:%");
      if (error) throw error;
      const map: Record<string, number> = {};
      for (const row of (data ?? []) as { automation_id: string }[]) {
        map[row.automation_id] = (map[row.automation_id] || 0) + 1;
      }
      return map;
    },
    enabled: !!workspaceId,
  });
}

/**
 * Bulk-applies the suggested default exit criteria to every active
 * nurture-style automation that currently has none. Idempotent.
 */
export function useBackfillExitDefaults() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (workspaceId: string) => {
      const { getDefaultExitCriteria } = await import("@/lib/automations/exitCriteria");
      const { data: autos, error } = await supabase
        .from("automations")
        .select("id, trigger_type, exit_criteria")
        .eq("workspace_id", workspaceId);
      if (error) throw error;

      let updated = 0;
      for (const a of (autos ?? []) as Array<{ id: string; trigger_type: string; exit_criteria: unknown[] | null }>) {
        const current = (a.exit_criteria ?? []) as unknown[];
        if (current.length > 0) continue;
        const defaults = getDefaultExitCriteria(a.trigger_type);
        if (defaults.length === 0) continue;
        const { error: upErr } = await supabase
          .from("automations")
          .update({ exit_criteria: defaults as any })
          .eq("id", a.id);
        if (!upErr) updated++;
      }
      return updated;
    },
    onSuccess: (count) => {
      qc.invalidateQueries({ queryKey: ["automations"] });
      if (count > 0) {
        toast.success(`Applied default exit criteria to ${count} automation${count === 1 ? "" : "s"}`);
      } else {
        toast.info("No automations needed updating");
      }
    },
    onError: (e: any) => toast.error(e.message || "Backfill failed"),
  });
}

export function useSimulateAutomation() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ automationId, workspaceId }: { automationId: string; workspaceId: string }) => {
      // Fetch steps
      const { data: steps } = await supabase
        .from("automation_steps")
        .select("*")
        .eq("automation_id", automationId)
        .order("step_order", { ascending: true });

      // Simulate executing each step and log through the guarded RPC — direct
      // inserts into automation_logs are reserved for the service role.
      const entries = (steps ?? []).map((step) => {
        const s = step as AutomationStep;
        return {
          automation_id: automationId,
          event_type: `${s.step_type}:${(s.config as any)?.action || (s.config as any)?.condition || s.step_type}`,
          status: "success",
          details: { step_order: s.step_order, config: s.config, simulated: true },
        };
      });
      if (entries.length) {
        const { error: logErr } = await supabase.rpc("log_automation_events" as any, {
          _workspace_id: workspaceId,
          _entries: entries as any,
        });
        if (logErr) console.error("[useSimulateAutomation] log error:", logErr);
      }

      // Update run count and last_run_at
      await supabase.from("automations").update({
        last_run_at: new Date().toISOString(),
        run_count: undefined, // we'll use raw SQL-like increment below
      } as any).eq("id", automationId);

      // Manually increment run_count
      const { data: current } = await supabase.from("automations").select("run_count").eq("id", automationId).single();
      if (current) {
        await supabase.from("automations").update({ run_count: (current.run_count as number) + 1 } as any).eq("id", automationId);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["automations"] });
      qc.invalidateQueries({ queryKey: ["automation-logs"] });
      toast.success("Automation simulated successfully");
    },
    onError: (e: any) => toast.error(e.message || "Simulation failed"),
  });
}
