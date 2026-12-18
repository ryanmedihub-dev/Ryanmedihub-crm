"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import {
  ArrowLeft, ChevronDown, ChevronRight, CornerDownLeft, Ellipsis, LogOut, Menu, Monitor, Moon,
  PanelLeftClose, PanelLeftOpen, Search, Sun, X,
} from "lucide-react";
import { readTheme, saveTheme } from "@/lib/theme";
import EntitySwitcher, { EntityBadge } from "@/components/EntitySwitcher";
import { sessionEntity } from "@/lib/entities";

const COLLAPSE_KEY = "sidebar-collapsed";
const GROUPS_KEY = "sidebar-groups-closed";
const ITEMS_KEY = "sidebar-items-open";
const RAIL_W = "3.5rem";
const FULL_W = "15rem";

const ROLE_NAMES = {
  "super-admin": "Super admin", admin: "Admin", owner: "Owner", reception: "Reception",
  sales: "Sales", surgery: "Surgery", collab: "Collab", hr: "HR", "hr-admin": "HR admin", stock: "Stock", counsellor: "Counsellor",
};

function readCookie(name) {
  if (typeof document === "undefined") return "";
  const row = document.cookie.split("; ").find((r) => r.startsWith(name + "="));
  return row ? decodeURIComponent(row.split("=")[1]) : "";
}

// Sentence case for group titles written in Title Case ("Extra Details" → "Extra details").
const sentence = (s = "") => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/\b(hr|prp|gfc|ai)\b/g, (m) => m.toUpperCase());

/**
 * Shared shell for every role panel: the sidebar plus the fixed app header.
 *
 * sections: [{ title?, crumb? (false: no breadcrumb for the section), roles?, items: [{ label, href, icon, exact?, roles?, children?: [{ label, href }] }] }]
 * search (optional): { label, load(q) → Promise<[{ label, href, icon, group, hint? }]> } adds records to the page search.
 * Optional controlled mobile state via sidebarOpen / setSidebarOpen (pages that already pass them keep working).
 * expandable: items with children open and close on their own (remembered); the active one is always open.
 * detailLabel: the last breadcrumb on a record page (e.g. the patient's name) instead of "Details".
 * actions: extra header controls, before the theme picker (owner panel: Ask AI).
 * item.badge (number, optional): a count pill on the nav row (owner panel: open alerts).
 * Layout contract (globals.css): the element right after <aside.app-sidebar> is the content column.
 */
