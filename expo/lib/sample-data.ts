// Sample-data mode for store screenshots: a link with ?lovable-sample-data=1 turns it on and =0 turns it off.
// Held in memory only, so a restart turns it off. While on, screens show the made-up account and records
// below in place of the signed-in account and backend reads. Nothing here writes anywhere.
import {
  createMobileContact as realCreateContact,
  createMobileDeal as realCreateDeal,
  getMobileContact as realContact,
  moveMobileDeal as realMoveDeal,
  updateMobileContact as realUpdateContact,
  type CreateMobileContactInput,
  type CreateMobileContactOutput,
  type CreateMobileDealInput,
  type CreateMobileDealOutput,
  type GetMobileContactInput,
  type GetMobileContactOutput,
  type MoveMobileDealInput,
  type MoveMobileDealOutput,
  type UpdateMobileContactInput,
  type UpdateMobileContactOutput,
  getMobileOverview as realOverview,
  getMobilePipeline as realPipeline,
  listMobileContacts as realContacts,
  listMobileSocialPosts as realSocialPosts,
  listMobileThreads as realThreads,
  type GetMobileAccountOutput,
  type GetMobileOverviewInput,
  type GetMobileOverviewOutput,
  type GetMobilePipelineInput,
  type GetMobilePipelineOutput,
  type ListMobileContactsInput,
  type ListMobileContactsOutput,
  type ListMobileSocialPostsInput,
  type ListMobileSocialPostsOutput,
  type ListMobileThreadsInput,
  type ListMobileThreadsOutput,
  getMobileThread as realThread,
  sendMobileMessage as realSendMessage,
  suggestMobileReply as realSuggestReply,
  type GetMobileThreadInput,
  type GetMobileThreadOutput,
  type SendMobileMessageInput,
  type SendMobileMessageOutput,
  type SuggestMobileReplyInput,
  type SuggestMobileReplyOutput,
} from "./api.gen";

let on = false;

export function isSampleData(): boolean {
  return on;
}

