import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  BellRing,
  BrainCircuit,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Leaf,
  ScanSearch,
  Settings,
  Sliders,
  ThermometerSun,
  Video,
} from 'lucide-react';
import { NAV_ITEMS } from '@/config/navigation';
import { useGarden } from '@/app/GardenContext';

const ICONS = {
  LayoutDashboard,
  ThermometerSun,
  Video,
  ScanSearch,
  Sliders,
  BrainCircuit,
  BellRing,
  Settings,
};

export function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { unreadAlertsCount, cameraMode } = useGarden();
  const groups = ['Giám sát quản lý'];

  return (
    <>
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-30 bg-slate-900/50 dark:bg-slate-950/70 backdrop-blur-sm lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-200 bg-white dark:border-slate-800/90 dark:bg-slate-950 transition-all duration-200 lg:static ${
          collapsed ? 'w-20' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-slate-800/80 px-4">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white dark:text-slate-950 shadow-lg shadow-emerald-500/20">
              <Leaf className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="truncate">
                <p className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                  Hệ thống giám sát vườn
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Giám sát Cải Bẹ Xanh
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 lg:inline-flex"
            title={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {groups.map((groupName) => {
            const items = NAV_ITEMS.filter((it) => it.group === groupName);
            return (
              <div key={groupName} className="space-y-1">
                {!collapsed && (
                  <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {groupName}
                  </p>
                )}

                {items.map((item) => {
                  const Icon = ICONS[item.icon] || LayoutDashboard;
                  let badgeText = item.badge;
                  if (item.badge === 'alerts') {
                    badgeText = unreadAlertsCount > 0 ? String(unreadAlertsCount) : null;
                  }

                  return (
                    <NavLink
                      key={item.id}
                      to={item.path}
                      end={item.path === '/'}
                      onClick={onCloseMobile}
                      className={({ isActive }) =>
                        `group flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium transition-all ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 shadow-sm'
                            : 'text-slate-600 border border-transparent hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100'
                        }`
                      }
                    >
                      <div className="flex items-center gap-3 overflow-hidden">
                        <Icon className="h-4 w-4 shrink-0" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </div>

                      {!collapsed && badgeText && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            item.badge === 'alerts'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                              : item.badge === 'LIVE'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                              : 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300'
                          }`}
                        >
                          {badgeText}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Footer mode indicator */}
        {!collapsed && (
          <div className="border-t border-slate-200 dark:border-slate-800/80 p-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/80 p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">
                Chế độ Camera AI
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <span className="h-2 w-2 rounded-full bg-violet-500 dark:bg-violet-400 animate-pulse" />
                {cameraMode === 'pest_detection'
                  ? 'Nhận diện sâu bệnh'
                  : 'Giám sát sinh trưởng'}
              </p>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
