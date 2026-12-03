"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import {
  BookOpen,
  Briefcase,
  CornerDownLeft,
  FolderOpen,
  FolderPlus,
  LayoutDashboard,
  Link2,
  Search,
  Target,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { cn, Kbd } from "@/components/ui";

type Item = {
  id: string;
  group: "Go to" | "Create" | "Brands" | "Projects" | "Links";
  label: string;
  /** Secondary text, also searched (e.g. the parent brand or project). */
  context?: string;
  icon: LucideIcon;
  href: string;
  external?: boolean;
};

type Index = {
  brands: { id: string; name: string; slug: string }[];
  projects: { id: string; name: string; slug: string; brand_id: string | null }[];
  links: { id: string; link_title: string; platform: string; project_id: string }[];
};

const STATIC_ITEMS: Item[] = [
  { id: "go-dashboard", group: "Go to", label: "Dashboard", icon: LayoutDashboard, href: "/dashboard" },
  {
    id: "go-integration",
    group: "Go to",
    label: "Conversion tracking",
    context: "Websites, snippet, keys",
    icon: Target,
    href: "/dashboard/integration",
  },
  {
    id: "go-guide",
    group: "Go to",
    label: "Integration guide",
    context: "Opens in a new tab",
    icon: BookOpen,
    href: "/guide",
    external: true,
  },
  { id: "new-project", group: "Create", label: "New project", icon: FolderPlus, href: "/dashboard?new=project" },
  { id: "new-brand", group: "Create", label: "New brand", icon: Briefcase, href: "/dashboard?new=brand" },
];

const GROUP_ORDER: Item["group"][] = ["Go to", "Create", "Brands", "Projects", "Links"];

async function loadIndex(): Promise<Index> {
  const [brands, projects, links] = await Promise.all([
    supabase.from("brands").select("id, name, slug").order("name").limit(500),
    supabase
      .from("projects")
      .select("id, name, slug, brand_id")
      .order("updated_at", { ascending: false })
      .limit(1000),
    supabase
      .from("links")
      .select("id, link_title, platform, project_id")
      .order("updated_at", { ascending: false })
      .limit(1000),
  ]);
  return {
    brands: brands.data ?? [],
    projects: projects.data ?? [],
    links: links.data ?? [],
  };
}

/** Every word of the query must appear; names that start with it rank first. */
function score(item: Item, words: string[]): number {
  const label = item.label.toLowerCase();
  const haystack = `${label} ${item.context?.toLowerCase() ?? ""}`;
  let total = 0;
  for (const word of words) {
    if (label.startsWith(word)) total += 3;
    else if (label.includes(word)) total += 2;
    else if (haystack.includes(word)) total += 1;
    else return 0;
  }
  return total;
}

/**
 * Jump to any brand, project or link, or start a common action, from the
 * keyboard (⌘K / Ctrl+K). Built on the native <dialog> for focus trapping.
 */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { user } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const { data: index, isLoading } = useSWR(open && user ? ["command-index", user.id] : null, loadIndex, {
    revalidateOnFocus: false,
    dedupingInterval: 30_000,
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setQuery("");
      setActive(0);
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const items = useMemo((): Item[] => {
    const brandName = new Map(index?.brands.map((b) => [b.id, b.name]));
    const project = new Map(index?.projects.map((p) => [p.id, p]));
    const dynamic: Item[] = [
      ...(index?.brands ?? []).map((b) => ({
        id: `brand-${b.id}`,
        group: "Brands" as const,
        label: b.name,
        context: `/${b.slug}`,
        icon: Briefcase,
        href: `/dashboard/brands/${b.id}`,
      })),
      ...(index?.projects ?? []).map((p) => ({
        id: `project-${p.id}`,
        group: "Projects" as const,
        label: p.name,
        context: p.brand_id ? brandName.get(p.brand_id) : undefined,
        icon: FolderOpen,
        href: `/dashboard/${p.id}`,
      })),
      ...(index?.links ?? []).map((l) => ({
        id: `link-${l.id}`,
        group: "Links" as const,
        label: l.link_title,
        context: [project.get(l.project_id)?.name, l.platform].filter(Boolean).join(" · "),
        icon: Link2,
        href: `/dashboard/${l.project_id}?link_id=${l.id}`,
      })),
    ];

    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      // Nothing typed: navigation, actions and the most recently edited work.
      const first = (group: Item["group"], n: number) => dynamic.filter((i) => i.group === group).slice(0, n);
      return [...STATIC_ITEMS, ...first("Brands", 4), ...first("Projects", 5)];
    }
    return [...STATIC_ITEMS, ...dynamic]
      .map((item) => ({ item, s: score(item, words) }))
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 30)
      .map((r) => r.item)
      .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  }, [index, query]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>("[data-active='true']")?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const run = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    if (item.external) window.open(item.href, "_blank", "noopener");
    else router.push(item.href);
  };

  let lastGroup: Item["group"] | null = null;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Search and commands"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="ui-dialog mx-auto mb-auto mt-[12vh] w-[calc(100%-1.5rem)] max-w-xl overflow-visible bg-transparent p-0 text-slate-900"
    >
      {open && (
        <div className="flex max-h-[70vh] flex-col overflow-hidden rounded-2xl bg-white shadow-dialog">
          <div className="flex items-center gap-3 border-b border-slate-100 px-4">
            <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
            <input
              ref={inputRef}
              role="combobox"
              aria-expanded
              aria-controls="command-list"
              aria-activedescendant={items[active] ? `command-${items[active].id}` : undefined}
              aria-label="Search brands, projects and links"
              placeholder="Search brands, projects and links…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((i) => (items.length ? (i + 1) % items.length : 0));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  run(items[active]);
                }
              }}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-12 min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-500 focus-visible:outline-none sm:text-sm"
            />
            <Kbd className="hidden sm:inline-flex">Esc</Kbd>
          </div>

          <div ref={listRef} id="command-list" role="listbox" aria-label="Results" className="ui-scroll overflow-y-auto p-1.5">
            {items.length === 0 ? (
              <p className="px-3 py-8 text-center text-13 text-slate-600">
                {isLoading ? "Loading…" : `Nothing matches “${query.trim()}”.`}
              </p>
            ) : (
              items.map((item, i) => {
                const heading = item.group !== lastGroup ? item.group : null;
                lastGroup = item.group;
                const Icon = item.icon;
                const selected = i === active;
                return (
                  <div key={item.id} role="presentation">
                    {heading && (
                      <p className="px-2.5 pb-1 pt-2.5 text-11 font-medium uppercase tracking-wider text-slate-500">
                        {heading}
                      </p>
                    )}
                    <div
                      id={`command-${item.id}`}
                      role="option"
                      aria-selected={selected}
                      data-active={selected}
                      onMouseMove={() => setActive(i)}
                      onClick={() => run(item)}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-13",
                        selected ? "bg-slate-100 text-slate-900" : "text-slate-700"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium text-slate-900">{item.label}</span>
                        {item.context && <span className="ml-2 text-slate-500">{item.context}</span>}
                      </span>
                      {selected && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden items-center gap-4 border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-xs text-slate-500 sm:flex">
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> to move
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>↵</Kbd> to open
            </span>
          </div>
        </div>
      )}
    </dialog>
  );
}
