import { useEffect, useState } from 'react';
import { UserRound, LogOut, Sprout, Truck, MapPin } from 'lucide-react';
import { register, login, logoutRequest, getMyFarms, createMyFarm, getFarms } from '../api/client';
import { useAppStore } from '../store/useAppStore';

const field = { width: '100%', padding: '12px 14px', borderRadius: 12, border: '1px solid #E5DCCB', fontSize: 16, background: '#fff' } as const;
const label = { display: 'block', fontWeight: 700, fontSize: 14, margin: '12px 0 6px' } as const;
const msg = (e: any) => e?.error?.message_ar ?? 'تعذّر تنفيذ الطلب. تأكد من تشغيل الخادم.';

export default function Account({ setScreen }: { setScreen: (s: string) => void }) {
  const { auth, setAuth, setFarms, setFarm, notify } = useAppStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [role, setRole] = useState<'farmer' | 'collector'>('farmer');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: '', identifier: '', password: '', organization: '' });
  const [mine, setMine] = useState<any[]>([]);
  const [form, setForm] = useState({ region: 'الأحساء', lat: '', lon: '', area: '', palms: '', disposal: '' });

  const refreshFarms = async (preferFirstOwn?: any[]) => {
    const all = await getFarms();
    setFarms(all);
    if (preferFirstOwn?.[0]) setFarm(preferFirstOwn[0].farm_id);
  };

  useEffect(() => {
    if (auth?.user.role === 'farmer') getMyFarms().then(setMine).catch(() => setMine([]));
  }, [auth]);

  const submitAuth = async () => {
    setBusy(true);
    try {
      const res = mode === 'register'
        ? await register({ name: f.name, identifier: f.identifier, password: f.password, role, organization: f.organization || undefined })
        : await login(f.identifier, f.password);
      setAuth(res);
      const own = res.user.role === 'farmer' ? await getMyFarms().catch(() => []) : [];
      await refreshFarms(own);
      notify(`أهلاً ${res.user.name}`, 'success');
      if (res.user.role === 'collector') setScreen('operator');
    } catch (e) { notify(msg(e), 'error'); }
    setBusy(false);
  };

  const signOut = async () => {
    await logoutRequest();
    setAuth(null);
    setMine([]);
    await refreshFarms().catch(() => null);
    notify('تم تسجيل الخروج', 'info');
  };

  const addFarm = async () => {
    const lat = Number(form.lat), lon = Number(form.lon), area = Number(form.area), palms = Number(form.palms);
    if (![lat, lon, area, palms].every(Number.isFinite) || !form.lat || !form.lon || !form.area || form.palms === '') return notify('أكمل الموقع والمساحة وعدد النخيل بأرقام صحيحة.', 'error');
    if (!Number.isInteger(palms) || palms < 0) return notify('عدد النخيل يجب أن يكون عدداً صحيحاً.', 'error');
    setBusy(true);
    try {
      const farm = await createMyFarm({
        region: form.region.trim(), lat, lon, area_ha: area, palm_count: palms,
        ...(form.disposal.trim() ? { current_disposal: form.disposal.trim() } : {}),
      });
      const own = await getMyFarms();
      setMine(own);
      await refreshFarms();
      setFarm(farm.farm_id);
      setForm({ region: form.region, lat: '', lon: '', area: '', palms: '', disposal: '' });
      notify('تم تسجيل مزرعتك. أرقامها من إدخالك أنت وليست محاكاة.', 'success');
    } catch (e) { notify(msg(e), 'error'); }
    setBusy(false);
  };

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 640 }}>
      <div className="page-title"><span className="badge solid"><UserRound size={24} strokeWidth={1.9} /></span><h1>حسابي</h1></div>

      {!auth ? (
        <div className="card" style={{ padding: 20 }}>
          <div className="seg" role="tablist" style={{ marginBottom: 8 }}>
            <button className={mode === 'login' ? 'btn' : 'btn2'} onClick={() => setMode('login')}>تسجيل الدخول</button>
            <button className={mode === 'register' ? 'btn' : 'btn2'} onClick={() => setMode('register')}>حساب جديد</button>
          </div>
          {mode === 'register' && (
            <>
              <div className="seg" style={{ margin: '10px 0' }}>
                <button className={role === 'farmer' ? 'btn' : 'btn2'} onClick={() => setRole('farmer')}><Sprout size={16} style={{ display: 'inline', marginInlineEnd: 6 }} />مزارع</button>
                <button className={role === 'collector' ? 'btn' : 'btn2'} onClick={() => setRole('collector')}><Truck size={16} style={{ display: 'inline', marginInlineEnd: 6 }} />جهة جمع</button>
              </div>
              <label style={label} htmlFor="a-name">الاسم</label>
              <input id="a-name" style={field} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              {role === 'collector' && (<>
                <label style={label} htmlFor="a-org">اسم الجهة (اختياري)</label>
                <input id="a-org" style={field} value={f.organization} onChange={(e) => setF({ ...f, organization: e.target.value })} />
              </>)}
            </>
          )}
          <label style={label} htmlFor="a-id">رقم الجوال أو البريد</label>
          <input id="a-id" style={field} dir="ltr" autoComplete="username" value={f.identifier} onChange={(e) => setF({ ...f, identifier: e.target.value })} />
          <label style={label} htmlFor="a-pw">كلمة المرور (٨ خانات على الأقل)</label>
          <input id="a-pw" style={field} type="password" dir="ltr" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && submitAuth()} />
          <button className="btn" style={{ marginTop: 16, width: '100%' }} disabled={busy} onClick={submitAuth}>
            {busy ? '...' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}
          </button>
        </div>
      ) : (
        <>
          <div className="card" style={{ padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 800 }}>{auth.user.name}</div>
              <div style={{ color: '#55615A', fontSize: 14 }}>{auth.user.role === 'farmer' ? 'مزارع' : `جهة جمع${auth.user.organization ? ` · ${auth.user.organization}` : ''}`}</div>
            </div>
            <button className="btn2" onClick={signOut}><LogOut size={16} style={{ display: 'inline', marginInlineEnd: 6 }} />خروج</button>
          </div>

          {auth.user.role === 'collector' && (
            <button className="btn" onClick={() => setScreen('operator')}>افتح لوحة الجامع</button>
          )}

          {auth.user.role === 'farmer' && (
            <>
              <div className="card" style={{ padding: 20 }}>
                <div style={{ fontWeight: 800, color: '#0B5D3B', marginBottom: 8 }}>مزارعي</div>
                {mine.length === 0 ? <div style={{ color: '#55615A' }}>ما سجّلت مزرعة بعد. أضف مزرعتك الحقيقية بالأسفل.</div> : mine.map((m) => (
                  <div key={m.farm_id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderBottom: '1px solid #F0F0F0', flexWrap: 'wrap' }}>
                    <span><MapPin size={15} style={{ display: 'inline', marginInlineEnd: 4 }} />{m.farm_id} · {m.region}</span>
                    <span style={{ color: '#55615A' }}>{m.palm_count.toLocaleString('en-US')} نخلة · {m.area_ha} هكتار</span>
                  </div>
                ))}
              </div>

              <div className="card" style={{ padding: 20 }}>
                <div style={{ fontWeight: 800, color: '#0B5D3B' }}>سجّل مزرعتك الحقيقية</div>
                <div className="note" style={{ margin: '8px 0' }}>الأرقام من إدخالك وتظهر معلّمة «مُدخلة من المالك». موقعك الدقيق لا يراه إلا أنت والجهات المسجّلة للجمع.</div>
                <label style={label} htmlFor="m-region">المنطقة</label>
                <input id="m-region" style={field} value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div><label style={label} htmlFor="m-lat">خط العرض</label><input id="m-lat" style={field} dir="ltr" inputMode="decimal" placeholder="25.43" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} /></div>
                  <div><label style={label} htmlFor="m-lon">خط الطول</label><input id="m-lon" style={field} dir="ltr" inputMode="decimal" placeholder="49.58" value={form.lon} onChange={(e) => setForm({ ...form, lon: e.target.value })} /></div>
                  <div><label style={label} htmlFor="m-area">المساحة (هكتار)</label><input id="m-area" style={field} dir="ltr" inputMode="decimal" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} /></div>
                  <div><label style={label} htmlFor="m-palms">عدد النخيل</label><input id="m-palms" style={field} dir="ltr" inputMode="numeric" value={form.palms} onChange={(e) => setForm({ ...form, palms: e.target.value })} /></div>
                </div>
                <label style={label} htmlFor="m-disp">كيف تتخلص من السعف الآن؟ (اختياري)</label>
                <input id="m-disp" style={field} value={form.disposal} onChange={(e) => setForm({ ...form, disposal: e.target.value })} />
                <button className="btn" style={{ marginTop: 16, width: '100%' }} disabled={busy} onClick={addFarm}>تسجيل المزرعة</button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