/** Applies the link's lovable-sample-data value, if it carries one, and returns whether the mode is on. */
export function applySampleDataParam(value: string | string[] | undefined): boolean {
  const v = Array.isArray(value) ? value[0] : value;
  if (v === "1") on = true;
  else if (v === "0") on = false;
  return on;
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const ahead = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

export const sampleAccount: GetMobileAccountOutput = {
  email: "maya@example.com",
  fullName: "Maya Chen",
  workspaces: [{ id: "sample-workspace", name: "Harbour Lane Studio", role: "owner" }],
  plan: { name: "Plus", status: "active", billingCycle: "monthly", currentPeriodEnd: ahead(60 * 24 * 19), cancelAtPeriodEnd: false },
};

const contacts: ListMobileContactsOutput["contacts"] = [
  { id: "c1", name: "Priya Nair", email: "priya.nair@example.com", phone: "+1 555 0142", company: "Nair Wellness", score: 92, temperature: "hot", lastActivityAt: ago(14) },
  { id: "c2", name: "Daniel Okafor", email: "daniel@example.com", phone: "+1 555 0178", company: "Okafor Fitness", score: 88, temperature: "hot", lastActivityAt: ago(95) },
  { id: "c3", name: "Sofia Marini", email: "sofia.marini@example.com", phone: "+1 555 0119", company: "Marini Bakehouse", score: 81, temperature: "hot", lastActivityAt: ago(60 * 5) },
  { id: "c4", name: "Tom Whitfield", email: "tom.whitfield@example.com", phone: "+1 555 0163", company: "Whitfield Plumbing", score: 64, temperature: "warm", lastActivityAt: ago(60 * 26) },
  { id: "c5", name: "Aisha Rahman", email: "aisha@example.com", phone: "+1 555 0107", company: "Rahman Tutoring", score: 58, temperature: "warm", lastActivityAt: ago(60 * 50) },
  { id: "c6", name: "Lucas Meyer", email: "lucas.meyer@example.com", phone: "+1 555 0131", company: "Meyer Photography", score: 47, temperature: "warm", lastActivityAt: ago(60 * 75) },
  { id: "c7", name: "Grace Adeyemi", email: "grace@example.com", phone: "+1 555 0155", company: "Adeyemi Events", score: 29, temperature: "cold", lastActivityAt: ago(60 * 24 * 9) },
  { id: "c8", name: "Noah Petersen", email: "noah.petersen@example.com", phone: "+1 555 0190", company: "Petersen Cycles", score: 18, temperature: "cold", lastActivityAt: ago(60 * 24 * 16) },
];

function dayIso(daysAgo: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString();
}

const overview = (): GetMobileOverviewOutput => ({
  newLeads: 37,
  followUpsDue: 6,
  bookingsToday: 4,
  unreadMessages: 3,
  revenue30d: { amount: 12400, currency: "USD" },
  adSpend30d: { amount: 860, currency: "USD" },
  leadsByDay: [3, 5, 4, 7, 6, 4, 8].map((count, i) => ({ day: dayIso(6 - i), count })),
  missedCalls: [{ id: "m1", fromNumber: "+1 555 0126", at: ago(42) }],
  hotLeads: [
    { id: "c1", name: "Priya Nair", score: 92 },
    { id: "c2", name: "Daniel Okafor", score: 88 },
  ],
});

const pipeline: GetMobilePipelineOutput = {
  pipelineName: "Sales",
  stages: [
    { id: "s1", name: "New Lead", kind: "open", deals: [
      { id: "d1", name: "Website and booking setup", amount: 1800, currency: "USD", contactName: "Priya Nair" },
      { id: "d2", name: "Monthly content package", amount: 950, currency: "USD", contactName: "Sofia Marini" },
      { id: "d3", name: "Spring ad campaign", amount: 2400, currency: "USD", contactName: "Daniel Okafor" },
    ] },
    { id: "s2", name: "Contacted", kind: "open", deals: [
      { id: "d4", name: "Brand photo day", amount: 1200, currency: "USD", contactName: "Lucas Meyer" },
      { id: "d5", name: "Lead follow-up setup", amount: 700, currency: "USD", contactName: "Tom Whitfield" },
    ] },
    { id: "s3", name: "Qualified", kind: "open", deals: [{ id: "d6", name: "Tutoring sign-up funnel", amount: 1500, currency: "USD", contactName: "Aisha Rahman" }] },
    { id: "s4", name: "Proposal", kind: "open", deals: [{ id: "d7", name: "Event season retainer", amount: 3600, currency: "USD", contactName: "Grace Adeyemi" }] },
    { id: "s5", name: "Won", kind: "won", deals: [{ id: "d8", name: "Shop launch campaign", amount: 2200, currency: "USD", contactName: "Noah Petersen" }] },
    { id: "s6", name: "Lost", kind: "lost", deals: [] },
  ],
};

const threads = (): ListMobileThreadsOutput["threads"] => [
  { id: "t1", channel: "whatsapp", title: "Priya Nair", preview: "Yes, Thursday at 10 works for me. See you then!", lastAt: ago(6), unread: 2 },
  { id: "t2", channel: "instagram", title: "Sofia Marini", preview: "Loved the sample posts. Can we start next week?", lastAt: ago(38), unread: 1 },
  { id: "t3", channel: "sms", title: "Tom Whitfield", preview: "Thanks, got the quote.", lastAt: ago(60 * 3), unread: 0 },
  { id: "t4", channel: "email", title: "Aisha Rahman", preview: "Following up on the sign-up page we discussed", lastAt: ago(60 * 7), unread: 0 },
  { id: "t5", channel: "messenger", title: "Lucas Meyer", preview: "Do you have any availability in March?", lastAt: ago(60 * 27), unread: 0 },
  { id: "t6", channel: "whatsapp", title: "Daniel Okafor", preview: "Perfect, send the proposal over.", lastAt: ago(60 * 49), unread: 0 },
];

const posts = (): ListMobileSocialPostsOutput["posts"] => [
  { id: "p1", caption: "Three small changes that doubled our client's enquiries this month.", status: "scheduled", scheduledAt: ahead(60 * 20), publishedAt: null, createdAt: ago(60 * 2), networks: [{ network: "facebook", status: "scheduled" }, { network: "instagram", status: "scheduled" }] },
  { id: "p2", caption: "Behind the scenes at this week's brand photo day.", status: "published", scheduledAt: null, publishedAt: ago(60 * 26), createdAt: ago(60 * 30), networks: [{ network: "instagram", status: "published" }] },
  { id: "p3", caption: "New booking slots are open for spring. Link in bio.", status: "published", scheduledAt: null, publishedAt: ago(60 * 74), createdAt: ago(60 * 80), networks: [{ network: "facebook", status: "published" }, { network: "instagram", status: "published" }] },
];

export function getMobileOverview(input: GetMobileOverviewInput): Promise<GetMobileOverviewOutput> {
  return on ? Promise.resolve(overview()) : realOverview(input);
}

export function getMobilePipeline(input: GetMobilePipelineInput): Promise<GetMobilePipelineOutput> {
  return on ? Promise.resolve(pipeline) : realPipeline(input);
}

export function listMobileContacts(input: ListMobileContactsInput): Promise<ListMobileContactsOutput> {
  if (!on) return realContacts(input);
  const term = input.search?.toLowerCase();
  return Promise.resolve({
    contacts: contacts.filter(
      (c) =>
        (!input.temperature || c.temperature === input.temperature) &&
        (!term || [c.name, c.email, c.phone, c.company].some((v) => v?.toLowerCase().includes(term))),
    ),
    nextOffset: null,
  });
}

export function listMobileThreads(input: ListMobileThreadsInput): Promise<ListMobileThreadsOutput> {
  if (!on) return realThreads(input);
  return Promise.resolve({ threads: threads().filter((t) => !input.channel || t.channel === input.channel) });
}

export function listMobileSocialPosts(input: ListMobileSocialPostsInput): Promise<ListMobileSocialPostsOutput> {
  return on ? Promise.resolve({ posts: posts() }) : realSocialPosts(input);
}

/** Thrown by every save while the made-up records are on screen: nothing there can be changed. */
export class SampleDataReadOnly extends Error {}
const readOnly = <T,>(): Promise<T> => Promise.reject(new SampleDataReadOnly());

export function getMobileContact(input: GetMobileContactInput): Promise<GetMobileContactOutput> {
  if (!on) return realContact(input);
  const found = contacts.find((c) => c.id === input.id) ?? contacts[0];
  if (!found) return readOnly();
  const [firstName = null, lastName = null] = found.name.split(" ");
  return Promise.resolve({
    contact: { ...found, jobTitle: "Owner", firstName, lastName, notes: null, tags: ["Enquiry"] },
    timeline: [
      { id: "a1", type: "whatsapp_received", title: "WhatsApp message received", description: "Yes, Thursday at 10 works for me.", at: ago(14) },
      { id: "a2", type: "booking_created", title: "Appointment booked", description: "Discovery call, Thursday 10:00", at: ago(60 * 3) },
      { id: "a3", type: "email_sent", title: "Email sent", description: "Your proposal from Harbour Lane Studio", at: ago(60 * 26) },
      { id: "a4", type: "contact_created", title: "Contact created", description: "From the website enquiry form", at: ago(60 * 24 * 6) },
    ],
    deals: [{ id: "d1", name: "Brand refresh package", amount: 2400, currency: "USD", status: "open" }],
    tasks: [{ id: "k1", title: "Send follow-up after discovery call", dueAt: ahead(60 * 20) }],
  });
}

export function createMobileContact(input: CreateMobileContactInput): Promise<CreateMobileContactOutput> {
  return on ? readOnly() : realCreateContact(input);
}

export function updateMobileContact(input: UpdateMobileContactInput): Promise<UpdateMobileContactOutput> {
  return on ? readOnly() : realUpdateContact(input);
}

export function createMobileDeal(input: CreateMobileDealInput): Promise<CreateMobileDealOutput> {
  return on ? readOnly() : realCreateDeal(input);
}

export function moveMobileDeal(input: MoveMobileDealInput): Promise<MoveMobileDealOutput> {
  return on ? readOnly() : realMoveDeal(input);
}

export function getMobileThread(input: GetMobileThreadInput): Promise<GetMobileThreadOutput> {
  if (!on) return realThread(input);
  const thread = threads().find((t) => t.id === input.threadId);
  if (!thread) return Promise.reject(new Error("No such example conversation"));
  const at = new Date(thread.lastAt).getTime();
  const earlier = (minutes: number) => new Date(at - minutes * 60_000).toISOString();
  return Promise.resolve({
    channel: thread.channel,
    title: thread.title,
    contactId: null,
    messages: [
      { id: `${thread.id}-1`, outbound: false, text: "Hi! I saw your page and wanted to ask about getting started.", subject: null, at: earlier(34), status: null },
      { id: `${thread.id}-2`, outbound: true, text: "Thanks for reaching out. Happy to help. Would a quick call this week suit you?", subject: null, at: earlier(21), status: "delivered" },
      { id: `${thread.id}-3`, outbound: false, text: thread.preview, subject: null, at: thread.lastAt, status: null },
    ],
    whatsapp: thread.channel === "whatsapp" ? { windowOpen: true, templates: [] } : null,
  });
}

export function sendMobileMessage(input: SendMobileMessageInput): Promise<SendMobileMessageOutput> {
  return on ? readOnly() : realSendMessage(input);
}

export function suggestMobileReply(input: SuggestMobileReplyInput): Promise<SuggestMobileReplyOutput> {
  return on ? readOnly() : realSuggestReply(input);
}
