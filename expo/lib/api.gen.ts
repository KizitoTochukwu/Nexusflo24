// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

// An enum value in a response that this build was not generated with reaches screens as this literal.
export const UNKNOWN_ENUM_VALUE = "__unknown__";

interface EnumShape {
  enum?: unknown[];
  props?: Record<string, EnumShape>;
  items?: EnumShape;
  anyOf?: Record<string, EnumShape>;
}

function _knownEnums(value: unknown, shape: EnumShape): unknown {
  if (shape.enum) return shape.enum.includes(value) ? value : UNKNOWN_ENUM_VALUE;
  if (shape.anyOf) {
    const branch = shape.anyOf[value === null ? "null" : Array.isArray(value) ? "array" : typeof value];
    return branch ? _knownEnums(value, branch) : value;
  }
  if (Array.isArray(value)) {
    const items = shape.items;
    return items ? value.map((item) => _knownEnums(item, items)) : value;
  }
  if (value !== null && typeof value === "object" && shape.props) {
    const record = value as Record<string, unknown>;
    for (const [key, prop] of Object.entries(shape.props)) {
      if (Object.prototype.hasOwnProperty.call(record, key)) record[key] = _knownEnums(record[key], prop);
    }
  }
  return value;
}

export interface CreateMobileContactInput {
  workspaceId: string;
  firstName: string;
  lastName?: string;
  email?: string;
  phone?: string;
  company?: string;
}
export interface CreateMobileContactOutput {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  score: number;
  temperature: "hot" | "warm" | "cold" | "__unknown__";
  lastActivityAt: string | null;
}
/** Add a contact to a workspace's CRM */
export function createMobileContact(input: CreateMobileContactInput): Promise<CreateMobileContactOutput> {
  return api.post<CreateMobileContactOutput>(`/api/public/mobile/contacts`, input).then((data) => _knownEnums(data, {"props":{"temperature":{"enum":["hot","warm","cold"]}}}) as CreateMobileContactOutput);
}

export interface CreateMobileDealInput {
  workspaceId: string;
  name: string;
  amount?: number;
  contactId?: string;
}
export interface CreateMobileDealOutput {
  id: string;
  stageId: string;
}
/** Add a deal to the first stage of the workspace's default pipeline */
export function createMobileDeal(input: CreateMobileDealInput): Promise<CreateMobileDealOutput> {
  return api.post<CreateMobileDealOutput>(`/api/public/mobile/deals`, input);
}

export interface GetMobileAccountOutput {
  email: string | null;
  fullName: string | null;
  workspaces: {
    id: string;
    name: string;
    role: string;
  }[];
  plan: {
    name: string;
    status: string;
    billingCycle: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  } | null;
}
/** The signed-in user's profile, workspaces and current plan */
export function getMobileAccount(): Promise<GetMobileAccountOutput> {
  return api.get<GetMobileAccountOutput>(`/api/public/mobile/account`);
}

