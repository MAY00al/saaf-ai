import { useEffect, useState } from 'react';
import { getCollectorRequests, acceptRequest, completeRequest } from '../api/client';
import { useAppStore } from '../store/useAppStore';

const km = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

// ترتيب بسيط: نبدأ من أول طلب ثم نذهب كل مرة لأقرب طلب (مسافة خط مستقيم، تقدير وليس طريقاً فعلياً)
function plan(stops: any[]) {
  const left = stops.map((s) => ({ ...s, p: [s.lat, s.lon] as [number, number] }));
  const order: any[] = [];
  let total = 0;
  let cur = left.shift();
  if (!cur) return { order, total };
  order.push(cur);
  while (left.length) {
    let bi = 0;
    left.forEach((s, i) => { if (km(cur.p, s.p) < km(cur.p, left[bi].p)) bi = i; });
    total += km(cur.p, left[bi].p);
    cur = left.splice(bi, 1)[0];
    order.push(cur);
  }
  return { order, total };
}

const msg = (e: any) => e?.error?.message_ar ?? 'تعذّر تنفيذ الطلب.';

// مهام الجامع المسجّل: طلبات مفتوحة يقبلها، ثم يسجّل الوزن الفعلي عند الاستلام
export default function CollectorTasks({ onChange }: { onChange: () => void }) {
  const notify = useAppStore((s) => s.notify);
  const [open, setOpen] = useState<any[]>([]);
  const [mine, setMine] = useState<any[]>([]);
  const [route, setRoute] = useState<{ order: any[]; total: number } | null>(null);
  const [weights, setWeights] = useState<Record<string, string>>({});

  const load = async () => {
    try {
      setOpen(await getCollectorRequests('confirmed'));
      setMine((await getCollectorRequests('accepted', true)));
    } catch (e) { notify(msg(e), 'error'); }
  };
  useEffect(() => { load(); }, []);

  const accept = async (id: string) => {
    try { await acceptRequest(id); notify('تم قبول الطلب', 'success'); await load(); onChange(); } catch (e) { notify(msg(e), 'error'); await load(); }
  };
  const done = async (id: string) => {
    const kg = Number(weights[id]);
    if (!Number.isInteger(kg) || kg <= 0) return notify('أدخل الوزن الفعلي بالكيلوجرام (عدد صحيح).', 'error');
    try { await completeRequest(id, kg); notify('سُجّل الوزن الفعلي', 'success'); await load(); onChange(); } catch (e) { notify(msg(e), 'error'); }
  };

  const tag = (r: any) => <span className="badge" style={{ fontSize: 12 }}>{r.farm_simulated ? 'محاكاة' : 'مزرعة حقيقية'}</span>;
  const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 0', borderBottom: '1px solid #F0F0F0' } as const;

  return (
    <div className="card" style={{ padding: 20 }}>
      <div style={{ fontWeight: 800, color: '#0B5D3B', marginBottom: 6 }}>طلبات تنتظر جهة جمع ({open.length})</div>
      {open.length === 0 && <div style={{ color: '#55615A' }}>لا توجد طلبات مفتوحة الآن.</div>}
      {open.map(({ request: r, region, lat, lon, ...rest }) => (
        <div key={r.request_id} style={row}>
          <span>{r.requested_quantity_kg.toLocaleString('en-US')} كجم · {region} · {r.pickup_date} {tag({ ...rest })}
            <a href={`https://www.google.com/maps?q=${lat},${lon}`} target="_blank" rel="noreferrer" style={{ marginInlineStart: 8, color: '#0B5D3B' }}>الموقع</a>
          </span>
          <button className="btn" onClick={() => accept(r.request_id)}>قبول</button>
        </div>
      ))}

      <div style={{ fontWeight: 800, color: '#0B5D3B', margin: '18px 0 6px' }}>طلبات قبلتها ({mine.length})</div>
      {mine.length === 0 && <div style={{ color: '#55615A' }}>لم تقبل طلبات بعد.</div>}
      {mine.length > 1 && (
        <div style={{ margin: '8px 0' }}>
          <button className="btn2" onClick={() => setRoute(plan(mine))}>رتّب مساري حسب القرب</button>
          {route && (
            <div className="note" style={{ marginTop: 8 }}>
              الترتيب المقترح: {route.order.map((s, i) => `${i + 1}) ${s.region} (${s.request.requested_quantity_kg.toLocaleString('en-US')} كجم)`).join(' ← ')}
              <br />المسافة التقريبية بخط مستقيم: {route.total.toFixed(1)} كم. تقدير للمقارنة وليس مسار طريق فعلي.
            </div>
          )}
        </div>
      )}
      {mine.map(({ request: r, region, ...rest }) => (
        <div key={r.request_id} style={row}>
          <span>{r.requested_quantity_kg.toLocaleString('en-US')} كجم مطلوبة · {region} {tag(rest)}</span>
          <span style={{ display: 'flex', gap: 8 }}>
            <input aria-label="الوزن الفعلي بالكجم" inputMode="numeric" dir="ltr" placeholder="الوزن الفعلي كجم" value={weights[r.request_id] ?? ''}
              onChange={(e) => setWeights({ ...weights, [r.request_id]: e.target.value })}
              style={{ width: 140, padding: '8px 10px', borderRadius: 10, border: '1px solid #E5DCCB' }} />
            <button className="btn" onClick={() => done(r.request_id)}>تم الجمع</button>
          </span>
        </div>
      ))}
    </div>
  );
}
