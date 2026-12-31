import { useCallback, useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchMessMenu, saveMessMenu } from '../../slices/messMenu/thunk';
import { selectMessMenu } from '../../slices/messMenu/reducer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import {
  Empty,
  ErrorState,
  PageHeader,
  Skeleton,
  Spinner,
  errMsg,
} from '../../components/ui/Common';
import { Bar, DAYS, MEALS, cap, useHostelPick } from './shared';

const TINT: Record<string, string> = {
  breakfast: '#f59e0b',
  lunch: '#10b981',
  snacks: '#ec4899',
  dinner: '#6366f1',
};

export default function MessMenu() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { hostelId, select } = useHostelPick();
  const q = useAppSelector(selectMessMenu);
  const load = useCallback(() => {
    if (hostelId) void dispatch(fetchMessMenu(hostelId));
  }, [dispatch, hostelId]);
  useEffect(load, [load]);
  const [grid, setGrid] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!q.data) return;
    const g: Record<string, string> = {};
    q.data.days.forEach((d: any) =>
      MEALS.forEach((m) => (g[`${d.day_of_week}:${m}`] = d.meals[m] || '')),
    );
    setGrid(g);
  }, [q.data]);
  const canEdit = can('mess_menu.edit');
  const [saving, setSaving] = useState(false);
  const save = () => {
    const entries = q.data.days.flatMap((d: any) =>
      MEALS.filter((m) => (grid[`${d.day_of_week}:${m}`] || '').trim() !== (d.meals[m] || '')).map(
        (m) => ({
          dayOfWeek: d.day_of_week,
          meal: m,
          items: grid[`${d.day_of_week}:${m}`].trim(),
        }),
      ),
    );
    if (!entries.length) {
      toast('success', 'Nothing changed');
      return;
    }
    setSaving(true);
    dispatch(saveMessMenu({ hostelId, entries }))
      .unwrap()
      .then((r: any) => {
        toast('success', r.saved ? `Saved ${r.saved} slot(s)` : 'Nothing changed');
        load();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setSaving(false));
  };
  return (
    <>
      <PageHeader title="Weekly menu" trail={['Mess']} />
      <div className="card">
        <Bar>
          {select}
          {canEdit && (
            <button className="btn-primary ml-auto" disabled={saving || !q.data} onClick={save}>
              {saving ? <Spinner /> : 'Save menu'}
            </button>
          )}
        </Bar>
        {!hostelId ? (
          <Empty title="Choose a hostel" />
        ) : q.status === 'idle' || (q.status === 'loading' && !q.data) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={load} />
        ) : !q.data ? null : (
          <div className="overflow-x-auto p-4">
            <table className="w-full min-w-[56rem] border-separate border-spacing-2">
              <thead>
                <tr>
                  <th className="w-28" />
                  {MEALS.map((m) => (
                    <th
                      key={m}
                      className="rounded-md py-2 text-sm font-semibold text-white"
                      style={{ background: TINT[m] }}
                    >
                      {cap(m)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {q.data.days.map((d: any) => (
                  <tr key={d.day_of_week}>
                    <td className="pr-2 text-sm font-medium text-heading">{DAYS[d.day_of_week]}</td>
                    {MEALS.map((m) => (
                      <td key={m}>
                        <input
                          className="input"
                          maxLength={300}
                          disabled={!canEdit}
                          placeholder="—"
                          aria-label={`${DAYS[d.day_of_week]} ${m}`}
                          value={grid[`${d.day_of_week}:${m}`] ?? ''}
                          onChange={(e) =>
                            setGrid((g) => ({ ...g, [`${d.day_of_week}:${m}`]: e.target.value }))
                          }
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
