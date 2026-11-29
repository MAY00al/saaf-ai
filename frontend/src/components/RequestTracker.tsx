import { useEffect, useState } from 'react';
import { Check, Circle } from 'lucide-react';
import { getFarmCollections } from '../api/client';

const STAGES = [['confirmed', 'طُلب'], ['accepted', 'قبلته جهة جمع'], ['collected', 'تم الجمع']] as const;

// يتتبع طلبات المزرعة النشطة: طُلب ← قبلته جهة جمع ← تم الجمع (بالوزن الفعلي)
export default function RequestTracker({ farmId, refreshKey = 0 }: { farmId: string | null; refreshKey?: number }) {
  const [items, setItems] = useState<any[] | null>(null);
  useEffect(() => {
    if (!farmId) return;
    getFarmCollections(farmId).then((r) => setItems([...r].reverse())).catch(() => setItems([]));
  }, [farmId, refreshKey]);

  if (!items || items.length === 0) return null;
  return (
    <div className="card" style={{ padding: 20 }}>
      <div style={{ fontWeight: 800, color: '#0B5D3B', marginBottom: 10 }}>طلباتي وحالتها</div>
      {items.map((r) => {
        const idx = STAGES.findIndex(([k]) => k === r.status);
        return (
          <div key={r.request_id} style={{ padding: '10px 0', borderTop: '1px solid #F0F0F0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, fontSize: 15 }}>
              <b>{r.requested_quantity_kg.toLocaleString('en-US')} كجم</b>
              <span style={{ color: '#55615A' }}>موعد مقترح: {r.pickup_date}{r.simulated ? ' · محاكاة' : ''}</span>
            </div>
            {r.status === 'cancelled' ? (
              <div style={{ color: '#8E1C1C', fontSize: 14, marginTop: 6 }}>ملغى</div>
            ) : (
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8, fontSize: 14 }}>
                {STAGES.map(([k, label], i) => (
                  <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: i <= idx ? '#0B5D3B' : '#9AA39E', fontWeight: i <= idx ? 700 : 400 }}>
                    {i <= idx ? <Check size={16} /> : <Circle size={14} />}{label}
                  </span>
                ))}
              </div>
            )}
            {r.status === 'collected' && r.collected_weight_kg && (
              <div style={{ fontSize: 14, marginTop: 6 }}>الوزن الفعلي عند الاستلام: <b>{r.collected_weight_kg.toLocaleString('en-US')} كجم</b></div>
            )}
          </div>
        );
      })}
    </div>
  );
}
