import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";

import { useTabBarClearance } from "@/components/floating-tab-bar";
import { Avatar, Chip, LoadFailed, NavyHeader, Notice, SkeletonRows } from "@/components/screen";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { type ListMobileContactsOutput } from "@/lib/api.gen";
import { initials, money, shortAgo } from "@/lib/format";
import { getMobilePipeline, listMobileContacts, moveMobileDeal } from "@/lib/sample-data";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

type Contact = ListMobileContactsOutput["contacts"][number];
type Band = "hot" | "warm" | "cold";

const bands: { label: string; value: Band | null }[] = [
  { label: "All", value: null },
  { label: "Hot", value: "hot" },
  { label: "Warm", value: "warm" },
  { label: "Cold", value: "cold" },
];

function ScoreBadge({ contact }: { contact: Contact }) {
  const t = contact.temperature;
  const label = t === "hot" ? "Hot" : t === "warm" ? "Warm" : t === "cold" ? "Cold" : "Other";
  return (
    <View className={cn("min-w-[56px] items-center rounded-full px-item py-inline", t === "hot" ? "bg-primary" : t === "warm" ? "bg-primary/20" : "bg-secondary")}>
      <Text className={cn("text-[13px] font-semibold", t === "hot" ? "text-primary-foreground" : "text-foreground")}>
        {label} {contact.score}
      </Text>
    </View>
  );
}

function Contacts({ workspaceId }: { workspaceId: string }) {
  const clearance = useTabBarClearance();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [band, setBand] = useState<Band | null>(null);
  const [more, setMore] = useState<Contact[]>([]);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const key = `${workspaceId}|${term}|${band ?? ""}`;
  const first = useApi(
    () => listMobileContacts({ workspaceId, ...(term ? { search: term } : {}), ...(band ? { temperature: band } : {}) }),
    key,
  );
  useEffect(() => {
    setMore([]);
    setNextOffset(first.data?.nextOffset ?? null);
  }, [first.data]);

  const loadMore = async () => {
    if (loadingMore || nextOffset === null) return;
    setLoadingMore(true);
    try {
      const page = await listMobileContacts({ workspaceId, offset: nextOffset, ...(term ? { search: term } : {}), ...(band ? { temperature: band } : {}) });
      setMore((rows) => [...rows, ...page.contacts]);
      setNextOffset(page.nextOffset);
    } catch {
      // The list keeps what it has; scrolling to the end tries again.
    } finally {
      setLoadingMore(false);
    }
  };

  const contacts = [...(first.data?.contacts ?? []), ...more];

  return (
    <FlatList
      data={first.data ? contacts : []}
      keyExtractor={(item) => item.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: clearance + 20 }}
      refreshControl={<RefreshControl refreshing={first.refreshing} onRefresh={first.refresh} />}
      onEndReached={() => void loadMore()}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={
        <View className="gap-item px-margin pb-item pt-inset">
          <Input
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, email, phone or company"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            className="min-h-[48px] bg-card"
            accessibilityLabel="Search contacts"
          />
          <View className="flex-row gap-stack">
            {bands.map((b) => (
              <Chip key={b.label} label={b.label} selected={band === b.value} onPress={() => setBand(b.value)} />
            ))}
          </View>
        </View>
      }
      ListEmptyComponent={
        first.failed ? (
          <LoadFailed what="your contacts" onRetry={first.retry} />
        ) : !first.data ? (
          <SkeletonRows />
        ) : term || band ? (
          <Notice title="No contacts match" body="Try a different search or filter." />
        ) : (
          <Notice title="No contacts yet" body="People who enquire, book or message you will appear here." />
        )
      }
      ListFooterComponent={loadingMore ? <ActivityIndicator className="py-inset" /> : undefined}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: "/contact/[id]", params: { id: item.id } })}
          className="mx-margin mb-stack min-h-[72px] flex-row items-center gap-item rounded-card bg-card p-inset active:bg-secondary"
        >
          <Avatar label={initials(item.name)} />
          <View className="flex-1">
            <Text className="text-[17px] font-semibold">{item.name}</Text>
            <Text className="text-[13px] text-muted-foreground" numberOfLines={1}>
              {item.company ?? item.email ?? item.phone ?? "No contact details"}
              {item.lastActivityAt ? `  ·  ${shortAgo(item.lastActivityAt)}` : ""}
            </Text>
          </View>
          <ScoreBadge contact={item} />
        </Pressable>
      )}
    />
  );
}

