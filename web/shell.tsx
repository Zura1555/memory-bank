import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Button } from "@base-ui/react/button";
import { Drawer } from "@base-ui/react/drawer";
import { NavigationMenu } from "@base-ui/react/navigation-menu";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import BookOpen01Icon from "@hugeicons/core-free-icons/BookOpen01Icon";
import FolderLibraryIcon from "@hugeicons/core-free-icons/FolderLibraryIcon";
import Menu01Icon from "@hugeicons/core-free-icons/Menu01Icon";
import Message01Icon from "@hugeicons/core-free-icons/Message01Icon";
import SidebarLeftIcon from "@hugeicons/core-free-icons/SidebarLeftIcon";

type Page = "ask" | "sources" | "knowledge" | "sop";
const pageLabels: Record<Page, string> = { ask: "Ask", sources: "Sources", knowledge: "Knowledge", sop: "Ask the SOP" };
const demo = Boolean(import.meta.env.VITE_SOP_DEMO);
// The local SOP demo has two destinations: the library where the PDF is uploaded, and Q&A over it.
const destinations: { page: Page; href: string; label: string; detail: string; icon: IconSvgElement }[] = demo ? [
  { page: "sources", href: "/?sources", label: pageLabels.sources, detail: "Case files & your uploads", icon: FolderLibraryIcon },
  { page: "sop", href: "/?sop", label: pageLabels.sop, detail: "Steps from your uploaded SOP", icon: Message01Icon },
] : [
  { page: "ask", href: "/", label: pageLabels.ask, detail: "Find examples for a request", icon: Message01Icon },
  { page: "sources", href: "/?sources", label: pageLabels.sources, detail: "Case files & private uploads", icon: FolderLibraryIcon },
  { page: "knowledge", href: "/?knowledge", label: pageLabels.knowledge, detail: "Decisions & lessons", icon: BookOpen01Icon },
];

function locationView() {
  const query = new URLSearchParams(window.location.search);
  if (demo) return { page: query.has("sop") ? "sop" as Page : "sources" as Page, recordId: undefined };
  return query.has("knowledge")
    ? { page: "knowledge" as Page, recordId: query.get("knowledge") || undefined }
    : { page: query.has("sources") ? "sources" as Page : "ask" as Page, recordId: undefined };
}

function Navigation({ page, collapsed = false }: { page: Page; collapsed?: boolean }) {
  return <NavigationMenu.Root orientation="vertical" aria-label="Primary navigation" className="primary-nav">
    <NavigationMenu.List className="primary-nav-list">
      {destinations.map((item) => <NavigationMenu.Item key={item.page}>
        <NavigationMenu.Link href={item.href} title={collapsed ? item.label : undefined} active={page === item.page} aria-current={page === item.page ? "page" : undefined} className="nav-link">
          <HugeiconsIcon icon={item.icon} size={22} strokeWidth={1.5} aria-hidden="true" focusable="false" />
          <span className={collapsed ? "visually-hidden" : undefined}><span className="nav-label">{item.label}</span><span className="nav-detail">{item.detail}</span></span>
        </NavigationMenu.Link>
      </NavigationMenu.Item>)}
    </NavigationMenu.List>
  </NavigationMenu.Root>;
}

