import { useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { proposeCollection, confirmCollection, estimatePile } from '../api/client';
import { Truck, PartyPopper, Sprout, UserRound, Camera, Sparkles } from 'lucide-react';
import RequestTracker from '../components/RequestTracker';

export default function Collect({ setScreen }: { setScreen: (s: string) => void }) {
  const { sessionId, activeFarmId, profile, auth, farms } = useAppStore();
  const isSim = farms.find((f) => f.farm_id === activeFarmId)?.simulated !== false;
  
  // حساب المخلفات المتوقعة بناءً على ملف المزرعة (35 كجم لكل نخلة)
  const palms = parseInt(profile.palms) || 0;
  const expectedWaste = palms * 35;

  const [step, setStep] = useState(1);
  const [qty, setQty] = useState(expectedWaste > 0 ? Math.min(expectedWaste, 300) : 300); 
  const [draft, setDraft] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<any>(null);

  const [refresh, setRefresh] = useState(0);
  const [pile, setPile] = useState<any>(null);
  const [pileBusy, setPileBusy] = useState(false);
  const [pileImg, setPileImg] = useState<string | null>(null);

  const onPilePhoto = async (file?: File) => {
    if (!file || !sessionId) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) { setError('أرفق صورة JPEG أو PNG.'); return; }
    setError(null); setPile(null); setPileBusy(true);
    setPileImg(URL.createObjectURL(file));
    try {
      const res = await estimatePile(sessionId, file);
      setPile(res);
    } catch (err: any) { setError(err?.error?.message_ar || 'تعذّر تقدير الكمية. أدخلها يدوياً.'); }
    finally { setPileBusy(false); }
  };
  const [company, setCompany] = useState(0);
  // عرض توضيحي: الاختيار لا يُرسل للخادم، والجهة الفعلية هي أول جهة جمع مسجّلة تقبل الطلب
  const companies = [
    { name: 'شركة شريكة ١', slot: 'أقرب موعد: الخميس' },
    { name: 'شركة شريكة ٢', slot: 'أقرب موعد: السبت' },
    { name: 'شركة شريكة ٣', slot: 'أقرب موعد: الأحد' },
  ];

  const handlePropose = async () => {
    if (!sessionId || !activeFarmId) return;
    
    // تحقق ذكي: هل الكمية تتجاوز مخلفات المزرعة؟
    if (qty > expectedWaste && expectedWaste > 0) {
      setError(`تنبيه: الكمية المطلوبة (${qty} كجم) تتجاوز التقدير السنوي لمزرعتك (${expectedWaste.toLocaleString('en-US')} كجم). خفّض الكمية للمتابعة.`);
      return;
    }

    // الخادم يقبل أعداداً صحيحة موجبة فقط (كجم)
    if (!Number.isInteger(qty) || qty <= 0) {
      setError('أدخل كمية صحيحة بالكيلوجرام (رقم صحيح أكبر من صفر).');
      return;
    }

    setLoading(true); setError(null);
    try {
      const res = await proposeCollection(sessionId, activeFarmId, qty);
      if (res.status === 'awaiting_confirmation') {
        setDraft(res.collection.draft);
        setStep(3);
      } else {
        setError(res.answer_ar || 'لم يتم استلام مسودة. قد تكون الكمية غير صالحة.');
      }
    } catch (err: any) { setError(err?.error?.message_ar || 'فشل الاتصال بالخادم.'); if (err?.error?.code === 'auth_required') setStep(2); }
    finally { setLoading(false); }
  };

  const handleConfirm = async () => {
    if (!sessionId || !draft) return;
    setLoading(true); setError(null);
    try {
      const res = await confirmCollection(sessionId, draft);
      if (res.status === 'ok' && res.collection?.request) {
        setSaved(res.collection.request);
        setRefresh((n) => n + 1);
        setStep(4);
      } else {
        setError(res.answer_ar || 'لم يتم تأكيد الطلب. حاول مرة أخرى.');
      }
    } catch (err: any) {
      // مثال: انتهت الجلسة أو سبق تأكيد المسودة (409/404)
      setError(err?.error?.message_ar || 'فشل تأكيد الطلب.');
    } finally { setLoading(false); }
  };

  const stepper = () => (
    <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
      {['تأكيد الكمية', 'اختيار الشركة', 'الموعد والتأكيد'].map((l, i) => {
        const n = i + 1;
        const on = step === n;
        return (
          <div key={i} style={{ flex: 1, padding: 10, borderRadius: 16, background: on ? '#E6F2EC' : '#FFFDF9', border: `1px solid ${on ? '#0B5D3B' : '#E5DCCB'}`, display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ width: 30, height: 30, borderRadius: '50%', background: on ? '#0B5D3B' : '#E5DCCB', color: on ? '#fff' : '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>{n}</span>
            <span style={{ fontWeight: on ? 700 : 400 }}>{l}</span>
          </div>
        );
      })}
    </div>
  );

  return (
    <section style={{ maxWidth: 900, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <div className="page-title"><span className="badge solid"><Truck size={24} strokeWidth={1.9} /></span><h1>جمع السعف</h1></div>
        <div style={{ color: '#55615A', fontSize: 15 }}>نربطك بشركات التحويل إلى فحم حيوي.</div>
      </div>

      {error && <div style={{ background: '#FDECEC', color: '#8E1C1C', padding: 16, borderRadius: 16 }}>{error}</div>}
      {step < 4 && stepper()}

      {/* الخطوة 1 */}
      {step === 1 && (
        <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h3 style={{ margin: 0 }}>١. حدد الكمية التي تريد جمعها</h3>
          
          <div style={{ background: '#F8F1E2', border: '1px solid #C8A25A', padding: 12, borderRadius: 12, fontSize: 14 }}>
            بناءً على عدد نخيلك (<b>{palms}</b> نخلة)، نقدر أن مزرعتك تنتج <b>{expectedWaste.toLocaleString('en-US')}</b> كجم من السعف سنوياً.
          </div>

          <div style={{ border: '2px dashed #0B5D3B', borderRadius: 16, padding: 18, background: '#F7F3EA' }}>
            <div style={{ fontWeight: 700, color: '#0B5D3B', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={20} /> قدّر كمية الكومة بالذكاء الاصطناعي (اختياري)
            </div>
            <div style={{ fontSize: 14, color: '#55615A', margin: '6px 0 12px' }}>
              صوّر كومة السعف كاملة وبجانبها شخص أو سيارة كمقياس. ينتج تقدير تقريبي تعدّله بنفسك.
            </div>
            <label className="btn2" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <Camera size={18} /> {pileBusy ? 'جارٍ التحليل...' : 'التقط أو اختر صورة'}
              <input type="file" accept="image/jpeg,image/png" capture="environment" disabled={pileBusy}
                onChange={(e) => { onPilePhoto(e.target.files?.[0]); e.target.value = ''; }} style={{ display: 'none' }} />
            </label>
            {pileImg && <img src={pileImg} alt="صورة الكومة" style={{ display: 'block', marginTop: 12, maxWidth: '100%', maxHeight: 220, borderRadius: 12 }} />}
            {pile && (
              <div style={{ marginTop: 12, background: pile.status === 'ok' ? '#E6F2EC' : '#FFF4E0', borderRadius: 12, padding: 12, fontSize: 14 }}>
                <div style={{ fontWeight: 700 }}>{pile.message_ar}</div>
                {pile.status === 'ok' && (
                  <>
                    <button className="btn" style={{ marginTop: 10 }} onClick={() => setQty(pile.suggested_kg)}>
                      استخدم {pile.suggested_kg.toLocaleString('en-US')} كجم
                    </button>
                    <div style={{ marginTop: 8, color: '#55615A' }}>
                      المرجع في الصورة: {pile.reading.reference_object || 'غير محدد'} · الثقة: {{ low: 'منخفضة', medium: 'متوسطة', high: 'عالية' }[pile.reading.confidence as 'low' | 'medium' | 'high']}
                      <br />{pile.assumptions.note_ar}
                    </div>
                  </>
                )}
                {pile.reading?.note_ar && <div style={{ marginTop: 6, color: '#55615A' }}>{pile.reading.note_ar}</div>}
              </div>
            )}
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 700, marginBottom: 8 }}>الكمية المطلوب جمعها (كجم)</label>
            <input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} className="fld" />
          </div>
          
          <button className="btn" onClick={() => setStep(2)} style={{ marginTop: 10 }}>التالي: اختيار الشركة ←</button>
        </div>
      )}

      {/* الخطوة 2 */}
      {step === 2 && (
        <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h3 style={{ margin: 0 }}>٢. اختر شركة الجمع</h3>
          <p style={{ margin: 0, color: '#55615A', fontSize: 14 }}>الشركات المتاحة في منطقة {profile.region} (عرض توضيحي):</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {companies.map((c, i) => (
              <button key={i} onClick={() => setCompany(i)} className={company === i ? 'btn' : 'btn2'} style={{ flex: 1, padding: 16 }}>
                {c.name}<div style={{ fontSize: 12, fontWeight: 400 }}>{c.slot}</div>
              </button>
            ))}
          </div>
          <div className="note">
            أسماء الشركات والمواعيد أعلاه للعرض التوضيحي. الطلب يصل لجهات الجمع المسجّلة في سعف، وأول جهة تقبله تتولى الاستلام وتسجّل الوزن الفعلي.
          </div>
          {!auth && !isSim && (
            <div className="note" style={{ borderColor: '#C8A25A' }}>
              هذه مزرعة حقيقية، سجّل الدخول من «حسابي» لإرسال الطلب.
              <button className="btn2" style={{ marginInlineStart: 10 }} onClick={() => setScreen('account')}><UserRound size={16} style={{ display: 'inline', marginInlineEnd: 6 }} />حسابي</button>
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
            <button className="btn2" onClick={() => setStep(1)}>→ رجوع</button>
            <button className="btn" onClick={handlePropose} disabled={loading}>{loading ? 'جارٍ حساب الموعد...' : 'التالي: عرض الموعد ←'}</button>
          </div>
        </div>
      )}

      {/* الخطوة 3 */}
      {step === 3 && draft && (
        <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h3 style={{ margin: 0 }}>٣. تأكيد الطلب</h3>
          <div style={{ background: '#F8F1E2', padding: 16, borderRadius: 12, border: '1px solid #C8A25A' }}>
            <p><b>الشركة (عرض توضيحي):</b> {companies[company].name}</p>
            <p><b>الكمية:</b> {draft.requested_quantity_kg} كجم</p>
            <p><b>تاريخ الاستلام المقترح:</b> {draft.pickup_date}</p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn2" onClick={() => setStep(2)}>→ رجوع</button>
            <button className="btn" onClick={handleConfirm} disabled={loading}>{loading ? 'جارٍ التأكيد...' : 'أرسل طلب الجمع'}</button>
          </div>
        </div>
      )}

      {/* الخطوة 4: النجاح والربط بالأثر */}
      {step === 4 && saved && (
        <div className="card" style={{ padding: 40, textAlign: 'center', background: '#E6F2EC' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}><PartyPopper size={54} color="#0B5D3B" strokeWidth={1.6} /></div>
          <h2 style={{ color: '#0B5D3B', fontSize: 28 }}>تم إرسال طلبك بنجاح!</h2>
          
          <div style={{ background: '#FFFDF9', padding: 20, borderRadius: 16, display: 'block', maxWidth: '100%', overflowWrap: 'anywhere', margin: '20px auto', border: '1px solid #E5DCCB' }}>
            <p style={{ margin: 0 }}>رقم الطلب: <b style={{ color: '#0B5D3B' }}>{saved.request_id}</b></p>
            <p style={{ margin: '8px 0 0 0' }}>الحالة: <b>{saved.status === 'confirmed' ? 'مؤكد' : saved.status === 'cancelled' ? 'ملغى' : saved.status}</b></p>
          </div>

          <div style={{ background: '#0B5D3B', color: '#fff', padding: 16, borderRadius: 12, marginBottom: 20 }}>
            <p style={{ margin: 0, fontSize: 18 }}>
              <Sprout size={20} style={{ display: 'inline', verticalAlign: 'text-bottom', marginInlineEnd: 8 }} />تم تسجيل طلب جمع <b>{draft?.requested_quantity_kg}</b> كجم من السعف لتحويلها إلى فحم حيوي بدل التخلص منها.
            </p>
            <p style={{ margin: '8px 0 0 0', fontSize: 13, opacity: 0.85 }}>
              {saved.simulated ? 'طلب محاكاة: لا يمثل استلاماً ميدانياً ولا يثبت كمية مجنّبة من الحرق.' : 'طلب حقيقي: ينتظر قبول جهة جمع. الكمية المجنّبة تُحتسب فقط بعد تسجيل الوزن الفعلي عند الاستلام.'}
            </p>
          </div>

          <button className="btn" onClick={() => setScreen('impact')} style={{ fontSize: 18, padding: '0 40px' }}>
            شاهد تقرير الأثر البيئي
          </button>
        </div>
      )}
      <RequestTracker farmId={activeFarmId} refreshKey={refresh} />
    </section>
  );
}