function Pipeline({ workspaceId }: { workspaceId: string }) {
  const clearance = useTabBarClearance();
  const toast = useToast();
  const board = useApi(() => getMobilePipeline({ workspaceId }), workspaceId);
  const [stageId, setStageId] = useState<string | null>(null);
  const [openDeal, setOpenDeal] = useState<string | null>(null);
  // Deals shown in their new stage at once, while the move is saved.
  const [moved, setMoved] = useState<Record<string, string>>({});
  useEffect(() => setMoved({}), [board.data]);

  const all = (board.data?.stages ?? []).flatMap((s) => s.deals.map((deal) => ({ deal, stageId: moved[deal.id] ?? s.id })));
  const stages = (board.data?.stages ?? []).map((s) => ({ ...s, deals: all.filter((d) => d.stageId === s.id).map((d) => d.deal) }));
  const stage = stages.find((s) => s.id === stageId) ?? stages[0];

  const move = async (dealId: string, to: { id: string; name: string }) => {
    setOpenDeal(null);
    setMoved((m) => ({ ...m, [dealId]: to.id }));
    try {
      await moveMobileDeal({ id: dealId, stageId: to.id });
      toast.show({ message: `Moved to ${to.name}`, symbol: "checkmark.circle" });
      board.refresh();
    } catch {
      setMoved((m) => {
        const { [dealId]: _undone, ...rest } = m;
        return rest;
      });
      toast.show({ message: "Couldn't move the deal. Try again." });
    }
  };

  return (
    <FlatList
      data={stage?.deals ?? []}
      keyExtractor={(item) => item.id}
      extraData={openDeal}
      contentContainerStyle={{ paddingBottom: clearance + 20 }}
      refreshControl={<RefreshControl refreshing={board.refreshing} onRefresh={board.refresh} />}
      ListHeaderComponent={
        stages.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-stack px-margin py-inset">
            {stages.map((s) => (
              <Chip key={s.id} label={`${s.name}  ${s.deals.length}`} selected={s.id === stage?.id} onPress={() => setStageId(s.id)} />
            ))}
          </ScrollView>
        ) : undefined
      }
      ListEmptyComponent={
        board.failed ? (
          <LoadFailed what="your pipeline" onRetry={board.retry} />
        ) : !board.data ? (
          <SkeletonRows />
        ) : !stages.length ? (
          <Notice title="No pipeline yet" body="Your deals pipeline is set up the first time you open Deals on nexusflo24.com." />
        ) : (
          <Notice title={`No deals in ${stage?.name ?? "this stage"}`} />
        )
      }
      renderItem={({ item }) => (
        <View className="mx-margin mb-stack rounded-card bg-card">
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Shows the stages this deal can move to"
            accessibilityState={{ expanded: openDeal === item.id }}
            onPress={() => setOpenDeal((id) => (id === item.id ? null : item.id))}
            className="min-h-[72px] flex-row items-center gap-item rounded-card p-inset active:bg-secondary"
          >
            <View className="flex-1">
              <Text className="text-[17px] font-semibold">{item.name}</Text>
              {item.contactName ? <Text className="text-[13px] text-muted-foreground">{item.contactName}</Text> : null}
            </View>
            <Text className="text-[17px] font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
              {money(item.amount, item.currency)}
            </Text>
          </Pressable>
          {openDeal === item.id ? (
            <View className="gap-stack px-inset pb-inset">
              <Text className="text-[13px] font-medium text-muted-foreground">Move to</Text>
              <View className="flex-row flex-wrap gap-stack">
                {stages
                  .filter((s) => s.id !== stage?.id)
                  .map((s) => (
                    <Chip key={s.id} label={s.name} selected={false} onPress={() => void move(item.id, s)} />
                  ))}
              </View>
            </View>
          ) : null}
        </View>
      )}
    />
  );
}

export default function Crm() {
  const { workspace } = useSession();
  const [view, setView] = useState<"contacts" | "pipeline">("contacts");

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View className="flex-1 bg-background">
        <StatusBar style="light" />
        <NavyHeader title="CRM">
          <View className="mt-item flex-row gap-stack">
            <Chip label="Contacts" selected={view === "contacts"} onPress={() => setView("contacts")} />
            <Chip label="Deals" selected={view === "pipeline"} onPress={() => setView("pipeline")} />
            <View className="flex-1" />
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(view === "contacts" ? "/contact-form" : "/deal-form")}
              className="min-h-[48px] items-center justify-center rounded-full bg-gold px-inset active:opacity-80"
            >
              <Text className="text-[15px] font-bold text-navy">{view === "contacts" ? "Add lead" : "Add deal"}</Text>
            </Pressable>
          </View>
        </NavyHeader>
        {!workspace ? <SkeletonRows /> : view === "contacts" ? <Contacts workspaceId={workspace.id} /> : <Pipeline workspaceId={workspace.id} />}
      </View>
    </KeyboardAvoidingView>
  );
}