export function AppShell({ ask, sources, knowledge, sop }: {
  ask: (active: boolean) => ReactNode;
  sources: ReactNode;
  knowledge: (recordId?: string) => ReactNode;
  sop: ReactNode;
}) {
  const [view, setView] = useState(locationView);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return !demo && localStorage.getItem("memory-bank.sidebar") === "collapsed"; }
    catch { return false; }
  });
  const sidebarAction = collapsed ? "Expand sidebar" : "Collapse sidebar";
  function toggleSidebar() {
    setCollapsed(!collapsed);
    try { localStorage.setItem("memory-bank.sidebar", collapsed ? "expanded" : "collapsed"); }
    catch { /* Keep the in-memory preference when storage is blocked. */ }
  }
  const main = useRef<HTMLElement>(null);
  const navigating = useRef(false);
  const previousLocation = useRef(window.location.href);

  useEffect(() => {
    function update() {
      navigating.current = true;
      setDrawerOpen(false);
      setView(locationView());
    }
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);

  useEffect(() => {
    document.title = `${pageLabels[view.page]} — Memory Bank`;
    if (previousLocation.current !== window.location.href) {
      previousLocation.current = window.location.href;
      main.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [view]);

  useEffect(() => {
    const wide = window.matchMedia("(min-width: 901px)");
    const closeOnDesktop = () => { if (wide.matches) { navigating.current = true; setDrawerOpen(false); } };
    wide.addEventListener("change", closeOnDesktop);
    return () => wide.removeEventListener("change", closeOnDesktop);
  }, []);

  function navigate(event: MouseEvent<HTMLElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
    const url = new URL(anchor.href);
    if (url.origin !== window.location.origin || url.pathname !== "/" || url.hash
      || [...url.searchParams.keys()].some((key) => !["knowledge", "sources", "sop", "source"].includes(key))) return;
    event.preventDefault();
    navigating.current = true;
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
    setView(locationView());
    setDrawerOpen(false);
  }

  const brand = <a href="/" className="brand" aria-label="Memory Bank home"><img className="brand-mark" src="/logo.png" width="32" height="32" alt="" /><span className="brand-name">Memory Bank</span></a>;
  return <div className="app-shell" data-workspace={!demo || undefined} data-collapsed={collapsed || undefined} onClick={navigate}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <aside id="workspace-sidebar" className="app-sidebar" aria-label="Workspace sidebar">
      {brand}
      <Navigation page={view.page} collapsed={collapsed} />
    </aside>
    <div className="app-body">
      <header className="app-header">
        <div className="header-location">
          {!demo && <Button className="sidebar-toggle" type="button" onClick={toggleSidebar} aria-controls="workspace-sidebar" aria-expanded={!collapsed} aria-label={sidebarAction} title={sidebarAction}>
            <HugeiconsIcon icon={SidebarLeftIcon} size={18} aria-hidden="true" />
          </Button>}
          <Drawer.Root open={drawerOpen} onOpenChange={(open) => { if (open) navigating.current = false; setDrawerOpen(open); }}
            onOpenChangeComplete={(open) => { if (!open && navigating.current) main.current?.focus({ preventScroll: true }); }} swipeDirection="left">
            <Drawer.Trigger render={<Button className="icon-button mobile-nav-trigger" aria-label="Open navigation" />}>
              <HugeiconsIcon icon={Menu01Icon} size={22} strokeWidth={1.5} aria-hidden="true" focusable="false" />
            </Drawer.Trigger>
            <Drawer.Portal>
              <Drawer.Backdrop className="navigation-backdrop" />
              <Drawer.Viewport className="navigation-viewport">
                <Drawer.Popup className="navigation-drawer" finalFocus={() => navigating.current ? false : true}>
                  <Drawer.Content>
                    <div className="drawer-heading">{brand}<Drawer.Title className="drawer-title">Memory Bank</Drawer.Title><Drawer.Close render={<Button className="icon-button" aria-label="Close navigation" />}>Close</Drawer.Close></div>
                    <Drawer.Description className="muted">Evidence Workbench</Drawer.Description>
                    <Navigation page={view.page} />
                    <p className="drawer-disclaimer">All case files are fictional examples.</p>
                  </Drawer.Content>
                </Drawer.Popup>
              </Drawer.Viewport>
            </Drawer.Portal>
          </Drawer.Root>
          <span className="header-workspace">Memory Bank <span aria-hidden="true">/</span></span>
          <span className="header-page">{pageLabels[view.page]}</span>
        </div>
        <span className="fictional-banner">{demo ? "Local demo · sample SOP, not approved" : "Fictional examples"}</span>
      </header>
      <main id="main-content" ref={main} tabIndex={-1}>
        {!demo && <div hidden={view.page !== "ask"}>{ask(view.page === "ask")}</div>}
        {view.page === "sources" && sources}
        {view.page === "knowledge" && knowledge(view.recordId)}
        {view.page === "sop" && sop}
      </main>
      <footer className="app-footer"><span>Memory Bank</span><span>{demo ? "Runs locally · no model calls · uploads stay private" : "All case files are fictional examples."}</span></footer>
    </div>
  </div>;
}
