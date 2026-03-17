"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/use-auth";
import { DASHBOARD_NAV_ITEMS, DASHBOARD_NAV_SECTIONS } from "@/lib/contracts/dashboard-nav";

type DashboardShellProps = {
  children: React.ReactNode;
};

export function DashboardShell({ children }: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    if (typeof window === "undefined") {
      return false;
    }

    return window.localStorage.getItem("gkx_sidebar_collapsed") === "1";
  });

  useEffect(() => {
    window.localStorage.setItem("gkx_sidebar_collapsed", isSidebarCollapsed ? "1" : "0");
  }, [isSidebarCollapsed]);

  const visibleNavItems = useMemo(() => {
    if (!user) return [];

    return DASHBOARD_NAV_ITEMS.filter((item) => {
      if (!item.roles) return true;
      return item.roles.includes(user.role);
    });
  }, [user]);

  const navItemsBySection = useMemo(() => {
    return DASHBOARD_NAV_SECTIONS.map((section) => {
      const items = visibleNavItems.filter((item) => item.section === section.key);
      return { ...section, items };
    }).filter((section) => section.items.length > 0);
  }, [visibleNavItems]);

  const currentPageLabel = useMemo(() => {
    return visibleNavItems.find((item) => pathname === item.href)?.label ?? "Dashboard";
  }, [pathname, visibleNavItems]);

  const todayLabel = useMemo(() => {
    return new Intl.DateTimeFormat("es-ES", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(new Date());
  }, []);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logout();
    router.replace("/login");
  };

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <div
        className={`mx-auto grid min-h-screen transition-[grid-template-columns] duration-300 ${
          isSidebarCollapsed ? "md:grid-cols-[84px_1fr]" : "md:grid-cols-[240px_1fr]"
        }`}
      >
        <aside className="border-r border-border bg-foreground p-3 text-background transition-all duration-300 md:p-5">
          <div className={`flex items-start ${isSidebarCollapsed ? "justify-center" : "justify-between"}`}>
            <div className={isSidebarCollapsed ? "text-center" : ""}>
              <p className="text-sm uppercase tracking-[0.2em] text-background/70">GKX</p>
              {!isSidebarCollapsed ? <h1 className="mt-2 text-lg font-semibold">Control panel</h1> : null}
            </div>

            <button
              type="button"
              onClick={() => setIsSidebarCollapsed((current) => !current)}
              className={`rounded-md hover:border hover:border-background/30 px-2 py-1 text-xs font-medium text-background transition hover:bg-secondary hover:text-secondary-foreground ${
                isSidebarCollapsed ? "md:mt-0" : "md:mt-0"
              }`}
              aria-label={isSidebarCollapsed ? "Abrir barra lateral" : "Cerrar barra lateral"}
              title={isSidebarCollapsed ? "Abrir barra lateral" : "Cerrar barra lateral"}
            >
              {isSidebarCollapsed ? <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12" /><path d="M9 4v16" /><path d="M14 10l2 2l-2 2" /></svg> : <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12" /><path d="M9 4v16" /><path d="M15 10l-2 2l2 2" /></svg>}
            </button>
          </div>

          {!isSidebarCollapsed ? <p className="mt-6 text-xs text-background/70">{user?.fullName}</p> : null}
          {!isSidebarCollapsed ? <p className="text-xs font-medium text-background">{user?.role}</p> : null}

          <nav className="mt-8 space-y-5">
            {navItemsBySection.map((section) => (
              <div key={section.key}>
                {!isSidebarCollapsed ? (
                  <p className="mb-2 px-1 text-[11px] uppercase tracking-[0.2em] text-background/60">{section.label}</p>
                ) : null}
                <div className="space-y-1">
                  {section.items.map((item) => {
                    const active = pathname === item.href;
                    const baseClasses = `flex items-center ${isSidebarCollapsed ? "justify-center" : "justify-between"} rounded-md px-3 py-2 text-sm transition`;
                    const stateClasses = active
                      ? "bg-primary text-primary-foreground"
                      : "text-background/80 hover:bg-secondary hover:text-secondary-foreground";

                    if (!item.implemented) {
                      return (
                        <div
                          key={item.href}
                          className={`${baseClasses} text-background/45`}
                          aria-disabled="true"
                          title="Ruta pendiente de implementacion"
                        >
                          {isSidebarCollapsed ? <span className="text-xs font-semibold">{item.label.slice(0, 1)}</span> : <span>{item.label}</span>}
                          {!isSidebarCollapsed ? <span className="text-[10px] uppercase tracking-[0.15em]">Soon</span> : null}
                        </div>
                      );
                    }

                    return (
                      <Link key={item.href} href={item.href} className={`${baseClasses} ${stateClasses}`} title={item.label}>
                        {isSidebarCollapsed ? <span className="text-xs font-semibold">{item.label.slice(0, 1)}</span> : <span>{item.label}</span>}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className={`mt-8 rounded-md border border-background/40 px-3 py-2 text-sm text-background transition hover:bg-secondary hover:text-secondary-foreground disabled:opacity-60 ${
              isSidebarCollapsed ? "w-auto" : "w-full"
            }`}
            title="Cerrar sesion"
          >
            {isSidebarCollapsed ? (isLoggingOut ? "..." : "Salir") : isLoggingOut ? "Saliendo..." : "Cerrar sesion"}
          </button>
        </aside>

        <main className="space-y-4 p-6 md:p-8">
          <header className="rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.15em] text-muted-foreground">GKX Workspace</p>
                <h2 className="text-xl font-semibold text-card-foreground">{currentPageLabel}</h2>
              </div>

              <div className="text-right">
                <p className="rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground">{user?.role}</p>
                <p className="mt-1 text-xs capitalize text-muted-foreground">{todayLabel}</p>
              </div>
            </div>
          </header>

          {children}
        </main>
      </div>
    </div>
  );
}
