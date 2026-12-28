import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Icon } from '../components/ui/Icon';
import { PageHeader, Skeleton } from '../components/ui/Common';

// Real counts only. Hostel/student/fee widgets arrive with their modules (Phases 8+); nothing here is dummy data.
export default function Dashboard() {
  const { me, can, organizations, activeOrganizationId } = useAuth();
  const org = organizations.find((o) => o.organizationId === activeOrganizationId);
  const branches = useQuery({ queryKey: ['branches', 'count'], queryFn: () => api<any>('/organizations/branches?limit=1'), enabled: can('branch.view') });
  const members = useQuery({ queryKey: ['members', 'count'], queryFn: () => api<any>('/organizations/members?limit=1'), enabled: can('org_user.view') });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<any[]>('/rbac/roles'), enabled: can('role.view') });
  const cards = [
    { t: 'Branches', v: branches.data?.meta.total, icon: 'branch', tone: 'text-primary bg-primary/10', show: can('branch.view'), load: branches.isLoading },
    { t: 'Users', v: members.data?.meta.total, icon: 'users', tone: 'text-success bg-success/10', show: can('org_user.view'), load: members.isLoading },
    { t: 'Active roles', v: roles.data?.length, icon: 'shield', tone: 'text-info bg-info/10', show: can('role.view'), load: roles.isLoading },
  ].filter((c) => c.show);
  return (
    <>
      <PageHeader title="Dashboard" />
      <div className="card mb-4 flex items-center gap-4 p-5">
        <div className="grid h-12 w-12 place-items-center rounded bg-primary/10 text-primary"><Icon name="home" size={24} /></div>
        <div><h5 className="text-base">Welcome, {org?.name}</h5><p className="text-muted">{me?.isOwner ? 'You are an Organization Owner.' : 'Use the menu to get started.'}</p></div>
      </div>
      {cards.length === 0 ? (
        <div className="card p-6 text-muted">Your role has no dashboard widgets yet. Pick a module from the menu.</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map((c) => (
            <div key={c.t} className="card flex items-center justify-between p-5">
              <div><div className="text-xs font-medium uppercase text-muted">{c.t}</div><div className="mt-1 text-2xl font-semibold text-heading">{c.load ? <Skeleton rows={1} /> : c.v ?? '—'}</div></div>
              <div className={`grid h-11 w-11 place-items-center rounded ${c.tone}`}><Icon name={c.icon} size={22} /></div>
            </div>))}
        </div>)}
      {can('role.view') && <p className="mt-4 text-muted">Manage access in <Link className="text-primary underline" to="/admin/roles">Roles & Rights</Link>.</p>}
    </>
  );
}