export default function AppSidebar({ panel, homeHref, sections, roleLabel, search, sidebarOpen, setSidebarOpen, expandable, detailLabel, actions }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const role = session?.user?.role;

  const [selfOpen, setSelfOpen] = useState(false);
  const controlled = typeof setSidebarOpen === "function";
  const open = controlled ? !!sidebarOpen : selfOpen;
  const setOpen = controlled ? setSidebarOpen : setSelfOpen;

  const [collapsed, setCollapsed] = useState(false);
  const [closedGroups, setClosedGroups] = useState([]);
  const [openItems, setOpenItems] = useState([]);
  const [cookieName, setCookieName] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
      setClosedGroups(JSON.parse(localStorage.getItem(GROUPS_KEY) || "[]"));
      if (expandable) setOpenItems(JSON.parse(localStorage.getItem(ITEMS_KEY) || "[]"));
    } catch {}
    setCookieName(readCookie("userName"));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The header's left edge follows the sidebar width.
  useEffect(() => {
    document.documentElement.style.setProperty("--sidebar-w", collapsed ? RAIL_W : FULL_W);
  }, [collapsed]);

  // Close the mobile drawer on navigation and on Escape.
  useEffect(() => { setOpen(false); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try { localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1"); } catch {}
      return !c;
    });
  };
  const toggleGroup = (title) => {
    setClosedGroups((g) => {
      const next = g.includes(title) ? g.filter((t) => t !== title) : [...g, title];
      try { localStorage.setItem(GROUPS_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const toggleItem = (href) => {
    setOpenItems((o) => {
      const next = o.includes(href) ? o.filter((h) => h !== href) : [...o, href];
      try { localStorage.setItem(ITEMS_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const isActive = (href, exact) =>
    exact ? pathname === href : pathname === href || pathname?.startsWith(href + "/");
  const allowed = (roles) => !roles || roles.includes(role);
  // Items marked ryanOnly (e.g. Collab Settlement — collab clinics are Ryan's books) are hidden
  // whenever La Dolce's books are on screen.
  const ladolceView = !!session?.user && sessionEntity(session) === "LADOLCE";
  const shownItem = (i) => allowed(i.roles) && !(i.ryanOnly && ladolceView);
  // Brand: a fixed La Dolce user sees "La Dolce"; everyone else keeps "RyanCRM".
  const brand = session?.user?.entity === "LADOLCE" ? "La Dolce" : "RyanCRM";
  const visibleSections = sections
    .filter((s) => allowed(s.roles))
    .map((s) => ({ ...s, items: s.items.filter(shownItem) }))
    .filter((s) => s.items.length);

  // Breadcrumb: the deepest nav entry that owns the current path.
  const crumbs = useMemo(() => {
    let best = null;
    for (const s of visibleSections) {
      for (const i of s.items) {
        const cands = [{ item: i, child: null }, ...(i.children || []).map((c) => ({ item: i, child: c }))];
        for (const c of cands) {
          const href = (c.child || c.item).href;
          if (pathname === href || pathname?.startsWith(href + "/")) {
            if (!best || href.length > best.href.length) best = { href, section: s.crumb === false ? null : s.title, ...c };
          }
        }
      }
    }
    if (!best) return [];
    const list = [];
    // No duplicates: a section named like its item (Home › Home) and an "Overview" child at the item's own href.
    if (best.section && sentence(best.section) !== best.item.label) list.push({ label: sentence(best.section) });
    const child = best.child && best.child.href !== best.item.href ? best.child : null;
    list.push({ label: best.item.label, href: child || pathname !== best.item.href ? best.item.href : null });
    if (child) list.push({ label: child.label, href: pathname !== child.href ? child.href : null });
    if (pathname !== best.href) list.push({ label: /\/(edit|update)\//.test(pathname) ? "Edit" : /\/(create|add|new)/.test(pathname) ? "New" : detailLabel || "Details" });
    return list;
  }, [pathname, visibleSections, detailLabel]); // eslint-disable-line react-hooks/exhaustive-deps
  const parentCrumb = crumbs.slice(0, -1).reverse().find((c) => c.href);

  const userName = session?.user?.name || cookieName || session?.user?.email || "User";
  // A panel's own label applies only when the signed-in role is that panel's role.
  const ownPanel = roleLabel && role && roleLabel.toLowerCase().startsWith((ROLE_NAMES[role] || role).toLowerCase());
  const subline = (ownPanel ? roleLabel : ROLE_NAMES[role]) || "";
  const initials = userName.trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  const logout = async () => {
    try {
      await signOut({ redirect: false, callbackUrl: "/login" });
      router.push("/login");
      router.refresh();
    } catch (err) {
      console.error("Logout error:", err);
    }
  };

  const rail = collapsed; // desktop only; the mobile drawer is always full width
  const searchItems = visibleSections
    .flatMap((s) =>
      s.items.flatMap((i) => [
        { label: i.label, href: i.href, icon: i.icon, group: s.title ? sentence(s.title) : "" },
        ...(i.children || []).map((c) => ({ label: c.label, href: c.href, icon: i.icon, group: i.label })),
      ])
    )
    .filter((v, n, arr) => arr.findIndex((x) => x.href === v.href) === n);

  return (
    <>
      {/* ── App header (fixed; sits on the frame above the canvas) ── */}
      <header
        className="app-header fixed top-0 right-0 left-0 lg:left-(--sidebar-w) z-30 h-(--header-h) flex items-center gap-2 pl-3 pr-3 lg:pl-8 lg:pr-[calc(var(--canvas-gap)+0.25rem)] bg-(--frame) transition-[left] duration-200 ease-(--ease-out)"
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open navigation"
          className="lg:hidden -ml-1 grid place-items-center w-9 h-9 rounded-lg text-gray-600 hover:bg-gray-900/5 active:scale-[0.96] transition-[background-color,transform] duration-150"
        >
          <Menu className="w-[18px] h-[18px]" />
        </button>

        {/* Breadcrumb gets the space first: crumbs before the last never shrink, the last truncates
            past ~40 characters; middle crumbs fold into "…" below xl; below md only the last + a back arrow. */}
        <nav aria-label="Breadcrumb" className="min-w-0 flex-[1_1_auto]">
          <ol className="flex items-center gap-1 text-[13px] min-w-0">
            {crumbs.length === 0 && <li className="font-medium text-gray-900 truncate">{panel}</li>}
            {parentCrumb && (
              <li className="md:hidden shrink-0">
                <Link href={parentCrumb.href} aria-label={`Back to ${parentCrumb.label}`} className="grid place-items-center w-7 h-7 -ml-1 rounded-md text-gray-500 hover:bg-gray-900/5 hover:text-gray-900"><ArrowLeft className="w-4 h-4" /></Link>
              </li>
            )}
            {crumbs.map((c, i) => {
              const last = i === crumbs.length - 1;
              const middle = i > 0 && !last;
              const sep = i > 0 && <ChevronRight aria-hidden className="w-3.5 h-3.5 text-gray-300 shrink-0" />;
              return (
                <Fragment key={i}>
                  {i === 1 && middle && (
                    <li className="hidden md:flex xl:hidden items-center gap-1 shrink-0">
                      {sep}
                      <details className="relative">
                        <summary aria-label="More breadcrumbs" className="list-none cursor-pointer grid place-items-center w-6 h-6 rounded text-gray-500 hover:bg-gray-900/5 hover:text-gray-900 [&::-webkit-details-marker]:hidden"><Ellipsis className="w-4 h-4" /></summary>
                        <ul className="absolute left-0 top-full mt-1 z-40 min-w-40 p-1 rounded-lg border border-gray-200 bg-white shadow-lg">
                          {crumbs.slice(1, -1).map((m, k) => (
                            <li key={k}>{m.href ? <Link href={m.href} className="block px-2.5 py-1.5 rounded-md text-[13px] text-gray-700 hover:bg-gray-50 whitespace-nowrap">{m.label}</Link> : <span className="block px-2.5 py-1.5 text-[13px] text-gray-500 whitespace-nowrap">{m.label}</span>}</li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  )}
                  <li className={`items-center gap-1 ${last ? "flex min-w-0" : `shrink-0 hidden ${middle ? "xl:flex" : "md:flex"}`}`}>
                    {last ? <span className="hidden md:contents">{sep}</span> : sep}
                    {c.href && !last ? (
                      <Link href={c.href} className="block whitespace-nowrap rounded px-1 -mx-1 text-gray-500 hover:text-gray-900 transition-colors duration-150">{c.label}</Link>
                    ) : (
                      <span aria-current={last ? "page" : undefined} title={last ? c.label : undefined} className={`block truncate ${last ? "max-w-[40ch] font-medium text-gray-900" : "whitespace-nowrap text-gray-500"}`}>{c.label}</span>
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </nav>

        <div className="flex flex-[0_0_auto] items-center gap-1 sm:gap-2">
        <EntityBadge className="hidden sm:inline-flex" />
        <EntitySwitcher />

        {/* Full search box from 1100px; below, an icon that opens the same Ctrl K palette. */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label={search?.label || "Search pages"}
          className="group hidden min-[1100px]:flex items-center gap-2 h-8 w-56 2xl:w-64 pl-2.5 pr-1.5 rounded-lg bg-white border border-gray-200 text-[13px] text-gray-400 hover:border-gray-300 hover:text-gray-600 transition-colors duration-150"
        >
          <Search className="w-3.5 h-3.5 shrink-0" aria-hidden />
          <span className="flex-1 text-left truncate">{search?.label || "Search pages"}…</span>
          <kbd className="h-5 inline-flex items-center px-1.5 rounded border border-gray-200 bg-gray-50 font-sans text-[11px] text-gray-500">Ctrl K</kbd>
        </button>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label={search?.label || "Search pages"}
          title="Search (Ctrl K)"
          className="min-[1100px]:hidden grid place-items-center w-9 h-9 rounded-lg text-gray-600 hover:bg-gray-900/5"
        >
          <Search className="w-[18px] h-[18px]" />
        </button>

        {actions}
        <div className="hidden sm:block"><ThemePicker /></div>
        <UserMenu name={userName} subline={subline} email={session?.user?.email} initials={initials} onLogout={logout} />
        </div>
      </header>

      {/* ── Mobile scrim ── */}
      <div
        aria-hidden
        onClick={() => setOpen(false)}
        className={`fixed inset-0 z-40 bg-gray-950/40 lg:hidden transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0 pointer-events-none"}`}
      />

      {searchOpen && (
        <PageSearch
          items={searchItems}
          search={search}
          onClose={() => setSearchOpen(false)}
          onGo={(href) => { setSearchOpen(false); router.push(href); }}
        />
      )}

      {/* ── Sidebar. Must stay the last element: the content column is its next sibling. ── */}
      <aside
        aria-label={`${panel} navigation`}
        className={`app-sidebar fixed left-0 top-0 z-50 h-dvh shrink-0 lg:sticky flex flex-col bg-(--frame)
          w-[17rem] ${rail ? "lg:w-14" : "lg:w-60"}
          transition-[transform,width] duration-300 ease-(--ease-drawer) lg:duration-200 lg:ease-(--ease-out)
          ${open ? "translate-x-0 shadow-2xl lg:shadow-none" : "-translate-x-full lg:translate-x-0"}`}
      >
        {/* Brand: same height as the header so both rows share one baseline */}
        <div className={`h-(--header-h) shrink-0 flex items-center gap-2.5 px-4 ${rail ? "lg:px-0 lg:justify-center" : ""}`}>
          <Link href={homeHref} className="flex items-center gap-2.5 min-w-0 rounded-md" title={rail ? brand : undefined}>
            <span className="w-7 h-7 shrink-0 rounded-lg bg-indigo-600 text-white grid place-items-center text-[13px] font-semibold tracking-tight shadow-[inset_0_1px_0_rgb(255_255_255/0.18)]">
              R
            </span>
            <span className={`min-w-0 leading-tight ${rail ? "lg:hidden" : ""}`}>
              <span className="block text-[13.5px] font-semibold tracking-tight text-gray-900">{brand}</span>
              <span className="block text-xs text-gray-500 truncate">{panel}</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close navigation"
            className="ml-auto lg:hidden grid place-items-center w-8 h-8 rounded-lg text-gray-500 hover:bg-gray-900/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="app-sidebar-nav flex-1 overflow-y-auto overflow-x-hidden px-2.5 pt-2 pb-6">
          {visibleSections.map((section, si) => {
            const groupActive = section.items.some((i) => isActive(i.href, i.exact));
            const closed = !!section.title && closedGroups.includes(section.title) && !groupActive;
            return (
              <div key={section.title || si} className={si > 0 ? "mt-4" : ""}>
                {section.title && (
                  <>
                    <button
                      type="button"
                      onClick={() => toggleGroup(section.title)}
                      aria-expanded={!closed}
                      className={`group/g w-full flex items-center justify-between h-7 px-2 mb-0.5 rounded-md text-xs font-medium text-gray-500 hover:text-gray-800 transition-colors duration-150 ${rail ? "lg:hidden" : ""}`}
                    >
                      {sentence(section.title)}
                      <ChevronDown
                        aria-hidden
                        className={`w-3.5 h-3.5 text-gray-400 opacity-0 group-hover/g:opacity-100 group-focus-visible/g:opacity-100 transition-[transform,opacity] duration-200 ease-(--ease-out) ${closed ? "-rotate-90 opacity-100" : ""}`}
                      />
                    </button>
                    {rail && si > 0 && <div aria-hidden className="hidden lg:block mx-2 mb-2 h-px bg-gray-200" />}
                  </>
                )}
                <div className="expand" data-open={!closed || rail ? "true" : "false"}>
                  <ul className="space-y-0.5 p-[2px] -m-[2px]">
                    {section.items.map((item) => (
                      <NavItem key={item.href} item={item} rail={rail} isActive={isActive} expanded={expandable ? openItems.includes(item.href) : undefined} onToggle={expandable ? () => toggleItem(item.href) : undefined} />
                    ))}
                  </ul>
                </div>
              </div>
            );
          })}
        </nav>

        <div className={`shrink-0 hidden lg:flex px-2.5 py-2.5 ${rail ? "justify-center" : ""}`}>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={rail ? "Expand sidebar" : "Collapse sidebar"}
            aria-pressed={rail}
            title={rail ? "Expand sidebar" : "Collapse sidebar"}
            className={`flex items-center gap-2.5 h-8 rounded-lg text-[13px] text-gray-500 hover:bg-gray-900/5 hover:text-gray-900 transition-colors duration-150 ${rail ? "w-9 justify-center" : "w-full px-2"}`}
          >
            {rail ? <PanelLeftOpen className="w-4 h-4" aria-hidden /> : <PanelLeftClose className="w-4 h-4 shrink-0" aria-hidden />}
            {!rail && <span>Collapse</span>}
          </button>
        </div>
      </aside>
    </>
  );
}

function NavItem({ item, rail, isActive, expanded, onToggle }) {
  const active = isActive(item.href, item.exact);
  const Icon = item.icon;
  const showChildren = item.children && (active || expanded);
  return (
    <li className={onToggle && item.children ? "relative" : undefined}>
      <Link
        href={item.href}
        title={rail ? item.label : undefined}
        aria-current={active ? "page" : undefined}
        className={`group relative flex items-center gap-2.5 h-8 px-2 rounded-lg text-[13px] transition-[background-color,color,box-shadow] duration-150
          ${rail ? "lg:justify-center lg:px-0" : ""}
          ${active
            ? "bg-indigo-50 text-indigo-700 font-medium shadow-[inset_0_0_0_1px_var(--color-indigo-100)]"
            : "text-gray-600 hover:bg-gray-900/[0.05] hover:text-gray-900"}`}
      >
        {Icon && (
          <Icon
            aria-hidden
            strokeWidth={1.8}
            className={`w-4 h-4 shrink-0 transition-colors duration-150 ${active ? "text-indigo-600" : "text-gray-400 group-hover:text-gray-600"}`}
          />
        )}
        <span className={`truncate ${rail ? "lg:hidden" : ""}`}>{item.label}</span>
        {item.badge > 0 && (
          <span aria-label={`${item.badge} alerts`} className={`ml-auto shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold leading-5 text-center tabular-nums ${onToggle && item.children && !active ? "mr-6" : ""} ${rail ? "lg:absolute lg:top-0.5 lg:right-0.5 lg:min-w-0 lg:w-2 lg:h-2 lg:p-0 lg:text-[0px] lg:bg-amber-500" : ""}`}>{item.badge}</span>
        )}
      </Link>
      {onToggle && item.children && !active && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!!expanded}
          aria-label={`${expanded ? "Hide" : "Show"} ${item.label} pages`}
          className={`absolute right-1 top-1 grid place-items-center w-6 h-6 rounded-md text-gray-400 hover:bg-gray-900/5 hover:text-gray-700 ${rail ? "lg:hidden" : ""}`}
        >
          <ChevronDown aria-hidden className={`w-3.5 h-3.5 transition-transform duration-150 ${expanded ? "" : "-rotate-90"}`} />
        </button>
      )}
      {showChildren && (
        <ul className={`mt-0.5 mb-1 ml-[1.0625rem] pl-3 border-l border-gray-200 space-y-0.5 ${rail ? "lg:hidden" : ""}`}>
          {item.children.map((c) => {
            const ca = isActive(c.href, c.exact);
            return (
              <li key={c.href}>
                <Link
                  href={c.href}
                  aria-current={ca ? "page" : undefined}
                  className={`relative flex items-center h-7 px-2 rounded-md text-[13px] transition-colors duration-150 ${
                    ca ? "text-gray-900 font-medium" : "text-gray-500 hover:text-gray-900"
                  }`}
                >
                  {ca && <span aria-hidden className="absolute -left-[13px] top-1.5 bottom-1.5 w-px bg-indigo-600" />}
                  {c.label}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

/* Popover helper: stays mounted so it can transition out as well as in. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);
  return { open, setOpen, ref };
}
const popCls = (open) =>
  `absolute right-0 top-full mt-2 origin-top-right rounded-xl border border-gray-200 bg-white shadow-lg z-[60]
   transition-[opacity,transform,visibility] duration-150 ease-(--ease-out)
   ${open ? "opacity-100 scale-100 translate-y-0 visible" : "opacity-0 scale-[0.97] -translate-y-1 invisible pointer-events-none"}`;

function UserMenu({ name, subline, email, initials, onLogout }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Account"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex items-center gap-2 h-9 pl-1 pr-1 sm:pr-2 rounded-lg transition-colors duration-150 ${open ? "bg-gray-900/5" : "hover:bg-gray-900/5"}`}
      >
        <span className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 grid place-items-center text-[11px] font-semibold tracking-wide">{initials}</span>
        <span className="hidden md:block text-left leading-tight max-w-36">
          <span className="block text-[13px] font-medium text-gray-900 truncate">{name}</span>
          {subline && <span className="block text-[11px] text-gray-500 truncate">{subline}</span>}
        </span>
        <ChevronDown aria-hidden className={`hidden sm:block w-3.5 h-3.5 text-gray-400 transition-transform duration-200 ease-(--ease-out) ${open ? "rotate-180" : ""}`} />
      </button>
      <div role="menu" aria-label="Account" className={`${popCls(open)} w-60 p-1.5`}>
        <div className="px-2.5 py-2">
          <p className="text-[13px] font-medium text-gray-900 truncate">{name}</p>
          {email && <p className="text-xs text-gray-500 truncate">{email}</p>}
          {subline && <p className="mt-1.5 inline-flex h-5 items-center px-1.5 rounded-md bg-gray-100 text-[11px] font-medium text-gray-600">{subline}</p>}
        </div>
        <div className="my-1 h-px bg-gray-100" />
        <button
          type="button"
          role="menuitem"
          tabIndex={open ? 0 : -1}
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 h-8 px-2.5 rounded-lg text-[13px] text-gray-700 hover:bg-rose-50 hover:text-rose-700 transition-colors duration-150"
        >
          <LogOut className="w-4 h-4" aria-hidden />
          Log out
        </button>
      </div>
    </div>
  );
}

/*
 * Jump-to-page palette (Ctrl/⌘ K). Lists only the pages this role's sidebar already
 * shows. Opened many times a day from the keyboard, so it appears instantly: no animation.
 */
function PageSearch({ items, search, onClose, onGo }) {
  const label = search?.label || "Search pages";
  const [found, setFound] = useState({ q: "", items: [], state: "idle" });
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const needle = q.trim().toLowerCase();
  const results = useMemo(() => {
    if (!needle) return items;
    const pages = items.filter((i) => `${i.label} ${i.group}`.toLowerCase().includes(needle));
    return found.q === needle ? [...pages, ...found.items] : pages;
  }, [needle, items, found]);

  const load = search?.load;
  useEffect(() => {
    if (!load || needle.length < 2) return;
    let stale = false;
    const t = setTimeout(() => {
      load(needle).then(
        (list) => !stale && setFound({ q: needle, items: list, state: "done" }),
        () => !stale && setFound({ q: needle, items: [], state: "error" })
      );
    }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [needle, load]);
  const searching = !!load && needle.length >= 2 && found.q !== needle;
  const failed = found.state === "error" && found.q === needle;

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { setIdx(0); }, [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${idx}"]`)?.scrollIntoView({ block: "nearest" });
  }, [idx]);

  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && results[idx]) { e.preventDefault(); onGo(results[idx].href); }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]" role="presentation">
      <div className="absolute inset-0 bg-gray-950/40" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={label} className="relative w-full max-w-lg bg-white rounded-xl border border-gray-200 shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 h-12 border-b border-gray-100">
          <Search className="w-4 h-4 text-gray-400 shrink-0" aria-hidden />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder={`${label}…`}
            aria-label={label}
            role="combobox"
            aria-expanded="true"
            aria-controls="page-search-list"
            aria-activedescendant={results[idx] ? `ps-${idx}` : undefined}
            className="flex-1 h-full text-sm text-gray-900 bg-transparent outline-none focus-visible:outline-none placeholder:text-gray-400"
          />
          <kbd className="hidden sm:inline-flex h-5 items-center px-1.5 rounded border border-gray-200 text-[11px] text-gray-500 font-sans">Esc</kbd>
        </div>
        <ul id="page-search-list" ref={listRef} role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {results.length === 0 && !searching && !failed && <li className="px-3 py-8 text-center text-sm text-gray-500">{load ? "Nothing" : "No page"} matches “{q}”.</li>}
          {results.map((r, i) => {
            const Icon = r.icon;
            const on = i === idx;
            return (
              <li
                key={r.href}
                id={`ps-${i}`}
                data-idx={i}
                role="option"
                aria-selected={on}
                onMouseMove={() => setIdx(i)}
                onClick={() => onGo(r.href)}
                className={`flex items-center gap-3 h-9 px-2.5 rounded-lg text-sm cursor-pointer ${on ? "bg-indigo-50 text-indigo-900" : "text-gray-700"}`}
              >
                {Icon ? <Icon className="w-4 h-4 text-gray-400 shrink-0" aria-hidden /> : <span className="w-4 shrink-0" />}
                <span className="truncate">{r.label}</span>
                {r.hint && <span className="truncate text-xs text-gray-500">{r.hint}</span>}
                {r.group && <span className="ml-auto text-xs text-gray-400 truncate">{r.group}</span>}
                {on && <CornerDownLeft className="w-3.5 h-3.5 text-gray-400 shrink-0" aria-hidden />}
              </li>
            );
          })}
          {searching && <li role="status" className="px-3 py-3 text-sm text-gray-500">Searching…</li>}
          {failed && <li role="alert" className="px-3 py-3 text-sm text-rose-700">The search didn’t work. Please try again.</li>}
        </ul>
      </div>
    </div>
  );
}

/* Appearance popover: light / dark / system. Saved per browser (lib/theme). */
function ThemePicker() {
  const { open, setOpen, ref } = usePopover();
  const [t, setT] = useState({ mode: "light" });
  useEffect(() => { setT(readTheme()); }, []);

  const set = (patch) => { const next = { ...t, ...patch }; setT(next); saveTheme(next); };
  const MODES = [
    { id: "light", label: "Light", icon: Sun },
    { id: "dark", label: "Dark", icon: Moon },
    { id: "system", label: "System", icon: Monitor },
  ];
  const ModeIcon = t.mode === "dark" ? Moon : t.mode === "system" ? Monitor : Sun;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Appearance"
        aria-expanded={open}
        title="Appearance"
        className={`grid place-items-center w-9 h-9 rounded-lg transition-colors duration-150 ${open ? "bg-gray-900/5 text-gray-900" : "text-gray-500 hover:text-gray-900 hover:bg-gray-900/5"}`}
      >
        <ModeIcon className="w-[17px] h-[17px]" />
      </button>
      <div role="dialog" aria-label="Appearance" className={`${popCls(open)} w-56 p-3`}>
        <p className="text-xs font-medium text-gray-500 mb-2">Mode</p>
        <div role="radiogroup" aria-label="Mode" className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-gray-100">
          {MODES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={t.mode === id}
              tabIndex={open ? 0 : -1}
              onClick={() => set({ mode: id })}
              className={`flex flex-col items-center gap-1 py-1.5 rounded-md text-[11px] transition-[background-color,color,box-shadow] duration-150 ${
                t.mode === id ? "bg-white text-gray-900 font-medium shadow-xs ring-1 ring-gray-900/5" : "text-gray-500 hover:text-gray-900"
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
