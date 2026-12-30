import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { Customizer } from './Customizer';
import { SupportBanner } from './SupportBanner';

export function AppLayout() {
  const [mobile, setMobile] = useState(false);
  const [custom, setCustom] = useState(false);
  return (
    <div className="min-h-full">
      <SupportBanner />
      <Sidebar mobileOpen={mobile} closeMobile={() => setMobile(false)} />
      <Topbar onMobileMenu={() => setMobile(true)} onCustomizer={() => setCustom(true)} />
      <main className="min-h-screen px-4 pb-16 pt-[88px] transition-[margin] lg:ml-[var(--sidebar-w)] lg:px-6">
        <Outlet />
      </main>
      <footer className="fixed inset-x-0 bottom-0 border-t border-line bg-card px-6 py-3 text-xs text-muted lg:left-[var(--sidebar-w)]">
        © {new Date().getFullYear()} Hostel Management ERP
      </footer>
      <Customizer open={custom} onClose={() => setCustom(false)} />
    </div>
  );
}