export interface GetMobileContactInput {
  id: string;
}
export interface GetMobileContactOutput {
  contact: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    score: number;
    temperature: "hot" | "warm" | "cold" | "__unknown__";
    lastActivityAt: string | null;
    jobTitle: string | null;
    firstName: string | null;
    lastName: string | null;
    notes: string | null;
    tags: string[];
  };
  timeline: {
    id: string;
    type: string;
    title: string;
    description: string | null;
    at: string;
  }[];
  deals: {
    id: string;
    name: string;
    amount: number;
    currency: string;
    status: string;
  }[];
  tasks: {
    id: string;
    title: string;
    dueAt: string | null;
  }[];
}
/** One contact with its recent timeline, deals and open tasks */
export function getMobileContact(input: GetMobileContactInput): Promise<GetMobileContactOutput> {
  const { id, ...rest } = input;
  return api.get<GetMobileContactOutput>(`/api/public/mobile/contacts/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"contact":{"props":{"temperature":{"enum":["hot","warm","cold"]}}}}}) as GetMobileContactOutput);
}

export interface GetMobileOverviewInput {
  workspaceId: string;
  dayStart: string;
}
export interface GetMobileOverviewOutput {
  newLeads: number;
  followUpsDue: number;
  bookingsToday: number;
  unreadMessages: number;
  revenue30d: {
    amount: number;
    currency: string;
  } | null;
  adSpend30d: {
    amount: number;
    currency: string;
  } | null;
  leadsByDay: {
    day: string;
    count: number;
  }[];
  missedCalls: {
    id: string;
    fromNumber: string | null;
    at: string;
  }[];
  hotLeads: {
    id: string;
    name: string;
    score: number;
  }[];
}
/** Today's figures and what needs attention in one workspace */
export function getMobileOverview(input: GetMobileOverviewInput): Promise<GetMobileOverviewOutput> {
  return api.get<GetMobileOverviewOutput>(`/api/public/mobile/overview` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMobilePipelineInput {
  workspaceId: string;
}
export interface GetMobilePipelineOutput {
  pipelineName: string | null;
  stages: {
    id: string;
    name: string;
    kind: "open" | "won" | "lost" | "__unknown__";
    deals: {
      id: string;
      name: string;
      amount: number;
      currency: string;
      contactName: string | null;
    }[];
  }[];
}
/** The workspace's default pipeline with its stages and deals */
export function getMobilePipeline(input: GetMobilePipelineInput): Promise<GetMobilePipelineOutput> {
  return api.get<GetMobilePipelineOutput>(`/api/public/mobile/deals` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"stages":{"items":{"props":{"kind":{"enum":["open","won","lost"]}}}}}}) as GetMobilePipelineOutput);
}

export interface GetMobileThreadInput {
  workspaceId: string;
  threadId: string;
}
export interface GetMobileThreadOutput {
  channel: "whatsapp" | "sms" | "email" | "messenger" | "instagram" | "__unknown__";
  title: string;
  contactId: string | null;
  messages: {
    id: string;
    outbound: boolean;
    text: string;
    subject: string | null;
    at: string;
    status: string | null;
  }[];
  whatsapp: {
    windowOpen: boolean;
    templates: {
      name: string;
      language: string;
      preview: string;
    }[];
  } | null;
}
/** One conversation's latest messages, with the WhatsApp reply window and approved templates */
export function getMobileThread(input: GetMobileThreadInput): Promise<GetMobileThreadOutput> {
  return api.get<GetMobileThreadOutput>(`/api/public/mobile/thread` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"channel":{"enum":["whatsapp","sms","email","messenger","instagram"]}}}) as GetMobileThreadOutput);
}

export interface ListMobileContactsInput {
  workspaceId: string;
  search?: string;
  temperature?: "hot" | "warm" | "cold";
  offset?: number;
}
export interface ListMobileContactsOutput {
  contacts: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    company: string | null;
    score: number;
    temperature: "hot" | "warm" | "cold" | "__unknown__";
    lastActivityAt: string | null;
  }[];
  nextOffset: number | null;
}
/** One page of a workspace's contacts, newest activity first */
export function listMobileContacts(input: ListMobileContactsInput): Promise<ListMobileContactsOutput> {
  return api.get<ListMobileContactsOutput>(`/api/public/mobile/contacts` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"contacts":{"items":{"props":{"temperature":{"enum":["hot","warm","cold"]}}}}}}) as ListMobileContactsOutput);
}

export interface ListMobileSocialPostsInput {
  workspaceId: string;
}
export interface ListMobileSocialPostsOutput {
  posts: {
    id: string;
    caption: string;
    status: string;
    scheduledAt: string | null;
    publishedAt: string | null;
    createdAt: string;
    networks: {
      network: string;
      status: string;
    }[];
  }[];
}
/** A workspace's social posts with each network's publishing status */
export function listMobileSocialPosts(input: ListMobileSocialPostsInput): Promise<ListMobileSocialPostsOutput> {
  return api.get<ListMobileSocialPostsOutput>(`/api/public/mobile/social-posts` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMobileThreadsInput {
  workspaceId: string;
  channel?: "whatsapp" | "sms" | "email" | "messenger" | "instagram";
}
export interface ListMobileThreadsOutput {
  threads: {
    id: string;
    channel: "whatsapp" | "sms" | "email" | "messenger" | "instagram" | "__unknown__";
    title: string;
    preview: string;
    lastAt: string;
    unread: number;
  }[];
}
/** Recent conversations across WhatsApp, SMS, email, Messenger and Instagram */
export function listMobileThreads(input: ListMobileThreadsInput): Promise<ListMobileThreadsOutput> {
  return api.get<ListMobileThreadsOutput>(`/api/public/mobile/inbox` + "?input=" + encodeURIComponent(JSON.stringify(input))).then((data) => _knownEnums(data, {"props":{"threads":{"items":{"props":{"channel":{"enum":["whatsapp","sms","email","messenger","instagram"]}}}}}}) as ListMobileThreadsOutput);
}

export interface MoveMobileDealInput {
  id: string;
  stageId: string;
}
export interface MoveMobileDealOutput {
  id: string;
  stageId: string;
  status: "open" | "won" | "lost" | "__unknown__";
}
/** Move a deal to another stage of its pipeline */
export function moveMobileDeal(input: MoveMobileDealInput): Promise<MoveMobileDealOutput> {
  const { id, ...rest } = input;
  return api.patch<MoveMobileDealOutput>(`/api/public/mobile/deals/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"status":{"enum":["open","won","lost"]}}}) as MoveMobileDealOutput);
}

export interface SendMobileMessageInput {
  workspaceId: string;
  threadId: string;
  text?: string;
  template?: {
    name: string;
    language: string;
  };
}
export interface SendMobileMessageOutput {
  sent: boolean;
  notice: string | null;
}
/** Sends a reply in a conversation through the platform's own sending functions */
export function sendMobileMessage(input: SendMobileMessageInput): Promise<SendMobileMessageOutput> {
  return api.post<SendMobileMessageOutput>(`/api/public/mobile/thread`, input);
}

export interface SuggestMobileReplyInput {
  workspaceId: string;
  threadId: string;
}
export interface SuggestMobileReplyOutput {
  text: string;
}
/** Nexus AI drafts the next reply in a conversation; nothing is sent */
export function suggestMobileReply(input: SuggestMobileReplyInput): Promise<SuggestMobileReplyOutput> {
  return api.post<SuggestMobileReplyOutput>(`/api/public/mobile/reply-suggestion`, input);
}

export interface UpdateMobileContactInput {
  id: string;
  firstName: string;
  lastName?: string;
  email?: string;
  phone?: string;
  company?: string;
}
export interface UpdateMobileContactOutput {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  score: number;
  temperature: "hot" | "warm" | "cold" | "__unknown__";
  lastActivityAt: string | null;
}
/** Change a contact's name, email, phone or company */
export function updateMobileContact(input: UpdateMobileContactInput): Promise<UpdateMobileContactOutput> {
  const { id, ...rest } = input;
  return api.patch<UpdateMobileContactOutput>(`/api/public/mobile/contacts/${encodeURIComponent(String(id))}`, rest).then((data) => _knownEnums(data, {"props":{"temperature":{"enum":["hot","warm","cold"]}}}) as UpdateMobileContactOutput);
}
