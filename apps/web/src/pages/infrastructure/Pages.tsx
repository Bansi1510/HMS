import { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { useAction } from '../../hooks/useAction';
import {
  bulkCreateRooms,
  fetchHostel,
  saveHostelFacilities,
} from '../../slices/infrastructure/thunk';
import { selectHostel } from '../../slices/infrastructure/reducer';
import { updateResource } from '../../slices/resource/thunk';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Badge, Field, Spinner, errMsg } from '../../components/ui/Common';
import Resource, { FieldInput, statusTone, useOptions, type FieldDef } from './Resource';

const inr = (v: string | number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(v));
const clean = (o: Record<string, any>) =>
  Object.fromEntries(
    Object.entries(o).filter(([, x]) => x !== '' && x !== undefined && x !== null),
  );
const num = (x: any) => (x === '' || x == null ? undefined : Number(x));
const ACTIVE: Pick<FieldDef, 'type' | 'options'> = {
  type: 'select',
  options: [
    { value: 'active', label: 'Active' },
    { value: 'inactive', label: 'Inactive' },
  ],
};
const hostelRef = { path: '/hostels', label: (r: any) => r.name };

export function Facilities() {
  return (
    <Resource
      title="Facilities"
      perm="facility"
      path="/facilities"
      singular="Facility"
      blank={{ name: '', scope: 'both', description: '', status: 'active' }}
      columns={[
        { label: 'Name', render: (r) => <b className="text-heading">{r.name}</b> },
        { label: 'Applies to', render: (r) => <span className="capitalize">{r.scope}</span> },
        { label: 'Description', render: (r) => r.description },
        { label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
      ]}
      fields={[
        { key: 'name', label: 'Name', required: true },
        {
          key: 'scope',
          label: 'Applies to',
          type: 'select',
          options: [
            { value: 'both', label: 'Hostels & rooms' },
            { value: 'hostel', label: 'Hostels only' },
            { value: 'room', label: 'Rooms only' },
          ],
        },
        { key: 'description', label: 'Description', type: 'textarea' },
        { key: 'status', label: 'Status', ...ACTIVE },
      ]}
      toForm={(r) => ({
        name: r.name,
        scope: r.scope,
        description: r.description ?? '',
        status: r.status,
      })}
      toBody={(f, n) =>
        clean({
          name: f.name,
          scope: f.scope,
          description: f.description,
          ...(n ? {} : { status: f.status }),
        })
      }
    />
  );
}
export function RoomTypes() {
  return (
    <Resource
      title="Room Types"
      perm="room_type"
      path="/room-types"
      singular="Room type"
      deleteHint="Rooms using this type must be removed first."
      blank={{ name: '', capacity: 2, baseRent: '0', description: '', status: 'active' }}
      columns={[
        { label: 'Name', render: (r) => <b className="text-heading">{r.name}</b> },
        { label: 'Beds', render: (r) => r.capacity },
        { label: 'Base rent / month', right: true, render: (r) => inr(r.base_rent) },
        { label: 'Rooms', render: (r) => r.rooms },
        { label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
      ]}
      fields={[
        { key: 'name', label: 'Name', required: true, hint: 'e.g. 2-sharing AC' },
        {
          key: 'capacity',
          label: 'Beds per room',
          type: 'number',
          required: true,
          min: 1,
          max: 20,
          hint: 'Existing rooms keep their own capacity when this changes.',
        },
        { key: 'baseRent', label: 'Base rent / month (₹)', type: 'number', min: 0, step: '0.01' },
        { key: 'status', label: 'Status', ...ACTIVE },
        { key: 'description', label: 'Description', type: 'textarea' },
      ]}
      toForm={(r) => ({
        name: r.name,
        capacity: r.capacity,
        baseRent: r.base_rent,
        description: r.description ?? '',
        status: r.status,
      })}
      toBody={(f, n) =>
        clean({
          name: f.name,
          capacity: num(f.capacity),
          baseRent: num(f.baseRent),
          description: f.description,
          ...(n ? {} : { status: f.status }),
        })
      }
    />
  );
}

function HostelFacilities({ hostel, onClose }: { hostel: any; onClose: () => void }) {
  const { toast } = useToast();
  const fac = useOptions('/facilities?scope=hostel', (r) => r.name);
  const dispatch = useAppDispatch();
  const cur = useAppSelector(selectHostel);
  useEffect(() => {
    void dispatch(fetchHostel(hostel.id));
  }, [dispatch, hostel.id]);
  const [sel, setSel] = useState<string[] | null>(null);
  const chosen = sel ?? cur.data?.facilities.map((f: any) => f.id) ?? [];
  const save = useAction(
    () => dispatch(saveHostelFacilities({ id: hostel.id, facilityIds: chosen })).unwrap(),
    {
      onSuccess: () => {
        toast('success', 'Facilities updated');
        onClose();
      },
      onError: (e) => toast('error', errMsg(e)),
    },
  );
  return (
    <Modal
      open
      onClose={onClose}
      title={`Facilities — ${hostel.name}`}
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
            Save
          </button>
        </>
      }
    >
      {cur.status === 'idle' || cur.status === 'loading' || fac.loading ? (
        <Spinner />
      ) : !fac.opts.length ? (
        <p className="text-muted">No facilities defined yet. Add some under Facilities first.</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {fac.opts.map((o) => (
            <label key={o.value} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={chosen.includes(o.value)}
                onChange={(e) =>
                  setSel(
                    e.target.checked
                      ? [...chosen, o.value]
                      : chosen.filter((x: string) => x !== o.value),
                  )
                }
              />
              {o.label}
            </label>
          ))}
        </div>
      )}
    </Modal>
  );
}
export function Hostels() {
  const { can } = useAuth();
  const [fac, setFac] = useState<any>(null);
  return (
    <>
      <Resource
        title="Hostels"
        perm="hostel"
        path="/hostels"
        singular="Hostel"
        deleteHint="Remove its buildings first."
        blank={{
          branchId: '',
          code: '',
          name: '',
          type: 'boys',
          address: '',
          phone: '',
          status: 'active',
        }}
        columns={[
          { label: 'Code', render: (r) => <b>{r.code}</b> },
          { label: 'Name', render: (r) => <span className="text-heading">{r.name}</span> },
          {
            label: 'Type',
            render: (r) => (
              <span className="capitalize">{r.type === 'coed' ? 'Co-ed' : r.type}</span>
            ),
          },
          { label: 'Branch', render: (r) => r.branch_name },
          { label: 'Rooms', render: (r) => r.rooms },
          {
            label: 'Beds',
            render: (r) => (
              <span title="occupied / total">
                {r.occupied_beds} / {r.beds}
              </span>
            ),
          },
          { label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
        ]}
        fields={[
          {
            key: 'branchId',
            label: 'Branch',
            required: true,
            remote: { path: '/organizations/branches', label: (r) => r.name },
          },
          { key: 'code', label: 'Code', required: true },
          { key: 'name', label: 'Name', required: true },
          {
            key: 'type',
            label: 'Type',
            type: 'select',
            options: [
              { value: 'boys', label: 'Boys' },
              { value: 'girls', label: 'Girls' },
              { value: 'coed', label: 'Co-ed' },
            ],
          },
          { key: 'phone', label: 'Phone' },
          { key: 'status', label: 'Status', ...ACTIVE },
          { key: 'address', label: 'Address', type: 'textarea' },
        ]}
        filters={[
          {
            key: 'branchId',
            label: 'Branches',
            remote: { path: '/organizations/branches', label: (r) => r.name },
          },
        ]}
        toForm={(r) => ({
          branchId: r.branch_id,
          code: r.code,
          name: r.name,
          type: r.type,
          address: r.address ?? '',
          phone: r.phone ?? '',
          status: r.status,
        })}
        toBody={(f, n) =>
          clean({
            branchId: f.branchId,
            code: f.code,
            name: f.name,
            type: f.type,
            address: f.address,
            phone: f.phone,
            ...(n ? {} : { status: f.status }),
          })
        }
        rowActions={(r) =>
          can('hostel.edit') && (
            <button className="btn-light btn-sm" onClick={() => setFac(r)}>
              Facilities
            </button>
          )
        }
      />
      {fac && <HostelFacilities hostel={fac} onClose={() => setFac(null)} />}
    </>
  );
}
export function Buildings() {
  return (
    <Resource
      title="Buildings"
      perm="building"
      path="/buildings"
      singular="Building"
      deleteHint="Remove its floors first."
      blank={{ hostelId: '', code: '', name: '', status: 'active' }}
      columns={[
        { label: 'Code', render: (r) => <b>{r.code}</b> },
        { label: 'Name', render: (r) => <span className="text-heading">{r.name}</span> },
        { label: 'Hostel', render: (r) => r.hostel_name },
        { label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
      ]}
      fields={[
        { key: 'hostelId', label: 'Hostel', required: true, createOnly: true, remote: hostelRef },
        { key: 'code', label: 'Code', required: true },
        { key: 'name', label: 'Name', required: true },
        { key: 'status', label: 'Status', ...ACTIVE },
      ]}
      filters={[{ key: 'hostelId', label: 'Hostels', remote: hostelRef }]}
      toForm={(r) => ({ hostelId: r.hostel_id, code: r.code, name: r.name, status: r.status })}
      toBody={(f, n) =>
        clean(
          n
            ? { hostelId: f.hostelId, code: f.code, name: f.name }
            : { code: f.code, name: f.name, status: f.status },
        )
      }
    />
  );
}
export function Floors() {
  return (
    <Resource
      title="Floors"
      perm="floor"
      path="/floors"
      singular="Floor"
      deleteHint="Remove its rooms first."
      searchable={false}
      blank={{ buildingId: '', floorNo: 0, name: '', status: 'active' }}
      columns={[
        { label: 'Floor no.', render: (r) => <b>{r.floor_no}</b> },
        { label: 'Name', render: (r) => <span className="text-heading">{r.name}</span> },
        { label: 'Building', render: (r) => r.building_name },
        { label: 'Hostel', render: (r) => r.hostel_name },
        { label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
      ]}
      fields={[
        {
          key: 'buildingId',
          label: 'Building',
          required: true,
          createOnly: true,
          remote: { path: '/buildings', label: (r) => `${r.hostel_name} › ${r.name}` },
        },
        {
          key: 'floorNo',
          label: 'Floor number',
          type: 'number',
          required: true,
          min: -5,
          max: 100,
          hint: '0 = ground floor',
        },
        { key: 'name', label: 'Name', required: true },
        { key: 'status', label: 'Status', ...ACTIVE },
      ]}
      filters={[{ key: 'hostelId', label: 'Hostels', remote: hostelRef }]}
      toForm={(r) => ({
        buildingId: r.building_id,
        floorNo: r.floor_no,
        name: r.name,
        status: r.status,
      })}
      toBody={(f, n) =>
        clean(
          n
            ? { buildingId: f.buildingId, floorNo: num(f.floorNo), name: f.name }
            : { floorNo: num(f.floorNo), name: f.name, status: f.status },
        )
      }
    />
  );
}

function BulkRooms({ onClose }: { onClose: () => void }) {
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const [v, setV] = useState<Record<string, any>>({
    floorId: '',
    roomTypeId: '',
    prefix: '',
    from: 1,
    to: 10,
    pad: 0,
  });
  const floors: FieldDef = {
    key: 'floorId',
    label: 'Floor',
    required: true,
    remote: { path: '/floors', label: (r) => `${r.hostel_name} › ${r.building_name} › ${r.name}` },
  };
  const types: FieldDef = {
    key: 'roomTypeId',
    label: 'Room type',
    required: true,
    remote: { path: '/room-types', label: (r) => `${r.name} (${r.capacity} beds)` },
  };
  const go = useAction(
    () =>
      dispatch(
        bulkCreateRooms(
          clean({
            floorId: v.floorId,
            roomTypeId: v.roomTypeId,
            prefix: v.prefix,
            from: num(v.from),
            to: num(v.to),
            pad: num(v.pad),
          }),
        ),
      ).unwrap(),
    {
      onSuccess: (r: any) => {
        toast('success', `${r.created} rooms created`);
        onClose();
      },
      onError: (e) => toast('error', errMsg(e)),
    },
  );
  const count = Math.max(0, Number(v.to) - Number(v.from) + 1);
  return (
    <Modal
      open
      onClose={onClose}
      title="Add rooms in bulk"
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary"
            disabled={go.isPending || !v.floorId || !v.roomTypeId || count < 1 || count > 100}
            onClick={() => go.mutate()}
          >
            {go.isPending ? <Spinner /> : `Create ${count} rooms`}
          </button>
        </>
      }
    >
      <FieldInput f={floors} form={v} setForm={setV} />
      <FieldInput f={types} form={v} setForm={setV} />
      <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-4">
        <FieldInput f={{ key: 'prefix', label: 'Prefix' }} form={v} setForm={setV} />
        <FieldInput
          f={{ key: 'from', label: 'From', type: 'number', min: 0 }}
          form={v}
          setForm={setV}
        />
        <FieldInput
          f={{ key: 'to', label: 'To', type: 'number', min: 0 }}
          form={v}
          setForm={setV}
        />
        <FieldInput
          f={{ key: 'pad', label: 'Digits', type: 'number', min: 0, max: 6 }}
          form={v}
          setForm={setV}
        />
      </div>
      <p className="text-sm text-muted">
        Creates {count} room(s) such as{' '}
        <b>
          {v.prefix}
          {String(v.from).padStart(Number(v.pad) || 0, '0')}
        </b>{' '}
        …{' '}
        <b>
          {v.prefix}
          {String(v.to).padStart(Number(v.pad) || 0, '0')}
        </b>
        , each with beds. All-or-nothing; maximum 100 at a time.
      </p>
    </Modal>
  );
}
export function Rooms() {
  const { can } = useAuth();
  const [bulk, setBulk] = useState(false);
  const loc = (r: any) => `${r.hostel_name} › ${r.building_name} › ${r.floor_name}`;
  return (
    <>
      <Resource
        title="Rooms"
        perm="room"
        path="/rooms"
        singular="Room"
        deleteHint="Its beds are removed too; rooms with occupied beds cannot be deleted."
        blank={{
          floorId: '',
          roomTypeId: '',
          roomNo: '',
          capacity: '',
          status: 'available',
          notes: '',
        }}
        headerActions={() =>
          can('room.add') && (
            <button className="btn-light" onClick={() => setBulk(true)}>
              Bulk add
            </button>
          )
        }
        columns={[
          { label: 'Room', render: (r) => <b className="text-heading">{r.room_no}</b> },
          { label: 'Location', render: loc },
          { label: 'Type', render: (r) => r.room_type },
          {
            label: 'Beds',
            render: (r) => (
              <span title="occupied / beds / capacity">
                {r.occupied} / {r.beds} / {r.capacity}
              </span>
            ),
          },
          { label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
        ]}
        fields={[
          {
            key: 'floorId',
            label: 'Floor',
            required: true,
            remote: {
              path: '/floors',
              label: (r) => `${r.hostel_name} › ${r.building_name} › ${r.name}`,
            },
          },
          {
            key: 'roomTypeId',
            label: 'Room type',
            required: true,
            remote: { path: '/room-types', label: (r) => `${r.name} (${r.capacity} beds)` },
          },
          { key: 'roomNo', label: 'Room number', required: true },
          {
            key: 'capacity',
            label: 'Capacity',
            type: 'number',
            min: 1,
            max: 20,
            hint: "Leave empty to use the room type's capacity.",
          },
          {
            key: 'status',
            label: 'Status',
            type: 'select',
            options: [
              { value: 'available', label: 'Available' },
              { value: 'maintenance', label: 'Maintenance' },
              { value: 'inactive', label: 'Inactive' },
            ],
          },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        filters={[
          { key: 'hostelId', label: 'Hostels', remote: hostelRef },
          {
            key: 'roomTypeId',
            label: 'Room types',
            remote: { path: '/room-types', label: (r) => r.name },
          },
        ]}
        toForm={(r) => ({
          floorId: r.floor_id,
          roomTypeId: r.room_type_id,
          roomNo: r.room_no,
          capacity: r.capacity,
          status: r.status,
          notes: r.notes ?? '',
        })}
        toBody={(f, n) =>
          clean({
            floorId: f.floorId,
            roomTypeId: f.roomTypeId,
            roomNo: f.roomNo,
            capacity: num(f.capacity),
            notes: f.notes,
            ...(n ? {} : { status: f.status }),
          })
        }
      />
      {bulk && <BulkRooms onClose={() => setBulk(false)} />}
    </>
  );
}
export function Beds() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const toggle = useAction(
    (b: any) =>
      dispatch(
        updateResource({
          path: '/beds',
          id: b.id,
          body: { status: b.status === 'maintenance' ? 'available' : 'maintenance' },
        }),
      ).unwrap(),
    { onError: (e) => toast('error', errMsg(e)) },
  );
  return (
    <Resource
      title="Beds"
      perm="bed"
      path="/beds"
      singular="Bed"
      searchable={false}
      deleteHint="Beds that are occupied or reserved cannot be deleted."
      blank={{ roomId: '', bedNo: '' }}
      columns={[
        { label: 'Bed', render: (r) => <b className="text-heading">{r.bed_no}</b> },
        { label: 'Room', render: (r) => r.room_no },
        { label: 'Hostel', render: (r) => r.hostel_name },
        { label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
      ]}
      fields={[
        {
          key: 'roomId',
          label: 'Room',
          required: true,
          createOnly: true,
          remote: {
            path: '/rooms',
            label: (r) => `${r.hostel_name} › ${r.room_no} (${r.beds}/${r.capacity})`,
            filter: (r) => r.beds < r.capacity,
          },
        },
        { key: 'bedNo', label: 'Bed number', required: true },
      ]}
      filters={[
        { key: 'hostelId', label: 'Hostels', remote: hostelRef },
        {
          key: 'status',
          label: 'Statuses',
          options: ['available', 'occupied', 'reserved', 'maintenance'].map((x) => ({
            value: x,
            label: x[0].toUpperCase() + x.slice(1),
          })),
        },
      ]}
      toForm={(r) => ({ roomId: r.room_id, bedNo: r.bed_no })}
      toBody={(f, n) => (n ? { roomId: f.roomId, bedNo: f.bedNo } : { bedNo: f.bedNo })}
      rowActions={(r, refresh) =>
        can('bed.edit') &&
        ['available', 'maintenance'].includes(r.status) && (
          <button
            className="btn-light btn-sm"
            disabled={toggle.isPending}
            onClick={() =>
              toggle.mutate(r, {
                onSuccess: () => {
                  toast('success', 'Bed updated');
                  refresh();
                },
              })
            }
          >
            {r.status === 'maintenance' ? 'Mark available' : 'Maintenance'}
          </button>
        )
      }
    />
  );
}
