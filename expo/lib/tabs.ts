import type { AndroidSymbol, SFSymbol } from "expo-symbols";

export interface AppTab {
  name: string;
  title: string;
  sf: { default: SFSymbol; selected: SFSymbol };
  md: AndroidSymbol;
  web: AndroidSymbol;
}

// The one list both tab layouts map over.
export const tabs: AppTab[] = [
  { name: "index", title: "Home", sf: { default: "house", selected: "house.fill" }, md: "home", web: "home" },
  { name: "crm", title: "CRM", sf: { default: "person.2", selected: "person.2.fill" }, md: "group", web: "group" },
  {
    name: "messages",
    title: "Messages",
    sf: { default: "bubble.left.and.bubble.right", selected: "bubble.left.and.bubble.right.fill" },
    md: "forum",
    web: "forum",
  },
  { name: "social", title: "Social", sf: { default: "megaphone", selected: "megaphone.fill" }, md: "campaign", web: "campaign" },
  { name: "more", title: "More", sf: { default: "ellipsis.circle", selected: "ellipsis.circle.fill" }, md: "more_horiz", web: "more_horiz" },
];

export const accent = "#B8901F";
export const accentTint = "#F3E7BF";
